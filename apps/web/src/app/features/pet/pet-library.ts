import type { PetClip } from './pet-clips';

const categoryLabels: Record<string, string> = {
  idle: 'Idle', turn: 'Looking around', drag: 'Dragging', click: 'Touch reactions',
  impact: 'Bumps', move: 'Movement', small: 'Everyday actions', play: 'Play and hobbies',
  food: 'Food and snacks', seasonal: 'Seasonal', text: 'Messages', balance: 'Balancing',
  speech: 'Speaking', work: 'Work and reactions', sleep: 'Sleeping', meal: 'Meals',
};

export const petCategoryLabel = (category: string) => categoryLabels[category]
  ?? category.replace(/(^|[-_ ])\w/g, (part) => part.replace(/[-_]/g, ' ').toUpperCase());

export const petLibraryCategories = (clips: readonly PetClip[]) => {
  const counts = new Map<string, number>();
  for (const clip of clips) counts.set(clip.category, (counts.get(clip.category) ?? 0) + 1);
  return [...counts].map(([value, count]) => ({ value, count, label: petCategoryLabel(value) }))
    .sort((left, right) => left.label.localeCompare(right.label, 'en'));
};

export const filterPetLibrary = (clips: readonly PetClip[], category: string, query: string) => {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return clips.filter((clip) => (category === 'all' || clip.category === category)
    && terms.every((term) => `${clip.label} ${petCategoryLabel(clip.category)} ${clip.id}`.toLowerCase().includes(term)));
};
