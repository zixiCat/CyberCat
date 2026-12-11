import { useEffect, useRef, type PointerEvent } from 'react';
import { animate, useMotionValue } from 'motion/react';
import { useSetState } from 'react-use';
import { readBrandPreference } from '../../brand-storage';
import { clampPetPosition, defaultPetPlacement, LEGACY_PET_STORAGE_KEY, PET_STORAGE_KEY, restorePetPlacement, type PetPlacement } from './pet-position';

const viewport = () => ({ width: window.innerWidth, height: window.innerHeight });
const initialPlacement = () => {
  try { return restorePetPlacement(readBrandPreference(PET_STORAGE_KEY, LEGACY_PET_STORAGE_KEY), viewport()); }
  catch { return defaultPetPlacement(viewport()); }
};

export const usePetPosition = (onDrop: (boundary: boolean) => void) => {
  const initial = useRef<PetPlacement | null>(null);
  if (initial.current === null) initial.current = initialPlacement();
  const [placement, setPlacement] = useSetState(initial.current);
  const [{ dragging }, setDrag] = useSetState({ dragging: false });
  const x = useMotionValue(placement.x);
  const y = useMotionValue(placement.y);
  const placementRef = useRef(placement);
  const onDropRef = useRef(onDrop);
  const didDrag = useRef(false);
  const flight = useRef<ReturnType<typeof animate>[]>([]);
  const pointer = useRef<{ id: number; originX: number; originY: number; startX: number; startY: number; moved: boolean; boundary: boolean } | null>(null);
  // save() owns this ref so an intervening render cannot replace a newer menu update.
  onDropRef.current = onDrop;

  const stopMotion = () => { flight.current.forEach((animation) => animation.stop()); flight.current = []; };
  const save = (update: Partial<PetPlacement>) => {
    const next = { ...placementRef.current, x: x.get(), y: y.get(), ...update };
    placementRef.current = next;
    setPlacement(next);
    try { localStorage.setItem(PET_STORAGE_KEY, JSON.stringify(next)); } catch { /* Movement still works without storage. */ }
  };

  useEffect(() => {
    const resize = () => {
      stopMotion();
      const next = clampPetPosition(x.get(), y.get(), viewport());
      x.set(next.x); y.set(next.y);
      save(next);
    };
    window.addEventListener('resize', resize);
    return () => { window.removeEventListener('resize', resize); stopMotion(); };
    // Motion values are stable; persisted placement is read through placementRef.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (!event.currentTarget.contains(event.target as Node)) return;
    if (event.button !== 0) return;
    didDrag.current = false;
    if (placementRef.current.pinned) return;
    stopMotion();
    event.currentTarget.setPointerCapture(event.pointerId);
    pointer.current = { id: event.pointerId, originX: event.clientX, originY: event.clientY, startX: x.get(), startY: y.get(), moved: false, boundary: false };
  };
  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    const current = pointer.current;
    if (!current || current.id !== event.pointerId) return;
    const dx = event.clientX - current.originX, dy = event.clientY - current.originY;
    if (!current.moved && Math.hypot(dx, dy) < 5) return;
    current.moved = true;
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.setPointerCapture(event.pointerId);
    didDrag.current = true;
    setDrag({ dragging: true });
    const rawX = current.startX + dx, rawY = current.startY + dy;
    const next = clampPetPosition(rawX, rawY, viewport());
    current.boundary = next.x !== rawX || next.y !== rawY;
    x.set(next.x); y.set(next.y);
  };
  const finishDrag = (event: PointerEvent<HTMLElement>) => {
    const current = pointer.current;
    if (!current || current.id !== event.pointerId) return;
    pointer.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    setDrag({ dragging: false });
    if (current.moved) { save({}); onDropRef.current(current.boundary); }
  };

  const cancelGesture = () => {
    if (!pointer.current) return;
    didDrag.current = pointer.current.moved;
    pointer.current = null;
    setDrag({ dragging: false });
  };

  const moveBy = (dx: number, dy: number) => {
    if (placementRef.current.pinned) return;
    stopMotion();
    const next = clampPetPosition(x.get() + dx, y.get() + dy, viewport());
    x.set(next.x); y.set(next.y); save(next);
  };
  const roam = (duration: number, clipId: string): 'left' | 'right' | undefined => {
    if (placementRef.current.pinned || pointer.current) return;
    stopMotion();
    const current = x.get();
    const direction = current < 100 ? 1 : current > window.innerWidth - 260 ? -1 : Math.random() < 0.5 ? -1 : 1;
    const movement = clipId === 'moves-turn-and-run'
      ? { min: 120, max: 320, lead: 1.75, tail: 4.8 }
      : clipId === 'moves-floating-steps'
        ? { min: 40, max: 120, lead: 2, tail: 2 }
        : { min: 60, max: 240, lead: 2, tail: 2 };
    const distance = (movement.min + Math.random() * (movement.max - movement.min)) * 426.6667 / 462;
    const next = clampPetPosition(current + direction * distance, y.get(), viewport());
    flight.current = [animate(x, next.x, { duration: Math.max(0.5, duration - movement.lead - movement.tail), delay: movement.lead, ease: 'linear', onComplete: () => save({}) })];
    return direction < 0 ? 'left' : 'right';
  };
  const reset = () => {
    stopMotion();
    const next = defaultPetPlacement(viewport());
    x.set(next.x); y.set(next.y); save(next);
  };

  return {
    x, y, placement, dragging, moveBy, roam, stopMotion, reset,
    freeze: () => { stopMotion(); save({}); },
    setPinned: (pinned: boolean) => { cancelGesture(); stopMotion(); save({ pinned }); },
    setHidden: (hidden: boolean) => { cancelGesture(); stopMotion(); save({ hidden }); },
    consumeDragClick: () => { const moved = didDrag.current; didDrag.current = false; return moved; },
    dragHandlers: { onPointerDown, onPointerMove, onPointerUp: finishDrag, onPointerCancel: finishDrag, onLostPointerCapture: finishDrag },
  };
};
