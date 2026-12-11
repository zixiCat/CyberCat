import { useCallback, useEffect, useRef } from 'react';
import { useSetState } from 'react-use';
import { petEvents, usePetActivityStore } from './pet-activity';
import { createPetAnimationPolicy, type PetAnimationSnapshot, type PetNoticeKind } from './pet-animation-policy';
import { usePetCatalogStore } from './pet-catalog-store';

interface PetAnimationOptions {
  dragging: boolean;
  hidden: boolean;
  reducedMotion: boolean;
  pinned: boolean;
}

const SLEEP_DELAY_MS = 120_000;
const INPUT_THROTTLE_MS = 1_000;

/** Bridges app operations and user interaction to the media-driven animation policy. */
export function usePetAnimation(options: PetAnimationOptions) {
  const clips = usePetCatalogStore((state) => state.clips);
  const revision = usePetCatalogStore((state) => state.revision);
  const policyRef = useRef<ReturnType<typeof createPetAnimationPolicy> | null>(null);
  const policy = policyRef.current ??= createPetAnimationPolicy(Math.random, clips);
  const catalogRevision = useRef(revision);
  const [state, setState] = useSetState<PetAnimationSnapshot>(policy.snapshot());
  const latest = useRef(options);
  latest.current = options;
  const lastInputAt = useRef(Date.now());
  const scheduleRef = useRef<() => void>(() => undefined);

  const publish = useCallback((next: PetAnimationSnapshot) => {
    setState(next);
    if (next.completedReactionId !== undefined) petEvents.clearReaction(next.completedReactionId);
  }, [setState]);

  useEffect(() => {
    if (catalogRevision.current === revision) return;
    catalogRevision.current = revision;
    publish(policy.updateCatalog(clips));
  }, [clips, revision, policy, publish]);

  useEffect(() => {
    if (options.hidden || options.reducedMotion) return;
    const reconcile = () => {
      const { activities, reaction } = usePetActivityStore.getState();
      lastInputAt.current = Date.now();
      publish(policy.reconcile({ activities, reaction, dragging: options.dragging, pinned: options.pinned }));
      scheduleRef.current();
    };
    // Observe every operation transition, including start/finish in one React batch.
    const unsubscribe = usePetActivityStore.subscribe(reconcile);
    reconcile();
    return unsubscribe;
  }, [options.dragging, options.pinned, options.hidden, options.reducedMotion, policy, publish]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      clearTimeout(timer);
      const current = latest.current;
      if (current.hidden || current.reducedMotion || current.dragging
        || policy.snapshot().sleeping
        || Object.keys(usePetActivityStore.getState().activities).length) return;
      const remaining = Math.max(0, SLEEP_DELAY_MS - (Date.now() - lastInputAt.current));
      timer = setTimeout(() => {
        const flags = latest.current;
        if (!flags.hidden && !flags.reducedMotion && !flags.dragging) publish(policy.sleep());
      }, remaining);
    };
    scheduleRef.current = schedule;
    const input = () => {
      const now = Date.now();
      if (now - lastInputAt.current < INPUT_THROTTLE_MS && !policy.snapshot().sleeping) return;
      lastInputAt.current = now;
      if (policy.snapshot().sleeping && !latest.current.hidden && !latest.current.reducedMotion) publish(policy.wake());
      schedule();
    };
    document.addEventListener('pointermove', input, { passive: true });
    document.addEventListener('pointerdown', input, { passive: true });
    document.addEventListener('keydown', input);
    document.addEventListener('input', input);
    schedule();
    return () => {
      clearTimeout(timer);
      scheduleRef.current = () => undefined;
      document.removeEventListener('pointermove', input);
      document.removeEventListener('pointerdown', input);
      document.removeEventListener('keydown', input);
      document.removeEventListener('input', input);
    };
  }, [options.hidden, options.reducedMotion, policy, publish]);

  const act = (next: PetAnimationSnapshot) => {
    lastInputAt.current = Date.now();
    publish(next);
    scheduleRef.current();
  };

  const notice = useCallback((kind: PetNoticeKind) => {
    const current = latest.current;
    if (current.hidden || current.reducedMotion || current.dragging) return;
    publish(policy.notice(kind));
  }, [policy, publish]);

  return {
    request: state.request,
    status: state.status,
    sleeping: state.sleeping,
    notice,
    touch: () => act(policy.touch()),
    drop: (hitBoundary: boolean) => act(policy.drop(hitBoundary)),
    sleep: () => publish(policy.sleep(true)),
    wake: () => act(policy.wake()),
    onEnded: (serial: number) => {
      publish(policy.onEnded(serial));
      scheduleRef.current();
    },
  };
}
