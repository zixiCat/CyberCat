import { motion } from 'motion/react';

interface PetStatusBubbleProps {
  status: string;
  reducedMotion: boolean;
}

export const PetStatusBubble = ({ status, reducedMotion }: PetStatusBubbleProps) => (
  <motion.div className="pet-status" style={{ x: '-50%' }} role="status"
    initial={{ opacity: 0, y: reducedMotion ? 0 : 5, scale: reducedMotion ? 1 : 0.92 }}
    animate={{ opacity: 1, y: 0, scale: 1 }}
    exit={{ opacity: 0, y: reducedMotion ? 0 : -2, scale: reducedMotion ? 1 : 0.96 }}
    transition={{ duration: reducedMotion ? 0 : 0.2, ease: 'easeOut' }}>
    <svg className="pet-status-cloud" viewBox="0 0 180 68" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <path vectorEffect="non-scaling-stroke" d="M25 22C22 11 35 5 47 10C53 0 72 1 80 9C90 2 108 4 113 14C127 7 143 13 144 24C161 22 174 35 163 46C166 59 150 66 137 59C127 69 111 67 104 61C93 69 76 67 69 60C55 68 41 63 37 55C21 61 8 51 13 40C3 31 12 20 25 22Z" />
    </svg>
    <span className="pet-status-text">{status}</span>
    <span className="pet-status-dot pet-status-dot-near" aria-hidden="true" />
    <span className="pet-status-dot pet-status-dot-far" aria-hidden="true" />
  </motion.div>
);
