const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const { transformSync } = require('esbuild');

const loadModule = (relativePath, overrides = {}) => {
  const filename = path.resolve(__dirname, relativePath);
  const compiled = transformSync(readFileSync(filename, 'utf8'), {
    loader: 'ts', format: 'cjs', target: 'node22',
  }).code;
  const module = { exports: {} };
  vm.runInNewContext(compiled, {
    module, exports: module.exports, Buffer, AbortController, DOMException,
    performance, setTimeout, clearTimeout, process: { platform: 'win32' },
    require: name => Object.hasOwn(overrides, name) ? overrides[name] : require(name),
  }, { filename });
  return module.exports;
};
const tick = () => new Promise(resolve => setImmediate(resolve));

test('a player failure aborts stalled Realtime generation and removes its listeners immediately', async () => {
  const realtime = new EventEmitter();
  realtime.socket = new EventEmitter();
  realtime.socket.readyState = 1;
  realtime.send = () => undefined;
  realtime.close = () => {
    if (realtime.socket.readyState === 3) return;
    realtime.socket.readyState = 3;
    realtime.socket.emit('close');
  };
  const attachListener = realtime.on.bind(realtime);
  realtime.on = (name, listener) => {
    attachListener(name, listener);
    if (name === 'event') queueMicrotask(() => realtime.emit('event', {
      type: 'response.output_audio.delta', delta: Buffer.alloc(24000).toString('base64'),
    }));
    return realtime;
  };

  let child;
  let resolveSpawned;
  const spawned = new Promise(resolve => { resolveSpawned = resolve; });
  const { createAudioPlayback } = loadModule('../apps/service/src/app/automation/selection-speaker/audio.ts', {
    'ffplay-static': { default: 'fixture-ffplay.exe' },
    'node:fs': { existsSync: () => true },
    'node:child_process': { spawn: () => {
      child = new EventEmitter();
      child.stdin = new EventEmitter();
      child.stdin.write = () => true;
      child.stdin.destroy = () => queueMicrotask(() => child.stdin.emit('close'));
      child.kill = () => {
        queueMicrotask(() => child.emit('close', null, 'SIGTERM'));
        return true;
      };
      child.stdout = new EventEmitter();
      child.stderr = new EventEmitter();
      child.stdout.resume = child.stderr.resume = () => undefined;
      resolveSpawned();
      return child;
    } },
  });
  const { streamRealtimeSpeech } = loadModule('../apps/service/src/app/automation/selection-speaker/realtime-speech.ts');
  let synthesisSignal;
  let onKeyDown;
  let stoppedListening = false;
  const errors = [];
  const plugin = loadModule('../apps/service/src/app/plugins/selection-speaker.ts', {
    '../automation/selection-speaker': {
      createAudioPlayback,
      readSelectionSpeakerConfig: () => ({
        apiKey: 'fixture-key', baseUrl: 'https://example.test/v1', model: 'fixture-model',
        voice: 'marin', shortcut: 'Ctrl+Shift+0', maxInputLength: 600,
      }),
      parseHotkey: shortcut => ({ shortcut }),
      matchesHotkey: () => true,
      getGlobalSelectedText: async () => 'Read this exactly.',
      registerGlobalKeydownListener: listener => {
        onKeyDown = listener;
        return () => { stoppedListening = true; };
      },
      synthesizeSpeech: async (_config, text, signal) => {
        synthesisSignal = signal;
        return streamRealtimeSpeech(realtime, text, 'marin', signal, undefined, 2000);
      },
    },
  }).default;
  const app = require('fastify')();
  app.log.error = (...args) => errors.push(args);
  try {
    await app.register(plugin);
    await app.ready();
    const handlingHotkey = onKeyDown({});
    await spawned;
    await tick();
    assert.equal(synthesisSignal.aborted, false);
    assert.equal(realtime.socket.readyState, 1);
    const decoderError = new Error('Fixture decoder failed');
    child.emit('error', decoderError);
    await handlingHotkey;
    await tick();
    assert.equal(synthesisSignal.aborted, true, 'player errors must also cancel the provider request');
    assert.equal(realtime.socket.readyState, 3, 'do not wait for another audio delta or the provider timeout');
    assert.equal(realtime.listenerCount('event'), 0);
    assert.equal(realtime.listenerCount('error'), 0);
    assert.equal(errors.length, 1);
    assert.equal(errors[0][0].err, decoderError, 'preserve the useful playback error before cleanup aborts');
  } finally {
    realtime.close();
    await app.close();
    await tick();
  }
  assert.equal(stoppedListening, true);
});
