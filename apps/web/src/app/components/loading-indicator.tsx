import { Spin } from 'antd';
import { LoaderCircle } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';

interface LoadingIndicatorProps {
  className?: string;
  size?: number;
}

export const LoadingIndicator = ({ className = '', size = 20 }: LoadingIndicatorProps) => {
  const reducedMotion = useReducedMotion();
  return (
    <span className={`inline-flex! items-center justify-center ${className}`} aria-hidden="true">
      <motion.span className="inline-flex" animate={{ rotate: reducedMotion ? 0 : 360 }}
        transition={{ duration: 0.9, repeat: Infinity, ease: 'linear' }}>
        <LoaderCircle size={size} strokeWidth={1.75} />
      </motion.span>
    </span>
  );
};

interface ResultLoadingProps {
  label: string;
}

export const ResultLoading = ({ label }: ResultLoadingProps) => (
  <div className="flex h-50 items-center justify-center" role="status" aria-label={label}>
    <Spin />
  </div>
);
