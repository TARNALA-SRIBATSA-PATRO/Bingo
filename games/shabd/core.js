// Shabd: an original five letter word race (English letters or Hindi aksharas). Everyone guesses the
// same hidden word, six tries each, all at once. Fewest tries wins, then the earlier finish.
//
// Marks per letter: 'hit' right letter, right place; 'near' the letter is elsewhere in the word;
// 'part' (Hindi only) right consonant or vowel in this place, different matra; 'miss' not there.
//
// makeRules(answersFor) builds the module. The shared build (index.js) takes its answers from the
// scrambled list in words.json; the server build (server/rules.js) takes them from a list that is
// never sent to the client, so an online answer cannot be read from the app.
import { normalize, split, wellFormed, baseOf, hashString, istDay, pickFrom, readOptions, clone, words } from '../wordkit/akshar.js';
import DATA from './words.json' with { type: 'json' };

export const SIZE = 5;
export const TRIES = 6;
export const OPTIONS = {
  lang: { values: ['en', 'hi'], default: 'en' },
  word: { values: ['daily', 'random'], default: 'daily' },
  time: { values: [180, 300, 600], default: 300 },
};

const vocab = {};
export function vocabulary(lang) {
  if (!vocab[lang]) {
    const list = words(DATA[lang]).filter((w) => split(w, lang).length === SIZE);
    vocab[lang] = { list, set: new Set(list) };
  }
  return vocab[lang];
}

// The offline answers, unscrambled.
export function offlineAnswers(lang) {
  const raw = atob(lang === 'hi' ? DATA.offHi : DATA.offEn);
  const bytes = Uint8Array.from(raw, (c, i) => c.charCodeAt(0) ^ (37 + (i % 61)));
  return words(new TextDecoder().decode(bytes));
}

export function score(guess, answer, lang) {
  const g = split(guess, lang);
  const a = split(answer, lang);
  const marks = g.map((ch, i) => (ch === a[i] ? 'hit' : 'miss'));
  const left = a.map((ch, i) => (marks[i] === 'hit' ? null : ch));
  g.forEach((ch, i) => {
    if (marks[i] === 'hit') return;
    if (lang === 'hi' && left[i] && baseOf(left[i]) === baseOf(ch)) { marks[i] = 'part'; left[i] = null; }
  });
  g.forEach((ch, i) => {
    if (marks[i] !== 'miss') return;
    const j = left.indexOf(ch);
    if (j >= 0) { marks[i] = 'near'; left[j] = null; }
  });
  return marks;
}

// Why a guess is refused, or null. English guesses must be in the word list; a Hindi guess may be
// any five well formed aksharas (no list could hold every word a player knows).
export function guessError(word, lang) {
  const n = split(word, lang).length;
  if (!word || !wellFormed(word, lang)) return 'bad-chars';
  if (n !== SIZE) return 'bad-length';
  if (lang === 'en' && !vocabulary(lang).set.has(word)) return 'not-a-word';
  return null;
}

const solvedAt = (s, id) => {
  const rows = s.rows[id];
  const last = rows[rows.length - 1];
  return last && last.marks.every((m) => m === 'hit') ? { tries: rows.length, at: last.at } : null;
};

// A player is finished when solved, out of tries, gone, or unable to beat the best solve (a later
// finish with as many tries or more cannot win).
function finishedPlaying(s, id) {
  if (s.gone.includes(id) || solvedAt(s, id) || s.rows[id].length >= TRIES) return true;
  const best = Math.min(Infinity, ...s.order.map((p) => solvedAt(s, p)?.tries ?? Infinity));
  return s.rows[id].length + 1 >= best;
}

function endIfDone(s) {
  if (!s.over && s.order.every((id) => finishedPlaying(s, id))) s.over = true;
}

export function makeRules(answersFor) {
  const rules = {
    id: 'shabd',
    minPlayers: 1,
    maxPlayers: 6,
    options: OPTIONS,

    setup({ players, options, rng, now }) {
      const o = readOptions(OPTIONS, options);
      const list = answersFor(o.lang);
      const day = o.word === 'daily' ? istDay(now) : null;
      const answer = day ? list[hashString(`${o.lang}:${day}`) % list.length] : pickFrom(list, rng);
      const rows = {};
      for (const id of players) rows[id] = [];
      return { options: o, order: [...players], gone: [], rows, answer, day, startedAt: now || 0, endsAt: (now || 0) + o.time * 1000, over: false, seq: 0 };
    },

    view(s, playerId) {
      const boards = {};
      for (const id of s.order) {
        const open = s.over || id === playerId;
        boards[id] = {
          rows: s.rows[id].map((r) => (open ? { word: r.word, marks: r.marks } : { marks: r.marks })),
          solved: !!solvedAt(s, id),
          done: s.over || finishedPlaying(s, id),
          ms: solvedAt(s, id) ? solvedAt(s, id).at - s.startedAt : null,
          gone: s.gone.includes(id),
        };
      }
      return { options: s.options, order: s.order, boards, day: s.day, endsAt: s.endsAt, turnMs: s.options.time * 1000, over: s.over, answer: s.over ? s.answer : null, size: SIZE, tries: TRIES, seq: s.seq };
    },

    actors(s) { return s.over ? [] : s.order.filter((id) => !finishedPlaying(s, id)); },

    validate(s, playerId, move) {
      if (!move || typeof move !== 'object' || move.type !== 'guess' || typeof move.word !== 'string') return 'bad-move';
      if (s.over) return 'game-over';
      if (!s.order.includes(playerId) || s.gone.includes(playerId)) return 'not-in-game';
      if (finishedPlaying(s, playerId)) return 'no-tries';
      const w = normalize(move.word, s.options.lang);
      const bad = guessError(w, s.options.lang);
      if (bad) return bad;
      if (s.rows[playerId].some((r) => r.word === w)) return 'already-used';
      return null;
    },

    apply(s0, playerId, move, ctx = {}) {
      if (rules.validate(s0, playerId, move)) return s0;
      const s = clone(s0);
      const word = normalize(move.word, s.options.lang);
      s.rows[playerId].push({ word, marks: score(word, s.answer, s.options.lang), at: ctx.now ?? 0 });
      s.seq += 1;
      endIfDone(s);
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
      let best = null;
      for (const id of s.order) {
        const v = solvedAt(s, id);
        scores[id] = v ? TRIES + 1 - v.tries : 0;
        if (!v || s.gone.includes(id)) continue;
        if (!best || v.tries < best.tries || (v.tries === best.tries && v.at < best.at)) best = { ...v, ids: [id] };
        else if (v.tries === best.tries && v.at === best.at) best.ids.push(id);
      }
      let winners = best ? best.ids : [];
      // Alone against nobody (everyone else left): the last one standing wins.
      const left = s.order.filter((id) => !s.gone.includes(id));
      if (!winners.length && s.gone.length && left.length === 1) winners = left;
      return { winners, draw: winners.length === 0, scores };
    },

    removePlayer(s0, playerId) {
      if (s0.over || !s0.order.includes(playerId) || s0.gone.includes(playerId)) return s0;
      const s = clone(s0);
      s.gone.push(playerId);
      s.seq += 1;
      if (s.order.length > 1 && s.order.filter((id) => !s.gone.includes(id)).length <= 1) s.over = true;
      endIfDone(s);
      return s;
    },

    chatSecrets(s) { return s.over ? [] : [s.answer]; },
  };
  return rules;
}
