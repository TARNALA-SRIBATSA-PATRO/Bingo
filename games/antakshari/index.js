// Antakshari with words (no songs): players take turns, each word starting with the last letter (Hindi:
// the last consonant or vowel) of the word before, inside the time limit and never repeated. A missed
// turn costs a life; the last player with a life wins. Words are checked against the category list.
//
// Dead ends: when no unused word in the category starts with the last letter, the letter before it is
// used instead, and so on (chainKey), so nobody is asked for the impossible.
import { normalize, wellFormed, split, readOptions, clone, words, baseOf } from '../wordkit/akshar.js';
import EN from './words-en.json' with { type: 'json' };
import HI from './words-hi.json' with { type: 'json' };

export const OPTIONS = {
  lang: { values: ['en', 'hi'], default: 'en' },
  category: { values: ['any', 'cities', 'food', 'names'], default: 'any' },
  time: { values: [15, 20, 30], default: 20 },
  lives: { values: [1, 2, 3], default: 2 },
};

export const MIN_LEN = { en: 3, hi: 2 };
const INITIAL = /[\u0905-\u0914\u0915-\u0939]/u;

const lists = {};
export function wordList(lang, category) {
  const key = `${lang}|${category}`;
  if (!lists[key]) {
    const list = words((lang === 'hi' ? HI : EN)[category]);
    const starts = new Map();
    for (const w of list) {
      if (!starts.has(w[0])) starts.set(w[0], []);
      starts.get(w[0]).push(w);
    }
    lists[key] = { list, set: new Set(list), starts };
  }
  return lists[key];
}

export const firstKey = (word) => [...word][0] || '';

// Letters a word can hand on, the last one first.
export function keyCandidates(word, lang) {
  if (lang !== 'hi') return [...word].reverse();
  const out = split(word, lang).reverse().flatMap((akshara) => [...akshara].filter((c) => INITIAL.test(c)).reverse());
  return out.length ? out : [baseOf(word)];
}

export function chainKey(word, lang, category, used) {
  const { starts } = wordList(lang, category);
  const all = keyCandidates(word, lang);
  return all.find((k) => (starts.get(k) || []).some((w) => !used.has(w))) || all[0];
}

const alive = (s) => s.order.filter((id) => s.lives[id] > 0);

function nextAlive(s, from) {
  const n = s.order.length;
  const i = s.order.indexOf(from);
  for (let k = 1; k <= n; k++) if (s.lives[s.order[(i + k) % n]] > 0) return s.order[(i + k) % n];
  return null;
}

function beginTurn(s, id, now) {
  s.turn = id;
  s.endsAt = now + s.options.time * 1000;
}

function endIfDone(s) {
  const left = alive(s);
  if (left.length <= 1) {
    s.over = true;
    s.winner = left[0] || null;
    s.turn = null;
    s.endsAt = null;
  }
}

function loseLife(s, id, type, now) {
  s.lives[id] -= 1;
  s.seq += 1;
  s.event = { type, by: id, out: s.lives[id] <= 0 };
  endIfDone(s);
  if (!s.over) beginTurn(s, nextAlive(s, id), now);
}

const rules = {
  id: 'antakshari',
  minPlayers: 2,
  maxPlayers: 8,
  options: OPTIONS,
  prepare() {
    for (const lang of OPTIONS.lang.values) for (const c of OPTIONS.category.values) wordList(lang, c);
  },

  setup({ players, options, now = 0 }) {
    const o = readOptions(OPTIONS, options);
    const lives = {};
    const score = {};
    for (const id of players) { lives[id] = o.lives; score[id] = 0; }
    const s = { options: o, order: [...players], lives, score, words: [], key: null, turn: null, endsAt: null, over: false, winner: null, event: null, seq: 0 };
    beginTurn(s, players[0], now);
    return s;
  },

  view(s) {
    return { options: s.options, order: s.order, lives: s.lives, score: s.score, words: s.words, key: s.key, turn: s.turn, endsAt: s.endsAt, turnMs: s.options.time * 1000, over: s.over, winner: s.winner, event: s.event, seq: s.seq };
  },

  actors(s) { return s.over || !s.turn ? [] : [s.turn]; },

  validate(s, playerId, move) {
    if (!move || typeof move !== 'object') return 'bad-move';
    if (s.over) return 'game-over';
    if (!s.order.includes(playerId) || s.lives[playerId] <= 0) return 'not-in-game';
    if (s.turn !== playerId) return 'not-your-turn';
    if (move.type === 'pass') return null;
    if (move.type !== 'word' || typeof move.text !== 'string') return 'bad-move';
    const { lang, category } = s.options;
    const w = normalize(move.text, lang);
    if (!w || !wellFormed(w, lang)) return 'bad-chars';
    if (split(w, lang).length < MIN_LEN[lang]) return 'too-short';
    if (s.key && firstKey(w) !== s.key) return 'wrong-letter';
    if (s.words.some((x) => x.text === w)) return 'already-used';
    if (!wordList(lang, category).set.has(w)) return 'not-a-word';
    return null;
  },

  apply(s0, playerId, move, ctx = {}) {
    if (rules.validate(s0, playerId, move)) return s0;
    const s = clone(s0);
    if (move.type === 'pass') {
      loseLife(s, playerId, 'pass', ctx.now ?? 0);
      return s;
    }
    const { lang, category } = s.options;
    const w = normalize(move.text, lang);
    s.words.push({ by: playerId, text: w });
    s.score[playerId] += 1;
    const last = keyCandidates(w, lang)[0];
    s.key = chainKey(w, lang, category, new Set(s.words.map((x) => x.text)));
    s.seq += 1;
    s.event = { type: 'word', by: playerId, text: w };
    if (s.key !== last) s.event.skipped = last;
    beginTurn(s, nextAlive(s, playerId), ctx.now ?? 0);
    return s;
  },

  deadline(s) { return s.over ? null : s.endsAt; },

  onDeadline(s0, ctx = {}) {
    if (s0.over || s0.turn == null) return s0;
    const s = clone(s0);
    loseLife(s, s.turn, 'timeout', ctx.now ?? s.endsAt);
    return s;
  },

  result(s) {
    if (!s.over) return null;
    return { winners: s.winner ? [s.winner] : [], draw: !s.winner, scores: { ...s.score } };
  },

  removePlayer(s0, playerId, ctx = {}) {
    if (s0.over || !s0.order.includes(playerId) || s0.lives[playerId] <= 0) return s0;
    const s = clone(s0);
    const wasTurn = s.turn === playerId;
    s.lives[playerId] = 0;
    s.seq += 1;
    s.event = { type: 'left', by: playerId };
    endIfDone(s);
    if (!s.over && wasTurn) beginTurn(s, nextAlive(s, playerId), ctx.now ?? s.endsAt);
    return s;
  },
};

export default rules;
