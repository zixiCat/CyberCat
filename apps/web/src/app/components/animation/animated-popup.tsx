import { motion, useReducedMotion, type HTMLMotionProps } from 'motion/react';
import type { CSSProperties } from 'react';
import { POPUP_CLOSE_TRANSITION, POPUP_OPEN_TRANSITION, notifyAnimationComplete } from './motion-settings';

export interface AnimatedPopupProps extends HTMLMotionProps<'div'> {
  open?: boolean;
  origin?: CSSProperties['transformOrigin'];
  offsetY?: number;
}

export const AnimatedPopup = ({
  open = true, origin = 'top left', offsetY = 0, style, children, transition, initial, exit, onAnimationComplete, ...props
}: AnimatedPopupProps) => {
  const reducedMotion = useReducedMotion();
  const closed = { opacity: 0, scale: reducedMotion ? 1 : 0.95, y: reducedMotion ? 0 : offsetY };
  return (
    <motion.div
      {...props}
      aria-hidden={open ? props['aria-hidden'] : true}
      inert={!open}
      style={{ ...style, transformOrigin: origin, pointerEvents: open ? style?.pointerEvents : 'none' }}
      initial={initial ?? closed}
      animate={open ? { opacity: 1, scale: 1, y: 0 } : closed}
      exit={exit ?? { ...closed, transition: POPUP_CLOSE_TRANSITION }}
      transition={transition ?? (open ? POPUP_OPEN_TRANSITION : POPUP_CLOSE_TRANSITION)}
      onAnimationComplete={(definition) => { notifyAnimationComplete(); onAnimationComplete?.(definition); }}
    >
      {children}
    </motion.div>
  );
};
