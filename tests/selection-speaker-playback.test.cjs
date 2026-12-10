const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const vm = require('node:vm');
const { transformSync } = require('esbuild');

const sourcePath = require.resolve('../apps/service/src/app/automation/selection-speaker/audio.ts');
const compiled = transformSync(readFileSync(sourcePath, 'utf8'), {
  loader: 'ts', format: 'cjs', target: 'node22',
}).code;
const tick = () => new Promise(resolve => setImmediate(resolve));
const deferred = () => {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
};
const chunks = async function* (...values) { yield* values; };

const fixture = ({ backpressure = false, autoClose = true } = {}) => {
  const children = [];
  const spawnCalls = [];
  const spawn = (file, args) => {
    spawnCalls.push({ file, args });
    const child = new EventEmitter();
    child.kills = 0;
    child.stdin = new EventEmitter();
    child.stdin.writes = [];
    child.stdin.write = value => {
      child.stdin.writes.push(Buffer.from(value));
      return !backpressure;
    };
    child.stdin.end = () => {
      child.stdin.ended = true;
      if (autoClose) queueMicrotask(() => {
        child.stdin.emit('close');
        child.emit('close', 0, null);
      });
    };
    child.stdin.destroy = () => {
      child.stdin.destroyed = true;
      queueMicrotask(() => child.stdin.emit('close'));
    };
    child.kill = () => {
      child.kills += 1;
      queueMicrotask(() => child.emit('close', null, 'SIGTERM'));
      return true;
    };
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.stdout.resume = () => { child.stdout.resumed = true; };
    child.stderr.resume = () => { child.stderr.resumed = true; };
    children.push(child);
    return child;
  };
  const module = { exports: {} };
  vm.runInNewContext(compiled, {
    module, exports: module.exports, Buffer, AbortController,
    require: name => {
      if (name === 'node:child_process') return { spawn };
      if (name === 'node:fs') return { existsSync: () => true };
      if (name === 'ffplay-static') return { default: 'ffplay.exe' };
      return require(name);
    },
  }, { filename: sourcePath });
  return { children, spawnCalls, playback: module.exports.createAudioPlayback() };
};

test('short audio flushes at stream end with unchanged PCM24k settings and edge padding', async () => {
  const f = fixture();
  const first = Buffer.alloc(100, 1);
  const second = Buffer.alloc(200, 2);
  await f.playback.play(chunks(first, second));
  assert.equal(f.children.length, 1);
  assert.deepEqual(Array.from(f.spawnCalls[0].args), [
    '-nodisp', '-autoexit', '-loglevel', 'error', '-f', 's16le',
    '-ar', '24000', '-ac', '1', '-probesize', '32', '-analyzeduration', '0', '-i', 'pipe:0',
  ]);
  const child = f.children[0];
  assert.equal(child.stdout.resumed, true);
  assert.equal(child.stderr.resumed, true);
  assert.deepEqual(child.stdin.writes, [Buffer.concat([Buffer.alloc(1920), first, second]), Buffer.alloc(1920)]);
  assert.equal(child.stdin.ended, true);
  assert.equal(child.kills, 0);
});

test('startup begins after only 120ms of PCM and streams later deltas before completion', async () => {
  const f = fixture();
  const gate = deferred();
  const playing = f.playback.play((async function* () {
    yield Buffer.alloc(2880, 1);
    await gate.promise;
    yield Buffer.alloc(2880, 2);
    yield Buffer.alloc(100, 3);
  })());
  await tick();
  assert.equal(f.children.length, 0);
  gate.resolve();
  await playing;
  assert.deepEqual(f.children[0].stdin.writes.map(value => value.length), [7680, 100, 1920]);
});

test('stop before play prevents a late request from consuming audio or launching ffplay', async () => {
  const f = fixture();
  let consumed = false;
  f.playback.stop();
  await f.playback.play((async function* () { consumed = true; yield Buffer.alloc(24000); })());
  assert.equal(consumed, false);
  assert.equal(f.children.length, 0);
});

test('stop interrupts startup buffering and late source completion cannot flush or restart it', async () => {
  const f = fixture();
  const gate = deferred();
  let returned = false;
  const playing = f.playback.play((async function* () {
    try {
      yield Buffer.alloc(100);
      await gate.promise;
      yield Buffer.alloc(24000);
    } finally { returned = true; }
  })());
  await tick();
  f.playback.stop();
  await playing;
  gate.resolve();
  await tick();
  assert.equal(returned, true);
  assert.equal(f.children.length, 0);
});

test('replacing a buffered run cancels its pending input without reviving the stale player', async () => {
  const f = fixture();
  const gate = deferred();
  const oldRun = f.playback.play((async function* () {
    yield Buffer.alloc(100);
    await gate.promise;
    yield Buffer.alloc(24000);
  })());
  await tick();
  await f.playback.play(chunks(Buffer.alloc(200)));
  await oldRun;
  gate.resolve();
  await tick();
  assert.equal(f.children.length, 1);
});

test('stop releases a blocked drain and handles late process and stream errors', async () => {
  const f = fixture({ backpressure: true });
  const playing = f.playback.play(chunks(Buffer.alloc(24000)));
  await tick();
  const child = f.children[0];
  assert.equal(child.stdin.listenerCount('drain'), 1);
  f.playback.stop();
  await playing;
  assert.equal(child.stdin.destroyed, true);
  assert.equal(child.kills, 1);
  assert.equal(child.stdin.listenerCount('drain'), 0);
  for (const emitter of [child, child.stdin, child.stdout, child.stderr]) {
    assert.doesNotThrow(() => emitter.emit('error', new Error('late shutdown error')));
  }
  assert.equal(f.children.length, 1);
});

test('stdin closure, process exit, and stream errors release a blocked drain with useful failures', async context => {
  for (const [name, emit, message] of [
    ['stdin close', child => child.stdin.emit('close'), /input closed/],
    ['process exit', child => child.emit('close', 7, null), /code 7/],
    ['process error', child => child.emit('error', new Error('spawn failed')), /spawn failed/],
    ['stdin error', child => child.stdin.emit('error', new Error('broken pipe')), /broken pipe/],
    ['stdout error', child => child.stdout.emit('error', new Error('stdout failed')), /stdout failed/],
    ['stderr error', child => child.stderr.emit('error', new Error('stderr failed')), /stderr failed/],
  ]) {
    await context.test(name, async () => {
      const f = fixture({ backpressure: true });
      const playing = f.playback.play(chunks(Buffer.alloc(24000)));
      const rejected = assert.rejects(playing, message);
      await tick();
      const child = f.children[0];
      emit(child);
      await rejected;
      assert.equal(child.stdin.listenerCount('drain'), 0);
    });
  }
});

test('stop interrupts the wait for ffplay to close after all PCM has been written', async () => {
  const f = fixture({ autoClose: false });
  const playing = f.playback.play(chunks(Buffer.alloc(100)));
  await tick();
  assert.equal(f.children[0].stdin.ended, true);
  f.playback.stop();
  await playing;
  assert.equal(f.children[0].kills, 1);
});

test('process failure interrupts a stalled audio source and source failure tears down ffplay', async () => {
  const f = fixture();
  const gate = deferred();
  const playing = f.playback.play((async function* () {
    yield Buffer.alloc(24000);
    await gate.promise;
  })());
  const rejected = assert.rejects(playing, /decoder failed/);
  await tick();
  f.children[0].emit('error', new Error('decoder failed'));
  await rejected;
  assert.equal(f.children[0].kills, 1);
  gate.resolve();

  const other = fixture();
  await assert.rejects(other.playback.play((async function* () {
    yield Buffer.alloc(24000);
    throw new Error('audio source failed');
  })()), /audio source failed/);
  assert.equal(other.children[0].kills, 1);
});

test('an empty stream never starts a player', async () => {
  const f = fixture();
  await f.playback.play(chunks(Buffer.alloc(0)));
  assert.equal(f.children.length, 0);
});
