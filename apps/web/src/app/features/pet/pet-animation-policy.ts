import { PET_CLIPS, type PetClip } from './pet-clips';
import { createPetCatalog } from './pet-catalog';
import type { PetMood, PetReactionMood } from './pet-activity';
import { activityPools, reactionPools, noticePools, quietAmbientPool, createPetActionPicker } from './pet-action-pools';

export interface PetAnimationRequest {
  serial: number;
  clip: PetClip;
  loop: boolean;
}

export type PetNoticeKind = keyof typeof noticePools;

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
  let firstActivityPlayback = false;
  let ambientCount = 0;
  const pick = createPetActionPicker(random);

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

  const active = () => Object.entries(input.activities)
    .filter((entry): entry is [string, { id: number; mood: PetMood }] => entry[1] !== undefined)
    .sort((a, b) => b[1].id - a[1].id)[0];

  const pendingReaction = () => input.reaction && input.reaction.id !== consumedReactionId
    ? input.reaction : null;

  const ambient = () => {
    const ids = ambientPetClips(input.pinned, catalog.clips).map((clip) => clip.id);
    // Most idle time stays quiet; a varied action appears about every three clips.
    play(++ambientCount % 3 === 0 ? pick('ambient', ids, request.clip.id)
      : pick('quiet-ambient', quietAmbientPool, request.clip.id), 'ambient');
    activityKey = null;
    firstActivityPlayback = false;
  };

  const resume = () => {
    const reaction = pendingReaction();
    if (reaction) {
      reactionId = reaction.id;
      play(pick('reaction:' + reaction.mood, reactionPools[reaction.mood], request.clip.id), 'reaction', false,
        reaction.mood === 'happy' ? 'Done' : reaction.mood === 'sad' ? 'Something went wrong' : null);
      return;
    }
    const current = active();
    if (current) {
      const [source, activity] = current;
      const key = source + ':' + activity.id;
      const ids = activity.mood === 'speaking'
        ? catalog.groups.speech.map((clip) => clip.id) : activityPools[activity.mood];
      firstActivityPlayback = activityKey !== key;
      activityKey = key;
      play(pick('activity:' + activity.mood, ids, request.clip.id), 'activity', false, activityStatus[activity.mood]);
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
      const replacement = catalog.byId[request.clip.id];
      if (request.loop && (replacement.src !== request.clip.src
        || replacement.noMirror !== request.clip.noMirror || replacement.duration !== request.clip.duration)) {
        request = { serial: ++serial, clip: replacement, loop: true };
      }
      return snapshot();
    },
    reconcile(next: PetAnimationInput) {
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
      if (mode === 'activity' && firstActivityPlayback) {
        const busy = (mood: string) => mood === 'working' || mood === 'thinking';
        // One busy clip covers a rapid Working/Thinking handoff. The operation's
        // result remains immediate in the app; only the visual completion waits.
        if (current && busy(current[1].mood) && (status === 'Working' || status === 'Thinking')) {
          activityKey = current[0] + ':' + current[1].id;
          return result();
        }
        if (current && current[0] + ':' + current[1].id === activityKey) return result();
        if (!current && pendingReaction()?.mood === 'happy') return result();
      }
      const reaction = pendingReaction();
      if (reaction && (mode !== 'reaction' || reactionId !== reaction.id)) {
        resume();
      } else if (mode !== 'reaction' || supersededReactionId !== undefined) {
        const key = current ? current[0] + ':' + current[1].id : null;
        if (key !== activityKey || mode === 'drag' || mode === 'reaction') resume();
      }
      return result();
    },
    touch() {
      if (mode === 'sleep-start' || mode === 'sleep-loop') return wake();
      if (mode === 'wake') return snapshot();
      const ids = catalog.groups.click.map((clip) => clip.id);
      play(pick('touch', ids, request.clip.id), 'touch');
      return snapshot();
    },
    notice(kind: PetNoticeKind) {
      // Ordinary app use can catch her attention only while nothing else needs it.
      if (mode !== 'ambient' || input.dragging || active() || pendingReaction()) return snapshot();
      play(pick('notice:' + kind, noticePools[kind], request.clip.id), 'notice');
      return snapshot();
    },
    drop(hitBoundary: boolean) {
      if (hitBoundary) play('impacts-dizzy-after-collision', 'drop');
      else {
        const ids = catalog.groups.click.map((clip) => clip.id);
        play(pick('drop', ids, request.clip.id), 'drop');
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
      if (mode === 'activity') firstActivityPlayback = false;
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
