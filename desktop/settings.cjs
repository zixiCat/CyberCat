const registerSettings = ({ app, ipcMain, getWindow }) => {
  ipcMain.handle('settings:restart', (event) => {
    const window = getWindow();
    if (!window || window.isDestroyed() || event.sender !== window.webContents ||
      event.senderFrame !== window.webContents.mainFrame) throw new Error('Unknown settings sender.');
    // Reply before orderly shutdown closes the renderer and local service.
    setImmediate(() => { app.relaunch(); app.quit(); });
    return true;
  });
  app.once('will-quit', () => ipcMain.removeHandler('settings:restart'));
};

module.exports = { registerSettings };
