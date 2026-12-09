const DEFAULT_SHORTCUT = 'CommandOrControl+Shift+Space';

const readPaletteShortcut = (env = process.env) =>
  env.CYBERFISH_PALETTE_SHORTCUT?.trim() || env.CYBERCAT_PALETTE_SHORTCUT?.trim() || undefined;

const registerQuickAccess = ({ app, globalShortcut, ipcMain, getWindow, shortcut = DEFAULT_SHORTCUT }) => {
  const open = () => {
    const window = getWindow();
    if (!window || window.isDestroyed()) return;
    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
    const send = () => {
      if (!window.isDestroyed()) window.webContents.send('quick-access:open');
    };
    if (window.webContents.isLoadingMainFrame()) window.webContents.once('did-finish-load', send);
    else send();
  };

  let available = false;
  try {
    available = globalShortcut.register(shortcut, open);
  } catch (error) {
    console.warn('CyberFish quick-access shortcut is invalid:', error.message);
  }
  if (!available) console.warn(`CyberFish could not register ${shortcut}. Use Ctrl+K inside the app.`);

  const displayShortcut = shortcut.replace(/CommandOrControl/gi, process.platform === 'darwin' ? 'Cmd' : 'Ctrl').replace(/Control/gi, 'Ctrl');
  ipcMain.handle('quick-access:shortcut', (event) => {
    if (event.sender !== getWindow()?.webContents) throw new Error('Unknown quick-access sender.');
    return { shortcut: displayShortcut, available };
  });
  app.once('will-quit', () => {
    if (available) globalShortcut.unregister(shortcut);
    ipcMain.removeHandler('quick-access:shortcut');
  });
  return { open };
};

module.exports = { DEFAULT_SHORTCUT, readPaletteShortcut, registerQuickAccess };
