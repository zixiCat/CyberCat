import { useEffect, useMemo, useRef } from 'react';
import { motion } from 'motion/react';
import { useSetState } from 'react-use';
import { PET_POSTER, type PetClip } from './pet-clips';
import { waitForPetVideoFrame } from './pet-video-frame';

export interface PetPlaybackRequest { serial: number; clip: PetClip; loop: boolean }

interface PetVideoProps {
  request: PetPlaybackRequest;
  paused: boolean;
  reducedMotion: boolean;
  facing: 'left' | 'right';
  onEnded: (serial: number) => void;
  onStarted: (request: PetPlaybackRequest, duration: number) => void;
}

export const PetVideo = ({ request, paused, reducedMotion, facing, onEnded, onStarted }: PetVideoProps) => {
  const videos = useRef<Array<HTMLVideoElement | null>>([null, null]);
  const current = useRef(request);
  const pausedRef = useRef(paused);
  const frontRef = useRef<number | null>(null);
  const frameWait = useRef<AbortController>(new AbortController());
  const generation = useRef(0);
  const startedSerial = useRef<number | null>(null);
  const promoting = useRef(new Set<string>());
  const [{ slots, front, failed }, setState] = useSetState({
    slots: [request, null] as Array<PetPlaybackRequest | null>, front: null as number | null, failed: false,
  });
  current.current = request;
  pausedRef.current = paused;
  const slotsRef = useRef(slots);
  slotsRef.current = slots;
  const videoRefs = useMemo(() => [0, 1].map((index) => (element: HTMLVideoElement | null) => {
    const previous = videos.current[index];
    if (previous && previous !== element) {
      previous.pause(); previous.removeAttribute('src'); previous.load();
    }
    videos.current[index] = element;
    const playback = slotsRef.current[index];
    if (element && playback && !element.getAttribute('src')) element.src = playback.clip.src;
  }), []);

  useEffect(() => {
    generation.current++;
    frameWait.current.abort();
    frameWait.current = new AbortController();
    const back = frontRef.current === 0 ? 1 : 0;
    setState((state) => {
      const next = [...state.slots];
      next[back] = request;
      return { slots: next, failed: false };
    });
  }, [request, setState]);

  const promote = async (index: number, playback: PetPlaybackRequest) => {
    const video = videos.current[index];
    if (!video || playback.serial !== current.current.serial || pausedRef.current || slotsRef.current[index]?.serial !== playback.serial) return;
    const version = generation.current;
    const signal = frameWait.current.signal;
    const key = `${index}:${playback.serial}:${version}`;
    if (promoting.current.has(key)) return;
    promoting.current.add(key);
    try {
      await video.play();
      if (signal.aborted) return;
      if (frontRef.current !== index && !await waitForPetVideoFrame(video, signal)) return;
      // A superseded play promise must never pause a slot reused by a newer clip.
      if (version !== generation.current || playback.serial !== current.current.serial || slotsRef.current[index]?.serial !== playback.serial) return;
      if (pausedRef.current) { video.pause(); return; }
      frontRef.current = index;
      setState({ front: index, failed: false });
      if (startedSerial.current !== playback.serial) {
        startedSerial.current = playback.serial;
        onStarted(playback, video.duration);
      }
    } catch {
      if (playback.serial === current.current.serial && version === generation.current) setState({ failed: true });
    } finally {
      promoting.current.delete(key);
    }
  };

  useEffect(() => {
    const index = slots.findIndex((playback) => playback?.serial === current.current.serial);
    const video = videos.current[index];
    const playback = slots[index];
    if (video && playback && playback.serial !== startedSerial.current && video.readyState >= 2) {
      video.currentTime = 0;
      if (!pausedRef.current && !reducedMotion) void promote(index, playback);
    }
    // Reusing a cached clip must restart it even when its src did not change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slots]);

  useEffect(() => {
    if (paused || reducedMotion) {
      generation.current++;
      frameWait.current.abort();
      frameWait.current = new AbortController();
      videos.current.forEach((video) => video?.pause());
    }
    else {
      slots.forEach((playback, index) => {
        if (playback?.serial === current.current.serial && (videos.current[index]?.readyState ?? 0) >= 2) void promote(index, playback);
      });
    }
    // Playback callbacks read the latest request and paused flag through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paused, reducedMotion]);

  const invalidatePlayback = () => {
    generation.current++;
    frameWait.current.abort();
    frameWait.current = new AbortController();
  };
  // Stable ref callbacks release nodes and restore their sources during StrictMode's replay.
  useEffect(() => () => invalidatePlayback(), []);

  return (
    <div className="pet-artwork" aria-hidden="true" data-pet-front={front ?? 'poster'} data-pet-video-error={failed || undefined}>
      <img className="pet-poster" src={PET_POSTER} alt="" hidden={front !== null && !reducedMotion} />
      {[0, 1].map((index) => {
        const playback = slots[index];
        return playback && (
          <motion.video key={index} ref={videoRefs[index]}
            className="pet-video" src={playback.clip.src} muted playsInline preload="auto"
            style={{ scaleX: !playback.clip.noMirror && facing === 'right' ? -1 : 1 }}
            loop={playback.loop} disablePictureInPicture
            initial={false} animate={{ opacity: front === index && !reducedMotion ? 1 : 0 }}
            transition={{ duration: reducedMotion ? 0 : 0.18, ease: 'easeInOut' }}
            onAnimationComplete={() => {
              if (frontRef.current !== index && playback.serial !== current.current.serial
                && slotsRef.current[index]?.serial === playback.serial) videos.current[index]?.pause();
            }}
            onCanPlay={() => { if (!reducedMotion) void promote(index, playback); }}
            onEnded={() => { if (frontRef.current === index && playback.serial === current.current.serial) onEnded(playback.serial); }}
            onError={() => { if (playback.serial === current.current.serial) setState({ failed: true }); }} />
        );
      })}
    </div>
  );
};
