const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { transformSync } = require('esbuild');
require.extensions['.ts'] = (module, filename) => module._compile(transformSync(readFileSync(filename, 'utf8'), {
  loader: 'ts', format: 'cjs', target: 'node22',
}).code, filename);
const { PET_CLIPS } = require('../apps/web/src/app/features/pet/pet-clips.ts');
const { filterPetLibrary, petLibraryCategories, petCategoryLabel } = require('../apps/web/src/app/features/pet/pet-library.ts');

test('library category counts include every available clip exactly once and update with synced additions', () => {
  const groups = petLibraryCategories(PET_CLIPS);
  assert.equal(groups.reduce((sum, group) => sum + group.count, 0), PET_CLIPS.length);
  assert.equal(groups.length, new Set(PET_CLIPS.map(clip => clip.category)).size);
  for (const group of groups) assert.equal(group.count, PET_CLIPS.filter(clip => clip.category === group.value).length);
  const added = { id: 'synced-new-play', label: 'New playful action', category: 'play' };
  const updated = petLibraryCategories([...PET_CLIPS, added]);
  assert.equal(updated.find(group => group.value === 'play').count, groups.find(group => group.value === 'play').count + 1);
});

test('library search matches labels, readable categories and multiple words without changing the catalog', () => {
  const before = JSON.stringify(PET_CLIPS);
  assert.equal(filterPetLibrary(PET_CLIPS, 'all', '  WHALE bubbles ')[0].label, 'Whale bubbles');
  assert.ok(filterPetLibrary(PET_CLIPS, 'all', 'touch reactions').every(clip => clip.category === 'click'));
  assert.equal(filterPetLibrary(PET_CLIPS, 'food', 'whale').length, 0);
  assert.equal(filterPetLibrary(PET_CLIPS, 'all', 'no such animation exists').length, 0);
  assert.equal(filterPetLibrary(PET_CLIPS, 'all', '').length, PET_CLIPS.length);
  assert.equal(JSON.stringify(PET_CLIPS), before);
});

test('new catalog categories retain readable labels and appear in category filters', () => {
  assert.equal(petCategoryLabel('new-actions'), 'New Actions');
  assert.deepEqual(petLibraryCategories([{ category: 'new-actions' }]), [{ value: 'new-actions', count: 1, label: 'New Actions' }]);
});
