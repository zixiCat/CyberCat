const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const vm = require('node:vm');
const { transformSync } = require('esbuild');

const file = require.resolve('../apps/web/src/app/features/pet/use-pet-sync.ts');
const compiled = transformSync(readFileSync(file, 'utf8'), { loader: 'ts', format: 'cjs', target: 'node22' }).code;
const fixture = () => {
  const calls = { loads: [], received: [], connection: [] };
  let cleanup;
  const module = { exports: {} };
  class FakeSource {
    static current;
    constructor(url, options) { this.url = url; this.options = options; this.listeners = {}; FakeSource.current = this; }
    addEventListener(name, callback) { this.listeners[name] = callback; }
    stream() { this.started = true; }
    close() { this.closed = true; }
    emit(name, value) { this.listeners[name]?.({ data: JSON.stringify(value) }); }
  }
  const state = {
    load: signal => { calls.loads.push(signal); return Promise.resolve(true); },
    receive: status => calls.received.push(status),
    connection: connected => calls.connection.push(connected),
  };
  vm.runInNewContext(compiled, {
    module, exports: module.exports, AbortController,
    require: name => {
      if (name === 'react') return { useEffect: effect => { cleanup = effect(); } };
      if (name === 'sse.js') return { SSE: FakeSource };
      if (name === '../../api-base-url') return { apiBaseUrl: '/api' };
      if (name === './pet-sync-store') return {
        usePetSyncStore: { getState: () => state },
        isPetSyncStatus: status => !!status && typeof status.phase === 'string',
      };
      throw new Error(`Unexpected dependency: ${name}`);
    },
  }, { filename: file });
  module.exports.usePetSync();
  return { calls, source: FakeSource.current, cleanup };
};

test('each completed sync refreshes check metadata even when animation files did not change', () => {
  const f = fixture();
  assert.equal(f.source.url, '/api/pet/sync/stream');
  assert.equal(f.source.options.autoReconnect, true);
  assert.equal(f.source.started, true);
  assert.equal(f.calls.loads.length, 1);
  f.source.emit('snapshot', { phase: 'idle', catalogRevision: 'same' });
  f.source.emit('state', { phase: 'checking', catalogRevision: 'same' });
  f.source.emit('state', { phase: 'complete', catalogRevision: 'same' });
  assert.equal(f.calls.loads.length, 2);
  f.source.emit('state', { phase: 'complete', catalogRevision: 'same' });
  assert.equal(f.calls.loads.length, 2);
  f.source.emit('state', { phase: 'checking', catalogRevision: 'same' });
  f.source.emit('state', { phase: 'complete', catalogRevision: 'same' });
  assert.equal(f.calls.loads.length, 3);
  f.source.emit('snapshot', { phase: 'complete', catalogRevision: 'new' });
  assert.equal(f.calls.loads.length, 4);
  f.cleanup();
});

test('reconnect uses a fresh catalog and closed streams ignore late events', () => {
  const f = fixture();
  f.source.emit('error');
  assert.equal(f.calls.connection.at(-1), false);
  f.source.emit('open');
  assert.equal(f.calls.connection.at(-1), true);
  assert.equal(f.calls.loads.length, 2);
  f.cleanup();
  assert.equal(f.source.closed, true);
  assert.ok(f.calls.loads.every(signal => signal.aborted));
  const received = f.calls.received.length;
  f.source.emit('state', { phase: 'complete', catalogRevision: 'late' });
  f.source.emit('open');
  assert.equal(f.calls.loads.length, 2);
  assert.equal(f.calls.received.length, received);
});
