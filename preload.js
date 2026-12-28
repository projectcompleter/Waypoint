const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("desktop", {
  loadPlan: () => ipcRenderer.sendSync("load-plan"),
  savePlan: plan => ipcRenderer.invoke("save-plan", plan),
  status: () => ipcRenderer.invoke("sync-status"),
  syncNow: () => ipcRenderer.invoke("sync-now"),
  signIn: () => ipcRenderer.invoke("sign-in"),
  signOut: forget => ipcRenderer.invoke("sign-out", forget),
  onStatus: fn => ipcRenderer.on("sync-status", (_e, s) => fn(s)),
  onPlan: fn => ipcRenderer.on("plan-changed", (_e, p) => fn(p)),
});
