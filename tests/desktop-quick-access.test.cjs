const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const vm = require('node:vm');
const { DEFAULT_SHORTCUT, readPaletteShortcut, registerQuickAccess } = require('../desktop/quick-access.cjs');

const fixture = (registered = true) => {
  const app = new EventEmitter();
  const contents = new EventEmitter();
  const calls = [];
  let loading = false;
  let destroyed = false;
  let callback;
  let handler;
  contents.send = channel => calls.push(channel);
  contents.isLoadingMainFrame = () => loading;
  const window = {
    webContents: contents, isMinimized: () => true, isDestroyed: () => destroyed,
    restore: () => calls.push('restore'), show: () => calls.push('show'), focus: () => calls.push('focus'),
  };
  const api = registerQuickAccess({
    app, getWindow: () => window,
    globalShortcut: {
      register: (shortcut, fn) => { assert.equal(shortcut, DEFAULT_SHORTCUT); callback = fn; return registered; },
      unregister: shortcut => calls.push(`unregister:${shortcut}`),
    },
    ipcMain: { handle: (channel, fn) => { handler = fn; }, removeHandler: channel => calls.push(`remove:${channel}`) },
  });
  return { app, contents, calls, api, fire: () => callback(), config: sender => handler({ sender }), setLoading: value => { loading = value; }, destroy: () => { destroyed = true; } };
};

test('the desktop shortcut restores and focuses CyberFish before opening its palette', () => {
  const f = fixture(); f.fire();
  assert.deepEqual(f.calls, ['restore', 'show', 'focus', 'quick-access:open']);
  assert.equal(f.config(f.contents).available, true);
  assert.throws(() => f.config({}), /Unknown quick-access sender/);
});

test('a shortcut during page load waits for the renderer and ignores destroyed windows', () => {
  const f = fixture(); f.setLoading(true); f.fire();
  assert.ok(!f.calls.includes('quick-access:open'));
  f.contents.emit('did-finish-load');
  assert.equal(f.calls.at(-1), 'quick-access:open');
  const before = f.calls.length; f.destroy(); f.fire();
  assert.equal(f.calls.length, before);
});

test('only this app’s shortcut and IPC handler are removed on quit', () => {
  const f = fixture(); f.app.emit('will-quit');
  assert.deepEqual(f.calls, [`unregister:${DEFAULT_SHORTCUT}`, 'remove:quick-access:shortcut']);
});

test('an occupied shortcut reports unavailable without blocking the desktop app', () => {
  const warnings = [];
  const warn = console.warn;
  console.warn = (...args) => warnings.push(args);
  try {
    const f = fixture(false);
    assert.equal(f.config(f.contents).available, false);
    assert.equal(warnings.length, 1);
    f.app.emit('will-quit');
    assert.deepEqual(f.calls, ['remove:quick-access:shortcut']);
  } finally { console.warn = warn; }
});

test('the isolated preload buffers early requests and exposes no IPC event or arbitrary channel', () => {
  const bridges = {};
  const ipc = new EventEmitter(); ipc.invoke = async channel => channel;
  vm.runInNewContext(readFileSync(require.resolve('../desktop/preload.cjs'), 'utf8'), {
    require: () => ({ contextBridge: { exposeInMainWorld: (name, api) => { bridges[name] = api; } }, ipcRenderer: ipc }),
  });
  assert.deepEqual(Object.keys(bridges).sort(), ['cybercat', 'cyberfishDesktop']);
  const bridge = bridges.cyberfishDesktop;
  assert.equal(bridges.cybercat, bridge);
  ipc.emit('quick-access:open', { secret: 'not exposed' });
  const args = []; const unsubscribe = bridge.quickAccess.onOpen((...value) => args.push(value));
  assert.deepEqual(args, [[]]);
  ipc.emit('quick-access:open', { secret: 'not exposed' });
  assert.deepEqual(args, [[], []]);
  unsubscribe();
  ipc.emit('quick-access:open');
  assert.equal(args.length, 2);
  assert.deepEqual(Object.keys(bridge.quickAccess).sort(), ['getShortcut', 'onOpen']);
});

test('the CyberFish shortcut setting takes priority while existing CyberCat settings still work', () => {
  assert.equal(readPaletteShortcut({}), undefined);
  assert.equal(readPaletteShortcut({ CYBERCAT_PALETTE_SHORTCUT: ' Alt+Space ' }), 'Alt+Space');
  assert.equal(readPaletteShortcut({ CYBERFISH_PALETTE_SHORTCUT: ' Ctrl+Space ', CYBERCAT_PALETTE_SHORTCUT: 'Alt+Space' }), 'Ctrl+Space');
  assert.equal(readPaletteShortcut({ CYBERFISH_PALETTE_SHORTCUT: ' ', CYBERCAT_PALETTE_SHORTCUT: 'Alt+Space' }), 'Alt+Space');
});
