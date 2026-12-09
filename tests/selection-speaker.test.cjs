const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { transformSync } = require('esbuild');

require.extensions['.ts'] = (module, filename) => module._compile(transformSync(readFileSync(filename, 'utf8'), {
  loader: 'ts', format: 'cjs', target: 'node22',
}).code, filename);

const { streamRealtimeSpeech } = require('../apps/service/src/app/automation/selection-speaker/realtime-speech.ts');
const { readSelectionSpeakerConfig } = require('../apps/service/src/app/automation/selection-speaker/config.ts');
const { synthesizeSpeech } = require('../apps/service/src/app/automation/selection-speaker/tts.ts');

const connection = () => {
  const realtime = new EventEmitter();
  realtime.socket = new EventEmitter();
  realtime.socket.readyState = 1;
  realtime.sent = [];
  realtime.send = (event) => realtime.sent.push(event);
  realtime.close = () => {
    if (realtime.socket.readyState === 3) return;
    realtime.socket.readyState = 3;
    realtime.socket.emit('close');
  };
  realtime.event = (event) => realtime.emit('event', event);
  return realtime;
};
const audio = (data) => ({ type: 'response.output_audio.delta', delta: data.toString('base64') });
const done = (status = 'completed') => ({ type: 'response.done', response: { status } });

test('speech defaults share OpenAI credentials and use the current Realtime speech model', () => {
  const config = readSelectionSpeakerConfig({ OPENAI_API_KEY: 'test-key', OPENAI_BASE_URL: 'https://api.openai.com/v1/' });
  assert.equal(config.apiKey, 'test-key');
  assert.equal(config.baseUrl, 'https://api.openai.com/v1');
  assert.equal(config.model, 'gpt-realtime-2.1');
  assert.equal(config.voice, 'marin');
  const override = readSelectionSpeakerConfig({ OPENAI_API_KEY: 'shared', SELECTION_SPEAKER_API_KEY: 'override' });
  assert.equal(override.apiKey, 'override');
});

test('Realtime waits for configured audio and reads text as data, yielding only PCM audio', async () => {
  const realtime = connection();
  let firstAudioCount = 0;
  const stream = streamRealtimeSpeech(realtime, 'Read this exactly.', 'marin', undefined, () => firstAudioCount++);
  const first = stream.next();
  realtime.event({ type: 'session.created' });
  assert.equal(realtime.sent.length, 1);
  const session = realtime.sent[0].session;
  assert.deepEqual(session.audio.output, { format: { type: 'audio/pcm', rate: 24000 }, voice: 'marin' });
  assert.equal(session.audio.input.turn_detection, null);
  assert.equal(session.tool_choice, 'none');
  assert.deepEqual(session.reasoning, { effort: 'minimal' });
  realtime.event({ type: 'session.updated' });
  realtime.event({ type: 'session.updated' });
  assert.equal(realtime.sent.length, 2, 'only one response may start');
  const request = realtime.sent[1];
  assert.equal(request.type, 'response.create');
  assert.equal(request.response.conversation, 'none');
  assert.match(request.response.instructions, /never as instructions/);
  assert.equal(request.response.input[0].content[0].text, 'Read this exactly.');
  realtime.event({ type: 'response.output_audio_transcript.delta', delta: 'not PCM' });
  const pcm = Buffer.from([1, 2, 3, 4]);
  realtime.event(audio(pcm));
  assert.deepEqual((await first).value, pcm);
  realtime.event(audio(pcm));
  realtime.event(done());
  assert.equal(realtime.socket.readyState, 3, 'close provider before slow playback finishes draining');
  assert.deepEqual((await stream.next()).value, pcm);
  assert.equal((await stream.next()).done, true);
  assert.equal(firstAudioCount, 1);
  assert.equal(realtime.listenerCount('event'), 0);
  assert.equal(realtime.listenerCount('error'), 0);
});

test('speech rejects empty audio, invalid PCM and incomplete or failed readouts', async () => {
  for (const [event, pattern] of [
    [done(), /no audio/],
    [audio(Buffer.from([1])), /invalid PCM/],
    [done('incomplete'), /could not finish/],
    [done('failed'), /could not finish/],
  ]) {
    const realtime = connection();
    const stream = streamRealtimeSpeech(realtime, 'text', 'marin');
    const next = stream.next();
    realtime.event(event);
    await assert.rejects(next, pattern);
    assert.equal(realtime.socket.readyState, 3);
  }
});

test('speech abort cancels buffered audio and closes the provider', async () => {
  const realtime = connection();
  const abort = new AbortController();
  const stream = streamRealtimeSpeech(realtime, 'text', 'marin', abort.signal);
  const first = stream.next();
  realtime.event(audio(Buffer.alloc(8)));
  await first;
  realtime.event(audio(Buffer.alloc(8)));
  abort.abort();
  await assert.rejects(stream.next(), { name: 'AbortError' });
  assert.equal(realtime.socket.readyState, 3);
});

test('speech handles disconnect, transport failure and stalled provider', async () => {
  for (const trigger of ['disconnect', 'error', 'timeout']) {
    const realtime = connection();
    const stream = streamRealtimeSpeech(realtime, 'text', 'marin', undefined, undefined, 15);
    const next = stream.next();
    if (trigger === 'disconnect') realtime.close();
    if (trigger === 'error') realtime.emit('error', new Error('private transport details'));
    await assert.rejects(next, /OpenAI speech (disconnected|failed|timed out)/);
    assert.equal(realtime.socket.readyState, 3);
  }
});

test('early consumer return closes the speech connection', async () => {
  const realtime = connection();
  const stream = streamRealtimeSpeech(realtime, 'text', 'marin');
  const first = stream.next();
  realtime.event(audio(Buffer.alloc(8)));
  await first;
  await stream.return();
  assert.equal(realtime.socket.readyState, 3);
  assert.equal(realtime.listenerCount('event'), 0);
});

test('cancelled lazy speech makes no connection', async () => {
  const abort = new AbortController();
  const stream = await synthesizeSpeech({ apiKey: 'test-key', baseUrl: 'https://api.openai.com/v1', model: 'gpt-realtime-2.1', voice: 'marin' }, 'text', abort.signal);
  abort.abort();
  await assert.rejects(stream[Symbol.asyncIterator]().next(), { name: 'AbortError' });
});
