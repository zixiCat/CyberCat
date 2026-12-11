const assert = require('node:assert/strict');
const { test } = require('node:test');
const vm = require('node:vm');
const { buildSync } = require('esbuild');

const sourcePath = require.resolve('../apps/web/src/app/features/pet/pet-animation-policy.ts');
const compiled = buildSync({
  entryPoints: [sourcePath], bundle: true, platform: 'node', format: 'cjs',
  target: 'node22', write: false,
}).outputFiles[0].text;
const moduleUnderTest = { exports: {} };
vm.runInNewContext(compiled, { module: moduleUnderTest, exports: moduleUnderTest.exports, process: { env: {} } }, { filename: sourcePath });
const { createPetAnimationPolicy, ambientPetClips } = moduleUnderTest.exports;
const idle = { activities: {}, reaction: null, dragging: false, pinned: false };
const policy = () => createPetAnimationPolicy(() => 0.37);
const ended = (controller) => controller.onEnded(controller.snapshot().request.serial);
const id = (state) => state.request.clip.id;
const category = (state) => state.request.clip.category;
const working = new Set(['work-busy-tapping', 'small-write-code', 'small-tap-the-desk']);
const thinking = new Set(['work-thinking-bubbles', 'work-waiting-and-pacing', 'play-solve-a-rubik-cube']);
const reading = new Set(['work-organize-results', 'small-take-notes']);
const happy = new Set(['work-celebrate-success', 'clicks-happy-bounce', 'clicks-ticklish-laughter']);
const sad = new Set(['work-sigh-after-error', 'clicks-pouting']);
const includes = (pool, state) => assert.ok(pool.has(id(state)), id(state));

test('ambient shuffle bags visit every eligible clip once before repeating and honor pinning', () => {
  for (const pinned of [false, true]) {
    const controller = policy();
    controller.reconcile({ ...idle, pinned });
    const expected = new Set(Array.from(ambientPetClips(pinned), (clip) => clip.id));
    const seen = new Set();
    for (let count = 0; count < expected.size * 3; count++) seen.add(id(ended(controller)));
    assert.deepEqual(seen, expected);
    assert.equal(expected.size, pinned ? 92 : 96);
    assert.equal(Array.from(ambientPetClips(pinned)).some((clip) => ['turn', 'move'].includes(clip.category)), !pinned);
  }
  const controller = policy();
  for (let count = 0; count < 20; count++) ended(controller);
  controller.reconcile({ ...idle, pinned: true });
  for (let count = 0; count < 120; count++) assert.ok(!['turn', 'move'].includes(category(ended(controller))));
});

test('the newest concurrent activity wins and a finished operation reacts before resuming another source', () => {
  const controller = policy();
  const activities = { command: { id: 1, mood: 'working' }, speech: { id: 2, mood: 'speaking' } };
  assert.equal(category(controller.reconcile({ ...idle, activities })), 'speech');
  const reaction = { id: 3, mood: 'happy' };
  const response = controller.reconcile({ ...idle, activities: { command: activities.command }, reaction });
  includes(happy, response);
  const completed = ended(controller);
  assert.equal(completed.completedReactionId, 3);
  includes(working, completed);
  assert.equal(completed.request.loop, false);
  const stableSerial = completed.request.serial;
  controller.reconcile({ ...idle, activities: { command: activities.command }, reaction: null });
  assert.equal(controller.snapshot().request.serial, stableSerial);
});

test('reaction identity prevents duplicate playback and stale ended events cannot consume a newer reaction', () => {
  const controller = policy();
  const first = controller.reconcile({ ...idle, reaction: { id: 1, mood: 'happy' } });
  const duplicate = controller.reconcile({ ...idle, reaction: { id: 1, mood: 'happy' } });
  assert.equal(duplicate.request.serial, first.request.serial);
  const newer = controller.reconcile({ ...idle, reaction: { id: 2, mood: 'sad' } });
  includes(sad, newer);
  assert.equal(controller.onEnded(first.request.serial).completedReactionId, undefined);
  assert.equal(controller.snapshot().request.serial, newer.request.serial);
  assert.equal(ended(controller).completedReactionId, 2);
  const after = controller.snapshot().request.serial;
  controller.reconcile({ ...idle, reaction: { id: 2, mood: 'sad' } });
  assert.equal(controller.snapshot().request.serial, after);
});

test('dragging outranks reactions and pointer release preserves the requested drop animation', () => {
  const controller = policy();
  const reaction = { id: 3, mood: 'happy' };
  assert.equal(id(controller.reconcile({ ...idle, dragging: true, reaction })), 'drag-being-dragged');
  assert.equal(controller.snapshot().request.loop, true);
  const dropped = controller.drop(true);
  const reconciled = controller.reconcile({ ...idle, dragging: false, reaction });
  assert.equal(id(reconciled), 'impacts-dizzy-after-collision');
  assert.equal(reconciled.request.serial, dropped.request.serial);
  includes(happy, ended(controller));
  assert.equal(ended(controller).completedReactionId, 3);
});

test('touch cycles all five responses and resumes the active operation after each one', () => {
  const controller = policy();
  const input = { ...idle, activities: { command: { id: 1, mood: 'working' } } };
  controller.reconcile(input);
  const seen = new Set();
  for (let count = 0; count < 5; count++) {
    const touched = controller.touch();
    assert.equal(category(touched), 'click');
    seen.add(id(touched));
    assert.equal(controller.reconcile(input).request.serial, touched.request.serial);
    includes(working, ended(controller));
  }
  assert.equal(seen.size, 5);
  assert.equal(category(controller.drop(false)), 'click');
});

test('sleep runs start then loop, and waking finishes before app activity resumes', () => {
  const controller = policy();
  assert.equal(id(controller.sleep()), 'sleep-fall-asleep');
  const asleep = ended(controller);
  assert.equal(id(asleep), 'sleep-sleep');
  assert.equal(asleep.request.loop, true);
  assert.equal(asleep.sleeping, true);
  const waking = controller.reconcile({ ...idle, activities: { assistant: { id: 1, mood: 'thinking' } } });
  assert.equal(id(waking), 'sleep-wake-up');
  assert.equal(waking.sleeping, false);
  assert.equal(controller.touch().request.serial, waking.request.serial, 'the waking click must not replace the wake transition');
  const firstBusy = ended(controller);
  includes(thinking, firstBusy);
  const nextBusy = ended(controller);
  includes(thinking, nextBusy);
  assert.notEqual(id(nextBusy), id(firstBusy));
  const busySerial = controller.snapshot().request.serial;
  controller.sleep();
  assert.equal(controller.snapshot().request.serial, busySerial, 'automatic sleep must not interrupt work');
  assert.equal(id(controller.sleep(true)), 'sleep-fall-asleep', 'explicit sleep remains available');
});

test('every one of the 115 clips is reachable through ambient, operations, or direct pet interaction', () => {
  const seen = new Set();
  const visit = (state) => { seen.add(id(state)); return state; };
  const controller = policy();
  visit(controller.snapshot());
  for (let count = 0; count < 96 * 3; count++) visit(ended(controller));
  for (const mood of ['thinking', 'working', 'reading', 'speaking']) {
    visit(controller.reconcile({ ...idle, activities: { assistant: { id: 1, mood } } }));
    for (let count = 0; count < 3; count++) visit(ended(controller));
  }
  let reactionId = 10;
  controller.reconcile(idle);
  for (const mood of ['happy', 'sad', 'curious']) {
    for (let count = 0; count < 3; count++) {
      visit(controller.reconcile({ ...idle, reaction: { id: reactionId++, mood } }));
      ended(controller);
    }
  }
  for (let count = 0; count < 5; count++) { visit(controller.touch()); ended(controller); }
  visit(controller.reconcile({ ...idle, dragging: true }));
  visit(controller.drop(true));
  controller.reconcile(idle);
  ended(controller);
  visit(controller.sleep());
  visit(ended(controller));
  visit(controller.wake());
  assert.equal(seen.size, 115);
  const textClips = Array.from(ambientPetClips(false)).filter((clip) => clip.category === 'text');
  assert.equal(textClips.length, 2);
  assert.ok(textClips.every((clip) => clip.noMirror), 'text artwork must retain its no-mirror marker');
});

test('new work interrupts old success and error reactions, and cancelling it cannot replay them', () => {
  for (const mood of ['happy', 'sad']) {
    const controller = policy();
    const oldReaction = { id: 4, mood };
    const celebrating = controller.reconcile({ ...idle, reaction: oldReaction });
    const started = controller.reconcile({
      ...idle, reaction: oldReaction,
      activities: { translation: { id: 5, mood: 'reading' } },
    });
    includes(reading, started);
    assert.equal(started.completedReactionId, oldReaction.id, 'clear only the superseded reaction identity');
    assert.ok(started.request.serial > celebrating.request.serial);
    assert.equal(controller.onEnded(celebrating.request.serial).completedReactionId, undefined);
    assert.equal(controller.snapshot().request.serial, started.request.serial);

    const cancelled = controller.reconcile({ ...idle, reaction: oldReaction });
    assert.notEqual(id(cancelled), id(celebrating), 'even a delayed store clear cannot replay the old reaction');
    assert.equal(cancelled.completedReactionId, undefined);
    for (let count = 0; count < 10; count++) {
      assert.notEqual(id(ended(controller)), id(celebrating));
    }
    controller.reconcile(idle);
    assert.equal(controller.snapshot().status, null);
  }
});

test('new work consumes an older queued reaction without cutting a direct pet interaction', () => {
  const controller = policy();
  const touched = controller.touch();
  const reaction = { id: 2, mood: 'happy' };
  controller.reconcile({ ...idle, reaction });
  const updated = controller.reconcile({
    ...idle, reaction, activities: { assistant: { id: 3, mood: 'thinking' } },
  });
  assert.equal(updated.request.serial, touched.request.serial);
  assert.equal(updated.completedReactionId, reaction.id);
  includes(thinking, ended(controller));
  assert.equal(controller.reconcile({ ...idle, reaction }).status, null);
});

test('ordinary app notices are quiet one-shot animations and never queue behind another interaction', () => {
  for (const [kind, pool] of [
    ['typing', new Set(['small-take-notes', 'small-write-code', 'work-organize-results'])],
    ['navigate', new Set(['clicks-wave-hello', 'small-maid-curtsy'])],
    ['search', new Set(['work-thinking-bubbles', 'small-take-notes'])],
  ]) {
    const controller = policy();
    const notice = controller.notice(kind);
    includes(pool, notice);
    assert.equal(notice.status, null);
    assert.equal(notice.request.loop, false);
    assert.equal(controller.notice('typing').request.serial, notice.request.serial);
    assert.equal(controller.reconcile(idle).request.serial, notice.request.serial);
    assert.equal(ended(controller).status, null);
    assert.ok(ambientPetClips(false).some(clip => clip.id === id(controller.snapshot())));
  }
});

test('notices cannot interrupt work, completion, touch, drop, drag, sleep, or wake', () => {
  const scenarios = [
    controller => controller.reconcile({ ...idle, activities: { command: { id: 1, mood: 'working' } } }),
    controller => controller.reconcile({ ...idle, reaction: { id: 1, mood: 'happy' } }),
    controller => controller.touch(),
    controller => controller.drop(true),
    controller => controller.reconcile({ ...idle, dragging: true }),
    controller => controller.sleep(),
    controller => { controller.sleep(); return ended(controller); },
    controller => { controller.sleep(); return controller.wake(); },
  ];
  for (const start of scenarios) {
    const controller = policy();
    const current = start(controller);
    for (const kind of ['typing', 'navigate', 'search']) {
      assert.equal(controller.notice(kind).request.serial, current.request.serial, id(current));
    }
  }
});

test('real operations and completion reactions immediately preempt an idle notice', () => {
  for (const kind of ['typing', 'navigate', 'search']) {
    const controller = policy();
    const notice = controller.notice(kind);
    const work = controller.reconcile({ ...idle, activities: { assistant: { id: 1, mood: 'thinking' } } });
    includes(thinking, work);
    assert.ok(work.request.serial > notice.request.serial);
    assert.equal(controller.onEnded(notice.request.serial).request.serial, work.request.serial);
    controller.reconcile(idle);
    controller.notice(kind);
    includes(sad, controller.reconcile({ ...idle, reaction: { id: 2, mood: 'sad' } }));
  }
});

test('rapid Working and Thinking share one busy playback and success waits for its actual end', () => {
  for (const [firstMood, nextMood] of [['working', 'thinking'], ['thinking', 'working']]) {
    const controller = policy();
    const first = controller.reconcile({ ...idle, activities: { command: { id: 1, mood: firstMood } } });
    const next = controller.reconcile({ ...idle, activities: { assistant: { id: 2, mood: nextMood } } });
    assert.equal(next.request.serial, first.request.serial);
    const result = controller.reconcile({ ...idle, reaction: { id: 3, mood: 'happy' } });
    assert.equal(result.request.serial, first.request.serial, 'completion must not truncate the busy video');
    assert.equal(result.completedReactionId, undefined);
    assert.equal(controller.notice('search').request.serial, first.request.serial);
    assert.equal(controller.onEnded(first.request.serial - 1).request.serial, first.request.serial);
    includes(happy, ended(controller));
    assert.equal(ended(controller).completedReactionId, 3);
    assert.equal(controller.reconcile({ ...idle, reaction: { id: 3, mood: 'happy' } }).status, null);
  }
});

test('busy videos advance while work continues; later completion needs no extra busy cycle', () => {
  const controller = policy();
  const input = { ...idle, activities: { command: { id: 1, mood: 'working' } } };
  const first = controller.reconcile(input);
  const next = ended(controller);
  includes(working, next);
  assert.notEqual(id(next), id(first));
  assert.equal(next.request.loop, false);
  includes(happy, controller.reconcile({ ...idle, reaction: { id: 2, mood: 'happy' } }));
});

test('cancellation and errors do not wait for busy playback, and new work supersedes queued success', () => {
  const controller = policy();
  controller.reconcile({ ...idle, activities: { command: { id: 1, mood: 'working' } } });
  assert.equal(controller.reconcile(idle).status, null);
  controller.reconcile({ ...idle, activities: { command: { id: 2, mood: 'working' } } });
  includes(sad, controller.reconcile({ ...idle, reaction: { id: 3, mood: 'sad' } }));
  controller.reconcile({ ...idle, activities: { command: { id: 4, mood: 'working' } } });
  controller.reconcile({ ...idle, reaction: { id: 5, mood: 'happy' } });
  const newer = controller.reconcile({ ...idle, reaction: { id: 5, mood: 'happy' }, activities: { command: { id: 6, mood: 'working' } } });
  assert.equal(newer.completedReactionId, 5);
  includes(working, ended(controller));
});

test('idle variety leaves two quiet clips between broader ambient choices', () => {
  const controller = policy();
  const quiet = new Set(['idle-idle-breathing', 'small-humming', 'small-big-stretch', 'small-mirror-check']);
  for (let count = 0; count < 8; count++) {
    includes(quiet, ended(controller));
    includes(quiet, ended(controller));
    const variety = ended(controller);
    assert.ok(ambientPetClips(false).some(clip => clip.id === id(variety)));
  }
});
