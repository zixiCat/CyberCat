import { PET_CLIPS, type PetClip } from './pet-clips';
import { createPetCatalog } from './pet-catalog';
import type { PetMood, PetReactionMood } from './pet-activity';

export interface PetAnimationRequest {
  serial: number;
  clip: PetClip;
  loop: boolean;
}

export type PetNoticeKind = 'typing' | 'navigate' | 'search';

export interface PetAnimationInput {
  activities: Record<string, { id: number; mood: PetMood } | undefined>;
  reaction: { id: number; mood: PetReactionMood } | null;
  dragging: boolean;
  pinned: boolean;
}

export interface PetAnimationSnapshot {
  request: PetAnimationRequest;
  status: string | null;
  sleeping: boolean;
  /** Guarded store clearing for a finished reaction or one superseded by newer work. */
  completedReactionId?: number;
}

type Mode = 'ambient' | 'notice' | 'activity' | 'reaction' | 'touch' | 'drop' | 'drag'
  | 'sleep-start' | 'sleep-loop' | 'wake';

const ambientCategories = new Set([
  'idle', 'small', 'play', 'food', 'seasonal', 'text', 'balance', 'meal',
]);

export const ambientPetClips = (pinned: boolean, clips: readonly PetClip[] = PET_CLIPS): readonly PetClip[] =>
  clips.filter((clip) => ambientCategories.has(clip.category)
    || (!pinned && (clip.category === 'turn' || clip.category === 'move')));

const activityIds: Record<Exclude<PetMood, 'speaking'>, readonly string[]> = {
  thinking: ['work-thinking-bubbles', 'work-waiting-and-pacing'],
  working: ['work-busy-tapping'],
  reading: ['work-organize-results'],
};

const reactionIds: Record<PetReactionMood, string> = {
  happy: 'work-celebrate-success',
  sad: 'work-sigh-after-error',
  curious: 'clicks-wave-hello',
};

const activityStatus: Record<PetMood, string> = {
  thinking: 'Thinking',
  working: 'Working',
  reading: 'Reading',
  speaking: 'Speaking',
};

/** Stateful decisions only: callers own media playback, clocks, and store writes. */
export function createPetAnimationPolicy(random: () => number = Math.random, initialClips: readonly PetClip[] = PET_CLIPS) {
  let catalog = createPetCatalog(initialClips);
  let input: PetAnimationInput = { activities: {}, reaction: null, dragging: false, pinned: false };
  let mode: Mode = 'ambient';
  let serial = 0;
  let request: PetAnimationRequest = {
    serial,
    clip: catalog.byId['idle-idle-breathing'],
    loop: false,
  };
  let status: string | null = null;
  let reactionId: number | null = null;
  let consumedReactionId: number | null = null;
  let activityKey: string | null = null;
  let bag: PetClip[] = [];
  const cursors = new Map<string, number>();

  const snapshot = (completedReactionId?: number): PetAnimationSnapshot => ({
    request, status,
    sleeping: mode === 'sleep-start' || mode === 'sleep-loop',
    ...(completedReactionId === undefined ? {} : { completedReactionId }),
  });

  const play = (id: string, nextMode: Mode, loop = false, text: string | null = null) => {
    const clip = catalog.byId[id];
    if (!clip) throw new Error('Unknown pet animation: ' + id);
    mode = nextMode;
    status = text;
    request = { serial: ++serial, clip, loop };
  };

  const cycle = (key: string, ids: readonly string[]): string => {
    const cursor = cursors.get(key) ?? 0;
    cursors.set(key, cursor + 1);
    return ids[cursor % ids.length];
  };

  const active = () => Object.entries(input.activities)
    .filter((entry): entry is [string, { id: number; mood: PetMood }] => entry[1] !== undefined)
    .sort((a, b) => b[1].id - a[1].id)[0];

  const pendingReaction = () => input.reaction && input.reaction.id !== consumedReactionId
    ? input.reaction : null;

  const ambient = () => {
    if (!bag.length) {
      bag = [...ambientPetClips(input.pinned, catalog.clips)];
      for (let index = bag.length - 1; index > 0; index--) {
        const other = Math.floor(random() * (index + 1));
        [bag[index], bag[other]] = [bag[other], bag[index]];
      }
      if (bag.length > 1 && bag[0].id === request.clip.id) {
        [bag[0], bag[1]] = [bag[1], bag[0]];
      }
    }
    play((bag.shift() ?? catalog.byId['idle-idle-breathing']).id, 'ambient');
    activityKey = null;
  };

  const resume = () => {
    const reaction = pendingReaction();
    if (reaction) {
      reactionId = reaction.id;
      play(reactionIds[reaction.mood], 'reaction', false,
        reaction.mood === 'happy' ? 'Done' : reaction.mood === 'sad' ? 'Something went wrong' : null);
      return;
    }
    const current = active();
    if (current) {
      const [source, activity] = current;
      const ids = activity.mood === 'speaking'
        ? catalog.groups.speech.map((clip) => clip.id) : activityIds[activity.mood];
      activityKey = source + ':' + activity.id + ':' + activity.mood;
      play(cycle(activity.mood, ids), 'activity', ids.length === 1, activityStatus[activity.mood]);
      return;
    }
    ambient();
  };

  const wake = () => {
    if (mode === 'sleep-start' || mode === 'sleep-loop') {
      play('sleep-wake-up', 'wake', false, 'Waking up');
    }
    return snapshot();
  };

  return {
    snapshot,
    updateCatalog(clips: readonly PetClip[]) {
      catalog = createPetCatalog(clips);
      bag = [];
      const replacement = catalog.byId[request.clip.id];
      if (request.loop && (replacement.src !== request.clip.src
        || replacement.noMirror !== request.clip.noMirror || replacement.duration !== request.clip.duration)) {
        request = { serial: ++serial, clip: replacement, loop: true };
      }
      return snapshot();
    },
    reconcile(next: PetAnimationInput) {
      if (next.pinned !== input.pinned) bag = [];
      input = next;
      const current = active();
      const pending = pendingReaction();
      const previousReactionId = pending?.id ?? (mode === 'reaction' ? reactionId : null);
      const supersededReactionId = current && previousReactionId !== null
        && current[1].id > previousReactionId ? previousReactionId : undefined;
      if (supersededReactionId !== undefined) {
        consumedReactionId = supersededReactionId;
        if (reactionId === supersededReactionId) reactionId = null;
      }
      const result = () => snapshot(supersededReactionId);
      if (input.dragging) {
        if (mode !== 'drag') play('drag-being-dragged', 'drag', true);
        return result();
      }
      if (mode === 'sleep-start' || mode === 'sleep-loop') {
        if (current || pendingReaction()) wake();
        return result();
      }
      if (mode === 'touch' || mode === 'drop' || mode === 'wake') return result();
      const reaction = pendingReaction();
      if (reaction && (mode !== 'reaction' || reactionId !== reaction.id)) {
        resume();
      } else if (mode !== 'reaction' || supersededReactionId !== undefined) {
        const key = current ? current[0] + ':' + current[1].id + ':' + current[1].mood : null;
        if (key !== activityKey || mode === 'drag' || mode === 'reaction') resume();
      }
      return result();
    },
    touch() {
      if (mode === 'sleep-start' || mode === 'sleep-loop') return wake();
      if (mode === 'wake') return snapshot();
      const ids = catalog.groups.click.map((clip) => clip.id);
      play(cycle('touch', ids), 'touch');
      return snapshot();
    },
    notice(kind: PetNoticeKind) {
      // Ordinary app use can catch her attention only while nothing else needs it.
      if (mode !== 'ambient' || input.dragging || active() || pendingReaction()) return snapshot();
      play(kind === 'typing' ? 'work-organize-results' : 'clicks-wave-hello', 'notice');
      return snapshot();
    },
    drop(hitBoundary: boolean) {
      if (hitBoundary) play('impacts-dizzy-after-collision', 'drop');
      else {
        const ids = catalog.groups.click.map((clip) => clip.id);
        play(cycle('touch', ids), 'drop');
      }
      return snapshot();
    },
    sleep(force = false) {
      if (!input.dragging && (force || (!active() && !pendingReaction()))
        && mode !== 'sleep-start' && mode !== 'sleep-loop') {
        play('sleep-fall-asleep', 'sleep-start', false, 'Falling asleep');
      }
      return snapshot();
    },
    wake,
    onEnded(endedSerial: number) {
      if (endedSerial !== request.serial || request.loop || input.dragging) return snapshot();
      if (mode === 'sleep-start') {
        play('sleep-sleep', 'sleep-loop', true, 'Sleeping');
        return snapshot();
      }
      if (mode === 'sleep-loop') return snapshot();
      let completedReactionId: number | undefined;
      if (mode === 'reaction' && reactionId !== null) {
        consumedReactionId = reactionId;
        completedReactionId = reactionId;
        reactionId = null;
      }
      resume();
      return snapshot(completedReactionId);
    },
  };
}
