import { Button } from 'antd';
import { Pause, Play, RefreshCw } from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import { useSetState } from 'react-use';
import { useEffect } from 'react';
import { useMemoryGif } from './use-memory-gif';

interface MemoryGifProps { entryId: string; word: string }
export function MemoryGif({ entryId, word }: MemoryGifProps) {
  const image = useMemoryGif(entryId);
  const initialReduced = Boolean(useReducedMotion());
  const [{ motionAllowed, reduced, broken }, setState] = useSetState({ motionAllowed: true, reduced: initialReduced, broken: false });
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setState({ reduced: preference.matches });
    update(); preference.addEventListener('change', update);
    return () => preference.removeEventListener('change', update);
  }, [setState]);
  const paused = reduced || !motionAllowed;
  const failed = image.phase === 'error' || broken;
  return (
    <figure className="m-0 flex w-full max-w-65 flex-col gap-2.5 rounded-lg border border-(--app-border) p-2.5" aria-label={`Memory animation for ${word}`}>
      {image.phase === 'complete' && !broken ? <img className="aspect-square w-full rounded object-contain" width={240} height={240}
        src={paused ? image.previewUrl : image.url} alt={`Generated memory scene for ${word}`} onError={() => setState({ broken: true })} />
        : <div className={`flex ${image.phase === 'loading' ? 'aspect-square' : 'min-h-20'} items-center justify-center p-2.5 text-sm text-(--app-text-secondary)`} role="status">
          {broken ? 'The generated GIF could not be loaded.' : image.message}
        </div>}
      <figcaption className="flex flex-col gap-2.5 text-sm">
        <span>{image.phase === 'complete' && !broken ? paused ? 'Paused · first frame of generated GIF' : 'Generated memory GIF' : 'Word memory GIF'}</span>
        {image.phase === 'complete' && !broken && <Button size="small" icon={paused ? <Play size={14} /> : <Pause size={14} />}
          disabled={Boolean(reduced)} onClick={() => setState({ motionAllowed: !motionAllowed })} aria-pressed={!paused}>
          {reduced ? 'Reduced motion' : paused ? 'Play animation' : 'Pause animation'}</Button>}
        {failed && <Button size="small" icon={<RefreshCw size={14} />} onClick={() => { setState({ broken: false }); image.retry(); }}>Retry memory GIF</Button>}
      </figcaption>
    </figure>
  );
}
