const assert = require('node:assert/strict');
const { test } = require('node:test');
const vm = require('node:vm');
const { buildSync } = require('esbuild');

const compiled = buildSync({
  entryPoints: [require.resolve('../apps/web/src/app/features/pet/pet-action-pools.ts')],
  bundle: true, platform: 'node', format: 'cjs', write: false,
}).outputFiles[0].text;
const moduleUnderTest = { exports: {} };
vm.runInNewContext(compiled, { module: moduleUnderTest, exports: moduleUnderTest.exports });
const { createPetActionPicker, activityPools, reactionPools, noticePools } = moduleUnderTest.exports;

test('every action visits its own pool once per shuffle and never immediately repeats across bags', () => {
  for (const random of [() => 0, () => 0.37, () => 0.999]) {
    const pick = createPetActionPicker(random);
    for (const [action, pool] of Object.entries({ ...activityPools, ...reactionPools, ...noticePools })) {
      let last;
      for (let cycle = 0; cycle < 8; cycle++) {
        const seen = new Set();
        for (let count = 0; count < pool.length; count++) {
          const clip = pick(action, pool);
          assert.notEqual(clip, last, action);
          seen.add(clip);
          last = clip;
        }
        assert.deepEqual(seen, new Set(pool));
      }
    }
  }
});

test('actions keep independent history and catalog changes rebuild only the affected bag', () => {
  const pick = createPetActionPicker(() => 0.2);
  const reference = createPetActionPicker(() => 0.2);
  for (let count = 0; count < 20; count++) {
    assert.equal(pick('typing', noticePools.typing), reference('typing', noticePools.typing));
    pick('search', noticePools.search);
    pick('touch', ['one', 'two', 'three']);
  }
  const last = pick('catalog', ['one', 'two']);
  assert.notEqual(pick('catalog', ['one', 'two', 'three']), last);
  for (let count = 0; count < 3; count++) assert.equal(pick('single', ['only']), 'only');
});
