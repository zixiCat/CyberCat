const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createRequire } = require('node:module');
const { test } = require('node:test');
const vm = require('node:vm');
const { transformSync } = require('esbuild');

require.extensions['.ts'] = (module, filename) => module._compile(transformSync(readFileSync(filename, 'utf8'), {
  loader: 'ts', format: 'cjs', target: 'node22',
}).code, filename);

const { PET_CLIPS } = require('../apps/web/src/app/features/pet/pet-clips.ts');
const { mergePetCatalog } = require('../apps/web/src/app/features/pet/pet-catalog.ts');
const { createPetAnimationPolicy, ambientPetClips } = require('../apps/web/src/app/features/pet/pet-animation-policy.ts');
const idle = { activities: {}, reaction: null, dragging: false, pinned: false };
const cachedSource = digit => `/api/pet/assets/${digit.repeat(40)}.webm`;
const extra = (overrides = {}) => ({
  id: 'synced-new-playful-action', label: 'New playful action', category: 'play',
  src: cachedSource('a'), noMirror: false, duration: 8, ...overrides,
});
const replacement = (id, digit) => ({ ...PET_CLIPS.find(clip => clip.id === id), src: cachedSource(digit) });
const ended = controller => controller.onEnded(controller.snapshot().request.serial);

test('catalog merging preserves bundled core actions without mutating bundled or incoming metadata', () => {
  const original = JSON.stringify(PET_CLIPS);
  const updated = replacement('idle-idle-breathing', 'b');
  const newClip = extra();
  const merged = mergePetCatalog([updated, newClip]);
  assert.equal(merged.length, 116);
  assert.ok(PET_CLIPS.every(clip => merged.some(candidate => candidate.id === clip.id)));
  assert.equal(merged.find(clip => clip.id === updated.id).src, updated.src);
  assert.equal(mergePetCatalog([]).length, 115);
  updated.label = 'Changed after publication';
  newClip.src = 'https://invalid.example/media.webm';
  assert.equal(merged.find(clip => clip.id === 'idle-idle-breathing').label, 'Idle breathing');
  assert.equal(merged.find(clip => clip.id === 'synced-new-playful-action').src, cachedSource('a'));
  assert.equal(JSON.stringify(PET_CLIPS), original);
});

test('new and updated actions can reuse any reviewed bundled video without admitting unknown files', () => {
  const reviewed = PET_CLIPS.find(clip => clip.id === 'clicks-happy-bounce');
  const updated = { ...PET_CLIPS[0], src: reviewed.src };
  const shared = extra({ id: 'synced-shared-click', category: 'click', src: reviewed.src });
  const merged = mergePetCatalog([updated, shared]);
  assert.equal(merged.length, 116);
  assert.equal(merged.find(clip => clip.id === updated.id).src, reviewed.src);
  assert.equal(merged.find(clip => clip.id === shared.id).src, reviewed.src);
  const controller = createPetAnimationPolicy(() => 0.37, merged);
  const clicks = new Set();
  for (let index = 0; index < 6; index++) { clicks.add(controller.touch().request.clip.id); ended(controller); }
  assert.ok(clicks.has(shared.id));
  assert.equal(mergePetCatalog([extra({ src: '/assets/pets/bigfish/unreviewed.webm' })]).length, 115);
  const textSource = PET_CLIPS.find(clip => clip.category === 'text').src;
  assert.equal(mergePetCatalog([extra({ src: textSource })]).at(-1).noMirror, true);
});

test('untrusted URLs and malformed metadata cannot replace bundled media or create unusable actions', () => {
  const rejected = [
    extra({ src: 'https://remote.example/action.webm' }),
    extra({ src: '/api/pet/assets/../../private.webm' }),
    extra({ src: 'data:video/webm;base64,AAAA' }),
    extra({ id: '__proto__' }), extra({ category: 'unknown' }),
    extra({ duration: NaN }), extra({ duration: -1 }), extra({ duration: 301 }),
    extra({ noMirror: 'false' }),
    { ...replacement('idle-idle-breathing', 'b'), src: '/assets/pets/bigfish/unreviewed.webm' },
  ];
  assert.equal(mergePetCatalog(rejected).length, 115);
  assert.equal(mergePetCatalog(rejected)[0].src, PET_CLIPS[0].src);
  const text = mergePetCatalog([extra({ category: 'text' })]).at(-1);
  assert.equal(text.noMirror, true);
  assert.equal(mergePetCatalog([extra({ category: 'work' })]).at(-1).category, 'small');
  const core = mergePetCatalog([{ ...replacement('sleep-sleep', 'c'), category: 'move' }]);
  assert.equal(core.find(clip => clip.id === 'sleep-sleep').category, 'sleep');
});

const catalogPath = require.resolve('../apps/web/src/app/features/pet/pet-catalog.ts');
const catalogCode = transformSync(readFileSync(catalogPath, 'utf8'), { loader: 'ts', format: 'cjs', target: 'node22' }).code;
const configuredCatalog = apiBaseUrl => {
  const module = { exports: {} };
  vm.runInNewContext(catalogCode, {
    module, exports: module.exports,
    require: name => name === '../../api-base-url' ? { apiBaseUrl } : require('../apps/web/src/app/features/pet/pet-clips.ts'),
  }, { filename: catalogPath });
  return module.exports.mergePetCatalog;
};

test('synced media accepts only the configured relative or absolute API prefix and immutable filenames', () => {
  for (const base of ['/service', '/service.v2/', 'http://localhost:3333/backend/']) {
    const merge = configuredCatalog(base);
    const prefix = base.replace(/\/+$/, '');
    const valid = `${prefix}/pet/assets/${'a'.repeat(40)}.webm`;
    const merged = merge([extra({ src: valid })]);
    assert.equal(merged.length, 116);
    assert.equal(merged.find(clip => clip.id === extra().id).src, valid);
    for (const src of [
      cachedSource('a'), `https://unrelated.example/pet/assets/${'a'.repeat(40)}.webm`,
      `${prefix}/pet/assets/../${'a'.repeat(40)}.webm`, `${valid}?redirect=elsewhere`,
      `${prefix}/pet/assets/${'a'.repeat(40)}.webm/extra`,
    ]) assert.equal(merge([extra({ src })]).length, 115, 'reject a source outside the exact configured immutable media path');
    assert.equal(merge([PET_CLIPS[0]]).find(clip => clip.id === PET_CLIPS[0].id).src, PET_CLIPS[0].src);
  }
});

test('a catalog revision clears the old shuffle bag and automatically reaches newly synced actions', () => {
  const controller = createPetAnimationPolicy(() => 0.999);
  ended(controller);
  ended(controller);
  const before = controller.snapshot();
  const merged = mergePetCatalog([extra()]);
  const updated = controller.updateCatalog(merged);
  assert.equal(updated.request.serial, before.request.serial, 'finite playback finishes before switching its media');
  assert.equal(updated.request.clip, before.request.clip);
  const expected = new Set(ambientPetClips(false, merged).map(clip => clip.id));
  const visited = new Set();
  for (let index = 0; index < expected.size * 3; index++) visited.add(ended(controller).request.clip.id);
  assert.deepEqual(visited, expected);
});

test('new click and speech actions join their existing automatic interaction pools', () => {
  const controller = createPetAnimationPolicy(() => 0.37);
  controller.updateCatalog([
    extra({ id: 'synced-new-click', category: 'click' }),
    extra({ id: 'synced-new-speech', category: 'speech', src: cachedSource('b') }),
  ]);
  const touches = new Set();
  for (let index = 0; index < 6; index++) { touches.add(controller.touch().request.clip.id); ended(controller); }
  assert.ok(touches.has('synced-new-click'));
  controller.reconcile({ ...idle, activities: { speech: { id: 1, mood: 'speaking' } } });
  const speech = new Set([controller.snapshot().request.clip.id]);
  for (let index = 0; index < 4; index++) speech.add(ended(controller).request.clip.id);
  assert.ok(speech.has('synced-new-speech'));
});

test('refreshing a finite busy clip preserves its first playback and uses updated media on the next bag', () => {
  const controller = createPetAnimationPolicy(() => 0.999);
  const working = { ...idle, activities: { command: { id: 1, mood: 'working' } } };
  const previous = controller.reconcile(working);
  const refreshed = controller.updateCatalog([replacement('work-busy-tapping', 'b')]);
  assert.equal(refreshed.status, 'Working');
  assert.equal(refreshed.request.loop, false);
  assert.equal(refreshed.request.serial, previous.request.serial);
  assert.equal(refreshed.request.clip.src, previous.request.clip.src);
  assert.equal(controller.reconcile(working).request.serial, refreshed.request.serial);
  let updated;
  for (let index = 0; index < 3; index++) {
    const next = ended(controller);
    if (next.request.clip.id === 'work-busy-tapping') updated = next;
  }
  assert.equal(updated.request.clip.src, cachedSource('b'));
  const complete = controller.reconcile({ ...idle, reaction: { id: 2, mood: 'happy' } });
  assert.equal(complete.status, 'Done');
  assert.equal(controller.onEnded(previous.request.serial).request.serial, complete.request.serial);
  assert.equal(ended(controller).completedReactionId, 2);
});

test('catalog updates preserve sleep, drag, and pending reactions', () => {
  const controller = createPetAnimationPolicy(() => 0.999);
  controller.sleep();
  const asleep = ended(controller);
  const refreshed = controller.updateCatalog([replacement('sleep-sleep', 'b')]);
  assert.equal(refreshed.sleeping, true);
  assert.equal(refreshed.status, 'Sleeping');
  assert.equal(refreshed.request.clip.src, cachedSource('b'));
  assert.ok(refreshed.request.serial > asleep.request.serial);
  assert.equal(controller.onEnded(asleep.request.serial).sleeping, true);
  controller.wake(); ended(controller);
  const dragging = controller.reconcile({ ...idle, dragging: true, reaction: { id: 3, mood: 'sad' } });
  const draggedUpdate = controller.updateCatalog([replacement('drag-being-dragged', 'c')]);
  assert.equal(draggedUpdate.request.clip.id, 'drag-being-dragged');
  assert.equal(draggedUpdate.request.clip.src, cachedSource('c'));
  assert.ok(draggedUpdate.request.serial > dragging.request.serial);
  controller.drop(true);
  controller.reconcile({ ...idle, reaction: { id: 3, mood: 'sad' } });
  assert.equal(ended(controller).request.clip.id, 'work-sigh-after-error');
  const reacting = controller.snapshot();
  controller.updateCatalog([replacement('work-sigh-after-error', 'd')]);
  assert.equal(controller.snapshot().request.serial, reacting.request.serial);
  assert.equal(ended(controller).completedReactionId, 3);
});

test('synced movement remains excluded while pinned and text artwork cannot be mirrored', () => {
  const merged = mergePetCatalog([
    extra({ id: 'synced-new-movement', category: 'move' }),
    extra({ id: 'synced-text-expression', category: 'text', src: cachedSource('b') }),
  ]);
  const controller = createPetAnimationPolicy(() => 0.37, merged);
  controller.reconcile({ ...idle, pinned: true });
  controller.updateCatalog(merged);
  const expected = ambientPetClips(true, merged);
  const seen = new Set();
  for (let index = 0; index < expected.length * 3; index++) {
    const clip = ended(controller).request.clip;
    assert.ok(!['move', 'turn'].includes(clip.category));
    if (clip.category === 'text') assert.equal(clip.noMirror, true);
    seen.add(clip.id);
  }
  assert.ok(seen.has('synced-text-expression'));
  assert.ok(!seen.has('synced-new-movement'));
});

const storePath = require.resolve('../apps/web/src/app/features/pet/pet-catalog-store.ts');
const storeCode = transformSync(readFileSync(storePath, 'utf8'), { loader: 'ts', format: 'cjs', target: 'node22' }).code;
const storeFixture = () => {
  const module = { exports: {} };
  vm.runInNewContext(storeCode, { module, exports: module.exports, require: createRequire(storePath) }, { filename: storePath });
  return module.exports.usePetCatalogStore;
};

test('the shared catalog starts offline and an unchanged revision refreshes metadata without replaying media', () => {
  const store = storeFixture();
  assert.equal(store.getState().clips, PET_CLIPS);
  assert.equal(store.getState().sourceCommit, null);
  store.getState().setCatalog({ clips: [extra()], revision: 'revision-one', sourceCommit: 'a'.repeat(40), checkedAt: '2026-12-09T12:00:00.000Z' });
  const clips = store.getState().clips;
  assert.equal(clips.length, 116);
  store.getState().setCatalog({ clips: [], revision: 'revision-one', sourceCommit: 'a'.repeat(40), checkedAt: '2026-12-09T12:05:00.000Z' });
  assert.equal(store.getState().clips, clips);
  assert.equal(store.getState().checkedAt, '2026-12-09T12:05:00.000Z');
  store.getState().setCatalog({ clips: null, revision: 'bad', sourceCommit: null, checkedAt: null });
  assert.equal(store.getState().clips, clips);
});

const hookPath = require.resolve('../apps/web/src/app/features/pet/use-pet-animation.ts');
const hookCode = transformSync(readFileSync(hookPath, 'utf8'), { loader: 'ts', format: 'cjs', target: 'node22' }).code;
const hookFixture = () => {
  const refs = [], states = [], callbacks = [], effects = [];
  let refIndex, stateIndex, callbackIndex, effectIndex, pending = [];
  let catalog = { clips: PET_CLIPS, revision: 'bundled' };
  const activity = { activities: { command: { id: 1, mood: 'working' } }, reaction: null };
  const calls = { created: 0, refreshed: 0, reconciled: 0 };
  const timers = new Map();
  let nextTimer = 0;
  const activityStore = selector => selector(activity);
  activityStore.getState = () => activity;
  activityStore.subscribe = () => () => undefined;
  const same = (left, right) => left && right.every((value, index) => value === left[index]);
  const module = { exports: {} };
  vm.runInNewContext(hookCode, {
    module, exports: module.exports,
    document: { addEventListener: () => undefined, removeEventListener: () => undefined },
    setTimeout: callback => { timers.set(++nextTimer, callback); return nextTimer; },
    clearTimeout: id => timers.delete(id),
    require: name => {
      if (name === 'react') return {
        useRef: initial => refs[refIndex++] ??= { current: initial },
        useCallback: (callback, deps) => {
          const index = callbackIndex++;
          if (!same(callbacks[index]?.deps, deps)) callbacks[index] = { callback, deps };
          return callbacks[index].callback;
        },
        useEffect: (callback, deps) => {
          const index = effectIndex++;
          if (!same(effects[index]?.deps, deps)) pending.push(() => {
            effects[index]?.cleanup?.();
            effects[index] = { deps, cleanup: callback() };
          });
        },
      };
      if (name === 'react-use') return {
        useSetState: initial => {
          const index = stateIndex++;
          states[index] ??= { value: initial, set: update => {
            const next = typeof update === 'function' ? update(states[index].value) : update;
            states[index].value = { ...states[index].value, ...next };
          } };
          return [states[index].value, states[index].set];
        },
      };
      if (name === './pet-activity') return { usePetActivityStore: activityStore, petEvents: { clearReaction: () => undefined } };
      if (name === './pet-catalog-store') return { usePetCatalogStore: selector => selector(catalog) };
      if (name === './pet-animation-policy') return { createPetAnimationPolicy: (_random, clips) => {
        calls.created++;
        const policy = createPetAnimationPolicy(() => 0.37, clips);
        const refresh = policy.updateCatalog, reconcile = policy.reconcile;
        policy.updateCatalog = next => { calls.refreshed++; return refresh(next); };
        policy.reconcile = input => { calls.reconciled++; return reconcile(input); };
        return policy;
      } };
      throw new Error('Unexpected hook dependency: ' + name);
    },
  }, { filename: hookPath });
  return {
    calls, timers,
    catalog: next => { catalog = next; },
    render: flags => {
      refIndex = stateIndex = callbackIndex = effectIndex = 0;
      const result = module.exports.usePetAnimation({ dragging: false, hidden: false, reducedMotion: false, pinned: false, ...flags });
      const ready = pending; pending = [];
      ready.forEach(run => run());
      return result;
    },
    cleanup: () => effects.forEach(effect => effect.cleanup?.()),
  };
};

test('catalog refresh keeps the hook controller while hidden or reduced motion suppresses new activity', () => {
  for (const flags of [{ hidden: true }, { reducedMotion: true }]) {
    const f = hookFixture();
    f.render();
    const before = f.render();
    assert.equal(before.status, 'Working');
    const reconciled = f.calls.reconciled;
    f.catalog({ clips: mergePetCatalog([replacement('work-busy-tapping', 'c')]), revision: 'synced' });
    f.render(flags);
    const refreshed = f.render(flags);
    assert.equal(f.calls.created, 1);
    assert.equal(f.calls.refreshed, 1);
    assert.equal(f.calls.reconciled, reconciled);
    assert.equal(f.timers.size, 0);
    assert.equal(refreshed.status, 'Working');
    assert.equal(refreshed.request.clip.src, before.request.clip.src);
    assert.equal(refreshed.request.serial, before.request.serial, 'a catalog refresh cannot cut the first finite busy playback');
    f.cleanup();
  }
});
