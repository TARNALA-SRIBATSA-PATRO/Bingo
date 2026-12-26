// Bubble Pop kit for the shared arcade board (contract in client/src/games/arcade/ArcadeBoard.jsx).
// Touch: drag to aim (dotted guide with a wall bounce), let go above the launcher to shoot, let go
// below it to cancel; tap the small marble to swap. Keys: left/right (or A/D) aim, space/up/W
// shoots, X/down/S swaps.
import DEF from '../../../../games/bubbles/sim.js';
import { makeController } from '../../../../games/bubbles/bot.js';
import { createPainter } from './painter.js';
import meta from './meta.js';

const initUi = () => ({ aim: 0, aiming: false, rot: 0, kb: false, left: false, right: false, pid: null });

const input = {
  key(e, api, down) {
    const ui = api.ui;
    const k = e.key;
    if (k === 'ArrowLeft' || k === 'a' || k === 'A' || k === 'ArrowRight' || k === 'd' || k === 'D') {
      if (k === 'ArrowLeft' || k === 'a' || k === 'A') ui.left = down; else ui.right = down;
      ui.rot = (ui.right ? 1 : 0) - (ui.left ? 1 : 0);
      if (down) { ui.kb = true; if (!api.running()) ui.rot = 0; }
      return true;
    }
    if (!down) return k === ' ' || k === 'ArrowUp' || k === 'ArrowDown' || k === 'x' || k === 'X';
    if (e.repeat) return true;
    if (k === ' ' || k === 'ArrowUp' || k === 'w' || k === 'W' || k === 'Enter') {
      ui.kb = true;
      api.emit('S', ui.aim);
      return true;
    }
    if (k === 'x' || k === 'X' || k === 'ArrowDown' || k === 's' || k === 'S') {
      api.emit('W', 0);
      return true;
    }
    return false;
  },
  down(p, api) {
    const ui = api.ui;
    if (!api.running()) return;
    if (api.painter.onSwap(p.x, p.y)) { api.emit('W', 0); return; }
    ui.pid = p.id;
    ui.kb = false;
    ui.aiming = true;
    const a = api.painter.aimAt(p.x, p.y);
    if (a !== null) ui.aim = a;
  },
  move(p, api) {
    const ui = api.ui;
    if (!ui.aiming || p.id !== ui.pid) return;
    const a = api.painter.aimAt(p.x, p.y);
    if (a !== null) ui.aim = a;
  },
  up(p, api) {
    const ui = api.ui;
    if (!ui.aiming || p.id !== ui.pid) return;
    ui.aiming = false;
    ui.pid = null;
    const a = api.painter.aimAt(p.x, p.y);
    if (a === null) return; // let go below the launcher: no shot
    ui.aim = a;
    api.emit('S', a);
  },
};

const SOUND = {
  shoot: 'flip', bounce: 'tap', stick: 'place', pop: 'match', drop: 'drop', clear: 'goal', ceil: 'thunk', push: 'thunk', swap: 'card', over: 'lose',
};

function onEvents(ev, fx) {
  for (const e of ev) {
    const name = SOUND[e[0]];
    if (e[0] === 'stick' && ev.some((x) => x[0] === 'pop')) continue;
    if (name) fx.sound(name);
    if (e[0] === 'pop') fx.haptic('line');
    else if (e[0] === 'stick') fx.haptic('mark');
    else if (e[0] === 'ceil' || e[0] === 'push') { fx.haptic('turn'); fx.shake(0.35); }
    else if (e[0] === 'drop' && e[1].length >= 12) fx.shake(0.4);
    else if (e[0] === 'over') fx.shake(1);
  }
}

function stats(sim, t) {
  if (sim.md === 1) {
    return [
      { k: 'popped', label: t.popped, value: sim.np + sim.nd },
      { k: 'row', label: t.nextRow, value: `${Math.max(0, Math.ceil(sim.pt / 60))}s` },
    ];
  }
  return [
    { k: 'level', label: t.level, value: sim.lv },
    { k: 'drop', label: t.dropIn, value: sim.ds },
  ];
}

const kit = {
  def: DEF,
  meta,
  makeController,
  createPainter,
  initUi,
  input,
  onEvents,
  stats,
  endText: (sim, t) => (sim.e === 'time' ? t.endTime : sim.e === 'over' ? t.endLine : t.endOver),
  bestKey: (opts) => `bubbles-${opts && opts.mode === 'endless' ? 'endless' : 'levels'}`,
  hint: (t) => t.hint,
};

export default kit;
