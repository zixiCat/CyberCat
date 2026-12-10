import { useEffect, useRef } from 'react';
import { useSetState } from 'react-use';
import { createPcmPlayer } from './pcm-player';
import { createSpeechStream, type SpeechStream } from './speech-stream';
import { petEvents, type PetActivityResult } from '../pet/pet-activity';

interface ActivePlayback {
  text: string;
  stop: (result?: PetActivityResult) => void;
}

export const useSpeechPlayback = (scope: string, onError: (message: string) => void, preloadText?: string) => {
  const active = useRef<ActivePlayback | null>(null);
  const prepared = useRef<{ text: string; stream: SpeechStream } | null>(null);
  const preloadTimer = useRef<number | undefined>(undefined);
  const [{ activeText, loading }, setState] = useSetState<{ activeText: string | null; loading: boolean }>({ activeText: null, loading: false });

  useEffect(() => () => {
    active.current?.stop();
    active.current = null;
  }, [scope]);

  useEffect(() => {
    if (!preloadText || preloadText.length > 240) return;
    let candidate: SpeechStream | undefined;
    // Let immediate navigation settle before preparing one bounded short readout.
    const timer = window.setTimeout(() => {
      preloadTimer.current = undefined;
      if (active.current?.text === preloadText) return;
      try {
        candidate = createSpeechStream(preloadText);
        prepared.current = { text: preloadText, stream: candidate };
      } catch { /* On-demand playback still works if preparation is unavailable. */ }
    }, 250);
    preloadTimer.current = timer;
    return () => {
      window.clearTimeout(timer);
      // A claimed stream belongs to active playback, not this effect.
      if (prepared.current?.stream === candidate) {
        prepared.current = null;
        candidate?.cancel();
      }
    };
  }, [scope, preloadText]);

  const speak = (text: string) => {
    window.clearTimeout(preloadTimer.current);
    preloadTimer.current = undefined;
    const repeat = active.current?.text === text;
    active.current?.stop();
    active.current = null;
    setState({ activeText: null, loading: false });
    if (repeat) return;

    const activityId = petEvents.start('speech', 'speaking');
    let stopPlayer: (() => void) | undefined;
    let stream: SpeechStream | undefined;
    try {
      const player = createPcmPlayer();
      stopPlayer = player.stop;
      const resumed = player.resume();
      void resumed.catch(() => undefined);
      if (prepared.current?.text === text && prepared.current.stream.available()) {
        stream = prepared.current.stream;
        prepared.current = null;
      } else {
        prepared.current?.stream.cancel();
        prepared.current = null;
        stream = createSpeechStream(text);
      }
      let settled = false;
      let receivedAudio = false;
      const playback: ActivePlayback = {
        text,
        stop: (result = 'cancelled') => {
          if (settled) return;
          settled = true;
          petEvents.finish('speech', activityId, result);
          if (active.current === playback) {
            active.current = null;
            setState({ activeText: null, loading: false });
          }
          stream?.cancel();
          player.stop();
        },
      };
      const fail = (message: string) => {
        if (active.current !== playback) return;
        playback.stop('error');
        onError(message);
      };
      active.current = playback;
      setState({ activeText: text, loading: true });
      stream.subscribe({
        audio: (data) => {
          if (active.current !== playback) return;
          try {
            player.append(data);
            if (!receivedAudio) setState({ loading: false });
            receivedAudio = true;
          } catch { fail('The audio stream could not be played. Try again.'); }
        },
        complete: () => {
          if (active.current !== playback) return;
          if (!receivedAudio) { fail('No audio was returned. Try again.'); return; }
          void player.finish().then(() => {
            if (active.current === playback) playback.stop('success');
          }).catch((error: Error) => fail(error.message));
        },
        error: fail,
      });
      void resumed.catch(() => fail('Audio playback is unavailable. Check your browser audio settings.'));
    } catch {
      if (active.current) active.current.stop('error');
      else { stream?.cancel(); stopPlayer?.(); petEvents.finish('speech', activityId, 'error'); }
      onError('Audio playback is unavailable in this browser.');
    }
  };

  return { speak, activeText, loading };
};
