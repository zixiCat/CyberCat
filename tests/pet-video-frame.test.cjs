const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { transformSync } = require('esbuild');
require.extensions['.ts'] = (module, filename) => module._compile(transformSync(readFileSync(filename, 'utf8'), {
  loader: 'ts', format: 'cjs', target: 'node22',
}).code, filename);
const { waitForPetVideoFrame } = require('../apps/web/src/app/features/pet/pet-video-frame.ts');

class Video extends EventTarget {
  readyState = 2;
  callbacks = new Map();
  serial = 0;
  requestVideoFrameCallback(callback) { this.callbacks.set(++this.serial, callback); return this.serial; }
  cancelVideoFrameCallback(id) { this.callbacks.delete(id); }
  present() { for (const [id, callback] of [...this.callbacks]) { this.callbacks.delete(id); callback(); } }
}

test('a clip stays pending until a decoded video frame is presented', async () => {
  const video = new Video();
  let settled = false;
  const frame = waitForPetVideoFrame(video, new AbortController().signal).then(ready => { settled = true; return ready; });
  await Promise.resolve();
  assert.equal(settled, false, 'readyState alone must not replace the visible clip');
  video.present();
  assert.equal(await frame, true);
  assert.equal(video.callbacks.size, 0);
});

test('superseded or paused requests cancel the pending frame without promoting it', async () => {
  const video = new Video();
  const old = new AbortController();
  const oldFrame = waitForPetVideoFrame(video, old.signal);
  old.abort();
  assert.equal(await oldFrame, false);
  assert.equal(video.callbacks.size, 0);
  const currentFrame = waitForPetVideoFrame(video, new AbortController().signal);
  video.present();
  assert.equal(await currentFrame, true);
  assert.equal(await waitForPetVideoFrame(video, old.signal), false);
});

test('decode errors and frames without image data cannot displace the current clip', async () => {
  const video = new Video();
  const failed = waitForPetVideoFrame(video, new AbortController().signal);
  video.dispatchEvent(new Event('error'));
  assert.equal(await failed, false);
  assert.equal(video.callbacks.size, 0);
  video.readyState = 1;
  const empty = waitForPetVideoFrame(video, new AbortController().signal);
  video.present();
  assert.equal(await empty, false);
});

test('older browsers allow a paint before the handoff and cancel fallback callbacks', async () => {
  const frames = new Map();
  let id = 0;
  const originalRequest = global.requestAnimationFrame;
  const originalCancel = global.cancelAnimationFrame;
  global.requestAnimationFrame = callback => { frames.set(++id, callback); return id; };
  global.cancelAnimationFrame = handle => frames.delete(handle);
  const paint = () => { const [handle, callback] = frames.entries().next().value; frames.delete(handle); callback(); };
  try {
    const video = new Video();
    video.requestVideoFrameCallback = undefined;
    let settled = false;
    const pending = waitForPetVideoFrame(video, new AbortController().signal).then(ready => { settled = true; return ready; });
    paint();
    await Promise.resolve();
    assert.equal(settled, false);
    paint();
    assert.equal(await pending, true);
    const controller = new AbortController();
    const cancelled = waitForPetVideoFrame(video, controller.signal);
    controller.abort();
    assert.equal(await cancelled, false);
    assert.equal(frames.size, 0);
  } finally {
    global.requestAnimationFrame = originalRequest;
    global.cancelAnimationFrame = originalCancel;
  }
});
