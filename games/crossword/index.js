// Crossword: a freshly generated 7x7 or 9x9 puzzle. Race: everyone fills their own copy and the
// first fully correct grid wins (at the time limit, the most correct cells). Together: one shared
// grid, everyone wins if it is finished in time. Each player has a few helps: check a word (wrong
// letters are marked) or reveal a letter (it locks).
import { normalize, isLetter, readOptions, clone } from '../wordkit/akshar.js';
import { generate } from './grid.js';

export const OPTIONS = {
  lang: { values: ['en', 'hi'], default: 'en' },
  size: { values: [7, 9], default: 7 },
  mode: { values: ['race', 'together'], default: 'race' },
  time: { values: [300, 600, 900], default: 600 },
  helps: { values: [0, 3, 6], default: 3 },
};

const keyOf = (s, id) => (s.options.mode === 'together' ? 'all' : id);
const playing = (s) => s.order.filter((id) => !s.gone.includes(id));
const open = (s) => s.solution.map((c, i) => (c ? i : -1)).filter((i) => i >= 0);
const rightCount = (s, key) => open(s).filter((i) => s.grids[key].cells[i] === s.solution[i]).length;
const isDone = (s, key) => rightCount(s, key) === open(s).length;

const rules = {
  id: 'crossword',
  minPlayers: 1,
  maxPlayers: 4,
  options: OPTIONS,

  setup({ players, options, rng, now }) {
    const o = readOptions(OPTIONS, options);
    const { solution, entries } = generate(o.lang, o.size, rng);
    const s = { options: o, order: [...players], gone: [], solution, entries, grids: {}, helps: {}, winner: null, over: false, endsAt: (now || 0) + o.time * 1000, seq: 0, last: null };
    for (const id of players) {
      s.helps[id] = o.helps;
      s.grids[keyOf(s, id)] = { cells: solution.map(() => ''), fixed: [], wrong: [] };
    }
    return s;
  },

  view(s, playerId) {
    const mine = s.grids[keyOf(s, playerId)];
    const total = open(s).length;
    const progress = {};
    for (const id of s.order) progress[id] = open(s).filter((i) => s.grids[keyOf(s, id)].cells[i]).length;
    return {
      options: s.options, order: s.order, gone: s.gone,
      block: s.solution.map((c) => !c),
      entries: s.entries,
      cells: mine ? mine.cells : null,
      fixed: mine ? mine.fixed : [],
      wrong: mine ? mine.wrong : [],
      helps: s.helps[playerId] ?? 0,
      progress, total, last: s.last,
      endsAt: s.endsAt, turnMs: s.options.time * 1000, over: s.over, winner: s.winner,
      solved: s.over && s.order.some((id) => isDone(s, keyOf(s, id))),
      solution: s.over ? s.solution : null,
      seq: s.seq,
    };
  },

  actors(s) { return s.over ? [] : playing(s); },

  validate(s, playerId, move) {
    if (!move || typeof move !== 'object') return 'bad-move';
    if (s.over) return 'game-over';
    if (!s.order.includes(playerId) || s.gone.includes(playerId)) return 'not-in-game';
    const g = s.grids[keyOf(s, playerId)];
    const cellOk = (i) => Number.isInteger(i) && i >= 0 && i < s.solution.length && !!s.solution[i];
    if (move.type === 'set') {
      if (!cellOk(move.cell) || typeof move.ch !== 'string') return 'bad-move';
      if (g.fixed.includes(move.cell)) return 'cell-locked';
      const ch = normalize(move.ch, s.options.lang);
      if (ch && !isLetter(ch, s.options.lang)) return 'bad-chars';
      if (ch === g.cells[move.cell]) return 'no-change';
      return null;
    }
    if (move.type === 'check') {
      if (!Number.isInteger(move.entry) || !s.entries[move.entry]) return 'bad-move';
      if (s.helps[playerId] <= 0) return 'no-helps';
      if (!s.entries[move.entry].cells.some((i) => g.cells[i])) return 'nothing-to-check';
      return null;
    }
    if (move.type === 'reveal') {
      if (!cellOk(move.cell)) return 'bad-move';
      if (s.helps[playerId] <= 0) return 'no-helps';
      if (g.fixed.includes(move.cell) || g.cells[move.cell] === s.solution[move.cell]) return 'no-change';
      return null;
    }
    return 'bad-move';
  },

  apply(s0, playerId, move, ctx = {}) {
    if (rules.validate(s0, playerId, move)) return s0;
    const s = clone(s0);
    const key = keyOf(s, playerId);
    const g = s.grids[key];
    s.seq += 1;
    if (move.type === 'set') {
      g.cells[move.cell] = normalize(move.ch, s.options.lang);
      g.wrong = g.wrong.filter((i) => i !== move.cell);
      s.last = { type: 'set', by: playerId, cell: s.options.mode === 'together' ? move.cell : null };
    } else if (move.type === 'check') {
      s.helps[playerId] -= 1;
      const bad = s.entries[move.entry].cells.filter((i) => g.cells[i] && g.cells[i] !== s.solution[i]);
      g.wrong = [...new Set([...g.wrong, ...bad])];
      s.last = { type: 'check', by: playerId, bad: bad.length };
    } else {
      s.helps[playerId] -= 1;
      g.cells[move.cell] = s.solution[move.cell];
      g.fixed.push(move.cell);
      g.wrong = g.wrong.filter((i) => i !== move.cell);
      s.last = { type: 'reveal', by: playerId };
    }
    if (isDone(s, key)) {
      s.over = true;
      s.winner = s.options.mode === 'together' ? 'all' : playerId;
      s.endedAt = ctx.now ?? 0;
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
    for (const id of s.order) scores[id] = rightCount(s, keyOf(s, id));
    const left = playing(s);
    let winners = [];
    if (s.winner === 'all') winners = left;
    else if (s.winner) winners = [s.winner];
    else if (s.options.mode === 'race' && s.order.length > 1) {
      const best = Math.max(0, ...left.map((id) => scores[id]));
      const top = left.filter((id) => scores[id] === best);
      if (best > 0 && top.length < s.order.length) winners = top;
      if (left.length === 1) winners = left;
    }
    return { winners, draw: winners.length === 0, scores };
  },

  removePlayer(s0, playerId) {
    if (s0.over || !s0.order.includes(playerId) || s0.gone.includes(playerId)) return s0;
    const s = clone(s0);
    s.gone.push(playerId);
    s.seq += 1;
    const left = playing(s);
    if (!left.length || (s.options.mode === 'race' && s.order.length > 1 && left.length === 1)) s.over = true;
    return s;
  },

  chatSecrets(s, playerId) {
    if (s.over) return [];
    const g = s.grids[keyOf(s, playerId)];
    // Answers not yet complete on this player's grid must not be typed to the others.
    return s.entries.filter((e) => !g || e.cells.some((i) => g.cells[i] !== s.solution[i])).map((e) => e.cells.map((i) => s.solution[i]).join(''));
  },
};

export default rules;
