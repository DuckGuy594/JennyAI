const { contextBridge, ipcRenderer } = require("electron");

const updater = Object.freeze({
  getStatus: () => ipcRenderer.invoke("orbe:updater-status"),
  check: () => ipcRenderer.invoke("orbe:updater-check"),
  download: () => ipcRenderer.invoke("orbe:updater-download"),
  install: () => ipcRenderer.invoke("orbe:updater-install"),
  setEnabled: (enabled) => ipcRenderer.invoke("orbe:updater-set-enabled", enabled === true),
  onStatus: (callback) => {
    if (typeof callback !== "function") return () => {};
    const listener = (_event, status) => callback(status);
    ipcRenderer.on("orbe:update-status", listener);
    return () => ipcRenderer.removeListener("orbe:update-status", listener);
  }
});

contextBridge.exposeInMainWorld("orbe", Object.freeze({
  isElectron: true,
  platform: process.platform,
  electronVersion: process.versions.electron,
  chromeVersion: process.versions.chrome,
  openDataDir: () => ipcRenderer.invoke("orbe:open-data-dir"),
  openBackupFolder: () => ipcRenderer.invoke("orbe:open-backup-folder"),
  setTheme: (theme) => ipcRenderer.send("orbe:set-theme", theme),
  updater
}));
