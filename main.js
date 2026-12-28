const { app, BrowserWindow, ipcMain, shell, dialog, safeStorage, Menu } = require("electron");
const fs = require("fs");
const path = require("path");
const { syncOnce, valid } = require("./sync");
const { parseClient, signIn, driveFor, NeedsSignIn } = require("./drive");

let win, drive = null, status = { state: "signedOut" }, running = null, again = false, timer = null, generation = 0;
const file = name => path.join(app.getPath("userData"), name);
const readJson = name => { try { return JSON.parse(fs.readFileSync(file(name), "utf8")); } catch { return null; } };
function writeFile(name, data) { // write then rename, so a crash can't leave half a file
  fs.writeFileSync(file(name) + ".tmp", data, { mode: 0o600 });
  fs.renameSync(file(name) + ".tmp", file(name));
}
const writeJson = (name, value) => writeFile(name, JSON.stringify(value));

// The Google client and refresh token are encrypted with a key held in the macOS Keychain.
const readSecret = () => { try { return JSON.parse(safeStorage.decryptString(fs.readFileSync(file("google.bin")))); } catch { return {}; } };
const writeSecret = value => writeFile("google.bin", safeStorage.encryptString(JSON.stringify(value)));

function readPlan() {
  const plan = readJson("plan.json");
  if (plan && valid(plan)) return plan;
  if (fs.existsSync(file("plan.json"))) fs.renameSync(file("plan.json"), file(`plan-unreadable-${Date.now()}.json`));
  return null;
}
function setStatus(next) { status = next; win?.webContents.send("sync-status", status); }

async function sync() {
  if (!drive) return;
  if (running) { again = true; return running; }
  const mine = drive, gen = generation;
  const stale = () => gen !== generation; // signed out or switched account meanwhile
  running = (async () => {
    setStatus({ ...status, state: "syncing" });
    try {
      let conflict = false;
      const email = status.email || await mine.email();
      const action = await syncOnce({
        readLocal: readPlan,
        writeLocal: p => { if (stale()) return; writeJson("plan.json", p); win?.webContents.send("plan-changed", p); },
        readRemote: () => mine.read(),
        writeRemote: p => mine.write(p),
        keepCopy: p => { conflict = true; writeJson(`conflict-${Date.now()}.json`, p); },
        getBase: () => readJson("sync.json")?.base || 0,
        setBase: base => { if (!stale()) writeJson("sync.json", { base }); },
      });
      if (!stale()) setStatus({ state: "synced", email, at: Date.now(), conflict, action });
    } catch (e) {
      if (stale()) return;
      if (e instanceof NeedsSignIn) { drive = null; setStatus({ state: "expired" }); }
      else if (e.name === "TimeoutError" || e.message === "fetch failed") setStatus({ ...status, state: "offline" });
      else setStatus({ ...status, state: "error", message: e.message });
    }
  })();
  try { await running; } finally { running = null; if (again) { again = false; sync(); } }
}
const syncSoon = () => { clearTimeout(timer); timer = setTimeout(sync, 1500); };

function connect() {
  const s = readSecret();
  if (s.client && s.refreshToken) { drive = driveFor(s.client, s.refreshToken); status = { state: "syncing" }; }
}

ipcMain.on("load-plan", e => { e.returnValue = readPlan(); });
ipcMain.handle("save-plan", (_e, plan) => {
  if (!valid(plan)) throw new Error("Refusing to save an unreadable plan.");
  writeJson("plan.json", plan);
  syncSoon();
});
ipcMain.handle("sync-status", () => status);
ipcMain.handle("sync-now", () => sync());
ipcMain.handle("sign-in", async () => {
  let { client } = readSecret();
  if (!client) {
    const pick = await dialog.showOpenDialog(win, { message: "Choose the client JSON file you downloaded from Google Cloud", filters: [{ name: "JSON", extensions: ["json"] }], properties: ["openFile"] });
    if (pick.canceled) return {};
    try { client = parseClient(fs.readFileSync(pick.filePaths[0], "utf8")); } catch (e) { return { error: e.message }; }
  }
  if (!safeStorage.isEncryptionAvailable()) return { error: "The macOS Keychain isn't available." };
  try {
    const refreshToken = await signIn(client, url => shell.openExternal(url));
    writeSecret({ client, refreshToken });
  } catch (e) { return { error: e.message }; }
  generation++;
  connect();
  win.show();
  sync();
  return {};
});
ipcMain.handle("sign-out", (_e, forgetClient) => {
  const { client } = readSecret();
  generation++;
  drive = null;
  writeSecret(forgetClient ? {} : { client });
  fs.rmSync(file("sync.json"), { force: true });
  setStatus({ state: "signedOut" });
});

function createWindow() {
  win = new BrowserWindow({
    width: 1200, height: 900, minWidth: 420, minHeight: 600, title: "Waypoint",
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, sandbox: true },
  });
  win.loadFile(path.join(__dirname, "app", "index.html"));
  win.webContents.setWindowOpenHandler(({ url }) => { if (url.startsWith("https://")) shell.openExternal(url); return { action: "deny" }; });
  win.webContents.on("will-navigate", e => e.preventDefault());
  win.on("focus", sync);
  win.on("closed", () => { win = null; });
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => { win?.show(); win?.focus(); });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: "appMenu" }, { role: "fileMenu" }, { role: "editMenu" }, { role: "viewMenu" }, { role: "windowMenu" }]));
    connect();
    createWindow();
    sync();
    setInterval(sync, 60 * 1000);
    app.on("activate", () => { if (!win) createWindow(); });
  });
  app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
}
