// Don't Say It: two teams take turns. One player describes a word without using it or any of the
// listed words; teammates guess; the other team sees the card and can buzz. Clues and guesses are
// game moves (the server refuses a listed word), and may also be spoken on a call.
// Pure rules module (see games/README.md). The card is sent only to the describer and the other team.
import { CARDS } from './cards.js';
import { isObj, clone, opt, drawFresh, squash, words, stem, editDistance, isRude } from '../partykit/text.js';
import { dealTeams, present, teamResult } from '../partykit/teams.js';

export const READY_MS = 12000;
export const SUM_MS = 5000;
export const MAX_TEXT = 80;
export const MAX_SKIPS = 3;
export const MAX_BUZZES = 2;
const FEED_KEEP = 20;
const MAX_MSGS = 40;

const OPTIONS = {
  turns: { values: [2, 3, 4], default: 2 },
  turnSeconds: { values: [60, 90], default: 60 },
  lang: { values: ['en', 'hi'], default: 'en' },
};

export const moderateFields = ['text'];

export const bannedForms = (card) => [card.en, card.hi, ...card.roman, ...card.noEn, ...card.noHi];

// True when the text uses the word or a listed word, in either language: as a word or word form,
// at the start or end of a longer word, or spelled out with spaces.
export function usesBanned(card, text) {
  const tokens = words(text).map(stem);
  const joined = squash(text);
  return bannedForms(card).some((form) => {
    const f = squash(form);
    if (!f) return false;
    const s = stem(f);
    if (tokens.some((t) => t === s || t === f)) return true;
    const size = Array.from(f).length;
    const latin = /^[a-z0-9]+$/.test(f);
    if (size >= (latin ? 4 : 3) && tokens.some((t) => t.startsWith(s))) return true;
    if (latin && size >= 5 && tokens.some((t) => t.endsWith(s))) return true;
    // spelled out: "t e a" or "चा य"
    return words(text).filter((w) => Array.from(w).length <= 2).length >= 2 && joined.includes(f);
  });
}

export function isRight(card, text) {
  const g = squash(text);
  return [card.en, card.hi, ...card.roman].some((t) => {
    const f = squash(t);
    return g === f || stem(g) === stem(f) || words(text).includes(f);
  });
}
const isClose = (card, text) => [card.en, card.hi].some((t) => editDistance(squash(text), squash(t)) === 1);

function describerOf(s) {
  const team = present(s, s.turn);
  return team.length ? team[Math.floor(s.turnNo / 2) % team.length] : null;
}

function nextCard(s, rng) {
  const card = drawFresh(CARDS.length, s.used, rng);
  return { ...s, card, used: [...s.used, card].slice(-CARDS.length), cardNo: s.cardNo + 1, feed: [] };
}

function startReady(s, now) {
  const turn = (s.first + s.turnNo) % 2;
  const t = { ...s, turn, phase: 'ready', card: null, feed: [], got: 0, lost: 0, skips: 0, buzzes: 0, msgs: {}, deadlineAt: now + READY_MS };
  return { ...t, describer: describerOf(t) };
}

function winner(s) {
  if (!present(s, 0).length || !present(s, 1).length) return present(s, 0).length ? 0 : present(s, 1).length ? 1 : null;
  return s.scores[0] === s.scores[1] ? null : s.scores[0] > s.scores[1] ? 0 : 1;
}
const finish = (s) => ({ ...s, phase: 'over', deadlineAt: null, card: null, describer: null, winner: winner(s) });

const push = (s, e) => ({ ...s, feed: [...s.feed, e].slice(-FEED_KEEP) });

const rules = {
  id: 'dontsayit',
  minPlayers: 4,
  maxPlayers: 8,
  options: OPTIONS,
  moderateFields,

  setup({ players, options, rng, now }) {
    const ids = Array.isArray(players) ? players.map(String) : [];
    if (ids.length < 4 || ids.length > 8 || new Set(ids).size !== ids.length) throw new Error('dontsayit needs 4 to 8 distinct players');
    return startReady({
      players: ids, left: [], teams: dealTeams(ids), scores: [0, 0], turnNo: 0, first: 0,
      turnsTotal: opt(OPTIONS, options, 'turns') * 2, turnMs: opt(OPTIONS, options, 'turnSeconds') * 1000,
      lang: opt(OPTIONS, options, 'lang'), used: [], cardNo: 0, last: null, winner: null,
    }, now);
  },

  view(state, playerId) {
    const me = state.players.includes(playerId) ? playerId : null;
    const knows = !!me && state.phase === 'turn' && (me === state.describer || state.teams[me] !== state.turn);
    let card = null;
    if (knows) {
      const c = CARDS[state.card];
      card = { word: c[state.lang], banned: [...(state.lang === 'hi' ? c.noHi : c.noEn)] };
    }
    return {
      players: [...state.players], left: [...state.left], teams: { ...state.teams }, scores: [...state.scores],
      lang: state.lang, phase: state.phase, turn: state.turn, turnNo: state.turnNo, turnsTotal: state.turnsTotal,
      describer: state.describer, card, cardNo: state.cardNo,
      feed: clone(state.feed), last: state.last ? { ...state.last } : null,
      got: state.got, lost: state.lost,
      skipsLeft: MAX_SKIPS - state.skips, buzzesLeft: MAX_BUZZES - state.buzzes,
      deadline: state.deadlineAt, turnMs: state.turnMs, winner: state.winner,
    };
  },

  chatSecrets(state, playerId) {
    if (state.phase !== 'turn' || !state.players.includes(playerId)) return [];
    const c = CARDS[state.card];
    // Those who see the card may say none of it; guessers cannot drop the answer into chat.
    if (playerId === state.describer) return bannedForms(c);
    return [c.en, c.hi, ...c.roman];
  },

  actors(state) {
    if (state.phase === 'ready') return state.describer && !state.left.includes(state.describer) ? [state.describer] : [];
    if (state.phase === 'turn') return present(state, state.turn);
    return [];
  },

  validate(state, playerId, move) {
    if (state.phase === 'over') return 'game-over';
    if (!state.players.includes(playerId)) return 'not-a-player';
    if (state.left.includes(playerId)) return 'player-left';
    if (!isObj(move) || typeof move.type !== 'string') return 'bad-move';
    const describer = playerId === state.describer;
    const mine = state.teams[playerId] === state.turn;
    if (move.type === 'start') {
      if (state.phase !== 'ready') return 'wrong-phase';
      return describer ? null : 'not-your-turn';
    }
    if (state.phase !== 'turn') return 'wrong-phase';
    if (move.type === 'clue' || move.type === 'guess') {
      const clue = move.type === 'clue';
      if (clue ? !describer : (describer || !mine)) return 'not-your-turn';
      if (typeof move.text !== 'string' || !squash(move.text) || move.text.length > MAX_TEXT) return 'bad-text';
      if ((state.msgs[playerId] || 0) >= MAX_MSGS) return 'too-many';
      // A bot says which card its line belongs to, so a late line never lands on the next card.
      if (move.card !== undefined && move.card !== state.cardNo) return 'card-changed';
      if (clue && isRude(move.text)) return 'unsafe-clue';
      if (clue && usesBanned(CARDS[state.card], move.text)) return 'banned-word';
      return null;
    }
    if (move.type === 'skip') {
      if (!describer) return 'not-your-turn';
      return state.skips >= MAX_SKIPS ? 'no-skips' : null;
    }
    if (move.type === 'buzz') {
      if (mine) return 'not-your-turn';
      if (move.card !== state.cardNo) return 'card-changed';
      return state.buzzes >= MAX_BUZZES ? 'no-buzzes' : null;
    }
    return 'bad-move';
  },

  apply(state, playerId, move, { rng, now }) {
    let s = clone(state);
    switch (move.type) {
      case 'start':
        s.phase = 'turn';
        s.deadlineAt = now + s.turnMs;
        return nextCard(s, rng);
      case 'clue':
        s.msgs[playerId] = (s.msgs[playerId] || 0) + 1;
        return push(s, { id: playerId, kind: 'clue', text: move.text.trim() });
      case 'guess': {
        s.msgs[playerId] = (s.msgs[playerId] || 0) + 1;
        const c = CARDS[s.card];
        if (isRight(c, move.text)) {
          s.scores[s.turn] += 1;
          s.got += 1;
          s.last = { kind: 'got', id: playerId, word: c[s.lang], n: s.cardNo };
          return nextCard(s, rng);
        }
        return push(s, { id: playerId, kind: isClose(c, move.text) ? 'close' : 'guess', text: move.text.trim() });
      }
      case 'skip':
        s.skips += 1;
        s.last = { kind: 'skip', id: playerId, word: CARDS[s.card][s.lang], n: s.cardNo };
        return nextCard(s, rng);
      case 'buzz':
        s.buzzes += 1;
        s.lost += 1;
        s.scores[s.turn] = Math.max(0, s.scores[s.turn] - 1);
        s.last = { kind: 'buzz', id: playerId, word: CARDS[s.card][s.lang], n: s.cardNo };
        return nextCard(s, rng);
      default:
        return s;
    }
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.deadlineAt;
  },

  onDeadline(state, { rng, now }) {
    if (state.phase === 'over' || now < state.deadlineAt) return state;
    const s = clone(state);
    if (s.phase === 'ready') return nextCard({ ...s, phase: 'turn', deadlineAt: now + s.turnMs }, rng);
    if (s.phase === 'turn') {
      return { ...s, phase: 'sum', card: null, last: { kind: 'time', id: s.describer, word: CARDS[s.card][s.lang], n: s.cardNo }, deadlineAt: now + SUM_MS };
    }
    const t = { ...s, turnNo: s.turnNo + 1 };
    return t.turnNo >= t.turnsTotal ? finish(t) : startReady(t, now);
  },

  result(state) {
    return state.phase === 'over' ? teamResult(state, state.winner) : null;
  },

  removePlayer(state, playerId, { now }) {
    if (state.phase === 'over' || !state.players.includes(playerId) || state.left.includes(playerId)) return state;
    const s = clone(state);
    s.left.push(playerId);
    const team = s.teams[playerId];
    if (present(s, team).length < 2) return { ...finish(s), winner: present(s, 1 - team).length ? 1 - team : null };
    if (s.describer === playerId) return s.phase === 'sum' ? s : startReady(s, now);
    return s;
  },
};

export default rules;
