const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { transformSync } = require('esbuild');

require.extensions['.ts'] = (module, filename) => module._compile(transformSync(readFileSync(filename, 'utf8'), {
  loader: 'ts', format: 'cjs', target: 'node22',
}).code, filename);
const { getSelectionBox } = require('../apps/web/src/app/components/animation/selection-geometry.ts');
const root = (overrides = {}) => ({
  rect: { left: 100, top: 200, width: 400, height: 300 }, offsetWidth: 400, offsetHeight: 300,
  ...overrides,
});

test('selection follows measured variable-height rows without moving the rows themselves', () => {
  assert.deepEqual(getSelectionBox({ left: 110, top: 270, width: 380, height: 65 }, root()), {
    x: 10, y: 70, width: 380, height: 65,
  });
  assert.deepEqual(getSelectionBox({ left: 110, top: 345, width: 380, height: 95 }, root()), {
    x: 10, y: 145, width: 380, height: 95,
  });
});

test('popup scale is removed so a menu can open around a stable selection rectangle', () => {
  assert.deepEqual(getSelectionBox({ left: 109.5, top: 247.5, width: 361, height: 57 }, root({
    rect: { left: 100, top: 200, width: 380, height: 285 },
  })), { x: 10, y: 50, width: 380, height: 60 });
});

test('horizontal and vertical scale factors remain independent', () => {
  assert.deepEqual(getSelectionBox({ left: 120, top: 245, width: 300, height: 45 }, root({
    rect: { left: 100, top: 200, width: 320, height: 270 },
  })), { x: 25, y: 50, width: 375, height: 50 });
});

test('scroll offsets and the root border are applied in unscaled CSS coordinates', () => {
  assert.deepEqual(getSelectionBox({ left: 112, top: 192, width: 360, height: 60 }, root({
    scrollLeft: 20, scrollTop: 80, clientLeft: 2, clientTop: 2,
  })), { x: 30, y: 70, width: 360, height: 60 });
});

test('scaling, scrolling, and borders compose without rounding away subpixel positions', () => {
  const box = getSelectionBox({ left: 109.975, top: 247.975, width: 361.95, height: 57.95 }, root({
    rect: { left: 100, top: 200, width: 380, height: 285 },
    scrollLeft: 12.5, scrollTop: 75.25, clientLeft: 1, clientTop: 1,
  }));
  assert.ok(Math.abs(box.x - 22) < 1e-10);
  assert.ok(Math.abs(box.y - 124.75) < 1e-10);
  assert.ok(Math.abs(box.width - 381) < 1e-10);
  assert.ok(Math.abs(box.height - 61) < 1e-10);
});

test('hidden, empty, and nonfinite measurements do not create an invalid highlight', () => {
  const target = { left: 110, top: 220, width: 380, height: 50 };
  for (const value of [0, -1, NaN, Infinity]) {
    assert.equal(getSelectionBox({ ...target, width: value }, root()), null);
    assert.equal(getSelectionBox(target, root({ offsetHeight: value })), null);
  }
  assert.equal(getSelectionBox(target, root({ rect: { left: 100, top: 200, width: 0, height: 0 } })), null);
  assert.equal(getSelectionBox(target, root({ scrollTop: NaN })), null);
  assert.equal(getSelectionBox({ ...target, left: Infinity }, root()), null);
  assert.equal(getSelectionBox(target, root({ offsetWidth: Number.MIN_VALUE })), null);
});
