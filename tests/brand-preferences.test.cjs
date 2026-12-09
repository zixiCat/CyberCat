const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const vm = require('node:vm');
const { transformSync } = require('esbuild');

const compile = (filename) => transformSync(readFileSync(filename, 'utf8'), {
  loader: 'ts', format: 'cjs', target: 'node22',
}).code;
const evaluate = (filename, globals = {}) => {
  const module = { exports: {} };
  vm.runInNewContext(compile(filename), { module, exports: module.exports, ...globals }, { filename });
  return module.exports;
};
const { readBrandPreference } = evaluate('apps/web/src/app/brand-storage.ts');
const { PET_STORAGE_KEY, LEGACY_PET_STORAGE_KEY } = evaluate('apps/web/src/app/features/pet/pet-position.ts');
const makeStorage = (entries = []) => {
  const values = new Map(entries);
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
};

test('existing theme and pet choices migrate to CyberFish without resetting the choices', () => {
  const placement = JSON.stringify({ x: 45, y: 100, pinned: true, hidden: true });
  const storage = makeStorage([['cybercat-theme', 'dark'], [LEGACY_PET_STORAGE_KEY, placement]]);
  for (const [key, legacyKey, expected] of [
    ['cyberfish-theme', 'cybercat-theme', 'dark'],
    [PET_STORAGE_KEY, LEGACY_PET_STORAGE_KEY, placement],
  ]) {
    assert.equal(readBrandPreference(key, legacyKey, storage), expected);
    assert.equal(storage.getItem(key), expected);
    assert.equal(storage.getItem(legacyKey), null);
  }
});

test('a saved CyberFish choice takes precedence over older preferences', () => {
  const storage = makeStorage([['cyberfish-theme', 'light'], ['cybercat-theme', 'dark']]);
  assert.equal(readBrandPreference('cyberfish-theme', 'cybercat-theme', storage), 'light');
});

test('legacy choices remain usable when the migration cannot write storage', () => {
  const storage = makeStorage([['cybercat-theme', 'dark']]);
  storage.setItem = () => { throw new Error('Storage unavailable'); };
  assert.equal(readBrandPreference('cyberfish-theme', 'cybercat-theme', storage), 'dark');
  assert.equal(storage.getItem('cybercat-theme'), 'dark');
});

test('switching back to the system theme clears the legacy choice so it cannot return', () => {
  const storage = makeStorage([['cybercat-theme', 'dark']]);
  const loadTheme = () => evaluate('apps/web/src/app/theme-store.ts', {
    require: (name) => name === 'zustand' ? require(name) : {
      readBrandPreference: (key, legacyKey) => readBrandPreference(key, legacyKey, storage),
    },
    localStorage: storage,
    window: { matchMedia: () => ({ matches: false, addEventListener: () => undefined }) },
    document: { documentElement: { classList: { toggle: () => undefined }, style: {} } },
  }).useThemeStore;
  const store = loadTheme();
  assert.equal(store.getState().mode, 'dark');
  storage.setItem('cybercat-theme', 'dark');
  store.getState().setPreference('system');
  assert.equal(storage.getItem('cyberfish-theme'), null);
  assert.equal(storage.getItem('cybercat-theme'), null);
  assert.equal(loadTheme().getState().mode, 'light');
});
