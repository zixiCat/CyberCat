const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { transformSync } = require('esbuild');

require.extensions['.ts'] = (module, filename) => module._compile(transformSync(readFileSync(filename, 'utf8'), {
  loader: 'ts', format: 'cjs', target: 'node22',
}).code, filename);

const configPath = require.resolve('../apps/service/src/app/automation/selection-speaker/config.ts');
const speechPath = require.resolve('../apps/service/src/app/automation/selection-speaker/tts.ts');
let config = { apiKey: 'fixture-key', baseUrl: 'https://example.test/v1', model: 'gpt-realtime-2.1', voice: 'marin' };
let synthesize;
require.cache[configPath] = { id: configPath, filename: configPath, loaded: true, exports: { readSelectionSpeakerConfig: () => config } };
require.cache[speechPath] = { id: speechPath, filename: speechPath, loaded: true, exports: {
  synthesizeSpeech: (...args) => synthesize(...args),
} };
const routes = require('../apps/service/src/app/routes/speech.ts').default;

const makeApp = async () => {
  const app = require('fastify')();
  await app.register(require('@fastify/sensible'));
  await app.register(routes);
  return app;
};
const events = (payload) => payload.trim().split('\n\n').map((entry) => {
  const [event, data] = entry.split('\n');
  return { event: event.slice(7), data: JSON.parse(data.slice(6)) };
});

test('speech streams PCM chunks and one completion, using server-side speech configuration', async () => {
  const pcm = Buffer.from([0, 0, 255, 127]);
  let seenSignal;
  synthesize = async (receivedConfig, text, signal) => {
    assert.equal(receivedConfig, config);
    assert.equal(text, 'Hello');
    seenSignal = signal;
    return (async function* () { yield pcm; yield Buffer.from([0, 128]); })();
  };
  const app = await makeApp();
  try {
    const response = await app.inject({ method: 'POST', url: '/speech/stream', payload: { text: ' Hello ' } });
    assert.equal(response.statusCode, 200);
    assert.match(response.headers['content-type'], /text\/event-stream/);
    assert.deepEqual(events(response.payload), [
      { event: 'audio', data: { data: pcm.toString('base64') } },
      { event: 'audio', data: { data: 'AIA=' } },
      { event: 'complete', data: {} },
    ]);
    assert.equal(seenSignal.aborted, true, 'finishing releases provider resources');
    assert.doesNotMatch(response.payload, /fixture-key|example.test|gpt-realtime/);
  } finally { await app.close(); }
});

test('speech rejects invalid input and missing configuration before streaming', async () => {
  synthesize = () => { throw new Error('Provider must not run'); };
  const app = await makeApp();
  try {
    for (const text of ['', ' ', 'a'.repeat(4001)]) {
      const response = await app.inject({ method: 'POST', url: '/speech/stream', payload: { text } });
      assert.equal(response.statusCode, 400);
    }
    const extra = await app.inject({ method: 'POST', url: '/speech/stream', payload: { text: 'Hello', apiKey: 'client-key' } });
    // Fastify removes unknown properties; no client credentials reach the provider.
    assert.equal(extra.statusCode, 200);
    assert.deepEqual(events(extra.payload), [{ event: 'error', data: { message: 'Could not generate audio. Try again.' } }]);
  } finally { await app.close(); }
  const previous = config;
  config = { ...config, apiKey: '' };
  const unconfigured = await makeApp();
  try {
    const response = await unconfigured.inject({ method: 'POST', url: '/speech/stream', payload: { text: 'Hello' } });
    assert.equal(response.statusCode, 503);
    assert.match(response.json().message, /configured OpenAI API key/);
  } finally { config = previous; await unconfigured.close(); }
});

test('provider failures and empty streams emit a safe error without a completion', async () => {
  const app = await makeApp();
  try {
    for (const mode of ['failure', 'empty']) {
      synthesize = async () => ({
        async next() {
          if (mode === 'failure') throw new Error('Private provider error with fixture-key');
          return { done: true, value: undefined };
        },
        [Symbol.asyncIterator]() { return this; },
      });
      const response = await app.inject({ method: 'POST', url: '/speech/stream', payload: { text: 'Hello' } });
      assert.deepEqual(events(response.payload), [{ event: 'error', data: { message: 'Could not generate audio. Try again.' } }]);
      assert.doesNotMatch(response.payload, /fixture-key|Private provider/);
    }
  } finally { await app.close(); }
});

test('voice access errors explain the setting to change without exposing a credential', async () => {
  synthesize = async () => { throw Object.assign(new Error('GPT-Live denied access to the configured voice. Choose another Live API voice in Settings.'), { name: 'LiveVoiceAccessError' }); };
  const app = await makeApp();
  try {
    const response = await app.inject({ method: 'POST', url: '/speech/stream', payload: { text: 'Hello' } });
    assert.match(events(response.payload)[0].data.message, /configured voice/);
    assert.doesNotMatch(response.payload, /fixture-key/);
  } finally { await app.close(); }
});

test('disconnecting the browser aborts provider generation', async () => {
  let aborted;
  const finished = new Promise((resolve) => { aborted = resolve; });
  synthesize = async (_config, _text, signal) => (async function* () {
    yield Buffer.from([0, 0]);
    await new Promise((resolve) => signal.addEventListener('abort', () => { aborted(); resolve(); }, { once: true }));
  })();
  const app = await makeApp();
  await app.listen({ host: '127.0.0.1', port: 0 });
  const controller = new AbortController();
  try {
    const response = await fetch(`http://127.0.0.1:${app.server.address().port}/speech/stream`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: 'Hello' }), signal: controller.signal,
    });
    await response.body.getReader().read();
    controller.abort();
    await Promise.race([finished, new Promise((_, reject) => setTimeout(() => reject(new Error('Provider was not aborted')), 1000))]);
  } finally { controller.abort(); await app.close(); }
});

test('browser PCM scheduling preserves split samples, resamples at 24 kHz, and stops all queued audio', async () => {
  const buffers = [];
  const nodes = [];
  let closed = 0;
  class AudioContext {
    constructor(options) { assert.deepEqual(options, { latencyHint: 'interactive' }); }
    currentTime = 1;
    destination = {};
    resume = async () => undefined;
    close = async () => { closed++; };
    createBuffer(_channels, length, rate) {
      const buffer = { samples: new Float32Array(length), duration: length / rate, rate, getChannelData() { return this.samples; } };
      buffers.push(buffer);
      return buffer;
    }
    createBufferSource() {
      const node = { connect() { return undefined; }, disconnect() { return undefined; }, start(time) { this.time = time; }, stop() { this.stopped = true; } };
      nodes.push(node);
      return node;
    }
  }
  const previousWindow = globalThis.window;
  globalThis.window = { AudioContext, atob };
  try {
    const { createPcmPlayer } = require('../apps/web/src/app/features/speech/pcm-player.ts');
    const player = createPcmPlayer();
    await player.resume();
    player.append(Buffer.from([0]).toString('base64'));
    player.append(Buffer.from([128, 255, 127]).toString('base64'));
    player.append(Buffer.from([0, 0]).toString('base64'));
    assert.equal(buffers.length, 2);
    assert.equal(buffers[0].rate, 24000);
    assert.deepEqual([...buffers[0].samples], [-1, 32767 / 32768]);
    assert.equal(nodes[1].time, nodes[0].time + buffers[0].duration);
    const finishing = player.finish();
    player.stop();
    await finishing;
    assert.ok(nodes.every((node) => node.stopped));
    assert.equal(closed, 1);
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
});
