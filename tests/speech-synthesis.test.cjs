const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { once } = require('node:events');
const { test } = require('node:test');
const ws = require('ws');
const { WebSocketServer } = ws;
const { transformSync } = require('esbuild');

require.extensions['.ts'] = (module, filename) => module._compile(transformSync(readFileSync(filename, 'utf8'), {
  loader: 'ts', format: 'cjs', target: 'node22',
}).code, filename);
const { synthesizeSpeech } = require('../apps/service/src/app/automation/selection-speaker/tts.ts');
const { createSpeechCache, MAX_CACHED_CLIP_BYTES } = require('../apps/service/src/app/automation/selection-speaker/speech-cache.ts');

const pcm = Buffer.from([0, 0, 255, 127, 0, 128]);
const collect = async stream => {
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks);
};
const fixture = async t => {
  const WebSocket = ws.WebSocket;
  // The SDK always selects TLS; adapt only this loopback-only test transport.
  t.mock.method(ws, 'WebSocket', function (url, options) {
    const endpoint = new URL(url);
    assert.equal(endpoint.hostname, '127.0.0.1');
    endpoint.protocol = 'ws:';
    return new WebSocket(endpoint, options);
  });
  const server = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  t.after(() => { for (const client of server.clients) client.terminate(); return new Promise(resolve => server.close(resolve)); });
  await once(server, 'listening');
  const requests = [];
  let connections = 0;
  let completeImmediately = false;
  let fail = false;
  let current;
  const complete = () => current.send(JSON.stringify({ type: 'response.done', response: { status: 'completed' } }));
  server.on('connection', socket => {
    connections++;
    current = socket;
    socket.on('message', raw => {
      const request = JSON.parse(raw);
      requests.push(request);
      if (request.type !== 'response.create') return;
      if (fail) { socket.send(JSON.stringify({ type: 'error', error: { message: 'Fixture failure', type: 'server_error' } })); return; }
      socket.send(JSON.stringify({ type: 'response.output_audio.delta', delta: pcm.toString('base64') }));
      if (completeImmediately) complete();
    });
    socket.send(JSON.stringify({ type: 'session.created', session: { id: 'sess_fixture' } }));
  });
  return {
    config: { apiKey: 'fixture-key', baseUrl: `http://127.0.0.1:${server.address().port}/v1`, model: 'fixture-model', voice: 'marin' },
    requests, connections: () => connections, complete,
    autoComplete: () => { completeImmediately = true; }, setFailure: value => { fail = value; },
  };
};

test('first audio streams before completion; a completed short clip replays without a provider connection', async t => {
  const f = await fixture(t);
  let firstAudioCount = 0;
  const stream = await synthesizeSpeech(f.config, 'Recap', undefined, () => firstAudioCount++);
  const iterator = stream[Symbol.asyncIterator]();
  assert.deepEqual((await iterator.next()).value, pcm);
  assert.equal(f.connections(), 1);
  assert.deepEqual(f.requests.map(request => request.type), ['response.create']);
  assert.equal(f.requests[0].response.audio.output.voice, 'marin');
  assert.deepEqual(f.requests[0].response.reasoning, { effort: 'minimal' });
  f.complete();
  assert.equal((await iterator.next()).done, true);
  const replay = await collect(await synthesizeSpeech(f.config, 'Recap', undefined, () => firstAudioCount++));
  assert.deepEqual(replay, pcm);
  assert.equal(f.connections(), 1, 'replay must not open a WebSocket or regenerate audio');
  assert.equal(firstAudioCount, 2);
});

test('cancelled and failed generations never populate the audio cache', async t => {
  const f = await fixture(t);
  const abort = new AbortController();
  const iterator = (await synthesizeSpeech(f.config, 'Cancel me', abort.signal))[Symbol.asyncIterator]();
  await iterator.next();
  abort.abort();
  await assert.rejects(iterator.next(), { name: 'AbortError' });
  f.autoComplete();
  assert.deepEqual(await collect(await synthesizeSpeech(f.config, 'Cancel me')), pcm);
  assert.equal(f.connections(), 2);
  f.setFailure(true);
  await assert.rejects(collect(await synthesizeSpeech(f.config, 'Retry me')), /OpenAI speech failed/);
  f.setFailure(false);
  assert.deepEqual(await collect(await synthesizeSpeech(f.config, 'Retry me')), pcm);
  assert.equal(f.connections(), 4);
});

test('cache separates speech configuration and bypasses long text', async t => {
  const f = await fixture(t); f.autoComplete();
  for (const config of [f.config, { ...f.config, voice: 'cedar' }, { ...f.config, model: 'another-model' }, { ...f.config, apiKey: 'another-key' }]) {
    assert.deepEqual(await collect(await synthesizeSpeech(config, 'Hello')), pcm);
  }
  assert.equal(f.connections(), 4);
  const longText = 'a'.repeat(241);
  await collect(await synthesizeSpeech(f.config, longText));
  await collect(await synthesizeSpeech(f.config, longText));
  assert.equal(f.connections(), 6);
});

test('memory cache expires clips and enforces clip-count and byte bounds', t => {
  let now = 0;
  t.mock.method(Date, 'now', () => now);
  const cache = createSpeechCache();
  for (let index = 0; index < 33; index++) cache.write(String(index), pcm);
  assert.equal(cache.read('0'), undefined);
  assert.deepEqual(cache.read('32'), pcm);
  const large = Buffer.alloc(MAX_CACHED_CLIP_BYTES);
  for (let index = 0; index < 9; index++) cache.write(`large-${index}`, large);
  assert.equal(cache.read('large-0'), undefined);
  assert.equal(cache.read('large-8').length, large.length);
  cache.write('oversize', Buffer.alloc(MAX_CACHED_CLIP_BYTES + 1));
  assert.equal(cache.read('oversize'), undefined);
  now += 10 * 60_000;
  assert.equal(cache.read('large-8'), undefined);
});
