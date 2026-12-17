// Unit tests for the guided practice game's step machine and tip placement (utils/tutorialSteps.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  STEPS, COUNTED, stepAt, indexOf, initialState, sync, next, back, cancelExit, skipToEnd,
  nextState, isReviewing, placeBubble, intersects
} from '../src/utils/tutorialSteps.js';
import { TUTORIAL_COPY, fmt } from '../src/utils/tutorialCopy.js';

const setup = (extra = {}) => ({ screen: 'setup', status: 'filling', cardFull: false, myCalls: 0, botCalls: 0, ...extra });
const game = (extra = {}) => ({ screen: 'game', status: 'playing', cardFull: true, myCalls: 0, botCalls: 0, ...extra });
const id = s => stepAt(s.index).id;

test('steps: order and copy for each', () => {
  assert.deepEqual(STEPS.map(s => s.id), ['fill', 'start', 'turn', 'bot', 'lines', 'finish', 'ready']);
  assert.equal(COUNTED, 6);
  for (const s of STEPS) assert.ok(TUTORIAL_COPY.steps[s.id]?.title, `copy for ${s.id}`);
  assert.equal(fmt('Call {n}', { n: 7 }), 'Call 7');
  assert.equal(fmt('Step {i} of {total}', { i: 2 }), 'Step 2 of {total}');
});

test('copy: plain, no exclamation marks', () => {
  const walk = (v) => (typeof v === 'string' ? [v] : Object.values(v).flatMap(walk));
  for (const line of walk(TUTORIAL_COPY)) assert.ok(!line.includes('!'), line);
});

test('the whole tutorial, start to finish', () => {
  let s = initialState();
  assert.equal(id(s), 'fill');
  s = sync(s, setup());
  assert.equal(id(s), 'fill', 'waits for a full card');
  s = sync(s, setup({ cardFull: true }));
  assert.equal(id(s), 'start');
  s = sync(s, game());
  assert.equal(id(s), 'turn');
  s = sync(s, game({ myCalls: 1 }));
  assert.equal(id(s), 'bot');
  assert.deepEqual(nextState(s, game({ myCalls: 1 })), { show: true, enabled: false }, 'Next waits for the bot');
  assert.equal(next(s, game({ myCalls: 1 })), s, 'disabled Next does nothing');
  s = next(s, game({ myCalls: 1, botCalls: 1 }));
  assert.equal(id(s), 'lines');
  s = sync(s, game({ myCalls: 2, botCalls: 1 }));
  assert.equal(id(s), 'lines', 'info steps wait for Next');
  s = next(s, game({ myCalls: 2, botCalls: 1 }));
  assert.equal(id(s), 'finish');
  assert.deepEqual(nextState(s, game()), { show: false, enabled: false });
  s = sync(s, game({ status: 'finished', myCalls: 9, botCalls: 8 }));
  assert.equal(id(s), 'ready');
  assert.equal(sync(s, game({ status: 'finished' })), s, 'stays on the closing card');
});

test('sync returns the same object when nothing changed', () => {
  const s = initialState();
  assert.equal(sync(s, setup()), s);
  assert.equal(sync(s, null), s);
});

test('a finished round jumps to the closing card from any step', () => {
  for (const name of ['fill', 'turn', 'bot', 'lines']) {
    const s = { ...initialState(), index: indexOf(name), furthest: indexOf(name) };
    assert.equal(id(sync(s, game({ status: 'finished' }))), 'ready', name);
  }
});

test('a reload on the game screen catches up', () => {
  assert.equal(id(sync(initialState(), game())), 'turn');
  assert.equal(id(sync(initialState(), game({ myCalls: 3, botCalls: 3 }))), 'finish');
});

test('back: previous step on the same screen, else ask to leave', () => {
  let s = { ...initialState(), index: indexOf('start'), furthest: indexOf('start') };
  s = back(s);
  assert.equal(id(s), 'fill');
  assert.ok(isReviewing(s));
  assert.deepEqual(nextState(s, setup({ cardFull: true })), { show: true, enabled: true });
  assert.equal(id(sync(s, setup({ cardFull: true }))), 'fill', 'a reviewed step does not skip ahead on its own');
  s = next(s, setup({ cardFull: true }));
  assert.equal(id(s), 'start');
  assert.ok(!isReviewing(s));

  s = back(back(s));
  assert.equal(id(s), 'fill');
  assert.equal(s.exitAsk, true, 'Back on the first step asks to leave');
  s = back(s);
  assert.equal(s.exitAsk, false, 'Back again closes the question');
  assert.equal(cancelExit({ ...s, exitAsk: true }).exitAsk, false);

  const turn = { ...initialState(), index: indexOf('turn'), furthest: indexOf('turn') };
  assert.equal(back(turn).exitAsk, true, 'no going back to the setup screen from the game');
  const lines = { ...initialState(), index: indexOf('lines'), furthest: indexOf('lines') };
  assert.equal(id(back(lines)), 'bot');

  const ready = { ...initialState(), index: indexOf('ready'), furthest: indexOf('ready') };
  assert.equal(back(ready), ready);
});

test('skip to the end', () => {
  const s = skipToEnd({ ...initialState(), index: indexOf('finish'), furthest: indexOf('finish') });
  assert.equal(id(s), 'ready');
  assert.equal(s.skipped, true);
});

const VIEWPORTS = [[360, 640], [390, 844], [412, 915], [844, 390], [1280, 800]];

test('placement: never covers the anchor and stays on screen', () => {
  const bubble = { w: 300, h: 130 };
  for (const [w, h] of VIEWPORTS) {
    const viewport = { w, h };
    for (const anchor of [
      { left: 20, top: 20, width: 60, height: 40 },
      { left: w / 2 - 30, top: h / 2 - 20, width: 60, height: 40 },
      { left: w - 80, top: h - 60, width: 60, height: 40 },
      { left: 10, top: h * 0.2, width: Math.min(320, w - 20), height: h * 0.5 }
    ]) {
      const p = placeBubble({ anchor, bubble, viewport, margin: 8 });
      const box = { left: p.left, top: p.top, width: Math.min(bubble.w, w - 16), height: bubble.h };
      assert.ok(box.left >= 8 && box.left + box.width <= w - 8 + 1, `x on screen at ${w}x${h}`);
      assert.ok(box.top >= 8 - 1 && box.top + box.height <= h - 8 + 1, `y on screen at ${w}x${h}`);
      if (!p.squeezed) assert.ok(!intersects(box, anchor), `covers anchor at ${w}x${h}: ${JSON.stringify(p)}`);
    }
  }
});

test('placement: keeps clear of the other lit parts when it can', () => {
  const viewport = { w: 360, h: 640 };
  const card = { left: 20, top: 120, width: 320, height: 320 };
  const shuffle = { left: 140, top: 470, width: 90, height: 36 };
  const p = placeBubble({ anchor: shuffle, holes: [card, shuffle], bubble: { w: 300, h: 110 }, viewport, margin: 8 });
  const box = { left: p.left, top: p.top, width: 300, height: 110 };
  assert.ok(!intersects(box, card) && !intersects(box, shuffle));
  assert.equal(p.side, 'bottom');
});

test('placement without an anchor: an edge clear of the lit parts', () => {
  const viewport = { w: 360, h: 640 };
  const bottomBar = { left: 0, top: 580, width: 360, height: 60 };
  const p = placeBubble({ anchor: null, holes: [bottomBar], bubble: { w: 340, h: 56 }, viewport, margin: 8 });
  assert.equal(p.side, 'top');
  assert.equal(placeBubble({ anchor: null, holes: [], bubble: { w: 340, h: 56 }, viewport, margin: 8 }).side, 'bottom');
});
