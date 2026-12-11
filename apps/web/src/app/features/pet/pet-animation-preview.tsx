import { Alert, Button } from 'antd';
import { useEffect, useRef } from 'react';
import { useReducedMotion } from 'motion/react';
import { useSetState } from 'react-use';
import { PET_POSTER, type PetClip } from './pet-clips';
import { petCategoryLabel } from './pet-library';

interface PetAnimationPreviewProps { clip: PetClip }

export const PetAnimationPreview = ({ clip }: PetAnimationPreviewProps) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const reducedMotion = useReducedMotion();
  const [{ playing, failed }, setState] = useSetState({ playing: !reducedMotion, failed: false });

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let active = true;
    if (playing) void video.play().catch(() => { if (active) setState({ playing: false }); });
    else video.pause();
    return () => { active = false; video.pause(); };
  }, [clip.src, playing, setState]);

  return (
    <section aria-label="Selected animation preview" className="pet-library-preview flex flex-col items-center gap-2.5 rounded-xl p-2.5 text-center">
      <div className="pet-library-stage">
        {failed ? <img src={PET_POSTER} alt="Fish girl" className="h-full w-full object-contain" />
          : <video key={clip.src} ref={videoRef} src={clip.src} muted playsInline loop preload="auto"
              className="pet-library-video" aria-label={`${clip.label} animation preview`}
              onError={() => setState({ failed: true, playing: false })} />}
      </div>
      <p className="m-0 font-medium wrap-anywhere">{clip.label}</p>
      <p className="m-0 text-(--app-text-secondary)">
        {petCategoryLabel(clip.category)}{clip.duration ? ` · ${clip.duration.toFixed(1)} s` : ''}
      </p>
      <Button className="operation-button" disabled={failed} aria-pressed={playing}
        onClick={() => setState({ playing: !playing })}>{playing ? 'Pause preview' : 'Play preview'}</Button>
      {failed && <Alert type="error" title="Preview unavailable" description="Choose another animation or try syncing again." />}
    </section>
  );
};
