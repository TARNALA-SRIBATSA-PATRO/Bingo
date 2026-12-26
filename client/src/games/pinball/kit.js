// Pinball kit for the shared arcade board (client/src/games/arcade/ArcadeBoard.jsx).
//
// Controls: touch and hold the left or right half of the table for that flipper (several fingers
// at once); the plunger (bottom of the shooter lane, right edge) is pulled down by dragging and
// fires on release, or a quick tap gives a good launch. Keys: Z / Left Shift / Left arrow and
// M / Right Shift / Right arrow for the flippers, Space / Down arrow held to pull the plunger,
// N or T to nudge.
import DEF, { laneReady } from '../../../../games/pinball/sim.js';
import { makeController } from '../../../../games/pinball/bot.js';
import meta from './meta.js';
import { createPainter, plungerPull } from './painter.js';

const TAP_MS = 180;
const TAP_POWER = 84;

export function initUi() {
  // side holders: keys and pointers; pl: the plunger being pulled.
  return { kl: 0, kr: 0, tl: 0, tr: 0, ptr: {}, pl: null, held: [0, 0] };
}

function setSide(api, i) {
  const ui = api.ui;
  const on = i === 0 ? (ui.kl || ui.tl > 0) : (ui.kr || ui.tr > 0);
  if (on === Boolean(ui.held[i])) return;
  ui.held[i] = on ? 1 : 0;
  api.emit(on ? (i === 0 ? 'L' : 'R') : (i === 0 ? 'K' : 'S'), 0);
}

const ready = (api) => api.sim().b.some(laneReady);


function firePlunger(api, now) {
  const ui = api.ui;
  const pl = ui.pl;
  if (!pl) return;
  const quick = now - pl.t0 < TAP_MS && pl.drag < 6;
  const pull = plungerPull(ui, now, api.painter.scale ? api.painter.scale() : 1);
  ui.pl = null;
  api.emit('P', quick ? TAP_POWER : Math.round(20 + 80 * pull), true);
}

const LEFT_KEYS = ['KeyZ', 'ShiftLeft', 'ArrowLeft'];
const RIGHT_KEYS = ['KeyM', 'ShiftRight', 'ArrowRight', 'Slash'];
const PLUNGER_KEYS = ['Space', 'ArrowDown', 'Enter'];
const NUDGE_KEYS = ['KeyN', 'KeyT'];

export const input = {
  key(e, api, down) {
    const code = e.code || '';
    const ui = api.ui;
    if (LEFT_KEYS.includes(code) || RIGHT_KEYS.includes(code)) {
      if (e.repeat) return true;
      if (LEFT_KEYS.includes(code)) { ui.kl = down ? 1 : 0; setSide(api, 0); } else { ui.kr = down ? 1 : 0; setSide(api, 1); }
      return true;
    }
    if (PLUNGER_KEYS.includes(code)) {
      if (e.repeat) return true;
      const now = performance.now();
      if (down) { if (!ui.pl && ready(api)) ui.pl = { t0: now, y0: 0, drag: 0, id: 'key' }; } else if (ui.pl && ui.pl.id === 'key') firePlunger(api, now);
      return true;
    }
    if (NUDGE_KEYS.includes(code)) {
      if (down && !e.repeat) api.emit('N', 0);
      return true;
    }
    return false;
  },
  down(p, api) {
    if (!api.running()) return;
    const ui = api.ui;
    const zone = api.painter.zone(p.x, p.y);
    if (zone === 'P' && !ui.pl && ready(api)) {
      ui.pl = { t0: performance.now(), y0: p.y, drag: 0, id: p.id };
      ui.ptr[p.id] = 'P';
      return;
    }
    const side = zone === 'L' ? 0 : 1;
    ui.ptr[p.id] = side === 0 ? 'L' : 'R';
    if (side === 0) ui.tl += 1; else ui.tr += 1;
    setSide(api, side);
  },
  move(p, api) {
    const ui = api.ui;
    if (ui.pl && ui.pl.id === p.id) ui.pl.drag = Math.max(0, p.y - ui.pl.y0);
  },
  up(p, api) {
    const ui = api.ui;
    const what = ui.ptr[p.id];
    if (!what) return;
    delete ui.ptr[p.id];
    if (what === 'P') { firePlunger(api, performance.now()); return; }
    if (what === 'L') { ui.tl = Math.max(0, ui.tl - 1); setSide(api, 0); } else { ui.tr = Math.max(0, ui.tr - 1); setSide(api, 1); }
  },
};

export function onEvents(ev, fx) {
  for (const e of ev) {
    switch (e[0]) {
      case 'flip': fx.sound('flip'); fx.haptic('mark'); break;
      case 'bump': fx.sound('strike'); break;
      case 'sling': fx.sound('tap'); break;
      case 'target': fx.sound('drop'); break;
      case 'bank': fx.sound('match'); break;
      case 'lockLit': fx.sound('check'); break;
      case 'lane': fx.sound('pick'); break;
      case 'lanes': fx.sound('wild'); break;
      case 'ramp': fx.sound('ladder'); break;
      case 'wheel': fx.sound('trick'); break;
      case 'jackpot': fx.sound('goal'); fx.haptic('line'); fx.shake(0.5); break;
      case 'jackpotLit': fx.sound('check'); break;
      case 'saucer': fx.sound('capture'); break;
      case 'lock': fx.sound('capture'); fx.haptic('line'); break;
      case 'multiball': fx.sound('explosion'); fx.haptic('line'); fx.shake(0.6); break;
      case 'save': fx.sound('dawn'); break;
      case 'drain': fx.sound('miss'); break;
      case 'ball': fx.sound('deal'); break;
      case 'launch': fx.sound('move'); break;
      case 'nudge': fx.sound('thunk'); fx.shake(0.4); break;
      case 'warn': fx.sound('foul'); break;
      case 'tilt': fx.sound('foul'); fx.haptic('line'); fx.shake(1.4); break;
      default: break;
    }
  }
}

export function stats(sim, t) {
  let third;
  if (sim.tl) third = { k: 'st', label: t.tilt, value: '' };
  else if (sim.mb) third = { k: 'st', label: t.multiball, value: String(sim.b.length + sim.ej) };
  else if (sim.sv > 0) third = { k: 'st', label: t.save, value: String(Math.ceil(sim.sv / 60)) };
  else third = { k: 'st', label: t.locks, value: `${sim.lk}/2` };
  return [
    { k: 'ball', label: t.ball, value: `${sim.bn}/3` },
    { k: 'bonus', label: t.bonus, value: `${sim.mx}x` },
    third,
  ];
}

export const endText = (sim, t) => (sim.e === 'time' ? t.endTime : sim.e === 'drain' ? t.endDrain : t.endOver);
export const hint = (t) => t.hint;

const kit = { def: DEF, meta, makeController, createPainter, initUi, input, onEvents, stats, endText, hint };
export default kit;
