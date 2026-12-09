import { useEffect, useRef } from 'react';
import { useSetState } from 'react-use';
import { SSE, type SSEvent } from 'sse.js';
import { apiBaseUrl } from '../../api-base-url';
import { createPcmPlayer } from './pcm-player';
import { petEvents, type PetActivityResult } from '../pet/pet-activity';

interface ActivePlayback {
  text: string;
  stop: (result?: PetActivityResult) => void;
}

const errorMessage = (event: SSEvent) => {
  try {
    const data = JSON.parse(String(event.data)) as { message?: string };
    if (typeof data.message === 'string' && data.message) return data.message;
  } catch { /* Connection errors have no JSON payload. */ }
  return 'Could not play audio. Check your connection and try again.';
};

export const useSpeechPlayback = (scope: string, onError: (message: string) => void) => {
  const active = useRef<ActivePlayback | null>(null);
  const [{ activeText }, setState] = useSetState<{ activeText: string | null }>({ activeText: null });

  useEffect(() => () => {
    active.current?.stop();
    active.current = null;
  }, [scope]);

  const speak = (text: string) => {
    const repeat = active.current?.text === text;
    active.current?.stop();
    active.current = null;
    setState({ activeText: null });
    if (repeat) return;

    const activityId = petEvents.start('speech', 'speaking');
    let stopPlayer: (() => void) | undefined;
    try {
      // Resume synchronously from the click so browser autoplay policies allow it.
      const player = createPcmPlayer();
      stopPlayer = player.stop;
      const resumed = player.resume();
      void resumed.catch(() => undefined);
      const source = new SSE(`${apiBaseUrl}/speech/stream`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
        payload: JSON.stringify({ text }),
        start: false,
      });
      let completed = false;
      let settled = false;
      let receivedAudio = false;
      const timeout = window.setTimeout(() => fail('Audio generation timed out. Try again.'), 120_000);
      const playback: ActivePlayback = {
        text,
        stop: (result = 'cancelled') => {
          if (settled) return;
          settled = true;
          petEvents.finish('speech', activityId, result);
          window.clearTimeout(timeout);
          if (active.current === playback) {
            active.current = null;
            setState({ activeText: null });
          }
          source.close();
          player.stop();
        },
      };
      const fail = (message: string) => {
        if (active.current !== playback) return;
        playback.stop('error');
        onError(message);
      };
      active.current = playback;
      setState({ activeText: text });
      source.addEventListener('audio', (event: SSEvent) => {
        if (active.current !== playback || completed) return;
        try {
          const { data } = JSON.parse(String(event.data)) as { data: string };
          if (typeof data !== 'string' || !data) throw new Error('Missing audio data');
          player.append(data);
          receivedAudio = true;
        } catch {
          fail('The audio stream could not be played. Try again.');
        }
      });
      source.addEventListener('complete', () => {
        if (active.current !== playback || completed) return;
        completed = true;
        window.clearTimeout(timeout);
        source.close();
        if (!receivedAudio) {
          fail('No audio was returned. Try again.');
          return;
        }
        void player.finish().then(() => {
          if (active.current === playback) playback.stop('success');
        }).catch((error: Error) => fail(error.message));
      });
      source.addEventListener('error', (event: SSEvent) => {
        if (!completed) fail(errorMessage(event));
      });
      source.addEventListener('readystatechange', () => {
        if (source.readyState === SSE.CLOSED && !completed) fail('The audio connection closed before playback finished. Try again.');
      });
      void resumed.then(() => {
        if (active.current === playback) source.stream();
      }).catch(() => fail('Audio playback is unavailable. Check your browser audio settings.'));
    } catch {
      stopPlayer?.();
      petEvents.finish('speech', activityId, 'error');
      onError('Audio playback is unavailable in this browser.');
    }
  };

  return { speak, activeText };
};
