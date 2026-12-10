const registerSettings = ({ app, ipcMain, getWindow }) => {
  let restartScheduled = false;
  ipcMain.handle('settings:restart', (event) => {
    const window = getWindow();
    if (!window || window.isDestroyed() || event.sender !== window.webContents ||
      event.senderFrame !== window.webContents.mainFrame) throw new Error('Unknown settings sender.');
    if (restartScheduled) return true;
    restartScheduled = true;
    // Reply before orderly shutdown closes the renderer and local service.
    setImmediate(() => { app.relaunch(); app.quit(); });
    return true;
  });
  app.once('will-quit', () => ipcMain.removeHandler('settings:restart'));
};

module.exports = { registerSettings };
