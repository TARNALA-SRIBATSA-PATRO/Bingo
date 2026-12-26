// Word Guess ("hangman" id) rules module. Players take turns guessing letters of a hidden word;
// every wrong guess puts out one of 7 shared lanterns. No gallows, no figure: just lanterns.
// Pure and deterministic given rng and now; state is plain JSON. See games/README.md.
//
// Languages: English guesses are letters a-z. Hindi guesses are aksharas, where an akshara is a
// consonant (ड़ and ढ़ included) with at most one matra (a vowel sign, anusvara or chandrabindu) or an independent vowel,
// and all text is NFC-normalised. Word lists live in words-en.json / words-hi.json and are loaded
// on demand (prepare / loadWords); lookups are synchronous once loaded.

export const MAX_LANTERNS = 7;
export const WRONG_SOLVE_COST = 2;
export const POINTS_PER_TILE = 10;
export const SOLVE_BONUS = 25;
export const BETWEEN_MS = 3200;

const OPTIONS = {
  language: { values: ['en', 'hi'], default: 'en' },
  words: { values: [1, 2], default: 1 },
  turnTime: { values: [15, 25], default: 15 },
};

// ---- aksharas -------------------------------------------------------------------------------
// Plus the two nukta letters every Hindi speller uses (ड़ ढ़), kept in NFC form (letter + nukta).
export const HI_CONSONANTS = [...'कखगघचछजझटठडढणतथदधनपफबभमयरलवशसह'.split(''), '\u0921\u093C', '\u0922\u093C'];
export const HI_VOWELS = 'अआइईउऊएऐओऔ'.split('');
export const HI_MATRAS = ['ा', 'ि', 'ी', 'ु', 'ू', 'े', 'ै', 'ो', 'ौ', 'ं', 'ँ'];
export const EN_LETTERS = 'abcdefghijklmnopqrstuvwxyz'.split('');
const HI_UNIT = /(?:[\u0921\u0922]\u093C|[क-ह])[ािीुूेैोौंँ]?|[अआइईउऊएऐओऔ]/uy;

// Splits text into guess units for the language, or null when it holds anything else.
export function splitUnits(text, lang) {
  if (typeof text !== 'string') return null;
  const t = text.normalize('NFC');
  if (lang === 'hi') {
    const out = [];
    let i = 0;
    while (i < t.length) {
      HI_UNIT.lastIndex = i;
      const m = HI_UNIT.exec(t);
      if (!m) return null;
      out.push(m[0]);
      i += m[0].length;
    }
    return out;
  }
  const s = t.toLowerCase();
  return /^[a-z]*$/.test(s) ? s.split('') : null;
}

// ---- word lists -----------------------------------------------------------------------------
const cache = {}; // lang -> [{ t, c, u }]
const pending = {};
const isNode = typeof process !== 'undefined' && !!process.versions?.node && typeof window === 'undefined';
export const CATEGORIES = ['animals', 'food', 'places', 'things', 'nature', 'people', 'jobs', 'body', 'colours', 'ideas'];

export function setWords(lang, raw) {
  const list = [];
  for (const [c, str] of Object.entries(raw.cats || {})) {
    for (const t0 of String(str).split(' ')) {
      const t = t0.normalize('NFC');
      const u = t && splitUnits(t, lang);
      if (u && u.length >= (lang === 'hi' ? 3 : 4)) list.push({ t, c, u });
    }
  }
  cache[lang] = list;
  return list;
}
export const getWords = (lang) => cache[lang] || null;
export const hasWords = (lang) => !!cache[lang];

export async function loadWords(lang) {
  if (cache[lang]) return cache[lang];
  if (lang !== 'en' && lang !== 'hi') return null;
  if (!pending[lang]) {
    pending[lang] = (async () => {
      if (isNode) {
        const fsName = 'node:fs/promises';
        const urlName = 'node:url';
        const fs = await import(/* @vite-ignore */ fsName);
        const { fileURLToPath } = await import(/* @vite-ignore */ urlName);
        const file = fileURLToPath(new URL(`./words-${lang}.json`, import.meta.url));
        return setWords(lang, JSON.parse(await fs.readFile(file, 'utf8')));
      }
      const mod = lang === 'hi' ? await import('./words-hi.json') : await import('./words-en.json');
      return setWords(lang, mod.default || mod);
    })().catch((e) => { delete pending[lang]; throw e; });
  }
  return pending[lang];
}

// ---- helpers --------------------------------------------------------------------------------
const clone = (s) => JSON.parse(JSON.stringify(s));
const unit01 = (rng) => Math.min(Math.max(Number(rng()) || 0, 0), 0.999999);

function pickOption(name, raw) {
  const o = OPTIONS[name];
  if (raw === undefined || raw === null) return o.default;
  const v = typeof o.default === 'number' ? Number(raw) : raw;
  if (!o.values.includes(v)) throw new Error(`bad-option-${name}`);
  return v;
}

function pickWords(lang, count, rng) {
  const list = (getWords(lang) || []).filter((w) => w.u.length <= (lang === 'hi' ? 6 : 9));
  if (list.length < count) throw new Error('words-loading');
  const pool = list.slice();
  const out = [];
  for (let i = 0; i < count; i++) {
    const j = i + Math.floor(unit01(rng) * (pool.length - i));
    [pool[i], pool[j]] = [pool[j], pool[i]];
    out.push({ t: pool[i].t, c: pool[i].c });
  }
  return out;
}

function beginWord(s, round, now) {
  const w = s.words[round - 1];
  s.round = round;
  s.units = splitUnits(w.t, s.options.language);
  s.cat = w.c;
  s.revealed = s.units.map(() => false);
  s.guessed = [];
  s.wrong = [];
  s.lit = MAX_LANTERNS;
  s.turn = s.order[(round - 1) % s.order.length];
  s.idle = 0;
  s.outcome = null;
  s.solvedBy = null;
  s.badSolves = [];
  s.missed = [];
  s.phase = 'play';
  s.deadline = now + s.options.turnTime * 1000;
  return s;
}

function nextInOrder(s, id) {
  const i = s.order.indexOf(id);
  return s.order[(i + 1) % s.order.length];
}

function finishMatch(s) {
  s.phase = 'over';
  s.turn = null;
  s.deadline = null;
  const best = Math.max(...s.order.map((p) => s.scores[p]));
  s.winners = s.order.filter((p) => s.scores[p] === best);
  return s;
}

// The word is over (solved or all lanterns out): show it, then pause or end the match.
function endWord(s, solver, now) {
  s.missed = solver ? [] : s.revealed.map((r, k) => (r ? -1 : k)).filter((k) => k >= 0);
  s.revealed = s.units.map(() => true);
  s.outcome = solver ? 'solved' : 'failed';
  s.solvedBy = solver;
  s.history.push({ round: s.round, word: s.words[s.round - 1].t, solvedBy: solver });
  s.turn = null;
  if (s.round >= s.words.length) return finishMatch(s);
  s.phase = 'between';
  s.deadline = now + BETWEEN_MS;
  return s;
}

function setEvent(s, e) {
  s.seq += 1;
  s.event = { seq: s.seq, ...e };
}

// ---- the module -----------------------------------------------------------------------------
const game = {
  id: 'hangman',
  minPlayers: 2,
  maxPlayers: 4,
  options: OPTIONS,

  // The server loads both languages at start-up (no options); the browser asks for the one in play.
  async prepare(options) {
    if (options?.language === 'hi' || options?.language === 'en') await loadWords(options.language);
    else await Promise.all([loadWords('en'), loadWords('hi')]);
  },

  setup({ players, options = {}, rng = Math.random, now = 0 }) {
    if (!Array.isArray(players) || players.length < 2 || players.length > 4) throw new Error('bad-players');
    const ids = players.map(String);
    if (new Set(ids).size !== ids.length) throw new Error('bad-players');
    const opts = {};
    for (const k of Object.keys(OPTIONS)) opts[k] = pickOption(k, options[k]);
    const words = pickWords(opts.language, ids.length * opts.words, rng);
    const s = {
      players: ids.slice(),
      order: ids.slice(),
      options: opts,
      words,
      scores: Object.fromEntries(ids.map((p) => [p, 0])),
      timeouts: Object.fromEntries(ids.map((p) => [p, 0])),
      history: [],
      seq: 0,
      event: null,
      winners: [],
      left: null,
    };
    return beginWord(s, 1, now);
  },

  view(s) {
    // Nothing a player may not see: tiles of the current word stay null until the word is over.
    const open = s.phase !== 'play';
    return {
      phase: s.phase,
      lang: s.options.language,
      players: s.order.slice(),
      turn: s.turn,
      round: s.round,
      rounds: s.words.length,
      turnTime: s.options.turnTime,
      cat: s.cat,
      len: s.units.length,
      word: s.units.map((u, i) => (open || s.revealed[i] ? u : null)),
      revealed: s.revealed.slice(),
      missed: s.missed.slice(),
      guessed: s.guessed.slice(),
      wrong: s.wrong.slice(),
      badSolves: s.badSolves.slice(),
      lit: s.lit,
      maxLit: MAX_LANTERNS,
      scores: { ...s.scores },
      event: s.event ? { ...s.event } : null,
      outcome: s.outcome,
      solvedBy: s.solvedBy,
      history: s.history.map((h) => ({ ...h })),
      deadline: s.deadline,
      winners: s.winners.slice(),
      left: s.left,
    };
  },

  actors(s) {
    return s.phase === 'play' && s.turn ? [s.turn] : [];
  },

  validate(s, playerId, move) {
    if (s.phase === 'over') return 'game-over';
    if (!s.players.includes(playerId)) return 'not-a-player';
    if (!s.order.includes(playerId)) return 'not-a-player';
    if (s.phase !== 'play') return 'round-over';
    if (s.turn !== playerId) return 'not-your-turn';
    if (!move || typeof move !== 'object' || Array.isArray(move)) return 'bad-move';
    const keys = Object.keys(move);
    const lang = s.options.language;
    if (move.type === 'letter') {
      if (keys.length !== 2 || keys.some((k) => k !== 'type' && k !== 'ch')) return 'bad-move';
      if (typeof move.ch !== 'string' || move.ch.length === 0 || move.ch.length > 4) return 'bad-letter';
      const u = splitUnits(move.ch, lang);
      if (!u || u.length !== 1) return 'bad-letter';
      if (s.guessed.includes(u[0]) || s.wrong.includes(u[0])) return 'already-guessed';
      return null;
    }
    if (move.type === 'solve') {
      if (keys.length !== 2 || keys.some((k) => k !== 'type' && k !== 'text')) return 'bad-move';
      if (typeof move.text !== 'string' || move.text.length === 0 || move.text.length > 40) return 'bad-text';
      const u = splitUnits(move.text, lang);
      if (!u || u.length === 0) return 'bad-text';
      return null;
    }
    return 'bad-move';
  },

  apply(s0, playerId, move, { now = 0 } = {}) {
    const err = game.validate(s0, playerId, move);
    if (err) throw new Error(err);
    const s = clone(s0);
    const lang = s.options.language;
    s.idle = 0;
    if (move.type === 'letter') {
      const ch = splitUnits(move.ch, lang)[0];
      let hits = 0;
      s.units.forEach((u, i) => { if (u === ch && !s.revealed[i]) { s.revealed[i] = true; hits += 1; } });
      if (hits > 0) {
        s.guessed.push(ch);
        const pts = hits * POINTS_PER_TILE;
        s.scores[playerId] += pts;
        if (s.revealed.every(Boolean)) {
          s.scores[playerId] += SOLVE_BONUS;
          setEvent(s, { kind: 'letter', by: playerId, ch, hits, ok: true, points: pts + SOLVE_BONUS, done: true });
          return endWord(s, playerId, now);
        }
        setEvent(s, { kind: 'letter', by: playerId, ch, hits, ok: true, points: pts });
        s.deadline = now + s.options.turnTime * 1000; // same player goes again
        return s;
      }
      s.wrong.push(ch);
      s.lit -= 1;
      setEvent(s, { kind: 'letter', by: playerId, ch, hits: 0, ok: false, points: 0 });
      if (s.lit <= 0) return endWord(s, null, now);
      s.turn = nextInOrder(s, playerId);
      s.deadline = now + s.options.turnTime * 1000;
      return s;
    }
    // solve
    const guess = splitUnits(move.text, lang);
    const right = guess.length === s.units.length && guess.every((u, i) => u === s.units[i]);
    if (right) {
      const hidden = s.revealed.filter((r) => !r).length;
      const pts = hidden * POINTS_PER_TILE + SOLVE_BONUS;
      s.scores[playerId] += pts;
      setEvent(s, { kind: 'solve', by: playerId, ok: true, points: pts, done: true });
      return endWord(s, playerId, now);
    }
    s.badSolves.push(guess.join(''));
    s.lit = Math.max(0, s.lit - WRONG_SOLVE_COST);
    setEvent(s, { kind: 'solve', by: playerId, ok: false, points: 0 });
    if (s.lit <= 0) return endWord(s, null, now);
    s.turn = nextInOrder(s, playerId);
    s.deadline = now + s.options.turnTime * 1000;
    return s;
  },

  deadline(s) {
    return s.phase === 'over' ? null : s.deadline;
  },

  onDeadline(s0, { now = 0 } = {}) {
    if (s0.phase === 'over') return s0;
    const s = clone(s0);
    if (s.phase === 'between') return beginWord(s, s.round + 1, now);
    // Turn timeout: the turn passes, no lantern goes out. If nobody has acted for two full
    // laps the word is given up so a table of absent players cannot stall the room.
    const who = s.turn;
    s.timeouts[who] += 1;
    s.idle += 1;
    setEvent(s, { kind: 'pass', by: who, auto: true, ok: false, points: 0 });
    if (s.idle >= s.order.length * 2) return endWord(s, null, now);
    s.turn = nextInOrder(s, who);
    s.deadline = now + s.options.turnTime * 1000;
    return s;
  },

  result(s) {
    if (s.phase !== 'over') return null;
    return { winners: s.winners.slice(), draw: s.winners.length > 1, scores: { ...s.scores } };
  },

  removePlayer(s0, playerId, { now = 0 } = {}) {
    if (s0.phase === 'over' || !s0.order.includes(playerId)) return s0;
    const s = clone(s0);
    s.left = playerId;
    const idx = s.order.indexOf(playerId);
    s.order.splice(idx, 1);
    if (s.order.length < 2) {
      s.turn = null;
      s.phase = 'over';
      s.deadline = null;
      s.revealed = s.units.map(() => true);
      s.winners = s.order.slice();
      return s;
    }
    if (s.phase === 'play' && s.turn === playerId) {
      s.turn = s.order[idx % s.order.length];
      s.deadline = now + s.options.turnTime * 1000;
    }
    return s;
  },
};

export default game;
