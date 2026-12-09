export const PET_SIZE = { width: 160, height: 190 };
export const PET_STORAGE_KEY = 'cyberfish-bigfish-placement-v1';
export const LEGACY_PET_STORAGE_KEY = 'cybercat-bigfish-placement-v1';

export interface PetPlacement {
  x: number;
  y: number;
  pinned: boolean;
  hidden: boolean;
}

export interface PetViewport { width: number; height: number }

export const clampPetPosition = (x: number, y: number, viewport: PetViewport) => ({
  x: Math.min(Math.max(12, viewport.width - PET_SIZE.width - 12), Math.max(12, Number.isFinite(x) ? x : 12)),
  y: Math.min(Math.max(12, viewport.height - PET_SIZE.height - 12), Math.max(72, Number.isFinite(y) ? y : 72)),
});

export const defaultPetPlacement = (viewport: PetViewport): PetPlacement => ({
  ...clampPetPosition(viewport.width - PET_SIZE.width - 25, viewport.height - PET_SIZE.height - 25, viewport),
  pinned: false,
  hidden: false,
});

export const restorePetPlacement = (saved: string | null, viewport: PetViewport): PetPlacement => {
  try {
    const value: unknown = JSON.parse(saved ?? 'null');
    if (!value || typeof value !== 'object') return defaultPetPlacement(viewport);
    const candidate = value as Partial<PetPlacement>;
    if (typeof candidate.x !== 'number' || typeof candidate.y !== 'number') return defaultPetPlacement(viewport);
    return {
      ...clampPetPosition(candidate.x, candidate.y, viewport),
      pinned: candidate.pinned === true,
      hidden: candidate.hidden === true,
    };
  } catch {
    return defaultPetPlacement(viewport);
  }
};
