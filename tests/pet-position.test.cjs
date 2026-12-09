const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const { transformSync } = require('esbuild');
require.extensions['.ts'] = (module, filename) => module._compile(transformSync(readFileSync(filename, 'utf8'), {
  loader: 'ts', format: 'cjs', target: 'node22',
}).code, filename);
const { clampPetPosition, defaultPetPlacement, restorePetPlacement } = require('../apps/web/src/app/features/pet/pet-position.ts');

test('dragged and restored positions stay in the visible viewport after a resize', () => {
  const viewport = { width: 660, height: 600 };
  assert.deepEqual(clampPetPosition(-100, -100, viewport), { x: 12, y: 72 });
  assert.deepEqual(clampPetPosition(4000, 4000, viewport), { x: 488, y: 398 });
  const restored = restorePetPlacement(JSON.stringify({ x: 1200, y: 800, pinned: true, hidden: false }), viewport);
  assert.deepEqual(restored, { x: 488, y: 398, pinned: true, hidden: false });
});

test('corrupt preferences recover to the corner and invalid coordinates cannot strand the pet', () => {
  const viewport = { width: 1280, height: 850 };
  for (const value of [null, 'bad json', 'false', '{"x":"bad"}', '{"x":1}']) {
    assert.deepEqual(restorePetPlacement(value, viewport), defaultPetPlacement(viewport));
  }
  assert.deepEqual(clampPetPosition(NaN, Infinity, viewport), { x: 12, y: 72 });
});
