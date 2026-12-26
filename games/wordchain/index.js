// Word Chain: 2-4 players in turn order. Each word must start with the chain letter of the previous
// word (see lang.js for the exact English and Hindi definition). A word is rejected, and the player
// may retry within the time, when it is not in the dictionary for the language and category, was
// already used, is too short or starts with the wrong letter. Running out of time costs a life; at
// 0 lives a player is out; the last player standing wins. Longer words earn bonus points, which
// only break ties in the shown scores.
//
// Dead ends: when no unused word in the language and category starts with the last letter (the
// Hindi animals list has no word starting with र, English has almost none for x), the chain uses
// the letter before it instead, and so on (chainKey). Otherwise the next player would lose a life
// with no possible answer. The event then carries `skipped` (the dead letter) so the board can
// say why the letter changed. Everything in the state is public (the chain), so view()
// has nothing to hide beyond the internal fields.
import { loadDict, hasDict, inDict, starters } from './dict.js';
import { normalize, shapeOk, wordLength, firstKey, lastKey, keyCandidates, MIN_LEN } from './lang.js';

// The letter the next word must start with after `word`: its last letter, or, when no unused word
// starts with that one, the nearest earlier letter that still has an unused word. `used` is a Set
// of the words already played (including `word`). Falls back to the last letter when the
// dictionary is not loaded or no letter of the word has a word left.
export function chainKey(word, lang, category, used) {
  const last = lastKey(word, lang);
  const st = starters(lang, category, firstKey, MIN_LEN[lang], wordLength);
  if (!st) return last;
  for (const k of keyCandidates(word, lang)) {
    const list = st.get(k);
    if (list && list.some((w) => !used.has(w))) return k;
  }
  return last;
}

export const OPTIONS = {
  language: { values: ['en', 'hi'], default: 'en' },
  category: { values: ['any', 'places', 'food', 'animals'], default: 'any' },
  time: { values: [10, 15, 20], default: 15 },
  lives: { values: [2, 3], default: 3 },
};

const clone = (s) => JSON.parse(JSON.stringify(s));
const alive = (s) => s.order.filter((id) => s.lives[id] > 0);

function nextAlive(s, from) {
  const n = s.order.length;
  let i = s.order.indexOf(from);
  for (let k = 1; k <= n; k++) {
    const id = s.order[(i + k) % n];
    if (s.lives[id] > 0) return id;
  }
  return null;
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

function beginTurn(s, id, now) {
  s.turn = id;
  s.endsAt = now + s.options.time * 1000;
}

const rules = {
  id: 'wordchain',
  minPlayers: 2,
  maxPlayers: 4,
  options: OPTIONS,

  // Resolves once the dictionary for the options is in memory. The server loads both languages at
  // start-up; the browser calls this (the Board does) before an offline game uses the rules.
  async prepare(options) {
    await loadDict(options?.language === 'hi' ? 'hi' : 'en');
  },

  setup({ players, options = {}, now = 0 }) {
    const o = {};
    for (const k of Object.keys(OPTIONS)) o[k] = OPTIONS[k].values.includes(options[k]) ? options[k] : OPTIONS[k].default;
    const lives = {}, score = {};
    for (const id of players) { lives[id] = o.lives; score[id] = 0; }
    const s = { options: o, order: [...players], lives, score, words: [], key: null, turn: null, endsAt: null,
      over: false, winner: null, event: null, seq: 0 };
    beginTurn(s, players[0], now);
    return s;
  },

  view(s) {
    return {
      options: s.options, order: s.order, lives: s.lives, score: s.score,
      words: s.words, key: s.key, turn: s.turn, endsAt: s.endsAt, turnMs: s.options.time * 1000,
      over: s.over, winner: s.winner, event: s.event, seq: s.seq,
    };
  },

  actors(s) { return s.over || !s.turn ? [] : [s.turn]; },

  validate(s, playerId, move) {
    if (!move || typeof move !== 'object' || move.type !== 'word' || typeof move.text !== 'string') return 'bad-move';
    if (s.over) return 'game-over';
    if (!s.order.includes(playerId) || s.lives[playerId] <= 0) return 'not-in-game';
    if (s.turn !== playerId) return 'not-your-turn';
    const lang = s.options.language;
    const w = normalize(move.text, lang);
    if (!w || !shapeOk(w, lang)) return 'bad-chars';
    if (wordLength(w, lang) < MIN_LEN[lang]) return 'too-short';
    if (s.key && firstKey(w, lang) !== s.key) return 'wrong-letter';
    if (s.words.some((x) => x.text === w)) return 'already-used';
    if (!hasDict(lang)) return 'dictionary-loading';
    if (!inDict(lang, s.options.category, w)) return 'not-a-word';
    return null;
  },

  apply(s0, playerId, move, ctx = {}) {
    const err = rules.validate(s0, playerId, move);
    if (err) return s0;
    const s = clone(s0);
    const lang = s.options.language;
    const w = normalize(move.text, lang);
    const pts = Math.max(1, wordLength(w, lang) - 2);
    s.words.push({ by: playerId, text: w });
    s.score[playerId] += pts;
    const last = lastKey(w, lang);
    s.key = chainKey(w, lang, s.options.category, new Set(s.words.map((x) => x.text)));
    s.seq += 1;
    s.event = { type: 'word', by: playerId, text: w, pts };
    if (s.key !== last) s.event.skipped = last;
    beginTurn(s, nextAlive(s, playerId), ctx.now ?? 0);
    return s;
  },

  deadline(s) { return s.over ? null : s.endsAt; },

  onDeadline(s0, ctx = {}) {
    if (s0.over || s0.turn == null) return s0;
    const s = clone(s0);
    const id = s.turn;
    s.lives[id] -= 1;
    s.seq += 1;
    s.event = { type: 'timeout', by: id, out: s.lives[id] <= 0 };
    endIfDone(s);
    if (!s.over) beginTurn(s, nextAlive(s, id), ctx.now ?? s.endsAt);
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

// Server start-up: both languages are loaded once (browsers load lazily through the Board).
if (typeof process !== 'undefined' && process.versions?.node && typeof window === 'undefined') {
  await Promise.all([loadDict('en'), loadDict('hi')]).catch(() => {});
}
