// Anagram Race: everyone gets the same letters (Hindi: aksharas) and finds as many words as they can
// before the time runs out. Each tile is used at most once per word; longer words score more.
import { normalize, split, lengthOf, wellFormed, readOptions, clone, words, shuffle, pickFrom } from '../wordkit/akshar.js';
import EN from './words-en.json' with { type: 'json' };
import HI from './words-hi.json' with { type: 'json' };

export const OPTIONS = {
  lang: { values: ['en', 'hi'], default: 'en' },
  time: { values: [60, 90, 120], default: 90 },
};

export const MIN_LEN = { en: 3, hi: 2 };
const POINTS = { en: { 3: 1, 4: 2, 5: 4, 6: 6, 7: 10 }, hi: { 2: 1, 3: 3, 4: 5, 5: 8, 6: 12, 7: 16 } };
export const points = (word, lang) => POINTS[lang][lengthOf(word, lang)] || 0;

const dicts = {};
export function dictionary(lang) {
  if (!dicts[lang]) {
    const list = words((lang === 'hi' ? HI : EN).w);
    dicts[lang] = { list, set: new Set(list), parts: list.map((w) => split(w, lang)) };
  }
  return dicts[lang];
}

function fitsTiles(parts, tiles) {
  if (parts.length > tiles.length) return false;
  const left = [...tiles];
  for (const ch of parts) {
    const i = left.indexOf(ch);
    if (i < 0) return false;
    left.splice(i, 1);
  }
  return true;
}

const found = new Map();
// Every dictionary word the tiles can make (cached per tile set).
export function solutions(tiles, lang) {
  const key = `${lang}|${[...tiles].sort().join('.')}`;
  let out = found.get(key);
  if (!out) {
    const d = dictionary(lang);
    out = d.list.filter((w, i) => fitsTiles(d.parts[i], tiles));
    if (found.size > 200) found.clear();
    found.set(key, out);
  }
  return out;
}

// English: the letters of one longer word. Hindi: the aksharas of two or three words together.
// Several tries; keep a set that makes plenty of words.
export function makeTiles(lang, rng) {
  const d = dictionary(lang);
  const size = lang === 'hi' ? 7 : 7;
  const want = lang === 'hi' ? 10 : 18;
  const bases = d.parts.filter((p) => (lang === 'hi' ? p.length >= 2 && p.length <= 3 : p.length >= 6 && p.length <= 7));
  let best = null;
  let bestN = -1;
  for (let t = 0; t < 30 && bestN < want; t++) {
    let tiles = [...pickFrom(bases, rng)];
    if (lang === 'hi') {
      for (let k = 0; k < 12 && tiles.length < size - 1; k++) {
        const extra = pickFrom(bases, rng).filter((ch) => !tiles.includes(ch));
        if (tiles.length + extra.length <= size) tiles = tiles.concat(extra);
      }
    }
    const n = solutions(tiles, lang).length;
    if (n > bestN) { bestN = n; best = tiles; }
  }
  return shuffle(best, rng);
}

const playing = (s) => s.order.filter((id) => !s.gone.includes(id));
const totalOf = (list, lang) => list.reduce((n, w) => n + points(w, lang), 0);

const rules = {
  id: 'anagram',
  minPlayers: 1,
  maxPlayers: 6,
  options: OPTIONS,
  // Splits the word lists once, ahead of the first game.
  prepare() { dictionary('en'); dictionary('hi'); },

  setup({ players, options, rng, now }) {
    const o = readOptions(OPTIONS, options);
    const tiles = makeTiles(o.lang, rng);
    const found = {};
    for (const id of players) found[id] = [];
    return { options: o, order: [...players], gone: [], tiles, found, total: solutions(tiles, o.lang).length, over: false, endsAt: (now || 0) + o.time * 1000, seq: 0, last: null };
  },

  view(s, playerId) {
    const lang = s.options.lang;
    const players = {};
    for (const id of s.order) players[id] = { count: s.found[id].length, score: totalOf(s.found[id], lang), words: s.over || id === playerId ? s.found[id] : null, gone: s.gone.includes(id) };
    let missed = null;
    if (s.over) {
      const got = new Set(Object.values(s.found).flat());
      missed = solutions(s.tiles, lang).filter((w) => !got.has(w)).sort((a, b) => lengthOf(b, lang) - lengthOf(a, lang)).slice(0, 8);
    }
    return { options: s.options, order: s.order, tiles: s.tiles, total: s.total, players, missed, last: s.last, endsAt: s.endsAt, turnMs: s.options.time * 1000, over: s.over, seq: s.seq };
  },

  actors(s) { return s.over ? [] : playing(s); },

  validate(s, playerId, move) {
    if (!move || typeof move !== 'object' || move.type !== 'word' || typeof move.word !== 'string') return 'bad-move';
    if (s.over) return 'game-over';
    if (!s.order.includes(playerId) || s.gone.includes(playerId)) return 'not-in-game';
    const lang = s.options.lang;
    const w = normalize(move.word, lang);
    if (!w || !wellFormed(w, lang)) return 'bad-chars';
    if (lengthOf(w, lang) < MIN_LEN[lang]) return 'too-short';
    if (!fitsTiles(split(w, lang), s.tiles)) return 'not-from-letters';
    if (s.found[playerId].includes(w)) return 'already-used';
    if (!dictionary(lang).set.has(w)) return 'not-a-word';
    return null;
  },

  apply(s0, playerId, move) {
    if (rules.validate(s0, playerId, move)) return s0;
    const s = clone(s0);
    const w = normalize(move.word, s.options.lang);
    s.found[playerId].push(w);
    s.seq += 1;
    s.last = { by: playerId, pts: points(w, s.options.lang), length: lengthOf(w, s.options.lang) };
    if (s.found[playerId].length >= s.total) s.over = true;
    return s;
  },

  deadline(s) { return s.over ? null : s.endsAt; },

  onDeadline(s0) {
    if (s0.over) return s0;
    return { ...clone(s0), over: true, seq: s0.seq + 1 };
  },

  result(s) {
    if (!s.over) return null;
    const lang = s.options.lang;
    const scores = {};
    for (const id of s.order) scores[id] = totalOf(s.found[id], lang);
    const left = playing(s);
    let winners = [];
    if (s.order.length > 1 && left.length === 1) winners = left;
    else {
      const best = Math.max(0, ...left.map((id) => scores[id]));
      const top = left.filter((id) => scores[id] === best);
      if (best > 0 && (top.length < left.length || left.length === 1)) winners = top;
    }
    return { winners, draw: winners.length === 0, scores };
  },

  removePlayer(s0, playerId) {
    if (s0.over || !s0.order.includes(playerId) || s0.gone.includes(playerId)) return s0;
    const s = clone(s0);
    s.gone.push(playerId);
    s.seq += 1;
    const left = playing(s);
    if (!left.length || (s.order.length > 1 && left.length === 1)) s.over = true;
    return s;
  },

  chatSecrets(s, playerId) { return s.over ? [] : s.found[playerId] || []; },
};

export default rules;
