// Snake Trail bots: a controller that steers the same simulation the players run (games/arcade/
// bot.js paces it and makes verified checkpoints).
//
// Every move it looks for a shortest path to the fruit (or the bonus sweet while it is worth the
// detour) that treats the body as walls which open up as the tail moves on. The hard level also
// checks that after the first step there is still room to live (a flood fill at least as big as
// the snake, scaled by the learned `room` factor) and otherwise takes the roomiest step. Easy and
// medium skip some of those checks and make deliberate slips drawn from a hash of (bot, tick), so
// a bot needs no memory. The hard level's weights come from tools/train-snake.mjs (policy.json).
import { hash32 } from '../arcade/core.js';
import { makeArcadeBot } from '../arcade/bot.js';
import DEF, { W, H, CELLS, nextCell, bonusWorth } from './sim.js';
import POLICY from './policy.json' with { type: 'json' };

export { POLICY };
export const DEFAULT_POLICY = { room: 1.0, bonusDist: 14, tailBias: 0.2 };
const CODES = ['U', 'R', 'D', 'L'];

export const SKILL = {
  easy: { slip: 0.12, safe: false, plan: false },
  medium: { slip: 0.03, safe: false, plan: true },
  hard: { slip: 0, safe: true, plan: true },
};

// When each body cell becomes free: cell b[i] is left after (len - i) more moves (not growing).
function freeAt(sim) {
  const fa = new Int16Array(CELLS);
  const L = sim.b.length;
  for (let i = 0; i < L; i++) fa[sim.b[i]] = L - i + sim.g;
  return fa;
}

// BFS from the head; returns { dist, first } arrays (first move per cell).
function bfs(sim, fa) {
  const dist = new Int16Array(CELLS).fill(-1);
  const first = new Int8Array(CELLS).fill(-1);
  const queue = new Int16Array(CELLS);
  let qh = 0; let qt = 0;
  const h = sim.b[0];
  dist[h] = 0;
  queue[qt++] = h;
  while (qh < qt) {
    const c = queue[qh++];
    for (let d = 0; d < 4; d++) {
      if (c === h && d === (sim.d + 2) % 4) continue;
      const n = nextCell(sim, c, d);
      if (n < 0 || dist[n] >= 0) continue;
      const nd = dist[c] + 1;
      if (fa[n] > nd) continue; // still body when we get there
      dist[n] = nd;
      first[n] = c === h ? d : first[c];
      queue[qt++] = n;
    }
  }
  return { dist, first };
}

// Cells reachable from `start` after moving there (body ahead of the tail treated as walls).
function room(sim, start, fa, cap) {
  const seen = new Uint8Array(CELLS);
  const stack = [start];
  seen[start] = 1;
  let n = 0;
  while (stack.length && n < cap) {
    const c = stack.pop();
    n++;
    for (let d = 0; d < 4; d++) {
      const x = nextCell(sim, c, d);
      if (x < 0 || seen[x]) continue;
      if (fa[x] > 1) continue;
      seen[x] = 1;
      stack.push(x);
    }
  }
  return n;
}

function safeMoves(sim, fa) {
  const out = [];
  for (let d = 0; d < 4; d++) {
    if (d === (sim.d + 2) % 4) continue;
    const n = nextCell(sim, sim.b[0], d);
    if (n < 0) continue;
    if (fa[n] > 1) continue;
    out.push(d);
  }
  return out;
}

export function chooseDir(sim, skill, pol, roll) {
  const fa = freeAt(sim);
  const moves = safeMoves(sim, fa);
  if (!moves.length) return sim.d;
  if (roll < skill.slip) return moves[Math.floor((roll / Math.max(skill.slip, 1e-9)) * moves.length) % moves.length];
  const head = sim.b[0];
  let target = sim.f;
  if (!skill.plan) {
    // Greedy: the safe move that gets closest to the fruit.
    const fx = target % W; const fy = Math.floor(target / W);
    let best = moves[0]; let bd = 1e9;
    for (const d of moves) {
      const n = nextCell(sim, head, d);
      const dd = Math.abs((n % W) - fx) + Math.abs(Math.floor(n / W) - fy);
      if (dd < bd) { bd = dd; best = d; }
    }
    return best;
  }
  const { dist, first } = bfs(sim, fa);
  if (sim.bx >= 0 && dist[sim.bx] > 0 && dist[sim.bx] <= Math.min(pol.bonusDist, Math.floor((sim.bt - 1) / sim.p)) && bonusWorth(sim) > 20) target = sim.bx;
  let d = target >= 0 && dist[target] > 0 ? first[target] : -1;
  const L = sim.b.length + sim.g + 1;
  const need = Math.ceil(L * pol.room);
  if (skill.safe) {
    const roomOf = (dir) => room(sim, nextCell(sim, head, dir), fa, need + 4);
    if (d >= 0 && roomOf(d) < need) d = -1;
    if (d < 0) {
      // No safe way to the food: take the roomiest step, leaning towards the tail.
      let best = moves[0]; let bs = -1;
      const tail = sim.b[sim.b.length - 1];
      for (const m of moves) {
        const n = nextCell(sim, head, m);
        const r = room(sim, n, fa, CELLS);
        const td = Math.abs((n % W) - (tail % W)) + Math.abs(Math.floor(n / W) - Math.floor(tail / W));
        const sc = r - td * pol.tailBias;
        if (sc > bs) { bs = sc; best = m; }
      }
      return best;
    }
    return d;
  }
  return d >= 0 ? d : moves[0];
}

export function makeController({ seed, key, difficulty, policy }) {
  const skill = SKILL[difficulty] || SKILL.medium;
  const pol = { ...DEFAULT_POLICY, ...(policy || POLICY || {}) };
  return {
    act(sim) {
      // A short look around, then off.
      if (sim.hold > 0) return sim.t >= 30 ? [[CODES[sim.d], 0]] : [];
      if (sim.mv !== 1 || sim.q.length) return [];
      const roll = hash32(key ^ seed, sim.t) / 4294967296;
      const d = chooseDir(sim, skill, pol, roll);
      return d === sim.d ? [] : [[CODES[d], 0]];
    },
  };
}

export const { botMove } = makeArcadeBot(DEF, makeController, POLICY);
export { W, H };
