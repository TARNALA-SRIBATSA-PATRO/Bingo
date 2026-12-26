// Immersive (full screen) play: which games use it and the state behind the hook.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  IMMERSIVE_IDS, STRINGS, isImmersive, orientationFor, initialState, reduce, shouldKeepAwake,
  enterFullscreen, exitFullscreen, takeAppExit, fullscreenSupported,
} from '../src/play/immersive.js';

const run = (...events) => events.reduce(reduce, initialState);

test('immersive: the flag wins, the listed ids are the default', () => {
  assert.equal(isImmersive('chess', {}), false);
  assert.equal(isImmersive('chess', { immersive: true }), true);
  for (const id of ['galirunner', 'pahadidash', 'snake', 'lagori', 'archery', 'pool']) {
    assert.equal(isImmersive(id, undefined), true, id);
  }
  assert.equal(isImmersive('pool', { immersive: false }), false);
  assert.equal(IMMERSIVE_IDS.size, 20);
});

test('immersive: portrait unless the meta says landscape', () => {
  assert.equal(orientationFor({}), 'portrait');
  assert.equal(orientationFor({ orientation: 'landscape' }), 'landscape');
  assert.equal(orientationFor({ shell: { orientation: 'landscape' } }), 'landscape');
});

test('immersive: losing full screen pauses only a running game the app did not close', () => {
  assert.equal(run({ type: 'fs-enter' }).fs, true);
  assert.equal(run({ type: 'fs-enter' }, { type: 'fs-exit', byApp: false, playing: true }).sheet, true);
  assert.equal(run({ type: 'fs-enter' }, { type: 'fs-exit', byApp: true, playing: true }).sheet, false);
  assert.equal(run({ type: 'fs-enter' }, { type: 'fs-exit', byApp: false, playing: false }).sheet, false);
});

test('immersive: pause, resume, opting out and game over', () => {
  assert.equal(run({ type: 'pause', playing: false }).sheet, false);
  assert.equal(run({ type: 'pause', playing: true }).sheet, true);
  assert.equal(run({ type: 'pause', playing: true }, { type: 'resume' }).sheet, false);
  assert.equal(run({ type: 'pause', playing: true }, { type: 'game-over' }).sheet, false);
  assert.equal(run({ type: 'opt-out' }).optedOut, true);
  assert.equal(run({ type: 'opt-out' }, { type: 'fs-enter' }).optedOut, false);
});

test('immersive: the screen stays awake only while running', () => {
  const on = { playing: true, paused: false, hidden: false, runOver: false };
  assert.equal(shouldKeepAwake(on), true);
  for (const k of ['paused', 'hidden', 'runOver']) assert.equal(shouldKeepAwake({ ...on, [k]: true }), false, k);
  assert.equal(shouldKeepAwake({ ...on, playing: false }), false);
});

test('immersive: full screen calls use the webkit names and never throw', () => {
  let asked = 0;
  const webkit = { documentElement: { webkitRequestFullscreen: () => { asked += 1; } }, webkitExitFullscreen: () => {} };
  assert.equal(fullscreenSupported(webkit), true);
  enterFullscreen(webkit);
  assert.equal(asked, 1);
  assert.equal(fullscreenSupported({ documentElement: {} }), false);
  enterFullscreen({ documentElement: { requestFullscreen: () => { throw new Error('no'); } } });
  exitFullscreen({ webkitFullscreenElement: {}, webkitExitFullscreen: () => {} });
  assert.equal(takeAppExit(), true);
  assert.equal(takeAppExit(), false);
});

test('immersive: English and Hindi fit the same keys, plain copy', () => {
  assert.deepEqual(Object.keys(STRINGS.en), Object.keys(STRINGS.hi));
  for (const v of [...Object.values(STRINGS.en), ...Object.values(STRINGS.hi)]) {
    assert.ok(!v.includes('!') && !/\p{Extended_Pictographic}/u.test(v), v);
  }
});
