import { create } from 'zustand';
import { PET_CLIPS, type PetClip } from './pet-clips';
import { mergePetCatalog } from './pet-catalog';

export interface PetCatalogUpdate {
  clips: PetClip[];
  revision: string;
  sourceCommit: string | null;
  checkedAt: string | null;
}

interface PetCatalogState {
  clips: readonly PetClip[];
  revision: string;
  sourceCommit: string | null;
  checkedAt: string | null;
  setCatalog: (input: PetCatalogUpdate) => void;
}

export const usePetCatalogStore = create<PetCatalogState>((set) => ({
  clips: PET_CLIPS,
  revision: 'bundled',
  sourceCommit: null,
  checkedAt: null,
  setCatalog: (input) => {
    if (!Array.isArray(input.clips) || typeof input.revision !== 'string' || !input.revision) return;
    set((current) => ({
      clips: current.revision === input.revision ? current.clips : mergePetCatalog(input.clips),
      revision: input.revision,
      sourceCommit: input.sourceCommit,
      checkedAt: input.checkedAt,
    }));
  },
}));
