// Draw and Guess: 3 to 8 players. Each turn one player draws a secret word (picked from three
// offered, one of which is always an easy word the bot can sketch); everyone else types guesses.
// Pure rules module (see games/README.md).
//
// Hidden information: the word and the offered choices are only in the drawer's view (and in the
// view of players who already guessed, and after the reveal). Correct guesses are never stored as
// text, the feed only says "X guessed it". A close guess is stored with kind 'close' and is only
// in the guesser's own view.
//
// Strokes: integers in thousandths (0..1000) of the canvas, y down, to keep payloads small.
// Moves: pick, reroll, stroke, undo, clear, guess.
import WORDS_EN from './words-en.json' with { type: 'json' };
import WORDS_HI from './words-hi.json' with { type: 'json' };
import SKETCHES from './bot-sketches.json' with { type: 'json' };

// The platform runs guess text through the same moderation as chat (dot path into the move).
export const moderateFields = ['text'];

export const PICK_MS = 15000;
export const REVEAL_MS = 4500;
export const MAX_STROKE_MSGS = 400;
export const MAX_POINTS_TURN = 8000;
export const MAX_STROKE_POINTS = 4000;
export const MAX_GUESS_LEN = 40;
export const MAX_GUESSES = 40;
export const COLORS = 8;
export const WIDTHS = 4;
const FEED_KEEP = 40;
const HINT_AT = [0.4, 0.7];

const OPTIONS = {
  rounds: { values: [2, 3], default: 2 },
  drawSeconds: { values: [60, 80], default: 60 },
  lang: { values: ['en', 'hi'], default: 'en' },
};

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const pickOpt = (options, key) => {
  const o = OPTIONS[key];
  const v = isObj(options) ? options[key] : undefined;
  return o.values.includes(v) ? v : o.default;
};
const pickIndex = (rng, n) => Math.min(n - 1, Math.max(0, Math.floor(rng() * n)));

// Splits a word into guessable units: letters for English, aksharas for Hindi.
const AKSHARA = /[\u0915-\u0939\u0958-\u095F]\u093C?(?:\u094D[\u0915-\u0939\u0958-\u095F]\u093C?)*[\u093E-\u094C\u0962\u0963\u0901-\u0903\u0945-\u094C\u0949\u0955-\u0957]*|[\u0904-\u0914\u0960\u0961][\u0901-\u0903]?|[^\u0900-\u097F]/gu;
export function unitsOf(word) {
  return String(word).normalize('NFC').match(AKSHARA) || [];
}

export const normGuess = text => String(text).normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
const squash = s => s.replace(/ /g, '');

function editDistance(a, b) {
  if (a.length > b.length) { const t = a; a = b; b = t; }
  let prev = Array.from({ length: a.length + 1 }, (_, i) => i);
  for (let j = 1; j <= b.length; j++) {
    const cur = [j];
    for (let i = 1; i <= a.length; i++) cur[i] = Math.min(prev[i] + 1, cur[i - 1] + 1, prev[i - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[a.length];
}

const listFor = lang => (lang === 'hi' ? WORDS_HI : WORDS_EN);
const easyFor = lang => SKETCHES.sketches.map(s => s[lang === 'hi' ? 'hi' : 'en']);

function offerWords(state, rng) {
  const list = listFor(state.lang);
  const easy = easyFor(state.lang);
  const free = list.filter(w => !state.used.includes(w) && !easy.includes(w));
  const pool = free.length >= 2 ? free : list.filter(w => !easy.includes(w));
  const out = [];
  while (out.length < 2) {
    const w = pool[pickIndex(rng, pool.length)];
    if (!out.includes(w)) out.push(w);
  }
  const easyFree = easy.filter(w => !state.used.includes(w));
  const ep = easyFree.length ? easyFree : easy;
  out.push(ep[pickIndex(rng, ep.length)]);
  for (let i = out.length - 1; i > 0; i--) { const j = pickIndex(rng, i + 1); const t = out[i]; out[i] = out[j]; out[j] = t; }
  return out;
}

const active = state => state.players.filter(id => !state.left.includes(id));

// Order of drawers: every player once per round, in seat order.
function drawerAt(state, turn) { return state.players[turn % state.players.length]; }

function startTurn(state, rng, now) {
  let { round, turn } = state;
  let guard = 0;
  while (state.left.includes(drawerAt(state, turn)) && guard++ < 20) {
    turn++;
    if (turn >= state.players.length) { turn = 0; round++; }
  }
  if (round > state.rounds) return finish(state);
  const next = {
    ...state, round, turn, phase: 'pick', drawer: drawerAt(state, turn), word: null, units: [], revealed: [],
    hintStage: 0, strokes: [], msgs: 0, points: 0, guessed: [], guessCount: {}, turnPoints: {},
    rerolled: false, startedAt: null, endsAt: null, hintTimes: [], deadlineAt: now + PICK_MS, idle: false,
  };
  next.choices = offerWords(next, rng);
  return next;
}

function finish(state) {
  return { ...state, phase: 'over', drawer: null, word: null, choices: [], deadlineAt: null };
}

function startDraw(state, index, now) {
  const word = state.choices[index];
  const units = unitsOf(word);
  const drawMs = state.drawMs;
  return {
    ...state, phase: 'draw', word, units, revealed: units.map(u => u === ' '), choices: [],
    used: [...state.used, word], startedAt: now, endsAt: now + drawMs,
    hintTimes: HINT_AT.map(f => now + Math.round(drawMs * f)), hintStage: 0,
    deadlineAt: now + Math.round(drawMs * HINT_AT[0]),
  };
}

function nextDeadline(state) {
  if (state.phase !== 'draw') return state.deadlineAt;
  const h = state.hintTimes[state.hintStage];
  return h !== undefined && h < state.endsAt ? h : state.endsAt;
}

function toReveal(state, now) {
  return { ...state, phase: 'reveal', deadlineAt: now + REVEAL_MS };
}

function pushFeed(state, entry) {
  const feed = [...state.feed, entry];
  return feed.length > FEED_KEEP ? feed.slice(feed.length - FEED_KEEP) : feed;
}

function winnersOf(state) {
  const pool = active(state);
  const ids = pool.length ? pool : [];
  if (!ids.length) return { winners: [], draw: false };
  const top = Math.max(...ids.map(id => state.scores[id]));
  const winners = ids.filter(id => state.scores[id] === top);
  return { winners, draw: winners.length > 1 && winners.length === ids.length };
}

function quantise(v) { return Math.max(0, Math.min(1000, Math.round(v * 1000))); }

const rules = {
  id: 'drawguess',
  minPlayers: 3,
  maxPlayers: 8,
  options: OPTIONS,
  moderateFields,

  setup({ players, options, rng, now }) {
    const ids = Array.isArray(players) ? players.map(String) : [];
    if (ids.length < 3 || ids.length > 8 || new Set(ids).size !== ids.length) throw new Error('drawguess needs 3 to 8 distinct players');
    const scores = {};
    for (const id of ids) scores[id] = 0;
    const base = {
      players: ids, left: [], rounds: pickOpt(options, 'rounds'), drawMs: pickOpt(options, 'drawSeconds') * 1000,
      lang: pickOpt(options, 'lang'), round: 1, turn: 0, phase: 'pick', drawer: ids[0], word: null, units: [],
      revealed: [], choices: [], used: [], strokes: [], msgs: 0, points: 0, guessed: [], guessCount: {}, turnPoints: {},
      feed: [], scores, hintStage: 0, hintTimes: [], rerolled: false, startedAt: null, endsAt: null, deadlineAt: null,
    };
    return startTurn(base, rng, now);
  },

  view(state, playerId) {
    const me = state.players.includes(playerId) ? playerId : null;
    const open = state.phase === 'reveal' || state.phase === 'over';
    const knows = me && state.phase === 'draw' && (me === state.drawer || state.guessed.includes(me));
    const seeWord = (open && state.word) || knows;
    const mask = state.phase === 'draw' || open
      ? state.units.map((u, i) => (seeWord || state.revealed[i] ? u : null))
      : [];
    const feed = state.feed.filter(e => e.kind !== 'close' || e.id === me)
      .map(e => ({ ...e }));
    return {
      players: [...state.players], left: [...state.left], rounds: state.rounds, round: state.round,
      turn: state.turn, turns: state.players.length, drawMs: state.drawMs, lang: state.lang,
      phase: state.phase, drawer: state.phase === 'over' ? null : state.drawer,
      mask, wordLen: state.units.length,
      word: seeWord ? state.word : null,
      choices: me && me === state.drawer && state.phase === 'pick' ? [...state.choices] : null,
      canReroll: !!(me && me === state.drawer && state.phase === 'pick' && !state.rerolled),
      strokes: state.strokes.map(s => ({ c: s.c, w: s.w, pts: s.pts.map(p => [p[0], p[1]]) })),
      msgsLeft: Math.max(0, MAX_STROKE_MSGS - state.msgs),
      pointsLeft: Math.max(0, MAX_POINTS_TURN - state.points),
      guessed: [...state.guessed],
      iGuessed: !!(me && state.guessed.includes(me)),
      feed,
      scores: { ...state.scores },
      turnPoints: open ? { ...state.turnPoints } : {},
      deadline: nextDeadline(state),
      endsAt: state.endsAt,
      idle: !!state.idle,
      ...(state.phase === 'over' ? winnersOf(state) : { winners: [], draw: false }),
    };
  },

  // Fair play (platform hook, games/README.md): while a word is being drawn nobody may type it in
  // room chat. The drawer and those who already guessed know it; anyone else typing it would hand
  // the answer to the rest without guessing, so it is masked for every player.
  chatSecrets(state, playerId) {
    if (state.phase !== 'draw' || !state.word || !state.players.includes(playerId)) return [];
    return [state.word];
  },

  actors(state) {
    if (state.phase === 'pick') return state.left.includes(state.drawer) ? [] : [state.drawer];
    if (state.phase === 'draw') {
      const ids = state.players.filter(id => !state.left.includes(id) && !state.guessed.includes(id));
      return ids;
    }
    return [];
  },

  validate(state, playerId, move) {
    if (state.phase === 'over') return 'game-over';
    if (!state.players.includes(playerId)) return 'not-a-player';
    if (state.left.includes(playerId)) return 'player-left';
    if (!isObj(move) || typeof move.type !== 'string') return 'bad-move';
    const drawer = playerId === state.drawer;
    switch (move.type) {
      case 'pick':
        if (state.phase !== 'pick') return 'wrong-phase';
        if (!drawer) return 'not-your-turn';
        if (!Number.isInteger(move.index) || move.index < 0 || move.index >= state.choices.length) return 'bad-choice';
        return null;
      case 'reroll':
        if (state.phase !== 'pick') return 'wrong-phase';
        if (!drawer) return 'not-your-turn';
        return state.rerolled ? 'already-rerolled' : null;
      case 'clear':
      case 'undo':
        if (state.phase !== 'draw') return 'wrong-phase';
        if (!drawer) return 'not-your-turn';
        if (state.msgs >= MAX_STROKE_MSGS) return 'stroke-limit';
        return null;
      case 'stroke': {
        if (state.phase !== 'draw') return 'wrong-phase';
        if (!drawer) return 'not-your-turn';
        if (state.msgs >= MAX_STROKE_MSGS || state.points >= MAX_POINTS_TURN) return 'stroke-limit';
        if (!Array.isArray(move.pts) || move.pts.length < 1 || move.pts.length > 64) return 'bad-stroke';
        for (const p of move.pts) {
          if (!Array.isArray(p) || p.length !== 2) return 'bad-stroke';
          for (const v of p) if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1) return 'bad-stroke';
        }
        if (!Number.isInteger(move.color) || move.color < 0 || move.color >= COLORS) return 'bad-stroke';
        if (!Number.isInteger(move.width) || move.width < 0 || move.width >= WIDTHS) return 'bad-stroke';
        if (move.cont !== undefined && typeof move.cont !== 'boolean') return 'bad-stroke';
        if (move.cont && !state.strokes.length) return 'bad-stroke';
        if (move.cont && state.strokes[state.strokes.length - 1].pts.length + move.pts.length > MAX_STROKE_POINTS) return 'bad-stroke';
        return null;
      }
      case 'guess': {
        if (state.phase !== 'draw') return 'wrong-phase';
        if (drawer) return 'drawer-cannot-guess';
        if (state.guessed.includes(playerId)) return 'already-guessed';
        if (typeof move.text !== 'string') return 'bad-guess';
        const t = normGuess(move.text);
        if (!t || t.length > MAX_GUESS_LEN || move.text.length > 200) return 'bad-guess';
        if ((state.guessCount[playerId] || 0) >= MAX_GUESSES) return 'too-many-guesses';
        return null;
      }
      default:
        return 'bad-move';
    }
  },

  apply(state, playerId, move, { rng, now }) {
    switch (move.type) {
      case 'pick':
        return startDraw(state, move.index, now);
      case 'reroll':
        return { ...state, rerolled: true, choices: offerWords({ ...state, used: [...state.used, ...state.choices] }, rng), deadlineAt: now + PICK_MS };
      case 'clear':
        return { ...state, strokes: [], msgs: state.msgs + 1 };
      case 'undo':
        return { ...state, strokes: state.strokes.slice(0, -1), msgs: state.msgs + 1 };
      case 'stroke': {
        const pts = move.pts.map(p => [quantise(p[0]), quantise(p[1])]);
        let strokes;
        if (move.cont) {
          const last = state.strokes[state.strokes.length - 1];
          strokes = [...state.strokes.slice(0, -1), { ...last, pts: [...last.pts, ...pts] }];
        } else {
          strokes = [...state.strokes, { c: move.color, w: move.width, pts }];
        }
        return { ...state, strokes, msgs: state.msgs + 1, points: state.points + pts.length };
      }
      case 'guess': {
        const t = normGuess(move.text);
        const gc = { ...state.guessCount, [playerId]: (state.guessCount[playerId] || 0) + 1 };
        const target = normGuess(state.word);
        if (squash(t) === squash(target)) {
          const rank = state.guessed.length;
          const left = Math.max(0, state.endsAt - now) / state.drawMs;
          const pts = 100 + Math.round(300 * left) + Math.max(0, 100 - 25 * rank);
          const dPts = 50;
          const scores = { ...state.scores, [playerId]: state.scores[playerId] + pts, [state.drawer]: state.scores[state.drawer] + dPts };
          const turnPoints = { ...state.turnPoints, [playerId]: pts, [state.drawer]: (state.turnPoints[state.drawer] || 0) + dPts };
          let next = { ...state, guessed: [...state.guessed, playerId], guessCount: gc, scores, turnPoints, feed: pushFeed(state, { id: playerId, kind: 'guessed' }) };
          const pending = active(next).filter(id => id !== next.drawer && !next.guessed.includes(id));
          if (!pending.length) next = toReveal(next, now);
          return next;
        }
        // Close (one letter off), or a longer message that contains the word ("is it apple"):
        // either way it stays in the guesser's own feed, so the word never reaches the others.
        const close = squash(t).length >= 3 && (editDistance(unitsOf(squash(t)), unitsOf(squash(target))) <= 1
          || squash(t).includes(squash(target)));
        const entry = close ? { id: playerId, kind: 'close', text: t } : { id: playerId, kind: 'text', text: t };
        return { ...state, guessCount: gc, feed: pushFeed(state, entry) };
      }
      default:
        return state;
    }
  },

  deadline(state) {
    return state.phase === 'over' ? null : nextDeadline(state);
  },

  onDeadline(state, { rng, now }) {
    const d = nextDeadline(state);
    if (d === null || now < d) return state;
    if (state.phase === 'pick') return startDraw(state, 0, now);
    if (state.phase === 'draw') {
      if (now >= state.endsAt) return toReveal(state, now);
      // The drawer has not drawn anything by the first hint: they are away, end the turn early
      // so the table is not left staring at a blank page.
      if (state.hintStage === 0 && state.msgs === 0) {
        return toReveal({ ...state, idle: true, feed: pushFeed(state, { id: state.drawer, kind: 'idle' }) }, now);
      }
      // one more letter
      const hidden = state.units.map((u, i) => (state.revealed[i] ? -1 : i)).filter(i => i >= 0);
      const stage = state.hintStage + 1;
      let next = { ...state, hintStage: stage, deadlineAt: null };
      const letters = state.units.filter(u => u !== ' ').length;
      if (letters >= 4 && hidden.length > Math.ceil(letters / 2)) {
        const i = hidden[pickIndex(rng, hidden.length)];
        const revealed = state.revealed.slice();
        revealed[i] = true;
        next = { ...next, revealed };
      }
      return next;
    }
    if (state.phase === 'reveal') {
      let { round, turn } = state;
      turn++;
      if (turn >= state.players.length) { turn = 0; round++; }
      if (round > state.rounds) return finish(state);
      return startTurn({ ...state, round, turn }, rng, now);
    }
    return state;
  },

  result(state) {
    if (state.phase !== 'over') return null;
    const w = winnersOf(state);
    return { winners: w.winners, draw: w.draw, scores: { ...state.scores } };
  },

  removePlayer(state, playerId, { rng, now }) {
    if (!state.players.includes(playerId) || state.left.includes(playerId) || state.phase === 'over') return state;
    let next = { ...state, left: [...state.left, playerId] };
    const alive = active(next);
    if (alive.length < 2) return finish(next);
    if (next.phase === 'pick' && playerId === next.drawer) return startTurn(advance(next), rng, now);
    if (next.phase === 'draw') {
      if (playerId === next.drawer) return toReveal(next, now);
      const pending = alive.filter(id => id !== next.drawer && !next.guessed.includes(id));
      if (!pending.length) return toReveal(next, now);
    }
    return next;
  },
};

function advance(state) {
  let turn = state.turn + 1;
  let round = state.round;
  if (turn >= state.players.length) { turn = 0; round++; }
  return { ...state, turn, round };
}

export default rules;
