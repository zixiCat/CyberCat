import type { Transition } from 'motion/react';

export const GLIDE_EASE: [number, number, number, number] = [0.23, 1, 0.32, 1];
export const GLIDE_TRANSITION: Transition = { type: 'tween', duration: 0.22, ease: GLIDE_EASE };
export const HOVER_ENTER_TRANSITION = { type: 'tween' as const, duration: 0.14, ease: 'easeOut' as const };
export const HOVER_EXIT_TRANSITION = { type: 'tween' as const, duration: 0.18, ease: 'easeOut' as const };
export const POPUP_OPEN_TRANSITION: Transition = { type: 'tween', duration: 0.18, ease: GLIDE_EASE };
export const POPUP_CLOSE_TRANSITION: Transition = { type: 'tween', duration: 0.12, ease: GLIDE_EASE };
export const MODAL_OPEN_TRANSITION = { type: 'tween' as const, duration: 0.24, ease: GLIDE_EASE };
const MODAL_CLOSE_EASE: [number, number, number, number] = [0.78, 0.14, 0.15, 0.86];
export const MODAL_CLOSE_TRANSITION = { type: 'tween' as const, duration: 0.2, ease: MODAL_CLOSE_EASE };
export const ANIMATION_COMPLETE_EVENT = 'cyberfish:animation-complete';

export const notifyAnimationComplete = () => {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(ANIMATION_COMPLETE_EVENT));
};
