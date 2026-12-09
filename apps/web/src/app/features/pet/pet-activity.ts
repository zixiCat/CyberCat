import { create } from 'zustand';

export type PetActivitySource = 'command' | 'assistant' | 'translation' | 'speech';
export type PetMood = 'thinking' | 'working' | 'reading' | 'speaking';
export type PetReactionMood = 'happy' | 'sad' | 'curious';
export type PetActivityResult = 'success' | 'error' | 'cancelled';

interface PetActivity {
  id: number;
  mood: PetMood;
}

interface PetActivityState {
  activities: Partial<Record<PetActivitySource, PetActivity>>;
  reaction: { id: number; mood: PetReactionMood } | null;
}

let nextId = 0;

export const usePetActivityStore = create<PetActivityState>(() => ({
  activities: {},
  reaction: null,
}));

export const petEvents = {
  start: (source: PetActivitySource, mood: PetMood): number => {
    const id = ++nextId;
    usePetActivityStore.setState((state) => ({
      activities: { ...state.activities, [source]: { id, mood } },
    }));
    return id;
  },
  finish: (source: PetActivitySource, id: number, result: PetActivityResult): void => {
    usePetActivityStore.setState((state) => {
      if (state.activities[source]?.id !== id) return state;
      const activities = { ...state.activities };
      delete activities[source];
      return {
        activities,
        reaction: result === 'cancelled'
          ? state.reaction
          : { id: ++nextId, mood: result === 'success' ? 'happy' : 'sad' },
      };
    });
  },
  react: (mood: PetReactionMood): void => {
    usePetActivityStore.setState({ reaction: { id: ++nextId, mood } });
  },
  clearReaction: (id: number): void => {
    usePetActivityStore.setState((state) => state.reaction?.id === id ? { reaction: null } : state);
  },
};
