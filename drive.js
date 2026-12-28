// Google sign-in (desktop loopback flow with PKCE) and the one Drive file the app uses.
const http = require("http");
const crypto = require("crypto");

const SCOPE = "https://www.googleapis.com/auth/drive.file";
const FILE_NAME = "Waypoint plan.json";
const API = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";

class NeedsSignIn extends Error {}

function parseClient(text) {
  let c;
  try { c = JSON.parse(text).installed; } catch { c = null; }
  if (!c || !c.client_id || !c.client_secret) throw new Error('That is not a "Desktop app" client file from Google Cloud.');
  return { id: c.client_id, secret: c.client_secret };
}

async function tokenRequest(params) {
  const res = await fetch("https://oauth2.googleapis.com/token", { method: "POST", body: new URLSearchParams(params), signal: AbortSignal.timeout(20000) });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (body.error === "invalid_grant") throw new NeedsSignIn("Your Google sign-in expired.");
    throw new Error(body.error_description || body.error || `Google sign-in failed (${res.status}).`);
  }
  return body;
}

let cancelPending = null;
// Opens the browser and resolves with a refresh token.
function signIn(client, openBrowser) {
  cancelPending?.();
  const verifier = crypto.randomBytes(48).toString("base64url");
  const state = crypto.randomBytes(16).toString("hex");
  return new Promise((resolve, reject) => {
    let redirect, timer;
    const done = (err, value) => { clearTimeout(timer); server.close(); cancelPending = null; err ? reject(err) : resolve(value); };
    const server = http.createServer(async (req, res) => {
      const q = new URL(req.url, redirect).searchParams;
      if (q.get("state") !== state) { res.writeHead(404).end(); return; }
      const reply = msg => res.writeHead(200, { "content-type": "text/plain; charset=utf-8", connection: "close" }).end(msg);
      try {
        if (!q.get("code")) throw new Error("Sign-in was cancelled.");
        const t = await tokenRequest({ client_id: client.id, client_secret: client.secret, code: q.get("code"), code_verifier: verifier, grant_type: "authorization_code", redirect_uri: redirect });
        if (!String(t.scope).split(" ").includes(SCOPE)) throw new Error("Drive access wasn't allowed. Sign in again and tick the Drive box.");
        reply("Signed in. You can close this tab and go back to Waypoint.");
        done(null, t.refresh_token);
      } catch (e) { reply(e.message); done(e); }
    });
    server.on("error", done);
    server.listen(0, "127.0.0.1", () => {
      redirect = `http://127.0.0.1:${server.address().port}`;
      timer = setTimeout(() => done(new Error("Sign-in timed out.")), 5 * 60 * 1000);
      cancelPending = () => done(new Error("Sign-in restarted."));
      openBrowser("https://accounts.google.com/o/oauth2/v2/auth?" + new URLSearchParams({
        client_id: client.id, redirect_uri: redirect, response_type: "code", scope: SCOPE, state,
        code_challenge: crypto.createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256",
        access_type: "offline", prompt: "consent",
      }));
    });
  });
}

function driveFor(client, refreshToken) {
  let access = null, expires = 0, fileId = null;
  async function call(url, options = {}) {
    if (Date.now() > expires) {
      const t = await tokenRequest({ client_id: client.id, client_secret: client.secret, refresh_token: refreshToken, grant_type: "refresh_token" });
      access = t.access_token; expires = Date.now() + (t.expires_in - 60) * 1000;
    }
    const res = await fetch(url, { ...options, headers: { ...options.headers, authorization: `Bearer ${access}` }, signal: AbortSignal.timeout(20000) });
    if (res.status === 401) { expires = 0; throw new Error("Google rejected the request. It will retry."); }
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      if (res.status === 404) fileId = null;
      throw new Error(body.error?.message || `Google Drive error ${res.status}.`);
    }
    return res.json();
  }
  async function find() {
    const q = new URLSearchParams({ q: `name='${FILE_NAME}' and trashed=false`, orderBy: "createdTime", fields: "files(id)" });
    fileId = (await call(`${API}/files?${q}`)).files[0]?.id || null;
  }
  return {
    async email() { return (await call(`${API}/about?fields=user(emailAddress)`)).user.emailAddress; },
    async read() { await find(); return fileId ? call(`${API}/files/${fileId}?alt=media`) : null; },
    async write(plan) {
      const json = JSON.stringify(plan);
      if (fileId) return call(`${UPLOAD}/${fileId}?uploadType=media`, { method: "PATCH", headers: { "content-type": "application/json" }, body: json });
      const b = "waypoint" + crypto.randomBytes(8).toString("hex");
      const body = `--${b}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name: FILE_NAME, mimeType: "application/json" })}\r\n--${b}\r\ncontent-type: application/json\r\n\r\n${json}\r\n--${b}--`;
      fileId = (await call(`${UPLOAD}?uploadType=multipart`, { method: "POST", headers: { "content-type": `multipart/related; boundary=${b}` }, body })).id;
    },
  };
}
module.exports = { parseClient, signIn, driveFor, NeedsSignIn, SCOPE, FILE_NAME };
