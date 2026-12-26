// bubbles: shared arcade suite plus Bubble Pop's own rules (generator, flight, snapping, pops, the line).
import test from 'node:test';
import assert from 'node:assert/strict';
import rules from './index.js';
import DEF, {
  init, step, trace, subStep, snapCell, levelGrid, neighbours, shifted, cellX, cellY, count, colourMask, lowest,
  COLS, ROWS, LOSE, R, FW, SUB, SPEED, HIT, AIM_MAX, SX, SY,
} from './sim.js';
import { makeController, botMove } from './bot.js';
import { runSuite } from '../arcade/suite.mjs';
import { runTo } from '../arcade/rules.js';
import { playGame } from '../arcade/bot.js';

runSuite({ id: 'bubbles', rules, def: DEF, makeController, botMove });
runSuite({ id: 'bubbles', rules, def: DEF, makeController, botMove, opts: { mode: 'endless' } });

const bits = (m) => { let n = 0; while (m) { n += m & 1; m >>>= 1; } return n; };
const empty = (sim) => { sim.g = new Array(ROWS * COLS).fill(0); return sim; };

function attachedAll(sim) {
  const seen = new Set();
  const st = [];
  for (let c = 0; c < COLS; c++) if (sim.g[c]) { seen.add(c); st.push(c); }
  const nb = new Int16Array(6);
  while (st.length) {
    const i = st.pop();
    const n = neighbours(sim, Math.floor(i / COLS), i % COLS, nb);
    for (let k = 0; k < n; k++) if (sim.g[nb[k]] && !seen.has(nb[k])) { seen.add(nb[k]); st.push(nb[k]); }
  }
  return sim.g.every((v, i) => !v || seen.has(i));
}

test('bubbles: level layouts hang together, have 3+ colours and start well above the line', () => {
  for (let sd = 1; sd <= 25; sd++) {
    for (let lv = 1; lv <= 16; lv++) {
      const sim = { g: levelGrid(sd * 977, lv, 0), par: 0, cy: 0 };
      assert.ok(attachedAll(sim), `floating marble seed ${sd} level ${lv}`);
      assert.ok(bits(colourMask(sim)) >= 3, `colours seed ${sd} level ${lv}`);
      assert.ok(count(sim) >= 20, 'enough marbles');
      assert.ok(lowest(sim) <= LOSE - 3, 'room before the line');
      for (let r = 0; r < ROWS; r++) if (shifted(sim, r)) assert.equal(sim.g[r * COLS + COLS - 1], 0, 'no cell past a short row');
    }
  }
  for (const mode of ['levels', 'endless']) {
    for (let sd = 1; sd < 30; sd++) {
      const s = init(sd * 13, { mode });
      assert.ok(attachedAll(s));
      assert.ok(lowest(s) < LOSE - 2);
      const m = colourMask(s);
      assert.ok(m & (1 << s.cu) && m & (1 << s.nx), 'loaded colours are on the board');
      // Nothing ends by itself in the first seconds.
      const idle = runTo(DEF, s, [], 240, 1e9).sim;
      assert.equal(idle.al, 1);
    }
  }
  // Same seed and level, same layout.
  assert.deepEqual(levelGrid(5, 3), levelGrid(5, 3));
  assert.notDeepEqual(levelGrid(5, 3), levelGrid(6, 3));
});

test('bubbles: a fast shot never passes through a marble or a wall', () => {
  // Per sub-step a shot moves SPEED / SUB, far less than the contact distance.
  assert.ok(SPEED / SUB < HIT / 2);
  for (let sd = 1; sd <= 20; sd++) {
    const s = init(sd * 31);
    for (let a = -AIM_MAX; a <= AIM_MAX; a += 37) {
      const f = a / 1000;
      const p = [SX, SY, Math.sin(f) * SPEED, -Math.cos(f) * SPEED];
      for (let k = 0; k < 4000; k++) {
        const h = subStep(s, p);
        assert.ok(p[0] >= R - 1e-9 && p[0] <= FW - R + 1e-9, 'inside the walls');
        // Never overlapping a marble deeper than the contact distance.
        for (let i = 0; i < s.g.length; i++) {
          if (!s.g[i]) continue;
          const r = Math.floor(i / COLS);
          const dx = p[0] - cellX(s, r, i % COLS);
          const dy = p[1] - cellY(s, r);
          assert.ok(dx * dx + dy * dy >= (HIT - SPEED / SUB) ** 2, 'tunnelled into a marble');
        }
        if (h & 1) break;
      }
    }
  }
  // A shot into a wall bounces exactly (angle of reflection).
  const s = empty(init(1));
  const p = [R + 0.05, 10, -0.8, -0.1];
  subStep(s, p);
  assert.ok(Math.abs(p[0] - (2 * R - (R + 0.05 - 0.2))) < 1e-12);
  assert.equal(p[2], 0.8);
});

test('bubbles: a shot snaps to the nearest free cell touching something', () => {
  const s = empty(init(1));
  // Straight up into an empty board: sticks to the rail, centre cell.
  const i = trace(s, 0);
  assert.equal(Math.floor(i / COLS), 0);
  assert.equal(cellX(s, 0, i % COLS), SX);
  // One marble at row 0 col 5 (x = 11): a point just below and right snaps to a row-1 neighbour.
  s.g[5] = 2;
  const j = snapCell(s, 11.8, cellY(s, 0) + 1.5);
  assert.equal(Math.floor(j / COLS), 1);
  const best = [];
  for (let c = 0; c < COLS - 1; c++) best.push([Math.hypot(11.8 - cellX(s, 1, c), cellY(s, 0) + 1.5 - cellY(s, 1)), c]);
  best.sort((a, b) => a[0] - b[0]);
  assert.equal(j % COLS, best[0][1], 'nearest of the free cells');
  // A floating free cell is never chosen even when nearer.
  const far = snapCell(s, 3, cellY(s, 2));
  assert.ok(far >= 0);
  const fr = Math.floor(far / COLS);
  const nb = new Int16Array(6);
  const n = neighbours(s, fr, far % COLS, nb);
  let touch = fr === 0;
  for (let k = 0; k < n; k++) if (s.g[nb[k]]) touch = true;
  assert.ok(touch);
  // The sim lands the shot where trace says.
  const g = init(77);
  const cell = trace(g, 333);
  const out = runTo(DEF, g, [[1, 'S', 333]], 400, 1e9).sim;
  assert.ok(out.sh === null);
  assert.ok(out.g[cell] !== 0 || out.np > 0, 'landed where traced (or popped)');
});

test('bubbles: matching three pops, cut-off marbles drop, scores add up', () => {
  const s = empty(init(1));
  // Row 0: two red at cols 4,5; a blue hangs under col 5's neighbour; another blue below that.
  s.g[4] = 2; s.g[5] = 2; s.g[0] = 3; s.g[10] = 3;
  // Row 1 (shifted) col 4 sits under row-0 cols 4 and 5; row 2 hangs from it.
  s.g[COLS + 4] = 4;
  s.g[2 * COLS + 4] = 5; s.g[2 * COLS + 5] = 5;
  s.cu = 2; s.nx = 3;
  const ev = [];
  // Put the red shot right next to the reds through trace.
  const ang = (() => { for (let a = -AIM_MAX; a <= AIM_MAX; a++) { const c = trace(s, a); if (c === 6) return a; } return null; })();
  assert.notEqual(ang, null);
  const out = runTo(DEF, s, [[1, 'S', ang]], 300, 1e9, ev).sim;
  const pop = ev.find((e) => e[0] === 'pop');
  assert.ok(pop, 'popped');
  assert.equal(pop[1].length / 2, 3);
  // Row-1 col 4 hung only from reds at cols 4 and 5 -> it and the two below drop.
  const drop = ev.find((e) => e[0] === 'drop');
  assert.ok(drop);
  assert.equal(drop[1].length / 2, 3);
  assert.equal(out.np, 3); assert.equal(out.nd, 3);
  assert.equal(out.sc, 3 * 10 + 3 * 25);
  assert.ok(attachedAll(out));
  // Two of a colour do not pop.
  const t = empty(init(1)); t.g[0] = 3; t.g[1] = 2; t.cu = 2; t.nx = 2;
  const a2 = (() => { for (let a = -AIM_MAX; a <= AIM_MAX; a++) if (trace(t, a) === 2) return a; return null; })();
  const o2 = runTo(DEF, t, [[1, 'S', a2]], 300, 1e9).sim;
  assert.equal(o2.np, 0); assert.equal(o2.g[2], 2);
});

test('bubbles: the line ends the game; the rail drops every few shots', () => {
  const s = init(3);
  s.g = new Array(ROWS * COLS).fill(0);
  for (let r = 0; r < LOSE - 1; r++) for (let c = 0; c < (shifted(s, r) ? COLS - 1 : COLS); c++) s.g[r * COLS + c] = 1 + ((r + c) % 3) + 3 * (r % 2);
  s.cu = 1; s.nx = 2;
  // Rows 0..10 full: the next marble lands in row 11 (safe) or deeper; dropping the rail one row loses.
  s.ds = 1;
  const ev = [];
  const out = runTo(DEF, s, [[1, 'S', 0]], 300, 1e9, ev).sim;
  assert.equal(out.al, 0);
  assert.equal(out.e, 'over');
  assert.ok(ev.some((e) => e[0] === 'over'));
  // Rail drop: after dropEvery shots the rail moves one row.
  const g = init(9);
  const ds = g.ds;
  let sim = g; let t = 0;
  const ins = [];
  for (let k = 0; k < ds; k++) { t += 120; ins.push([t, 'S', k % 2 ? 900 : -900]); }
  sim = runTo(DEF, g, ins, t + 200, 1e9).sim;
  if (sim.al && sim.lv === 1) assert.equal(sim.cy, 1);
  // Shooting while a shot flies is ignored; bad arguments are refused or clamped.
  const f = runTo(DEF, init(4), [[1, 'S', 0], [2, 'S', 500]], 3, 1e9).sim;
  assert.equal(f.ns, 1);
  assert.equal(DEF.argOk('S', 99999), false);
  const c = runTo(DEF, init(4), [[1, 'S', 3000]], 2, 1e9).sim;
  assert.equal(c.la, AIM_MAX);
});

test('bubbles: endless pushes new rows in over time; swap swaps', () => {
  const s = init(8, { mode: 'endless' });
  const ev = [];
  const out = runTo(DEF, s, [], s.pt + 1, 1e9, ev).sim;
  assert.ok(ev.some((e) => e[0] === 'push'));
  assert.equal(out.pu, 1);
  assert.equal(out.par, s.par ^ 1);
  assert.ok(lowest(out) === lowest(s) + 1);
  const w = runTo(DEF, s, [[1, 'W', 0]], 1, 1e9).sim;
  assert.equal(w.cu, s.nx); assert.equal(w.nx, s.cu);
});

test('bubbles: hard bots beat easy and random aim in both modes', () => {
  for (const mode of ['levels', 'endless']) {
    let hard = 0; let easy = 0; let rand = 0;
    for (let sd = 1; sd <= 4; sd++) {
      hard += playGame(DEF, makeController, sd * 101, 'hard', { maxTicks: 3600, opts: { mode } }).sc;
      easy += playGame(DEF, makeController, sd * 101, 'easy', { maxTicks: 3600, opts: { mode } }).sc;
      const s = init(sd * 101, { mode });
      for (let t = 0; t < 3600 && s.al; t++) step(s, t % 45 === 0 ? [['S', ((t * 7919) % 2801) - 1400]] : [], null);
      rand += s.sc;
    }
    assert.ok(hard > easy && easy > rand, `${mode}: hard ${hard}, easy ${easy}, random ${rand}`);
  }
});
