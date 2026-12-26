// Rock Paper Scissors bot. It only reads its own view: the revealed history. It never sees the
// opponent's current pick.
//
// easy   - uniform random
// medium - a weaker hard learner: three simple experts, 55% random picks
// hard   - online learner: a set of experts (frequency, n-gram, reply-to-my-last, win-stay /
//          lose-shift) each predict the opponent's next pick. After every reveal each expert is
//          rewarded by how its best reply would have scored (multiplicative weights), and the bot
//          plays the best reply to the weighted mixture, with a small random floor. The
//          meta-parameters come from policy.json, tuned by tools/train-rps.mjs.

import policy from './policy.json' with { type: 'json' };

const PICKS = ['rock', 'paper', 'scissors'];
const IDX = { rock: 0, paper: 1, scissors: 2 };
// (i + 1) % 3 beats i.  payoff(a, b) for index a against b: 1 win, -1 loss, 0 tie.
const payoff = (a, b) => (a === b ? 0 : (a - b + 3) % 3 === 1 ? 1 : -1);

export const DEFAULT_PARAMS = { eta: 0.5, decay: 0.9, wDecay: 0.95, floor: 0.06, alpha: 0.4, ngrams: [1, 2], experts: ['freq', 'ngram', 'pair', 'myrel', 'wsls'] };

function bestReply(p) {
  // expected payoff of each action vs distribution p
  let best = -Infinity; const ties = [];
  for (let a = 0; a < 3; a++) {
    let v = 0;
    for (let b = 0; b < 3; b++) v += p[b] * payoff(a, b);
    if (v > best + 1e-9) { best = v; ties.length = 0; ties.push(a); } else if (Math.abs(v - best) <= 1e-9) ties.push(a);
  }
  return ties;
}

// A conditional counter table: context key -> decayed counts over 3 outcomes.
function table() { return new Map(); }
function tGet(t, k) { return t.get(k) || [0, 0, 0]; }
function tAdd(t, k, i, decay) {
  const c = tGet(t, k).map(x => x * decay);
  c[i] += 1; t.set(k, c);
}
function dist(c, alpha) {
  const s = c[0] + c[1] + c[2] + 3 * alpha;
  return [(c[0] + alpha) / s, (c[1] + alpha) / s, (c[2] + alpha) / s];
}
const shift = (p, k) => [p[(3 - k) % 3], p[(4 - k) % 3], p[(5 - k) % 3]]; // dist over x -> dist over x+k

// Online learner. Feed it revealed rounds with update(my, opp) (indices); ask predict() for the
// mixed prediction of the opponent's next pick, and choose(rng) for an action index.
export function createLearner(params = DEFAULT_PARAMS) {
  const P = { ...DEFAULT_PARAMS, ...params };
  const my = []; const op = [];
  const experts = [];
  const want = new Set(P.experts);
  if (want.has('freq')) {
    const t = table();
    experts.push({ predict: () => dist(tGet(t, ''), P.alpha), learn: (o) => tAdd(t, '', o, P.decay) });
  }
  if (want.has('ngram')) {
    for (const n of P.ngrams) {
      const t = table();
      const key = () => (op.length >= n ? op.slice(-n).join('') : null);
      experts.push({
        predict: () => { const k = key(); return k == null ? [1 / 3, 1 / 3, 1 / 3] : dist(tGet(t, k), P.alpha); },
        learn: (o) => { const k = key(); if (k != null) tAdd(t, k, o, P.decay); },
      });
    }
  }
  if (want.has('pair')) {
    const t = table();
    const key = () => (op.length ? `${my[my.length - 1]}${op[op.length - 1]}` : null);
    experts.push({
      predict: () => { const k = key(); return k == null ? [1 / 3, 1 / 3, 1 / 3] : dist(tGet(t, k), P.alpha); },
      learn: (o) => { const k = key(); if (k != null) tAdd(t, k, o, P.decay); },
    });
  }
  if (want.has('myrel')) {
    // opponent's pick relative to MY last pick (copy-last = 0, beat-last = 1)
    const t = table();
    experts.push({
      predict: () => (my.length ? shift(dist(tGet(t, ''), P.alpha), my[my.length - 1]) : [1 / 3, 1 / 3, 1 / 3]),
      learn: (o) => { if (my.length) tAdd(t, '', (o - my[my.length - 1] + 3) % 3, P.decay); },
    });
  }
  if (want.has('wsls')) {
    // opponent's pick relative to THEIR last pick, conditioned on how their last round went
    const t = table();
    const ctx = () => (op.length ? String(payoff(op[op.length - 1], my[my.length - 1])) : null);
    experts.push({
      predict: () => { const k = ctx(); return k == null ? [1 / 3, 1 / 3, 1 / 3] : shift(dist(tGet(t, k), P.alpha), op[op.length - 1]); },
      learn: (o) => { const k = ctx(); if (k != null) tAdd(t, k, (o - op[op.length - 1] + 3) % 3, P.decay); },
    });
  }
  const lw = experts.map(() => 0);

  function mixture() {
    const preds = experts.map(e => e.predict());
    const m = Math.max(...lw);
    const w = lw.map(x => Math.exp(x - m));
    const s = w.reduce((a, b) => a + b, 0);
    const p = [0, 0, 0];
    preds.forEach((q, i) => { for (let j = 0; j < 3; j++) p[j] += (w[i] / s) * q[j]; });
    return { p, preds };
  }

  return {
    predict: () => mixture().p,
    choose(rng) {
      if (rng() < P.floor) return Math.min(2, Math.floor(rng() * 3));
      const ties = bestReply(mixture().p);
      return ties[Math.min(ties.length - 1, Math.floor(rng() * ties.length))];
    },
    update(myPick, oppPick) {
      const { preds } = mixture();
      preds.forEach((q, i) => {
        const ties = bestReply(q);
        let r = 0;
        for (const a of ties) r += payoff(a, oppPick);
        lw[i] = lw[i] * P.wDecay + P.eta * (r / ties.length);
      });
      experts.forEach(e => e.learn(oppPick));
      my.push(myPick); op.push(oppPick);
    },
  };
}

// Medium: same learner, but only three simple experts (overall frequency, what follows their last
// pick, reply to my last pick), slower expert weighting and a 55% random floor. It reads obvious
// patterns without being as sharp as hard, and is never worse than random against any of them.
// (A 35% floor made medium nearly as strong as hard in first-to-5 matches.)
export const MEDIUM_PARAMS = { experts: ['freq', 'ngram', 'myrel'], ngrams: [1], floor: 0.55, eta: 0.5, wDecay: 0.9 };

export const policyParams = () => ({ ...DEFAULT_PARAMS, ...(policy && policy.params) });

function revealed(view, botId) {
  const opp = (view.players || []).find(id => id !== botId);
  const rounds = [];
  for (const h of Array.isArray(view.history) ? view.history : []) {
    const a = IDX[h?.picks?.[botId]]; const b = IDX[h?.picks?.[opp]];
    if (a != null && b != null) rounds.push([a, b]);
  }
  return rounds;
}

export function botMove(view, botId, difficulty = 'medium', rng = Math.random) {
  const thinkMs = Math.round(600 + rng() * 1200);
  const rounds = revealed(view, botId);
  let idx;
  if (difficulty === 'easy') {
    idx = Math.min(2, Math.floor(rng() * 3));
  } else if (difficulty === 'medium') {
    // A weaker copy of the hard learner: fewer experts, slower learning, a high random floor.
    const L = createLearner({ ...policyParams(), ...MEDIUM_PARAMS });
    for (const [a, b] of rounds) L.update(a, b);
    idx = L.choose(rng);
  } else {
    const L = createLearner(policyParams());
    for (const [a, b] of rounds) L.update(a, b);
    idx = L.choose(rng);
  }
  return { move: { pick: PICKS[idx] }, thinkMs };
}
