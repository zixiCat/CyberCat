const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const { readFileSync } = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { transformSync } = require('esbuild');

require.extensions['.ts'] = (module, filename) => module._compile(transformSync(readFileSync(filename, 'utf8'), {
  loader: 'ts', format: 'cjs', target: 'node22',
}).code, filename);
const { createPetSyncStore } = require('../apps/service/src/app/services/pet-sync/store.ts');
const { gitBlobHash, validateWebm } = require('../apps/service/src/app/services/pet-sync/media.ts');
const { parseJsonc } = require('../apps/service/src/app/services/pet-sync/jsonc.ts');
const routes = require('../apps/service/src/app/routes/pet.ts').default;
const assetRoot = path.resolve(__dirname, '../apps/web/src/assets/pets/bigfish');
const provenance = JSON.parse(readFileSync(path.join(assetRoot, 'provenance.json'), 'utf8'));
const entries = [provenance.clips[0], provenance.clips.find(clip => clip.category === 'text')];
const bytes = entries.map(clip => readFileSync(path.join(assetRoot, clip.file)));
const changedMedia = value => Buffer.concat([bytes[0], Buffer.from([0xec, 0x81, value])]);
const hash = data => createHash('sha256').update(data).digest('hex');

const fixture = async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'cyberfish-pet-sync-'));
  const bundledRoot = path.join(root, 'bundled');
  const cacheRoot = path.join(root, 'cache');
  await fs.mkdir(bundledRoot);
  await fs.writeFile(path.join(bundledRoot, 'provenance.json'), JSON.stringify({ ...provenance, clips: entries }));
  await fs.writeFile(path.join(bundledRoot, 'NOTICE.md'), 'Bundled artwork attribution: CC-BY-NC-SA-4.0.\n');
  await Promise.all(entries.map((clip, index) => fs.writeFile(path.join(bundledRoot, clip.file), bytes[index])));
  const files = new Map(entries.map((clip, index) => [clip.sourcePath, bytes[index]]));
  const config = { animations: { idle: [entries[0].sourceName], categories: [{ id: 'text', noMirror: true, actions: [entries[1].sourceName] }] } };
  files.set('README.md', Buffer.from('Artwork: CC BY-NC-SA 4.0\n'));
  files.set('LICENSE', Buffer.from('MIT License\n'));
  const calls = [];
  let commit = 'a'.repeat(40);
  let blocked = false;
  let release;
  let fault;
  let treePatch = value => value;
  let rawPatch = (_name, value) => value;
  const request = async (url, options) => {
    calls.push({ url, options });
    if (fault) throw fault;
    assert.equal(options.redirect, 'error');
    assert.deepEqual(Object.keys(options.headers).sort(), ['Accept', 'User-Agent']);
    if (url.endsWith('/commits/main')) {
      if (blocked) await new Promise((resolve, reject) => {
        release = resolve;
        options.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
      });
      return Response.json({ sha: commit });
    }
    files.set('dsh-pet/assets/config.jsonc', Buffer.from('// metadata only\n' + JSON.stringify(config)));
    if (url.includes('/git/trees/')) {
      const tree = [...files].map(([name, value]) => ({ path: name, type: 'blob', mode: '100644', sha: gitBlobHash(value), size: value.length }));
      return Response.json(treePatch({ truncated: false, tree }));
    }
    assert.ok(url.startsWith(`https://raw.githubusercontent.com/PC2005-cloud/dsh-pet/${commit}/`));
    const name = decodeURIComponent(new URL(url).pathname.split('/').slice(4).join('/'));
    const value = files.get(name);
    return value ? new Response(rawPatch(name, value)) : new Response('', { status: 404 });
  };
  const resources = [];
  const options = { petBundledRoot: bundledRoot, petCacheRoot: cacheRoot, petFetch: request };
  t.after(async () => {
    for (const resource of resources.reverse()) await resource.close();
    assert.equal(path.dirname(path.resolve(root)), path.resolve(os.tmpdir()));
    assert.match(path.basename(root), /^cyberfish-pet-sync-/);
    await fs.rm(root, { recursive: true, force: true });
  });
  return {
    root, bundledRoot, cacheRoot, options, files, config, calls,
    commit: value => { commit = value; }, fault: value => { fault = value; },
    treePatch: value => { treePatch = value; }, rawPatch: value => { rawPatch = value; },
    block: () => { blocked = true; }, release: () => { blocked = false; release?.(); },
    store: async () => { const store = await createPetSyncStore(options); resources.push(store); return store; },
    app: async () => { const app = require('fastify')(); await app.register(routes, { ...options, prefix: '/api' }); await app.ready(); resources.push(app); return app; },
  };
};
const sync = async store => { assert.equal(store.start(), true); await store.wait(); return store.snapshot(); };

test('a first sync verifies bundled files and records the latest source without downloading media', async t => {
  const f = await fixture(t);
  const store = await f.store();
  assert.equal(store.catalog().sourceCommit, null);
  const revision = store.catalog().revision;
  assert.equal((await sync(store)).phase, 'complete');
  assert.equal(store.catalog().revision, revision);
  assert.equal(store.catalog().sourceCommit, 'a'.repeat(40));
  assert.equal(store.snapshot().added, 0);
  assert.equal(store.snapshot().updated, 0);
  assert.ok(!f.calls.some(call => call.url.endsWith('.webm')));
  assert.match(await fs.readFile(path.join(f.cacheRoot, 'revisions', 'a'.repeat(40), 'NOTICE.md'), 'utf8'), /CC-BY-NC-SA-4.0/);
  const previousCalls = f.calls.length;
  await sync(store);
  assert.equal(f.calls.length - previousCalls, 1, 'unchanged source needs only a latest-revision check');
  assert.match(store.snapshot().message, /already up to date/);
});

test('new and changed clips are verified, given English labels, and activate together', async t => {
  const f = await fixture(t);
  f.files.set(entries[0].sourcePath, changedMedia(1));
  f.files.set('dsh-pet/assets/webm/new-click.webm', changedMedia(2));
  f.config.animations.clicks = ['new-click'];
  const store = await f.store();
  const state = await sync(store);
  assert.equal(state.phase, 'complete');
  assert.equal(state.added, 1);
  assert.equal(state.updated, 1);
  const added = store.catalog().clips.find(clip => clip.id.startsWith('synced-'));
  assert.match(added.label, /^[A-Za-z0-9 ]+$/);
  assert.equal(added.category, 'click');
  assert.match(added.src, /^\/pet\/assets\/[a-f0-9]{40}\.webm$/);
  assert.equal(store.canServe(path.posix.basename(added.src)), true);
  assert.equal(store.catalog().clips.find(clip => clip.id === entries[1].id).noMirror, true);
  const disk = await fs.readFile(path.join(f.cacheRoot, 'objects', path.posix.basename(added.src)));
  assert.equal(gitBlobHash(disk), path.posix.basename(added.src, '.webm'));
  const loaded = await f.store();
  assert.equal(loaded.catalog().revision, store.catalog().revision);
  assert.equal(loaded.canServe(path.posix.basename(added.src)), true);
});

test('new special-role actions use ambient fallback while bundled core actions retain their roles', async t => {
  const f = await fixture(t);
  f.files.set('dsh-pet/assets/webm/new-work.webm', changedMedia(1));
  f.config.animations.events = { workStatus: ['new-work'] };
  const store = await f.store();
  await sync(store);
  assert.equal(store.catalog().clips.find(clip => clip.id.startsWith('synced-')).category, 'small');
  assert.equal(store.catalog().clips.find(clip => clip.id === entries[0].id).category, 'idle');
});

test('a partial or incompatible download leaves the previous active revision intact', async t => {
  const f = await fixture(t);
  const store = await f.store();
  await sync(store);
  const previous = hash(await fs.readFile(path.join(f.cacheRoot, 'active.json')));
  const revision = store.catalog().revision;
  f.commit('b'.repeat(40));
  f.files.set('dsh-pet/assets/webm/good-new.webm', changedMedia(1));
  f.files.set('dsh-pet/assets/webm/bad-new.webm', Buffer.from('not a video'));
  assert.equal((await sync(store)).phase, 'error');
  assert.equal(store.catalog().revision, revision);
  assert.equal(hash(await fs.readFile(path.join(f.cacheRoot, 'active.json'))), previous);
  assert.equal(store.canServe(gitBlobHash(changedMedia(1)) + '.webm'), false);
});

test('bad integrity, changed licensing, and offline failures never replace the active catalog', async t => {
  const f = await fixture(t);
  const store = await f.store();
  await sync(store);
  const revision = store.catalog().revision;
  f.commit('b'.repeat(40));
  f.files.set('dsh-pet/assets/webm/new.webm', changedMedia(1));
  f.rawPatch((name, content) => name.endsWith('/new.webm') ? Buffer.alloc(content.length) : content);
  assert.equal((await sync(store)).phase, 'error');
  assert.match(store.snapshot().message, /integrity check/);
  f.rawPatch((_name, content) => content);
  f.files.set('README.md', Buffer.from('Artwork has a different license.'));
  assert.equal((await sync(store)).phase, 'error');
  assert.match(store.snapshot().message, /license changed/);
  f.fault(new TypeError('internal connection detail'));
  assert.equal((await sync(store)).phase, 'error');
  assert.doesNotMatch(store.snapshot().message, /internal connection detail/);
  assert.equal(store.catalog().revision, revision);
});

test('upstream trees reject traversal, symlinks, oversized media, and truncation', async t => {
  for (const patch of [
    result => ({ ...result, truncated: true }),
    result => ({ ...result, tree: [...result.tree, { path: 'dsh-pet/assets/webm/../outside.webm', sha: 'c'.repeat(40), size: 100, mode: '100644', type: 'blob' }] }),
    result => ({ ...result, tree: result.tree.map(file => file.path.endsWith('.webm') ? { ...file, mode: '120000' } : file) }),
    result => ({ ...result, tree: result.tree.map(file => file.path.endsWith('.webm') ? { ...file, size: 30 * 1024 * 1024 } : file) }),
  ]) {
    const f = await fixture(t); f.treePatch(patch); const store = await f.store();
    assert.equal((await sync(store)).phase, 'error');
    assert.equal(store.catalog().sourceCommit, null);
    assert.equal(f.calls.filter(call => call.url.startsWith('https://raw.')).length, 0);
  }
});

test('corrupt manifests or cached media fall back to bundled actions and can be repaired by syncing', async t => {
  const f = await fixture(t);
  f.files.set('dsh-pet/assets/webm/new.webm', changedMedia(1));
  const store = await f.store(); await sync(store);
  const synced = store.catalog().clips.find(clip => clip.id.startsWith('synced-'));
  await fs.writeFile(path.join(f.cacheRoot, 'objects', path.posix.basename(synced.src)), 'corrupted');
  assert.equal((await sync(store)).phase, 'complete', 'an unchanged upstream revision can repair a missing or corrupt cached object');
  assert.equal(gitBlobHash(await fs.readFile(path.join(f.cacheRoot, 'objects', path.posix.basename(synced.src)))), path.posix.basename(synced.src, '.webm'));
  await fs.writeFile(path.join(f.cacheRoot, 'objects', path.posix.basename(synced.src)), 'corrupted again');
  const recovered = await f.store();
  assert.equal(recovered.catalog().sourceCommit, null);
  assert.equal(recovered.catalog().clips.length, entries.length);
  await sync(recovered);
  assert.equal(recovered.snapshot().phase, 'complete');
  await fs.writeFile(path.join(f.cacheRoot, 'active.json'), JSON.stringify({ format: 1, sourceUrl: 'https://github.com/PC2005-cloud/dsh-pet', sourceCommit: 'a'.repeat(40), checkedAt: new Date().toISOString(), sources: [{ sourcePath: null }] }));
  assert.equal((await f.store()).catalog().sourceCommit, null);
});

test('JSONC parsing handles comments, quoted URLs and trailing commas without executing expressions', () => {
  assert.deepEqual(parseJsonc('{/* note */ "url":"https://example.test//path", "items":[1,2,], }'), { url: 'https://example.test//path', items: [1, 2] });
  assert.throws(() => parseJsonc('{"animations": (() => process.exit())()}'));
  assert.throws(() => validateWebm(Buffer.from('<html>not media</html>')));
});

test('cached animation routes support ranges and reject unlisted files and remote requests', async t => {
  const f = await fixture(t);
  const content = changedMedia(1);
  f.files.set('dsh-pet/assets/webm/new.webm', content);
  const store = await f.store(); await sync(store);
  const app = await f.app();
  const file = gitBlobHash(content) + '.webm';
  const response = await app.inject({ url: '/api/pet/assets/' + file, headers: { range: 'bytes=0-15' } });
  assert.equal(response.statusCode, 206);
  assert.equal(response.headers['content-type'], 'video/webm');
  assert.match(response.headers['cache-control'], /immutable/);
  assert.deepEqual(response.rawPayload, content.subarray(0, 16));
  await fs.writeFile(path.join(f.cacheRoot, 'objects', 'd'.repeat(40) + '.webm'), bytes[0]);
  assert.equal((await app.inject('/api/pet/assets/' + 'd'.repeat(40) + '.webm')).statusCode, 404);
  assert.equal((await app.inject('/api/pet/assets/../active.json')).statusCode, 404);
  assert.equal((await app.inject({ url: '/api/pet/catalog', headers: { host: 'attacker.example' } })).statusCode, 403);
  assert.equal((await app.inject({ url: '/api/pet/catalog', headers: { origin: 'https://attacker.example' } })).statusCode, 403);
  assert.equal((await app.inject({ url: '/api/pet/catalog', remoteAddress: '203.0.113.1' })).statusCode, 403);
});

test('sync requires a write token, rejects overlap, and streams snapshot and state events', async t => {
  const f = await fixture(t); f.block();
  const app = await f.app();
  const catalog = (await app.inject('/api/pet/catalog')).json();
  assert.equal((await app.inject({ method: 'POST', url: '/api/pet/sync', payload: {} })).statusCode, 403);
  const start = () => app.inject({ method: 'POST', url: '/api/pet/sync', payload: {}, headers: { 'x-cyberfish-pet-token': catalog.writeToken } });
  assert.equal((await start()).statusCode, 202);
  assert.equal((await start()).statusCode, 409);
  const address = await app.listen({ host: '127.0.0.1', port: 0 });
  const controller = new AbortController();
  const response = await fetch(address + '/api/pet/sync/stream', { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]) });
  const reader = response.body.getReader();
  let stream = Buffer.from((await reader.read()).value).toString();
  assert.match(stream, /event: snapshot/);
  f.release();
  while (!stream.includes('"phase":"complete"')) stream += Buffer.from((await reader.read()).value).toString();
  assert.match(stream, /event: state/);
  assert.doesNotMatch(stream, new RegExp(catalog.writeToken));
  controller.abort();
  await reader.cancel().catch(() => undefined);
});

test('shutdown cancels pending network work without activating a partial update', async t => {
  const f = await fixture(t); f.block(); const store = await f.store();
  store.start(); await new Promise(resolve => setImmediate(resolve));
  await store.close();
  assert.equal(store.snapshot().phase, 'error');
  assert.equal(store.catalog().sourceCommit, null);
  assert.equal(store.start(), false);
});

test('missing bundled metadata or unavailable cache storage never prevents service startup', async t => {
  const f = await fixture(t);
  await fs.unlink(path.join(f.bundledRoot, 'provenance.json'));
  const app = await f.app();
  assert.equal((await app.inject('/api/pet/catalog')).statusCode, 503);
  assert.equal((await app.inject({ method: 'POST', url: '/api/pet/sync', payload: {} })).statusCode, 503);
  const next = await fixture(t);
  await fs.writeFile(next.cacheRoot, 'not a directory');
  const blocked = await next.app();
  const catalog = (await blocked.inject('/api/pet/catalog')).json();
  assert.equal(catalog.clips.length, entries.length);
  assert.equal((await blocked.inject({ method: 'POST', url: '/api/pet/sync', payload: {}, headers: { 'x-cyberfish-pet-token': catalog.writeToken } })).statusCode, 503);
});
