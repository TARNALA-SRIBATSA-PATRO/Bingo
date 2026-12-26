// Gem Match kit for the shared arcade board: simulation, painter, input, sounds and HUD chips.
import DEF, { N, adjacent, swapArg, BOMB } from '../../../../games/match3/sim.js';
import { makeController } from '../../../../games/match3/bot.js';
import meta from './meta.js';
import createPainter from './painter.js';

const fill = (str, vars) => String(str).replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k])));

// sel: picked tile, cur: keyboard cursor (shown once a key is used), drag: swipe in progress.
const initUi = () => ({ sel: -1, cur: 27, keys: false, drag: null });

function trySwap(api, a, b) {
  api.ui.sel = -1;
  api.emit('M', swapArg(a, b));
}

const busy = (api) => api.sim().ph !== 0;

const input = {
  down(p, api) {
    const ui = api.ui;
    ui.keys = false;
    ui.drag = null;
    const c = api.painter.cellAt(p.x, p.y);
    if (c < 0 || !api.running()) { ui.sel = -1; return; }
    if (ui.sel >= 0 && adjacent(ui.sel, c)) {
      // A second tap during a cascade keeps the pick, so it can be tapped again.
      if (!busy(api)) trySwap(api, ui.sel, c);
      return;
    }
    const again = ui.sel === c;
    ui.sel = c;
    ui.drag = { cell: c, x: p.x, y: p.y, id: p.id, again };
  },
  move(p, api) {
    const d = api.ui.drag;
    if (!d || d.id !== p.id || busy(api)) return;
    const dx = p.x - d.x;
    const dy = p.y - d.y;
    const need = api.painter.cellSize() * 0.4;
    if (Math.abs(dx) < need && Math.abs(dy) < need) return;
    api.ui.drag = null;
    const x = d.cell % N;
    const y = Math.floor(d.cell / N);
    let to = -1;
    if (Math.abs(dx) > Math.abs(dy)) { if (dx > 0 ? x < N - 1 : x > 0) to = d.cell + (dx > 0 ? 1 : -1); }
    else if (dy > 0 ? y < N - 1 : y > 0) to = d.cell + (dy > 0 ? N : -N);
    if (to >= 0) trySwap(api, d.cell, to);
    else api.ui.sel = -1;
  },
  up(p, api) {
    const d = api.ui.drag;
    if (!d || d.id !== p.id) return;
    if (d.again) api.ui.sel = -1; // tapping the picked tile again puts it down
    api.ui.drag = null;
  },
  key(e, api, down) {
    const ui = api.ui;
    const dx = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    const dy = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
    const pick = e.key === ' ' || e.key === 'Enter';
    if (e.key === 'Escape' && ui.sel >= 0) { if (down) ui.sel = -1; return true; }
    if (!dx && !dy && !pick) return false;
    if (pick && e.target && e.target.tagName === 'BUTTON') return false;
    if (!down) return true;
    if (!ui.keys) { ui.keys = true; return true; }
    if (pick) {
      if (ui.sel >= 0 && adjacent(ui.sel, ui.cur)) { if (!busy(api)) trySwap(api, ui.sel, ui.cur); }
      else ui.sel = ui.sel === ui.cur ? -1 : ui.cur;
      return true;
    }
    const x = (ui.cur % N) + dx;
    const y = Math.floor(ui.cur / N) + dy;
    if (x < 0 || y < 0 || x >= N || y >= N) return true;
    const next = y * N + x;
    if (ui.sel === ui.cur) {
      if (busy(api)) return true;
      trySwap(api, ui.cur, next);
    }
    ui.cur = next;
    return true;
  },
};

function onEvents(ev, fx) {
  for (const e of ev) {
    if (e[0] === 'swap') { fx.sound('move'); fx.haptic('mark'); }
    else if (e[0] === 'bad') fx.sound('miss');
    else if (e[0] === 'clear') fx.sound(e[2] > 1 ? 'pick' : 'match');
    else if (e[0] === 'fire') {
      fx.sound(e[2] === BOMB ? 'explosion' : 'bow');
      fx.haptic('line');
      fx.shake(e[2] === BOMB ? 1 : 0.5);
    } else if (e[0] === 'make') fx.sound('wild');
    else if (e[0] === 'level') { fx.sound('goal'); fx.haptic('line'); }
    else if (e[0] === 'shuffle') fx.sound('deal');
  }
}

// The number of chips is the same for the whole game (the board renders them once).
function stats(sim, t) {
  const moves = { k: 'moves', label: sim.ml < 0 ? t.movesMade : t.movesLeft, value: sim.ml < 0 ? sim.mn : sim.ml };
  if (sim.md) return [moves];
  const out = [{ k: 'level', label: t.level, value: sim.lv }, moves];
  out.push({ k: 'goal', label: t.goal, value: `${Math.min(sim.ls, sim.tg)}/${sim.tg}` });
  out.push({ k: 'gem', label: sim.gk >= 0 ? t.kinds[sim.gk] : t.collect, value: sim.gk >= 0 ? sim.gn : '-' });
  return out;
}

export default {
  def: DEF,
  meta,
  makeController,
  createPainter,
  initUi,
  input,
  onEvents,
  stats,
  endText: (sim, t) => {
    if (sim.e === 'time') return t.endTime;
    if (sim.e === 'moves') return fill(t.outOfMoves, { n: sim.lv });
    if (sim.e === 'clear') return t.movesDone;
    return t.endOver;
  },
  bestKey: (opts) => `match3-${opts.mode}-${opts.duration}`,
  hint: (t) => t.hint,
};
