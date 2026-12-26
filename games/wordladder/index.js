// Word Ladder: climb from the start word to the target by changing one letter (Hindi: one akshara)
// at a time, every step a real word. Goal 'fastest': the first to arrive wins. Goal 'shortest':
// fewest steps wins, then the earlier arrival. The shortest possible number of steps is shown.
import { normalize, split, wellFormed, readOptions, clone, words, pickFrom } from '../wordkit/akshar.js';
import DATA from './words.json' with { type: 'json' };

export const OPTIONS = {
  lang: { values: ['en', 'hi'], default: 'en' },
  goal: { values: ['fastest', 'shortest'], default: 'fastest' },
  level: { values: ['easy', 'medium', 'hard'], default: 'medium' },
  time: { values: [90, 180, 300], default: 180 },
};

export const WORD_LEN = { en: 4, hi: 3 };
export const RANGE = { easy: [3, 3], medium: [4, 5], hard: [6, 7] };
export const MAX_STEPS = 30;

const graphs = {};
export function graph(lang) {
  if (!graphs[lang]) {
    const list = words(DATA[lang]).filter((w) => split(w, lang).length === WORD_LEN[lang]);
    const next = new Map(list.map((w) => [w, []]));
    const buckets = new Map();
    for (const w of list) {
      const p = split(w, lang);
      for (let i = 0; i < p.length; i++) {
        const key = p.map((ch, j) => (j === i ? '*' : ch)).join('|');
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key).push(w);
      }
    }
    for (const g of buckets.values()) for (const a of g) for (const b of g) if (a !== b) next.get(a).push(b);
    graphs[lang] = { list, next, common: list.slice(0, lang === 'hi' ? DATA.commonHi : DATA.commonEn) };
  }
  return graphs[lang];
}

// Steps from every reachable word to `from`.
export function distances(lang, from) {
  const g = graph(lang);
  const dist = new Map([[from, 0]]);
  const queue = [from];
  for (let i = 0; i < queue.length; i++) {
    for (const w of g.next.get(queue[i]) || []) {
      if (!dist.has(w)) { dist.set(w, dist.get(queue[i]) + 1); queue.push(w); }
    }
  }
  return dist;
}

export function shortestPath(lang, from, to) {
  const dist = distances(lang, to);
  if (!dist.has(from)) return null;
  const path = [from];
  while (path[path.length - 1] !== to) {
    const w = path[path.length - 1];
    path.push(graph(lang).next.get(w).find((x) => dist.get(x) === dist.get(w) - 1));
  }
  return path;
}

export function makePuzzle(lang, level, rng) {
  const g = graph(lang);
  const [lo, hi] = RANGE[level];
  const common = new Set(g.common);
  let fallback = null;
  for (let t = 0; t < 80; t++) {
    const start = pickFrom(g.common, rng);
    const dist = distances(lang, start);
    const ends = [...dist].filter(([w, d]) => d >= lo && d <= hi && common.has(w));
    if (ends.length) {
      const [target, par] = pickFrom(ends, rng);
      return { start, target, par };
    }
    const far = [...dist].filter(([, d]) => d >= 2 && d <= hi).sort((a, b) => b[1] - a[1])[0];
    if (far && (!fallback || far[1] > fallback.par)) fallback = { start, target: far[0], par: far[1] };
  }
  return fallback;
}

const playing = (s) => s.order.filter((id) => !s.gone.includes(id));
const steps = (s, id) => s.paths[id].length - 1;
const changed = (a, b, lang) => {
  const x = split(a, lang);
  const y = split(b, lang);
  return x.length === y.length ? x.filter((ch, i) => ch !== y[i]).length : -1;
};

function endIfDone(s) {
  if (s.over) return;
  const arrived = s.order.filter((id) => s.done[id] !== undefined);
  if (s.options.goal === 'fastest' && arrived.length) s.over = true;
  else if (arrived.some((id) => steps(s, id) <= s.par)) s.over = true;
  else if (playing(s).every((id) => s.done[id] !== undefined)) s.over = true;
}

const rules = {
  id: 'wordladder',
  minPlayers: 1,
  maxPlayers: 4,
  options: OPTIONS,
  prepare() { graph('en'); graph('hi'); },

  setup({ players, options, rng, now }) {
    const o = readOptions(OPTIONS, options);
    const p = makePuzzle(o.lang, o.level, rng);
    const paths = {};
    for (const id of players) paths[id] = [p.start];
    return { options: o, order: [...players], gone: [], ...p, paths, done: {}, over: false, startedAt: now || 0, endsAt: (now || 0) + o.time * 1000, seq: 0, last: null };
  },

  view(s, playerId) {
    const players = {};
    for (const id of s.order) {
      const open = s.over || id === playerId;
      players[id] = { steps: steps(s, id), path: open ? s.paths[id] : null, done: s.done[id] !== undefined, ms: s.done[id] !== undefined ? s.done[id] - s.startedAt : null, gone: s.gone.includes(id) };
    }
    return {
      options: s.options, order: s.order, start: s.start, target: s.target, par: s.par, players,
      solution: s.over ? shortestPath(s.options.lang, s.start, s.target) : null,
      last: s.last, endsAt: s.endsAt, turnMs: s.options.time * 1000, over: s.over, seq: s.seq,
    };
  },

  actors(s) { return s.over ? [] : playing(s).filter((id) => s.done[id] === undefined); },

  validate(s, playerId, move) {
    if (!move || typeof move !== 'object') return 'bad-move';
    if (s.over) return 'game-over';
    if (!s.order.includes(playerId) || s.gone.includes(playerId)) return 'not-in-game';
    if (s.done[playerId] !== undefined) return 'already-finished';
    const path = s.paths[playerId];
    if (move.type === 'undo') return path.length > 1 ? null : 'nothing-to-undo';
    if (move.type !== 'step' || typeof move.word !== 'string') return 'bad-move';
    const lang = s.options.lang;
    const w = normalize(move.word, lang);
    if (!w || !wellFormed(w, lang)) return 'bad-chars';
    if (split(w, lang).length !== WORD_LEN[lang]) return 'bad-length';
    if (path.length - 1 >= MAX_STEPS) return 'too-many-steps';
    if (changed(path[path.length - 1], w, lang) !== 1) return 'one-letter';
    if (path.includes(w)) return 'already-used';
    if (!graph(lang).next.has(w)) return 'not-a-word';
    return null;
  },

  apply(s0, playerId, move, ctx = {}) {
    if (rules.validate(s0, playerId, move)) return s0;
    const s = clone(s0);
    s.seq += 1;
    if (move.type === 'undo') {
      s.paths[playerId].pop();
      s.last = { type: 'undo', by: playerId };
      return s;
    }
    const w = normalize(move.word, s.options.lang);
    s.paths[playerId].push(w);
    s.last = { type: 'step', by: playerId };
    if (w === s.target) {
      s.done[playerId] = ctx.now ?? 0;
      s.last = { type: 'arrive', by: playerId };
      endIfDone(s);
    }
    return s;
  },

  deadline(s) { return s.over ? null : s.endsAt; },

  onDeadline(s0) {
    if (s0.over) return s0;
    return { ...clone(s0), over: true, seq: s0.seq + 1 };
  },

  result(s) {
    if (!s.over) return null;
    const scores = {};
    for (const id of s.order) scores[id] = s.done[id] !== undefined ? Math.max(1, 100 - (steps(s, id) - s.par) * 10) : 0;
    const left = playing(s);
    const arrived = left.filter((id) => s.done[id] !== undefined);
    const cost = (id) => (s.options.goal === 'shortest' ? [steps(s, id), s.done[id]] : [s.done[id], steps(s, id)]);
    arrived.sort((a, b) => cost(a)[0] - cost(b)[0] || cost(a)[1] - cost(b)[1]);
    let winners = arrived.filter((id) => cost(id)[0] === cost(arrived[0])[0] && cost(id)[1] === cost(arrived[0])[1]);
    if (!winners.length && s.order.length > 1 && left.length === 1) winners = left;
    return { winners, draw: winners.length === 0, scores };
  },

  removePlayer(s0, playerId) {
    if (s0.over || !s0.order.includes(playerId) || s0.gone.includes(playerId)) return s0;
    const s = clone(s0);
    s.gone.push(playerId);
    s.seq += 1;
    const left = playing(s);
    if (!left.length || (s.order.length > 1 && left.length === 1)) s.over = true;
    else endIfDone(s);
    return s;
  },

  chatSecrets(s, playerId) {
    // The words this player has found on the way, which the others are still looking for.
    return s.over || !s.paths[playerId] ? [] : s.paths[playerId].slice(1).filter((w) => w !== s.target);
  },
};

export default rules;
