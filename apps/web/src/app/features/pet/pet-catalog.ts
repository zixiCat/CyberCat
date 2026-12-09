import { PET_CLIPS, type PetClip } from './pet-clips';
import { apiBaseUrl } from '../../api-base-url';

const categories = new Set([
  'idle', 'turn', 'drag', 'click', 'impact', 'move', 'small', 'play',
  'food', 'seasonal', 'text', 'balance', 'speech', 'work', 'sleep', 'meal',
]);
const specialCategories = new Set(['drag', 'impact', 'work', 'sleep']);
const bundledById = new Map(PET_CLIPS.map((clip) => [clip.id, clip]));
const bundledSources = new Set(PET_CLIPS.map((clip) => clip.src));
const nonMirroredSources = new Set(PET_CLIPS.filter((clip) => clip.noMirror).map((clip) => clip.src));
const syncedPrefix = `${apiBaseUrl.replace(/\/+$/, '')}/pet/assets/`;
const isSyncedSource = (src: string) => src.startsWith(syncedPrefix)
  && /^[a-f0-9]{40}\.webm$/.test(src.slice(syncedPrefix.length));

const compatible = (clip: PetClip) => clip && typeof clip === 'object'
  && typeof clip.id === 'string' && /^[a-z0-9][a-z0-9-]{0,159}$/.test(clip.id)
  && categories.has(clip.category) && typeof clip.noMirror === 'boolean'
  && typeof clip.src === 'string'
  && (isSyncedSource(clip.src) || bundledSources.has(clip.src))
  && (clip.duration === undefined || (Number.isFinite(clip.duration) && clip.duration > 0 && clip.duration <= 300));

/** Keep the reviewed core actions, then overlay compatible immutable local media. */
export const mergePetCatalog = (incoming: readonly PetClip[]): readonly PetClip[] => {
  const clips = new Map(PET_CLIPS.map((clip) => [clip.id, { ...clip }]));
  for (const candidate of incoming) {
    if (!compatible(candidate)) continue;
    const bundled = bundledById.get(candidate.id);
    // Unrecognized work/sleep/drag roles can still appear safely during idle use.
    const category = bundled?.category
      ?? (specialCategories.has(candidate.category) ? 'small' : candidate.category);
    const label = typeof candidate.label === 'string' && /^[\x20-\x7e]{1,120}$/.test(candidate.label)
      ? candidate.label : bundled?.label ?? `New animation ${candidate.id.slice(-8)}`;
    clips.set(candidate.id, {
      id: candidate.id, label, category, src: candidate.src,
      noMirror: bundled?.noMirror === true || candidate.noMirror || category === 'text' || nonMirroredSources.has(candidate.src),
      ...(candidate.duration === undefined ? {} : { duration: candidate.duration }),
    });
  }
  return [...clips.values()];
};

export const createPetCatalog = (incoming: readonly PetClip[]) => {
  const clips = mergePetCatalog(incoming);
  return {
    clips,
    byId: Object.fromEntries(clips.map((clip) => [clip.id, clip])) as Readonly<Record<string, PetClip>>,
    groups: clips.reduce<Record<string, PetClip[]>>((groups, clip) => {
      (groups[clip.category] ??= []).push(clip);
      return groups;
    }, {}),
  };
};
