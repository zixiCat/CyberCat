import { SSE, type SSEvent } from 'sse.js';
import { apiBaseUrl } from '../../api-base-url';

interface SpeechListener {
  audio: (data: string) => void;
  complete: () => void;
  error: (message: string) => void;
}

export interface SpeechStream {
  subscribe: (listener: SpeechListener) => void;
  cancel: () => void;
  available: () => boolean;
}

const errorMessage = (event: SSEvent) => {
  try {
    const data = JSON.parse(String(event.data)) as { message?: string };
    if (typeof data.message === 'string' && data.message) return data.message;
  } catch { /* Transport errors have no JSON payload. */ }
  return 'Could not play audio. Check your connection and try again.';
};

// A single consumer can attach while generation is still running. No audio device
// is opened until Play; preloaded chunks and subsequent deltas use the same stream.
export const createSpeechStream = (text: string): SpeechStream => {
  const source = new SSE(`${apiBaseUrl}/speech/stream`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
    payload: JSON.stringify({ text }), start: false,
  });
  let listener: SpeechListener | undefined;
  let completed = false;
  let cancelled = false;
  let failure = '';
  let bufferedBytes = 0;
  let pending: string[] = [];
  const timeout = window.setTimeout(() => fail('Audio generation timed out. Try again.'), 120_000);
  const fail = (message: string) => {
    if (completed || cancelled || failure) return;
    failure = message;
    pending = [];
    window.clearTimeout(timeout);
    source.close();
    listener?.error(message);
  };
  source.addEventListener('audio', (event: SSEvent) => {
    if (completed || cancelled || failure) return;
    try {
      const { data } = JSON.parse(String(event.data)) as { data: string };
      if (typeof data !== 'string' || !data) throw new Error('Missing audio data');
      if (listener) listener.audio(data);
      else {
        bufferedBytes += data.length;
        if (bufferedBytes > 1_400_000) throw new Error('Prepared audio exceeded its memory limit');
        pending.push(data);
      }
    } catch { fail('The audio stream could not be played. Try again.'); }
  });
  source.addEventListener('complete', () => {
    if (completed || cancelled || failure) return;
    completed = true;
    window.clearTimeout(timeout);
    source.close();
    listener?.complete();
  });
  source.addEventListener('error', (event: SSEvent) => fail(errorMessage(event)));
  source.addEventListener('readystatechange', () => {
    if (source.readyState === SSE.CLOSED) fail('The audio connection closed before playback finished. Try again.');
  });
  try { source.stream(); }
  catch { fail('Could not connect to the audio service. Try again.'); }
  return {
    available: () => !cancelled && !failure,
    subscribe: (next) => {
      if (cancelled) return;
      if (listener) throw new Error('Audio already has a listener');
      listener = next;
      if (failure) { next.error(failure); return; }
      const chunks = pending;
      pending = [];
      bufferedBytes = 0;
      for (const data of chunks) {
        if (cancelled) return;
        next.audio(data);
      }
      if (completed && !cancelled) next.complete();
    },
    cancel: () => {
      cancelled = true;
      pending = [];
      listener = undefined;
      window.clearTimeout(timeout);
      source.close();
    },
  };
};
