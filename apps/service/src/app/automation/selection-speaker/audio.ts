import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync } from 'node:fs';
import ffplayStatic = require('ffplay-static');

const PCM_SAMPLE_RATE = 24_000;
const PCM_CHANNEL_COUNT = 1;
const PCM_BITS_PER_SAMPLE = 16;
const STARTUP_BUFFER_MS = 120;
const EDGE_PADDING_MS = 40;

const PCM_BYTES_PER_SAMPLE = PCM_BITS_PER_SAMPLE / 8;
const PCM_BYTES_PER_SECOND = PCM_SAMPLE_RATE * PCM_CHANNEL_COUNT * PCM_BYTES_PER_SAMPLE;
const STARTUP_BUFFER_BYTES = PCM_BYTES_PER_SECOND * STARTUP_BUFFER_MS / 1_000;
const EDGE_SILENCE = Buffer.alloc(PCM_BYTES_PER_SECOND * EDGE_PADDING_MS / 1_000);

const getFfplayPath = (): string => {
  const packagedPath = ffplayStatic.default.replace(/\.asar([\\/])/, '.asar.unpacked$1');
  return existsSync(packagedPath) ? packagedPath : ffplayStatic.default;
};

type PlaybackProcess = {
  child: ChildProcessWithoutNullStreams;
  finished: Promise<void>;
  inputEnded: boolean;
  closed: boolean;
  closing: boolean;
};

const startFfplay = (controller: AbortController): PlaybackProcess => {
  const playbackProcess = spawn(getFfplayPath(), [
    '-nodisp',
    '-autoexit',
    '-loglevel', 'error',
    '-f', 's16le',
    '-ar', String(PCM_SAMPLE_RATE),
    '-ac', String(PCM_CHANNEL_COUNT),
    '-probesize', '32',
    '-analyzeduration', '0',
    '-i', 'pipe:0',
  ]);

  let resolveFinished!: () => void;
  const player: PlaybackProcess = {
    child: playbackProcess,
    finished: new Promise<void>((resolve) => { resolveFinished = resolve; }),
    inputEnded: false,
    closed: false,
    closing: false,
  };
  const onError = (error: Error): void => { controller.abort(error); };

  playbackProcess.on('error', onError);
  playbackProcess.stdin.on('error', onError);
  playbackProcess.stdout.on('error', onError);
  playbackProcess.stderr.on('error', onError);
  playbackProcess.stdin.on('close', () => {
    if (!player.inputEnded) {
      controller.abort(new Error('Audio playback input closed before the audio stream completed.'));
    }
  });
  playbackProcess.on('close', (exitCode, signal) => {
    player.closed = true;
    if (exitCode !== 0 || signal) {
      controller.abort(new Error(`Audio playback exited with ${signal ? `signal ${signal}` : `code ${exitCode}`}.`));
    } else if (!player.inputEnded) {
      controller.abort(new Error('Audio playback stopped before the audio stream completed.'));
    }
    resolveFinished();
  });

  playbackProcess.stdout.resume();
  playbackProcess.stderr.resume();
  return player;
};

const interruptible = <T>(operation: Promise<T>, signal: AbortSignal): Promise<T> => {
  return new Promise<T>((resolve, reject) => {
    const onAbort = (): void => { reject(signal.reason); };
    operation.then(
      (value) => { signal.removeEventListener('abort', onAbort); resolve(value); },
      (error) => { signal.removeEventListener('abort', onAbort); reject(error); }
    );
    if (signal.aborted) onAbort();
    else signal.addEventListener('abort', onAbort, { once: true });
  });
};

const writePcm = (player: PlaybackProcess, pcm: Buffer, signal: AbortSignal): Promise<void> => {
  signal.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    const stdin = player.child.stdin;
    const finish = (error?: unknown): void => {
      stdin.removeListener('drain', onDrain);
      signal.removeEventListener('abort', onAbort);
      if (error) reject(error);
      else resolve();
    };
    const onDrain = (): void => { finish(); };
    const onAbort = (): void => { finish(signal.reason); };
    stdin.once('drain', onDrain);
    signal.addEventListener('abort', onAbort, { once: true });
    try {
      if (stdin.write(pcm)) finish();
    } catch (error) {
      finish(error);
    }
  });
};

export const extractPcm16 = (audioData: Buffer): Buffer => {
  const isWav =
    audioData.length >= 12 &&
    audioData.toString('ascii', 0, 4) === 'RIFF' &&
    audioData.toString('ascii', 8, 12) === 'WAVE';

  if (!isWav) {
    return audioData;
  }

  let offset = 12;
  while (offset + 8 <= audioData.length) {
    const chunkName = audioData.toString('ascii', offset, offset + 4);
    const chunkSize = audioData.readUInt32LE(offset + 4);
    const chunkStart = offset + 8;

    if (chunkName === 'data') {
      return audioData.subarray(chunkStart, Math.min(chunkStart + chunkSize, audioData.length));
    }

    offset = chunkStart + chunkSize + (chunkSize % 2);
  }

  throw new Error('WAV audio delta has no data chunk.');
};

export type AudioPlayback = {
  play: (audioChunks: AsyncIterable<Buffer>) => Promise<void>;
  stop: () => void;
};

export const createAudioPlayback = (): AudioPlayback => {
  type PlaybackRun = { controller: AbortController; player: PlaybackProcess | null; canceled: boolean };
  let activeRun: PlaybackRun | null = null;
  let stopped = false;

  const closePlayer = (player: PlaybackProcess | null): void => {
    if (!player || player.closed || player.closing) return;
    player.closing = true;
    player.child.stdin.destroy();
    player.child.kill();
  };

  const cancel = (run: PlaybackRun | null): void => {
    if (!run) return;
    run.canceled = true;
    run.controller.abort();
    closePlayer(run.player);
  };

  const stop = (): void => {
    stopped = true;
    cancel(activeRun);
  };

  const play = async (audioChunks: AsyncIterable<Buffer>): Promise<void> => {
    if (stopped) return;
    cancel(activeRun);
    const run: PlaybackRun = { controller: new AbortController(), player: null, canceled: false };
    activeRun = run;
    const signal = run.controller.signal;
    const iterator = audioChunks[Symbol.asyncIterator]();
    let streamCompleted = false;

    let bufferedBytes = 0;
    let startupChunks: Buffer[] = [];

    const flushStartup = async (): Promise<void> => {
      signal.throwIfAborted();
      run.player = startFfplay(run.controller);
      await writePcm(run.player, Buffer.concat([EDGE_SILENCE, ...startupChunks]), signal);
      startupChunks = [];
    };

    try {
      while (true) {
        const next = await interruptible(iterator.next(), signal);
        signal.throwIfAborted();
        if (next.done) {
          streamCompleted = true;
          break;
        }
        const pcm = extractPcm16(next.value);
        if (pcm.length === 0) continue;

        if (!run.player) {
          startupChunks.push(pcm);
          bufferedBytes += pcm.length;
          if (bufferedBytes >= STARTUP_BUFFER_BYTES) await flushStartup();
        } else {
          await writePcm(run.player, pcm, signal);
        }
      }

      if (!run.player && startupChunks.length > 0) await flushStartup();
      if (!run.player) return;
      await writePcm(run.player, EDGE_SILENCE, signal);
      run.player.inputEnded = true;
      run.player.child.stdin.end();
      await interruptible(run.player.finished, signal);
    } catch (error) {
      if (!run.canceled) throw error;
    } finally {
      closePlayer(run.player);
      if (!streamCompleted) {
        try {
          void Promise.resolve(iterator.return?.()).catch(() => undefined);
        } catch { /* The source may already have failed or closed. */ }
      }
      if (activeRun === run) activeRun = null;
    }
  };

  return { play, stop };
};
