// Snake Trail's kit for the shared arcade board (contract: ../arcade/ArcadeBoard.jsx).
// Swipes (several in one drag) or arrow keys / WASD turn the snake.
import def, { nextCell, speedLevel } from '../../../../games/snake/sim.js';
import { makeController } from '../../../../games/snake/bot.js';
import { createPainter } from './painter.js';
import meta from './meta.js';

const SWIPE_PX = 22;
const KEYS = { ArrowUp: 'U', ArrowDown: 'D', ArrowLeft: 'L', ArrowRight: 'R', w: 'U', s: 'D', a: 'L', d: 'R', W: 'U', S: 'D', A: 'L', D: 'R' };

const input = {
  key(e, api, down) {
    const c = KEYS[e.key];
    if (!c) return false;
    if (down && !e.repeat) api.emit(c);
    return true;
  },
  down(p, api) { api.ui.sw = { id: p.id, x: p.x, y: p.y }; },
  move(p, api) {
    const s = api.ui.sw;
    if (!s || s.id !== p.id) return;
    const dx = p.x - s.x; const dy = p.y - s.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_PX) return;
    api.emit(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'R' : 'L') : (dy > 0 ? 'D' : 'U'));
    s.x = p.x; s.y = p.y;
  },
  up(p, api) { if (api.ui.sw && api.ui.sw.id === p.id) api.ui.sw = null; },
};

function onEvents(ev, fx) {
  for (const e of ev) {
    switch (e[0]) {
      case 'turn': fx.sound('tap'); break;
      case 'eat': fx.sound('pick'); fx.haptic('mark'); break;
      case 'bonus': fx.sound('match'); fx.haptic('mark'); break;
      case 'faster': fx.sound('ladder'); break;
      case 'bonusGone': fx.sound('miss'); break;
      case 'crash': fx.sound('snake'); fx.haptic('line'); fx.shake(1); break;
      default: break;
    }
  }
}

export default {
  def,
  meta,
  makeController,
  createPainter,
  initUi: () => ({ sw: null }),
  input,
  onEvents,
  stats: (sim, t) => [
    { k: 'len', label: t.length, value: sim.b.length },
    { k: 'speed', label: t.speed, value: speedLevel(sim) },
  ],
  endText: (sim, t) => {
    if (sim.e === 'time') return t.endTime;
    if (sim.e === 'full') return t.endFull;
    if (sim.e === 'crash') return nextCell(sim, sim.b[0], sim.d) < 0 ? t.endWall : t.endCrash;
    return t.endOver;
  },
  bestKey: (opts) => (opts && opts.walls === 'off' ? 'snake:open' : 'snake'),
  hint: (t) => t.hint,
  waiting: (sim, t) => (sim.hold > 0 ? t.waiting : ''),
};
