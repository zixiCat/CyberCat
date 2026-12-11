const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const vm = require('node:vm');
const { buildSync, transformSync } = require('esbuild');

const root = '../apps/web/src/app/features/pet/';
const policyCode = buildSync({
  entryPoints: [require.resolve(root + 'pet-animation-policy.ts')], bundle: true,
  platform: 'node', format: 'cjs', write: false,
}).outputFiles[0].text;
const compile = name => transformSync(readFileSync(require.resolve(root + name), 'utf8'), { loader: 'ts', format: 'cjs' }).code;
const activityCode = compile('pet-activity.ts');
const hookCode = compile('use-pet-animation.ts');
const load = (code, context = {}) => {
  const module = { exports: {} };
  vm.runInNewContext(code, { module, exports: module.exports, require, ...context });
  return module.exports;
};

function fixture() {
  const activity = load(activityCode);
  const policy = load(policyCode, { process: { env: {} } });
  let snapshot, refIndex = 0, effectIndex = 0;
  const refs = [], effects = [], pending = [], timers = new Map();
  const setSnapshot = next => { snapshot = { ...snapshot, ...next }; };
  const document = { addEventListener() {}, removeEventListener() {} };
  const hook = load(hookCode, {
    document, setTimeout: callback => { const id = {}; timers.set(id, callback); return id; },
    clearTimeout: id => timers.delete(id),
    require: name => {
      if (name === 'react') return {
        useRef: value => refs[refIndex++] ??= { current: value },
        useCallback: callback => callback,
        useEffect: (effect, dependencies) => {
          const index = effectIndex++;
          const previous = effects[index];
          if (!previous || dependencies.some((value, i) => value !== previous.dependencies[i])) {
            pending.push(() => {
              previous?.cleanup?.();
              effects[index] = { dependencies, cleanup: effect() };
            });
          }
        },
      };
      if (name === 'react-use') return { useSetState: initial => [snapshot ??= initial, setSnapshot] };
      if (name === './pet-activity') return activity;
      if (name === './pet-animation-policy') return policy;
      if (name === './pet-catalog-store') return { usePetCatalogStore: selector => selector({ clips: [], revision: 'bundled' }) };
      throw new Error('Unexpected import: ' + name);
    },
  });
  let view;
  const render = (options = {}) => {
    refIndex = effectIndex = 0;
    view = hook.usePetAnimation({ dragging: false, hidden: false, reducedMotion: false, pinned: false, ...options });
    pending.splice(0).forEach(run => run());
  };
  render();
  return {
    ...activity, render, timers,
    snapshot: () => snapshot,
    ended: () => view.onEnded(snapshot.request.serial),
    cleanup: () => effects.forEach(effect => effect.cleanup?.()),
  };
}

test('same-batch operation start and finish retain the first busy video while the real store completes immediately', () => {
  const f = fixture();
  const command = f.petEvents.start('command', 'working');
  const busy = f.snapshot().request;
  const assistant = f.petEvents.start('assistant', 'thinking');
  f.petEvents.finish('command', command, 'cancelled');
  f.petEvents.finish('assistant', assistant, 'success');
  assert.equal(f.snapshot().request.serial, busy.serial);
  assert.equal(Object.keys(f.usePetActivityStore.getState().activities).length, 0);
  assert.equal(f.usePetActivityStore.getState().reaction.mood, 'happy');
  f.ended();
  assert.equal(f.snapshot().status, 'Done');
  f.ended();
  assert.equal(f.usePetActivityStore.getState().reaction, null);
  f.cleanup();
  assert.equal(f.timers.size, 0);
});

test('visibility changes and cleanup release the operation subscription', () => {
  const f = fixture();
  f.render({ hidden: true });
  const serial = f.snapshot().request.serial;
  const command = f.petEvents.start('command', 'working');
  assert.equal(f.snapshot().request.serial, serial);
  f.render();
  assert.equal(f.snapshot().status, 'Working');
  f.petEvents.finish('command', command, 'success');
  f.ended();
  assert.equal(f.snapshot().status, 'Done');
  f.cleanup();
  const last = f.snapshot().request.serial;
  f.petEvents.start('assistant', 'thinking');
  assert.equal(f.snapshot().request.serial, last);
});
