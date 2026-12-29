"use strict";
// Keeps the plan on this device, signs in with Google, and syncs one Drive file.
// Runs entirely in the browser. It needs the public client ID and no secret.
(function () {
  const CLIENT = window.WAYPOINT_CLIENT_ID || "";
  const SCOPE = "https://www.googleapis.com/auth/drive.file"; // only files this app made or was handed
  const FILE_NAME = "Waypoint plan.json";
  const API = "https://www.googleapis.com/drive/v3", UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";
  const HOME = new URL("./", location.href).href; // must be listed as a redirect URI in Google Cloud
  const { merge, syncOnce, valid } = window.PlanSync;

  class NeedsSignIn extends Error {}
  class NeedsPick extends Error {}

  /* ---------- storage ---------- */
  const get = k => { try { return JSON.parse(localStorage.getItem("waypoint." + k)); } catch { return null; } };
  const put = (k, v) => v == null ? localStorage.removeItem("waypoint." + k) : localStorage.setItem("waypoint." + k, JSON.stringify(v));
  // plan: the plan. base: {plan, file, email} after the last sync. account: email. file: {id, shared}.
  // token: {value, until, got}. auth: the sign-in in progress. invite: a shared plan's file id, not opened yet.

  function loadPlan() {
    const plan = get("plan");
    if (plan && valid(plan)) return plan;
    const raw = localStorage.getItem("waypoint.plan");
    if (raw && raw !== "null") { localStorage.setItem("waypoint.unreadable", raw); put("plan", null); }
    return null;
  }
  const unsynced = () => { const p = loadPlan(); return !!p?.updatedAt && p.updatedAt !== get("base")?.plan.updatedAt; };

  /* ---------- status ---------- */
  let status = { state: "signedOut" }, onStatus = () => {}, onPlan = () => {}, busy = () => false, getUi = () => null, restored = null, notice = "";
  const setStatus = next => { status = next; onStatus(status); };

  /* ---------- sign-in: a trip to Google and back in the same tab ---------- */
  // kind: "signin" (a person tapped), "silent" (hourly renewal, shows nothing), "pick" (open a shared plan)
  function goToGoogle(kind, extra = {}) {
    const nonce = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, "0")).join("");
    const email = get("account");
    put("auth", { nonce, kind, at: Date.now(), hash: location.hash, ui: getUi(), ...extra });
    const q = new URLSearchParams({ client_id: CLIENT, redirect_uri: HOME, response_type: "token", scope: SCOPE, state: nonce });
    if (email) q.set("login_hint", email);
    if (kind === "silent") q.set("prompt", "none");
    else if (kind === "pick") { q.set("prompt", "consent"); q.set("trigger_onepick", "true"); q.set("file_ids", extra.file); }
    else if (!email) q.set("prompt", "select_account");
    const url = "https://accounts.google.com/o/oauth2/v2/auth?" + q;
    kind === "silent" ? location.replace(url) : location.assign(url);
  }

  // Reads Google's answer from the address bar, then clears it.
  function readAnswer() {
    const q = new URLSearchParams(location.search);
    new URLSearchParams(location.hash.slice(1)).forEach((v, k) => q.set(k, v));
    const auth = get("auth");
    if (!q.has("state")) {
      const invite = q.get("plan");
      if (invite) {
        history.replaceState(null, "", HOME);
        if (/^[\w-]{10,200}$/.test(invite) && !(get("account") && get("file")?.id === invite)) put("invite", invite);
      }
      return;
    }
    const ours = auth && q.get("state") === auth.nonce;
    history.replaceState(null, "", HOME + (ours && auth.hash ? auth.hash : ""));
    if (!ours) return;
    put("auth", null);
    restored = auth.ui;
    if (q.has("error")) {
      if (auth.kind === "silent") put("expired", true);
      else notice = q.get("error") === "access_denied" ? "Sign-in was cancelled." : `Google couldn't sign you in (${q.get("error")}).`;
      return;
    }
    if (auth.kind === "pick") {
      const picked = (q.get("picked_file_ids") || "").split(",").filter(Boolean);
      if (!picked.length) { notice = "No plan was selected. Try again and choose “Waypoint plan.json”."; return; }
      if (auth.replace) { put("plan", null); put("base", null); }
      put("file", { id: picked.includes(auth.file) ? auth.file : picked[0], shared: true });
      put("invite", null);
      put("account", null); // may be a different Google account than before
      put("token", null);
    }
    // Google documents the shared-plan answer as putting the token in either field
    const value = q.get("access_token") || (/^ya29\./.test(q.get("code") || "") ? q.get("code") : "");
    if (value && !(q.get("scope") || SCOPE).split(" ").includes(SCOPE)) {
      notice = "Drive access wasn't allowed. Sign in again and allow it.";
      return;
    }
    put("expired", null);
    put("signedIn", true);
    if (value) put("token", { value, until: Date.now() + (+q.get("expires_in") || 3600) * 1000 - 120000, got: Date.now() });
  }

  /* ---------- Drive ---------- */
  async function call(url, options = {}) {
    const token = get("token");
    if (!token || Date.now() > token.until) throw new NeedsSignIn();
    const res = await fetch(url, { cache: "no-store", ...options, headers: { ...options.headers, authorization: "Bearer " + token.value }, signal: AbortSignal.timeout(20000) });
    if (res.ok) return res.status === 204 ? null : res.json();
    if (res.status === 401) {
      put("token", null);
      if (Date.now() - token.got < 300000) put("expired", true); // a brand new token was refused, so don't loop
      throw new NeedsSignIn();
    }
    const body = await res.json().catch(() => ({}));
    throw Object.assign(new Error(body.error?.message || `Google Drive error ${res.status}.`), { status: res.status });
  }
  const META = "id,trashed,ownedByMe,capabilities(canEdit)";

  // Finds the plan file: the one used last time, else one shared with this account, else this account's own.
  async function findFile() {
    const known = get("file");
    if (known) {
      let f = null;
      try { f = await call(`${API}/files/${known.id}?fields=${META}&supportsAllDrives=true`); } catch (e) { if (e.status !== 404) throw e; }
      if (f && !f.trashed) { put("file", { id: f.id, shared: !f.ownedByMe }); return f; }
      if (known.shared) { put("invite", known.id); throw new NeedsPick("This Google account can't open the shared plan."); }
      put("file", null);
    }
    const q = new URLSearchParams({ q: `name='${FILE_NAME}' and trashed=false`, orderBy: "createdTime", fields: `files(${META})` });
    const { files } = await call(`${API}/files?${q}`);
    const f = files.find(x => !x.ownedByMe) || files[0] || null;
    if (f) put("file", { id: f.id, shared: !f.ownedByMe });
    return f;
  }
  async function writeFile(f, plan) {
    const json = JSON.stringify(plan);
    if (f) {
      if (f.capabilities?.canEdit === false) throw new Error("You can view this plan but not change it. Ask its owner for edit access.");
      return call(`${UPLOAD}/${f.id}?uploadType=media&fields=id&supportsAllDrives=true`, { method: "PATCH", headers: { "content-type": "application/json" }, body: json });
    }
    const b = "waypoint" + crypto.getRandomValues(new Uint32Array(3)).join("");
    const body = `--${b}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name: FILE_NAME, mimeType: "application/json" })}\r\n--${b}\r\ncontent-type: application/json\r\n\r\n${json}\r\n--${b}--`;
    const made = await call(`${UPLOAD}?uploadType=multipart&fields=id`, { method: "POST", headers: { "content-type": `multipart/related; boundary=${b}` }, body });
    put("file", { id: made.id, shared: false });
  }

  async function syncDrive() {
    let email = get("account");
    if (!email) { email = (await call(`${API}/about?fields=user(emailAddress)`)).user.emailAddress; put("account", email); }
    const f = await findFile();
    // A plan left here by another account or file is replaced if it is already safe in its own Drive file.
    const base = get("base");
    if (base && (base.email !== email || (f && f.id !== base.file))) {
      if (!unsynced()) { put("plan", null); onPlan({ updatedAt: 0, cur: null, goals: [] }); }
      put("base", null);
    }
    const action = await syncOnce({
      readLocal: loadPlan,
      writeLocal: p => { put("plan", p); onPlan(p); },
      readRemote: () => f ? call(`${API}/files/${f.id}?alt=media&supportsAllDrives=true`) : null,
      writeRemote: p => writeFile(f, p),
      getBase: () => get("base")?.plan || null,
      setBase: plan => { if (get("signedIn")) put("base", { plan, file: get("file")?.id, email }); },
    });
    return { state: "synced", email, at: Date.now(), action, shared: !!get("file")?.shared };
  }

  let running = null, again = false, timer = null, lastTouch = 0;
  for (const t of ["pointerdown", "keydown"]) addEventListener(t, () => { lastTouch = Date.now(); }, true);

  // Google's sign-in lasts an hour. Renew it by a quick round trip, only when nobody is mid-edit.
  async function renew() {
    const auth = get("auth");
    if (auth?.kind === "silent") {
      if (Date.now() - auth.at < 15000) return; // another tab is doing it
      put("auth", null); put("expired", true);  // went to Google and never came back
    }
    if (get("expired")) return setStatus({ state: "expired" });
    const ready = () => document.visibilityState === "visible" && !busy() && Date.now() - lastTouch > 20000;
    setStatus({ ...status, state: "waiting" });
    if (!ready()) return;
    try { await fetch(`${API}/about?fields=kind`, { cache: "no-store", signal: AbortSignal.timeout(8000) }); } // any answer means we are online
    catch { return setStatus({ ...status, state: "offline" }); }
    if (ready() && get("signedIn")) goToGoogle("silent");
  }

  async function sync() {
    if (!get("signedIn")) return;
    if (get("invite")) return setStatus({ ...status, state: "pick" }); // waiting for the person to open the shared plan
    if (running) { again = true; return running; }
    const token = get("token");
    if (!token || Date.now() > token.until) return renew();
    running = (async () => {
      setStatus({ ...status, state: "syncing" });
      let next;
      try {
        // one tab at a time
        next = await (navigator.locks ? navigator.locks.request("waypoint-sync", syncDrive) : syncDrive());
      } catch (e) {
        if (e instanceof NeedsSignIn) next = "renew";
        else if (e instanceof NeedsPick) next = { state: "pick", email: get("account"), message: e.message };
        else if (e.name === "TimeoutError" || e instanceof TypeError) next = { ...status, state: "offline" };
        else next = { ...status, state: "error", message: e.message };
      }
      if (!get("signedIn")) next = { state: "signedOut" }; // signed out meanwhile
      next === "renew" ? await renew() : setStatus(next);
    })();
    try { await running; } finally { running = null; if (again) { again = false; sync(); } }
  }
  const syncSoon = () => { clearTimeout(timer); timer = setTimeout(sync, 1500); };

  /* ---------- what the interface uses ---------- */
  const ready = () => /^[\w-]+\.apps\.googleusercontent\.com$/.test(CLIENT) && !CLIENT.startsWith("PASTE-");
  const notReady = { error: "Add your Google client ID to config.js first." };
  readAnswer();
  if (get("signedIn")) status = { state: "syncing" };
  if (get("invite")) status = { state: "pick" };

  window.cloud = {
    loadPlan, merge, unsynced,
    savePlan(plan) {
      if (!valid(plan)) throw new Error("Refusing to save an unreadable plan.");
      put("plan", plan); syncSoon();
    },
    status: () => status,
    restored: () => restored,
    notice: () => notice,
    lostAccess: () => !!get("invite") && get("file")?.id === get("invite"),
    syncNow: sync,
    signIn() { if (!ready()) return notReady; goToGoogle("signin"); return {}; },
    openShared(replace) { if (!ready()) return notReady; goToGoogle("pick", { file: get("invite"), replace }); return {}; },
    dismissInvite() { put("invite", null); setStatus({ state: get("signedIn") ? "syncing" : "signedOut" }); sync(); },
    // The plan and base stay, so signing back in carries on where it left off.
    signOut() { for (const k of ["signedIn", "account", "token", "file", "expired", "auth", "invite"]) put(k, null); setStatus({ state: "signedOut" }); },
    async people() {
      const f = get("file"); if (!f) return [];
      const r = await call(`${API}/files/${f.id}/permissions?fields=permissions(emailAddress,role)`);
      return r.permissions.filter(p => p.role !== "owner" && p.emailAddress).map(p => p.emailAddress);
    },
    async share(email) {
      const f = get("file"); if (!f) throw new Error("Create a goal and let it sync first.");
      const q = new URLSearchParams({ sendNotificationEmail: "true", fields: "id", emailMessage: `Open the plan in Waypoint: ${HOME}#plan=${f.id}` });
      await call(`${API}/files/${f.id}/permissions?${q}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ type: "user", role: "writer", emailAddress: email }) });
    },
    inviteLink: () => get("file") ? `${HOME}#plan=${get("file").id}` : "",
    start(ui) {
      ({ onStatus, onPlan, busy, getUi } = ui);
      onStatus(status);
      sync();
      setInterval(() => { if (document.visibilityState === "visible") sync(); }, 60000);
      setInterval(() => { if (status.state === "waiting") renew(); }, 5000);
      document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") sync(); });
      addEventListener("online", sync);
      addEventListener("storage", e => { // another tab of the app changed something
        if (e.key === "waypoint.plan") { const p = loadPlan(); if (p) onPlan(p); }
        if (e.key === "waypoint.signedIn") { if (get("signedIn")) sync(); else setStatus({ state: "signedOut" }); }
      });
    },
  };
  if ("serviceWorker" in navigator && window.isSecureContext) navigator.serviceWorker.register("sw.js").catch(() => {});
})();
