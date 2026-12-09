const { contextBridge, ipcRenderer } = require('electron');

const listeners = new Set();
let pending = false;
ipcRenderer.on('quick-access:open', () => {
  if (!listeners.size) pending = true;
  for (const listener of listeners) listener();
});

const desktopBridge = {
  settings: {
    restart: () => ipcRenderer.invoke('settings:restart'),
  },
  quickAccess: {
    getShortcut: () => ipcRenderer.invoke('quick-access:shortcut'),
    onOpen: (callback) => {
      listeners.add(callback);
      if (pending) {
        pending = false;
        callback();
      }
      return () => listeners.delete(callback);
    },
  },
};

contextBridge.exposeInMainWorld('cyberfishDesktop', desktopBridge);
// Keep older renderer builds usable during an upgrade.
contextBridge.exposeInMainWorld('cybercat', desktopBridge);
