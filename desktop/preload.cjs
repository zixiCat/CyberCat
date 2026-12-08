const { contextBridge, ipcRenderer } = require('electron');

const listeners = new Set();
let pending = false;
ipcRenderer.on('quick-access:open', () => {
  if (!listeners.size) pending = true;
  for (const listener of listeners) listener();
});

contextBridge.exposeInMainWorld('cybercat', {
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
});
