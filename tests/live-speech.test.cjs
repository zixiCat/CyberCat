const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { once } = require('node:events');
const { test } = require('node:test');
const { WebSocketServer } = require('ws');
const { transformSync } = require('esbuild');

require.extensions['.ts'] = (module, filename) => module._compile(transformSync(readFileSync(filename, 'utf8'), {
  loader: 'ts', format: 'cjs', target: 'node22',
}).code, filename);
const { streamLiveSpeech } = require('../apps/service/src/app/automation/selection-speaker/live-speech.ts');
const { synthesizeSpeech } = require('../apps/service/src/app/automation/selection-speaker/tts.ts');
const pcm = Buffer.from([0, 0, 255, 127, 0, 128]);
const timings = { quietMs: 20, incompleteQuietMs: 200, closeTimeoutMs: 100, timeoutMs: 1000 };
const collect = async stream => { const chunks = []; for await (const chunk of stream) chunks.push(chunk); return Buffer.concat(chunks); };

const fixture = async (t, mode = 'normal') => {
  const provider = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  t.after(() => { for (const client of provider.clients) client.terminate(); return new Promise(resolve => provider.close(resolve)); });
  await once(provider, 'listening');
  const requests = [];
  let socket;
  let connections = 0;
  const send = event => socket.send(JSON.stringify(event));
  provider.on('connection', (connection, request) => {
    connections++;
    assert.equal(request.url, '/v1/live/sessions');
    assert.equal(request.headers.authorization, 'Bearer fixture-key');
    socket = connection;
    let emitted = false;
    let readout;
    connection.on('message', raw => {
      const event = JSON.parse(raw);
      requests.push(event);
      if (event.type === 'session.start') {
        assert.equal(requests.at(-1).session.model, 'gpt-live-1.1');
        readout = JSON.parse(event.session.input[0].content[0].text.split('extra words: ')[1]);
        send({ type: 'session.started', session: { id: 'live_fixture' } });
      } else if (event.type === 'session.input_audio.append' && !emitted) {
        emitted = true;
        assert.ok(Buffer.from(event.audio, 'base64').every(byte => byte === 0), 'readout never captures microphone audio');
        if (mode === 'access-denied') send({ type: 'error', error: { code: 'forbidden', message: 'Private fixture failure' } });
        else if (mode === 'error') send({ type: 'error', error: { message: 'Private fixture failure' } });
        else if (mode === 'disconnect') connection.terminate();
        else if (mode === 'expired') send({ type: 'session.closed', reason: 'expired' });
        else {
          send({ type: 'session.output_audio.delta', delta: (mode === 'silent' ? Buffer.alloc(960) : mode === 'invalid' ? Buffer.alloc(3) : pcm).toString('base64') });
          if (mode !== 'silent') send({ type: 'session.output_transcript.delta', delta: mode === 'partial' ? 'Read' : readout });
        }
      } else if (event.type === 'session.close' && mode !== 'no-close-ack') {
        send({ type: 'session.closed', reason: 'close_requested', usage: { seconds: 1 } });
        connection.close();
      }
    });
  });
  return {
    config: { apiKey: 'fixture-key', baseUrl: `http://127.0.0.1:${provider.address().port}/v1`, model: 'gpt-live-1.1', voice: 'marin' },
    requests, send, connections: () => connections,
  };
};

test('Live starts the requested model, streams PCM, drives silent input and finalizes a finite readout', async t => {
  const f = await fixture(t);
  let firstAudio = 0;
  let verified = false;
  const result = await collect(streamLiveSpeech(f.config, 'Read this exactly.', undefined, () => firstAudio++,
    { ...timings, onVerifiedReadout: () => { verified = true; } }));
  assert.deepEqual(result, pcm);
  assert.equal(firstAudio, 1);
  assert.equal(verified, true);
  const session = f.requests[0].session;
  assert.deepEqual(session.audio, { format: { type: 'audio/pcm', rate: 24000 }, output: { voice: 'marin' } });
  assert.equal(session.store, false);
  assert.deepEqual(session.delegation, { type: 'client' });
  assert.equal(f.requests.filter(event => event.type === 'session.close').length, 1);
  assert.ok(!f.requests.some(event => event.type === 'response.create'), 'no Realtime or delegated Responses generation');
});

test('a pause with only a partial transcript does not end the readout at the shorter quiet threshold', async t => {
  const f = await fixture(t, 'partial');
  const iterator = streamLiveSpeech(f.config, 'Read this exactly.', undefined, undefined, timings);
  await iterator.next();
  await new Promise(resolve => setTimeout(resolve, 60));
  assert.equal(f.requests.filter(event => event.type === 'session.close').length, 0);
  f.send({ type: 'session.output_audio.delta', delta: pcm.toString('base64') });
  f.send({ type: 'session.output_transcript.delta', delta: ' this exactly.' });
  assert.deepEqual(await collect(iterator), pcm);
});

test('cancellation closes the Live session and never reports a verified readout', async t => {
  const f = await fixture(t);
  const abort = new AbortController();
  let verified = false;
  const iterator = streamLiveSpeech(f.config, 'Read this exactly.', abort.signal, undefined,
    { ...timings, onVerifiedReadout: () => { verified = true; } });
  await iterator.next();
  abort.abort();
  await assert.rejects(iterator.next(), { name: 'AbortError' });
  assert.equal(f.requests.filter(event => event.type === 'session.close').length, 1);
  assert.equal(verified, false);
});

test('Live errors, invalid PCM, disconnects, silence and missing finalization fail cleanly', async t => {
  for (const [mode, pattern] of [
    ['error', /speech failed/], ['invalid', /invalid PCM/], ['disconnect', /disconnected/],
    ['expired', /ended before/], ['silent', /timed out/], ['no-close-ack', /could not finalize/],
  ]) {
    const f = await fixture(t, mode);
    await assert.rejects(collect(streamLiveSpeech(f.config, 'Read this exactly.', undefined, undefined,
      { ...timings, timeoutMs: 150 })), pattern);
  }
});

test('a forbidden Live voice reports a useful settings error without leaking provider details', async t => {
  const f = await fixture(t, 'access-denied');
  await assert.rejects(collect(streamLiveSpeech(f.config, 'Read this exactly.', undefined, undefined, timings)), error => {
    assert.equal(error.name, 'LiveVoiceAccessError');
    assert.match(error.message, /configured voice/);
    assert.doesNotMatch(error.message, /Private fixture failure|fixture-key/);
    return true;
  });
});

test('the shared synthesis path selects Live and caches a transcript-confirmed short readout', async t => {
  const f = await fixture(t);
  assert.deepEqual(await collect(await synthesizeSpeech(f.config, 'Recap')), pcm);
  assert.deepEqual(await collect(await synthesizeSpeech(f.config, 'Recap')), pcm);
  assert.equal(f.connections(), 1);
});
