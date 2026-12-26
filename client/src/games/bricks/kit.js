// Brick Breaker's kit for the shared arcade board (contract: ../arcade/ArcadeBoard.jsx).
// Touch: drag anywhere and the paddle glides under the finger; tap to launch (or fire the laser).
// Keys: left and right arrows (held, the target keeps moving), space launches or fires.
import def, { W, halfWidth } from '../../../../games/bricks/sim.js';
import { makeController } from '../../../../games/bricks/bot.js';
import { createPainter } from './painter.js';
import meta from './meta.js';

const KEY_STEP = 9;      // sim units every 16 ms while an arrow is held
const TAP_PX = 10;
const TAP_MS = 350;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

function target(api, x) {
  if (!api.running()) return;
  const n = Math.round(clamp(x, 0, W));
  if (n === api.ui.lastX && api.sim().tx === n) return;
  api.ui.lastX = n;
  api.emit('X', n, true);
}

function fire(api) {
  if (api.sim().las > 0) api.emit('K', 0, true);
}

function stopKeys(ui) {
  if (ui.timer) clearInterval(ui.timer);
  ui.timer = 0;
  ui.left = false;
  ui.right = false;
  ui.kx = null;
}

function keyStep(api) {
  const ui = api.ui;
  if (!api.running()) { stopKeys(ui); return; }
  const dir = (ui.right ? 1 : 0) - (ui.left ? 1 : 0);
  if (!dir) return;
  const sim = api.sim();
  const hw = halfWidth(sim);
  const from = ui.kx === null || ui.kx === undefined ? sim.px : ui.kx;
  // The target stays a little ahead of the paddle, so it stops soon after the key is let go.
  ui.kx = clamp(clamp(from + dir * KEY_STEP, sim.px - 40, sim.px + 40), hw, W - hw);
  target(api, ui.kx);
}

const input = {
  key(e, api, down) {
    const k = e.key;
    const left = k === 'ArrowLeft' || k === 'a' || k === 'A';
    const right = k === 'ArrowRight' || k === 'd' || k === 'D';
    const ui = api.ui;
    if (left || right) {
      if (down) {
        if (e.repeat) return true;
        if (left) ui.left = true; else ui.right = true;
        keyStep(api);
        if (!ui.timer) ui.timer = setInterval(() => keyStep(api), 16);
      } else {
        if (left) ui.left = false; else ui.right = false;
        if (!ui.left && !ui.right) stopKeys(ui);
      }
      return true;
    }
    if (k === ' ' || k === 'Enter' || k === 'ArrowUp') {
      if (down) {
        if (!e.repeat) api.emit('S');
        fire(api);
      }
      return true;
    }
    return false;
  },
  down(p, api) {
    api.ui.down = { id: p.id, x: p.x, y: p.y, at: performance.now(), moved: false };
    target(api, api.painter.toBoard(p.x, p.y).x);
    fire(api);
  },
  move(p, api) {
    const d = api.ui.down;
    if (!d || d.id !== p.id) return;
    if (Math.abs(p.x - d.x) > TAP_PX || Math.abs(p.y - d.y) > TAP_PX) d.moved = true;
    target(api, api.painter.toBoard(p.x, p.y).x);
    fire(api);
  },
  up(p, api) {
    const d = api.ui.down;
    if (!d || d.id !== p.id) return;
    api.ui.down = null;
    if (!d.moved && performance.now() - d.at < TAP_MS) api.emit('S');
  },
};

function onEvents(ev, fx) {
  let brick = false;
  for (const e of ev) {
    switch (e[0]) {
      case 'paddle': fx.sound('tap'); break;
      case 'launch': fx.sound('move'); break;
      case 'catch': fx.sound('place'); break;
      case 'hit': if (!brick) { fx.sound('thunk'); brick = true; } break;
      case 'break': if (!brick) { fx.sound('match'); brick = true; } break;
      case 'steel': if (!brick) { fx.sound('tickLast'); brick = true; } break;
      case 'laser': fx.sound('strike'); break;
      case 'power': fx.sound('wild'); fx.haptic('mark'); break;
      case 'level': fx.sound('ladder'); fx.haptic('line'); break;
      case 'lose': fx.sound('miss'); fx.haptic('turn'); fx.shake(1); break;
      default: break;
    }
  }
}

export default {
  def,
  meta,
  makeController,
  createPainter,
  initUi: () => ({ down: null, lastX: null, timer: 0, left: false, right: false, kx: null }),
  input,
  onEvents,
  stats: (sim, t) => [
    { k: 'level', label: t.level, value: sim.lv },
    { k: 'lives', label: t.lives, value: sim.lives },
  ],
  endText: (sim, t) => (sim.e === 'time' ? t.endTime : t.endOver),
  bestKey: (opts) => (opts && opts.pace && opts.pace !== 'normal' ? `bricks:${opts.pace}` : 'bricks'),
  hint: (t) => t.hint,
};
