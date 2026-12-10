import { Button } from 'antd';
import { LoaderCircle, Square, Volume2 } from 'lucide-react';
import { motion } from 'motion/react';

interface SpeechPlaybackButtonProps {
  active: boolean;
  loading: boolean;
  label: string;
  onClick: () => void;
}

export const SpeechPlaybackButton = ({ active, loading, label, onClick }: SpeechPlaybackButtonProps) => (
  <Button className="size-8! shrink-0" onClick={onClick}
    aria-label={active ? loading ? 'Cancel audio generation' : 'Stop audio' : label}
    aria-pressed={active} aria-busy={active && loading}
    icon={active ? loading
      ? <motion.span className="inline-flex" animate={{ rotate: 360 }} transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}>
          <LoaderCircle size={16} aria-hidden="true" />
        </motion.span>
      : <Square size={16} aria-hidden="true" />
      : <Volume2 size={16} aria-hidden="true" />} />
);
