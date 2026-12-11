import type { PetMood, PetReactionMood } from './pet-activity';

export const activityPools: Record<Exclude<PetMood, 'speaking'>, readonly string[]> = {
  thinking: ['work-thinking-bubbles', 'work-waiting-and-pacing', 'play-solve-a-rubik-cube'],
  working: ['work-busy-tapping', 'small-write-code', 'small-tap-the-desk'],
  reading: ['work-organize-results', 'small-take-notes'],
};

export const reactionPools: Record<PetReactionMood, readonly string[]> = {
  happy: ['work-celebrate-success', 'clicks-happy-bounce', 'clicks-ticklish-laughter'],
  sad: ['work-sigh-after-error', 'clicks-pouting'],
  curious: ['clicks-wave-hello', 'small-maid-curtsy'],
};

export const noticePools = {
  typing: ['small-take-notes', 'small-write-code', 'work-organize-results'],
  navigate: ['clicks-wave-hello', 'small-maid-curtsy'],
  search: ['work-thinking-bubbles', 'small-take-notes'],
  settings: ['work-organize-results', 'small-take-notes'],
} as const;

export const quietAmbientPool = ['idle-idle-breathing', 'small-humming', 'small-big-stretch', 'small-mirror-check'];

/** Independent shuffled bags, including no immediate repeats across refills. */
export function createPetActionPicker(random: () => number) {
  const bags = new Map<string, { signature: string; remaining: string[]; last?: string }>();
  return (action: string, ids: readonly string[], avoid?: string): string => {
    const signature = ids.join('|');
    let bag = bags.get(action);
    if (!bag || bag.signature !== signature) {
      bag = { signature, remaining: [], last: bag?.last };
      bags.set(action, bag);
    }
    if (!bag.remaining.length) {
      bag.remaining = [...ids];
      for (let index = bag.remaining.length - 1; index > 0; index--) {
        const other = Math.floor(random() * (index + 1));
        [bag.remaining[index], bag.remaining[other]] = [bag.remaining[other], bag.remaining[index]];
      }
      if (bag.remaining.length > 1 && bag.remaining[0] === bag.last) {
        [bag.remaining[0], bag.remaining[1]] = [bag.remaining[1], bag.remaining[0]];
      }
    }
    // Avoid replaying the visible clip when two different actions share artwork.
    if (bag.remaining.length > 1 && bag.remaining[0] === avoid) {
      const other = bag.remaining.findIndex((id) => id !== avoid && id !== bag.last);
      if (other > 0) [bag.remaining[0], bag.remaining[other]] = [bag.remaining[other], bag.remaining[0]];
    }
    return bag.last = bag.remaining.shift()!;
  };
}
