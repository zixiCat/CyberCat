const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { transformSync } = require('esbuild');

require.extensions['.ts'] = (module, filename) => module._compile(transformSync(readFileSync(filename, 'utf8'), {
  loader: 'ts', format: 'cjs', target: 'node22',
}).code, filename);
const clientPath = require.resolve('../apps/web/src/app/features/pet/pet-sync-store.ts');
const { usePetCatalogStore } = require('../apps/web/src/app/features/pet/pet-catalog-store.ts');
const { PET_CLIPS } = require('../apps/web/src/app/features/pet/pet-clips.ts');
const catalog = (revision = 'test-revision') => ({
  clips: [], revision, sourceCommit: 'a'.repeat(40), checkedAt: '2026-12-09T00:00:00.000Z', writeToken: 'local-write-token',
});
const status = (phase, overrides = {}) => ({ phase, completed: 0, total: 0, added: 0, updated: 0, message: '', catalogRevision: null, ...overrides });
const response = (body, ok = true) => ({ ok, json: async () => body });
const fixture = t => {
  const previousFetch = global.fetch;
  const previousCatalog = usePetCatalogStore.getState();
  delete require.cache[clientPath];
  const { usePetSyncStore: store, normalizeSyncedClips, isPetSyncStatus } = require(clientPath);
  t.after(() => { global.fetch = previousFetch; usePetCatalogStore.setState(previousCatalog, true); });
  return { store, normalizeSyncedClips, isPetSyncStatus };
};

test('catalog loading uses local immutable media while keeping bundled fallback', async t => {
  const { store } = fixture(t);
  global.fetch = async () => response({ ...catalog(), clips: [
    { id: 'new-animation', label: 'New animation', category: 'play', noMirror: false, src: `/pet/assets/${'b'.repeat(40)}.webm` },
  ] });
  assert.equal(await store.getState().load(), true);
  const clips = usePetCatalogStore.getState().clips;
  assert.equal(clips.length, PET_CLIPS.length + 1);
  assert.equal(clips.find(clip => clip.id === 'new-animation').src, `/api/pet/assets/${'b'.repeat(40)}.webm`);
  assert.equal(store.getState().writeToken, 'local-write-token');
});

test('a sync refreshes its local token and duplicate clicks make only one start request', async t => {
  const { store } = fixture(t);
  const calls = [];
  let resolveCatalog;
  global.fetch = (url, options) => {
    calls.push({ url, options });
    return url.endsWith('/catalog') ? new Promise(resolve => { resolveCatalog = resolve; }) : Promise.resolve(response(status('checking')));
  };
  const first = store.getState().start();
  await store.getState().start();
  resolveCatalog(response(catalog()));
  await first;
  assert.equal(calls.length, 2);
  assert.equal(calls[1].options.headers['X-CyberFish-Pet-Token'], 'local-write-token');
  assert.equal(calls[1].options.body, '{}');
  assert.equal(store.getState().status.phase, 'checking');
});

test('an accepted response cannot overwrite newer live completion', async t => {
  const { store } = fixture(t);
  global.fetch = async url => {
    if (url.endsWith('/catalog')) return response(catalog());
    store.getState().receive(status('complete', { message: 'Animations are up to date.', catalogRevision: 'done' }));
    return response(status('checking'));
  };
  await store.getState().start();
  assert.equal(store.getState().status.phase, 'complete');
  assert.equal(store.getState().status.catalogRevision, 'done');
});

test('a reconnect catalog load cannot silently cancel a requested sync', async t => {
  const { store } = fixture(t);
  const catalogs = [];
  let posts = 0;
  global.fetch = (url) => {
    if (url.endsWith('/catalog')) return new Promise(resolve => catalogs.push(resolve));
    posts++;
    return Promise.resolve(response(status('checking')));
  };
  const starting = store.getState().start();
  const reconnect = store.getState().load();
  catalogs[0](response(catalog('preflight')));
  await starting;
  catalogs[1](response(catalog('reconnect')));
  await reconnect;
  assert.equal(posts, 1);
  assert.equal(store.getState().status.phase, 'checking');
  assert.equal(usePetCatalogStore.getState().revision, 'reconnect');
});

test('failed or malformed loads preserve the last usable animation library', async t => {
  const { store } = fixture(t);
  const before = usePetCatalogStore.getState().clips;
  for (const invalid of [response({}, false), response({ ...catalog(), checkedAt: 'not-a-date' })]) {
    global.fetch = async () => invalid;
    assert.equal(await store.getState().load(), false);
    assert.equal(usePetCatalogStore.getState().clips, before);
    assert.ok(store.getState().error);
  }
});

test('late and aborted catalog reads cannot replace a newer revision', async t => {
  const { store } = fixture(t);
  const requests = [];
  global.fetch = () => new Promise(resolve => requests.push(resolve));
  const old = store.getState().load();
  const latest = store.getState().load();
  requests[1](response(catalog('newer')));
  await latest;
  requests[0](response(catalog('older')));
  await old;
  assert.equal(usePetCatalogStore.getState().revision, 'newer');
  const controller = new AbortController();
  const aborted = store.getState().load(controller.signal);
  controller.abort();
  requests[2](response(catalog('aborted')));
  await aborted;
  assert.equal(usePetCatalogStore.getState().revision, 'newer');
});

test('progress validation rejects malformed events', t => {
  const { isPetSyncStatus } = fixture(t);
  assert.equal(isPetSyncStatus(status('downloading', { completed: 1, total: 3 })), true);
  assert.equal(isPetSyncStatus(status('download-script')), false);
  assert.equal(isPetSyncStatus(status('downloading', { completed: -1 })), false);
  assert.equal(isPetSyncStatus(null), false);
});
