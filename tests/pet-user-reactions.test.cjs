const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const vm = require('node:vm');
const { transformSync } = require('esbuild');

const sourcePath = require.resolve('../apps/web/src/app/features/pet/use-pet-user-reactions.ts');
const compiled = transformSync(readFileSync(sourcePath, 'utf8'), {
  loader: 'ts', format: 'cjs', target: 'node22',
}).code;

function fixture({ disabled = false, quickOpen = false } = {}) {
  let now = 0, nextTimer = 0, refIndex = 0;
  let effectDependencies, cleanup;
  const timers = new Map();
  const subscribers = new Set();
  const settingsSubscribers = new Set();
  const refs = [];
  const notices = [];
  let quickState = { isOpen: quickOpen };
  class Target {
    listeners = new Map();
    addEventListener(name, listener) {
      if (!this.listeners.has(name)) this.listeners.set(name, new Set());
      this.listeners.get(name).add(listener);
    }
    removeEventListener(name, listener) { this.listeners.get(name)?.delete(listener); }
    emit(name, event = {}) { for (const listener of this.listeners.get(name) ?? []) listener(event); }
    listenerCount() { return [...this.listeners.values()].reduce((sum, listeners) => sum + listeners.size, 0); }
  }
  class Element {
    constructor({ workspace = false, href = null } = {}) { this.workspace = workspace; this.href = href; }
    matches() { return this.workspace; }
    closest() { return this.href ? this : null; }
    getAttribute() { return this.href; }
  }
  class Input extends Element {}
  class TextArea extends Element {}
  const document = Object.assign(new Target(), { hidden: false });
  const window = Object.assign(new Target(), { location: { hash: '#translation' } });
  const module = { exports: {} };
  vm.runInNewContext(compiled, {
    module, exports: module.exports, document, window, Element,
    HTMLInputElement: Input, HTMLTextAreaElement: TextArea, Date: { now: () => now },
    setTimeout: (callback, delay) => { timers.set(++nextTimer, { callback, at: now + delay }); return nextTimer; },
    clearTimeout: timer => timers.delete(timer),
    require: name => {
      if (name === 'react') return {
        useRef: initial => refs[refIndex++] ??= { current: initial },
        useEffect: (effect, dependencies) => {
          if (!effectDependencies || dependencies.some((value, index) => value !== effectDependencies[index])) {
            cleanup?.();
            effectDependencies = dependencies;
            cleanup = effect();
          }
        },
      };
      if (name.endsWith('/quick-access-store')) return {
        useQuickAccessStore: { subscribe: callback => { subscribers.add(callback); return () => subscribers.delete(callback); } },
      };
      if (name.endsWith('/settings-store')) return {
        useSettingsStore: { subscribe: callback => { settingsSubscribers.add(callback); return () => settingsSubscribers.delete(callback); } },
      };
      throw new Error('Unexpected import: ' + name);
    },
  }, { filename: sourcePath });
  const render = (isDisabled = disabled, onNotice = kind => notices.push(kind)) => {
    refIndex = 0;
    module.exports.usePetUserReactions(onNotice, isDisabled);
  };
  render();
  return {
    notices, timers, subscribers, settingsSubscribers, document, window, render,
    settings: (isOpen, wasOpen = false) => {
      for (const callback of settingsSubscribers) callback({ isOpen }, { isOpen: wasOpen });
    },
    cleanup: () => cleanup?.(),
    input: (options = {}) => document.emit('input', {
      target: new TextArea({ workspace: true }), isComposing: false, ...options,
    }),
    otherInput: () => new Input(),
    navigationClick: href => document.emit('click', { button: 0, target: new Element({ href }) }),
    hash: hash => { window.location.hash = hash; window.emit('hashchange'); },
    quick: isOpen => {
      const previous = quickState;
      quickState = { isOpen };
      for (const callback of subscribers) callback(quickState, previous);
    },
    advance: delay => {
      const end = now + delay;
      while (true) {
        const next = [...timers.entries()].sort((a, b) => a[1].at - b[1].at)[0];
        if (!next || next[1].at > end) break;
        now = next[1].at;
        timers.delete(next[0]);
        next[1].callback();
      }
      now = end;
    },
  };
}

test('typing settles for 250 ms and shares a ten-second cooldown across ordinary actions', () => {
  const f = fixture();
  f.input();
  f.advance(200);
  f.input();
  f.advance(249);
  assert.deepEqual(f.notices, []);
  f.advance(1);
  assert.deepEqual(f.notices, ['typing']);
  f.input();
  f.advance(250);
  f.hash('#translation');
  f.quick(true);
  assert.deepEqual(f.notices, ['typing']);
  f.advance(9_750);
  f.input();
  f.advance(250);
  assert.deepEqual(f.notices, ['typing', 'typing']);
});

test('mounts stay quiet and only real Quick search openings or workspace navigation notify', () => {
  const f = fixture({ quickOpen: true });
  assert.deepEqual(f.notices, []);
  f.quick(true);
  f.hash('#unrelated');
  f.navigationClick('#unrelated');
  assert.deepEqual(f.notices, []);
  f.quick(false);
  f.quick(true);
  assert.deepEqual(f.notices, ['search']);
  f.advance(10_000);
  f.navigationClick('#selection-assistant');
  assert.deepEqual(f.notices, ['search', 'navigate'], 'Ant Design replaceState navigation is observed through its link click');
  f.advance(10_000);
  f.hash('#translation');
  assert.deepEqual(f.notices, ['search', 'navigate', 'navigate']);
});

test('composition and unrelated inputs cannot schedule typing reactions', () => {
  const f = fixture();
  f.input({ target: f.otherInput() });
  f.advance(300);
  f.input({ isComposing: true });
  f.advance(300);
  assert.deepEqual(f.notices, []);
  f.input();
  f.document.emit('compositionstart');
  f.advance(300);
  assert.deepEqual(f.notices, []);
  f.input();
  f.advance(250);
  assert.deepEqual(f.notices, ['typing']);
});

test('disabled, hidden, and unmounted companions suppress pending reactions and release observers', () => {
  const f = fixture({ disabled: true });
  assert.equal(f.document.listenerCount() + f.window.listenerCount() + f.subscribers.size, 0);
  f.render(false);
  f.input();
  f.render(true);
  f.advance(300);
  assert.deepEqual(f.notices, []);
  assert.equal(f.timers.size, 0);
  assert.equal(f.document.listenerCount() + f.window.listenerCount() + f.subscribers.size, 0);
  f.render(false);
  f.input();
  f.document.hidden = true;
  f.advance(300);
  f.quick(true);
  f.hash('#translation');
  assert.deepEqual(f.notices, []);
  f.document.hidden = false;
  f.input();
  f.cleanup();
  f.advance(300);
  assert.deepEqual(f.notices, []);
  assert.equal(f.document.listenerCount() + f.window.listenerCount() + f.subscribers.size, 0);
});

test('rerenders use the latest callback without duplicating subscriptions or replaying state', () => {
  const f = fixture();
  const latest = [];
  f.render(false, kind => latest.push(kind));
  assert.equal(f.subscribers.size, 1);
  f.quick(true);
  assert.deepEqual(f.notices, []);
  assert.deepEqual(latest, ['search']);
});

test('Settings openings react once and share the ordinary-action cooldown', () => {
  const f = fixture();
  f.settings(true);
  f.settings(true, true);
  f.settings(false, true);
  f.quick(true);
  assert.deepEqual(f.notices, ['settings']);
  f.advance(10_000);
  f.settings(true);
  assert.deepEqual(f.notices, ['settings', 'settings']);
  f.render(true);
  assert.equal(f.settingsSubscribers.size, 0);
  f.settings(true);
  assert.equal(f.notices.length, 2);
});
