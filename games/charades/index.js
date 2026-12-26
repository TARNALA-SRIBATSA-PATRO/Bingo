// Dumb Charades: two teams, for a voice or video call or the same room. One player sees a secret
// prompt and acts it without speaking; teammates guess aloud or type. A typed correct guess scores at
// once. A spoken one is claimed by the actor and checked by a judge from the other team.
// Pure rules module (see games/README.md).
import { BANK } from './prompts.js';
import { isObj, clone, opt, drawFresh, squash, words, editDistance } from '../partykit/text.js';
import { dealTeams, present, teamResult } from '../partykit/teams.js';

export const READY_MS = 15000;
export const CONFIRM_MS = 12000;
export const SUM_MS = 6000;
export const MAX_SWAPS = 2;
export const MIME_STEPS = 3;
export const MAX_GUESS = 60;
const MAX_MSGS = 30;
const FEED_KEEP = 14;
const SKIP = new Set('a an the of to in on at and who with s'.split(' '));

const OPTIONS = {
  turns: { values: [2, 3, 4], default: 2 },
  turnSeconds: { values: [60, 90, 120], default: 90 },
  category: { values: ['mixed', 'films', 'actions', 'things'], default: 'mixed' },
  lang: { values: ['en', 'hi'], default: 'en' },
};

export const moderateFields = ['text'];

export function isRight(prompt, text) {
  const got = words(text);
  return [prompt.en, prompt.hi].some((title) => {
    const t = squash(title); const g = squash(text);
    if (!g) return false;
    if (g === t || (t.length > 6 && editDistance(g, t) <= Math.floor(t.length / 10) + 1)) return true;
    const key = words(title).filter((w) => !SKIP.has(w));
    return key.length >= 2 && key.every((w) => got.includes(w));
  });
}

function actorOf(s) {
  const team = present(s, s.turn);
  return team.length ? team[Math.floor(s.turnNo / 2) % team.length] : null;
}
function judgeOf(s) {
  const other = present(s, 1 - s.turn);
  return other.includes(s.players[0]) ? s.players[0] : other[0] || null;
}

function pickPrompt(s, rng) {
  const pool = BANK.map((p, i) => i).filter((i) => s.category === 'mixed' || BANK[i].cat === s.category);
  const used = s.used.map((i) => pool.indexOf(i)).filter((k) => k >= 0);
  const prompt = pool[drawFresh(pool.length, used, rng)];
  return { ...s, prompt, used: [...s.used, prompt].slice(-pool.length + 1), shown: 0, feed: [] };
}

function startReady(s, rng, now) {
  const t = { ...s, turn: s.turnNo % 2, phase: 'ready', msgs: {}, swaps: 0, claim: null, startedAt: null, deadlineAt: now + READY_MS };
  return pickPrompt({ ...t, actor: actorOf(t), judge: judgeOf(t) }, rng);
}

function toSum(s, kind, by, now) {
  const points = kind === 'got' ? ((s.claim?.at ?? now) - s.startedAt <= s.turnMs / 2 ? 2 : 1) : 0;
  s.scores[s.turn] += points;
  s.last = { kind, by, points, team: s.turn, en: BANK[s.prompt].en, hi: BANK[s.prompt].hi };
  s.phase = 'sum';
  s.claim = null;
  s.deadlineAt = now + SUM_MS;
  return s;
}

function winner(s) {
  if (!present(s, 0).length || !present(s, 1).length) return present(s, 0).length ? 0 : present(s, 1).length ? 1 : null;
  return s.scores[0] === s.scores[1] ? null : s.scores[0] > s.scores[1] ? 0 : 1;
}
const finish = (s) => ({ ...s, phase: 'over', deadlineAt: null, actor: null, winner: winner(s) });

const rules = {
  id: 'charades',
  minPlayers: 4,
  maxPlayers: 8,
  options: OPTIONS,
  moderateFields,

  setup({ players, options, rng, now }) {
    const ids = Array.isArray(players) ? players.map(String) : [];
    if (ids.length < 4 || ids.length > 8 || new Set(ids).size !== ids.length) throw new Error('charades needs 4 to 8 distinct players');
    return startReady({
      players: ids, left: [], teams: dealTeams(ids), scores: [0, 0], turnNo: 0,
      turnsTotal: opt(OPTIONS, options, 'turns') * 2, turnMs: opt(OPTIONS, options, 'turnSeconds') * 1000,
      category: opt(OPTIONS, options, 'category'), lang: opt(OPTIONS, options, 'lang'), used: [], last: null, winner: null,
    }, rng, now);
  },

  view(state, playerId) {
    const me = state.players.includes(playerId) ? playerId : null;
    const done = state.phase === 'sum' || state.phase === 'over';
    const live = state.phase === 'act' || state.phase === 'confirm';
    // The actor sees the prompt; so does the judge's team, who must know whether a guess is right.
    const knows = !!me && !done && (me === state.actor || (live && state.teams[me] !== state.turn));
    const p = BANK[state.prompt];
    const mime = [];
    if (!done) {
      if (state.shown >= 1) mime.push({ kind: 'category', value: p.cat });
      if (state.shown >= 2) mime.push({ kind: 'words', value: p[state.lang].split(/\s+/).length });
      if (state.shown >= 3) mime.push({ kind: 'mime', value: state.lang === 'hi' ? p.mimeHi : p.mimeEn });
    }
    return {
      players: [...state.players], left: [...state.left], teams: { ...state.teams }, scores: [...state.scores],
      lang: state.lang, phase: state.phase, turn: state.turn, turnNo: state.turnNo, turnsTotal: state.turnsTotal,
      actor: state.actor, judge: state.judge, turnMs: state.turnMs,
      prompt: knows ? { text: p[state.lang], cat: p.cat } : null,
      mime, swapsLeft: MAX_SWAPS - state.swaps,
      claim: state.claim ? { ...state.claim } : null,
      feed: clone(state.feed), last: state.last ? { ...state.last } : null,
      deadline: state.deadlineAt, winner: state.winner,
    };
  },

  chatSecrets(state) {
    if (state.phase === 'sum' || state.phase === 'over') return [];
    const p = BANK[state.prompt];
    return [p.en, p.hi];
  },

  actors(state) {
    if (state.phase === 'ready') return state.actor ? [state.actor] : [];
    if (state.phase === 'act') return present(state, state.turn);
    if (state.phase === 'confirm') return state.judge ? [state.judge] : [];
    return [];
  },

  validate(state, playerId, move) {
    if (state.phase === 'over') return 'game-over';
    if (!state.players.includes(playerId)) return 'not-a-player';
    if (state.left.includes(playerId)) return 'player-left';
    if (!isObj(move) || typeof move.type !== 'string') return 'bad-move';
    const actor = playerId === state.actor;
    switch (move.type) {
      case 'start':
      case 'swap':
        if (state.phase !== 'ready') return 'wrong-phase';
        if (!actor) return 'not-your-turn';
        return move.type === 'swap' && state.swaps >= MAX_SWAPS ? 'no-swaps' : null;
      case 'mime':
        if (state.phase !== 'act') return 'wrong-phase';
        if (!actor) return 'not-your-turn';
        return state.shown >= MIME_STEPS ? 'no-more-cards' : null;
      case 'got':
        if (state.phase !== 'act') return 'wrong-phase';
        return actor ? null : 'not-your-turn';
      case 'giveup':
        if (state.phase !== 'act') return 'wrong-phase';
        return actor ? null : 'not-your-turn';
      case 'confirm':
        if (state.phase !== 'confirm') return 'wrong-phase';
        if (playerId !== state.judge) return 'not-your-turn';
        return typeof move.ok === 'boolean' ? null : 'bad-move';
      case 'guess':
        if (state.phase !== 'act') return 'wrong-phase';
        if (actor || state.teams[playerId] !== state.turn) return 'not-your-turn';
        if (typeof move.text !== 'string' || !squash(move.text) || move.text.length > MAX_GUESS) return 'bad-text';
        return (state.msgs[playerId] || 0) >= MAX_MSGS ? 'too-many' : null;
      default:
        return 'bad-move';
    }
  },

  apply(state, playerId, move, { rng, now }) {
    const s = clone(state);
    switch (move.type) {
      case 'start':
        return { ...s, phase: 'act', startedAt: now, deadlineAt: now + s.turnMs };
      case 'swap':
        return pickPrompt({ ...s, swaps: s.swaps + 1 }, rng);
      case 'mime':
        s.shown += 1;
        return s;
      case 'got':
        return { ...s, phase: 'confirm', claim: { at: now, endsAt: s.deadlineAt }, deadlineAt: now + CONFIRM_MS };
      case 'giveup':
        return toSum(s, 'gaveup', playerId, now);
      case 'confirm':
        if (move.ok) return toSum(s, 'got', s.actor, now);
        // Rejected: play goes on with the time that was left.
        return { ...s, phase: 'act', claim: null, deadlineAt: now + Math.max(5000, s.claim.endsAt - s.claim.at) };
      case 'guess': {
        s.msgs[playerId] = (s.msgs[playerId] || 0) + 1;
        if (isRight(BANK[s.prompt], move.text)) return toSum(s, 'got', playerId, now);
        s.feed = [...s.feed, { id: playerId, text: move.text.trim() }].slice(-FEED_KEEP);
        return s;
      }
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
    if (s.phase === 'ready') return { ...s, phase: 'act', startedAt: now, deadlineAt: now + s.turnMs };
    if (s.phase === 'act') return toSum(s, 'time', null, now);
    // The judge said nothing: the claim stands.
    if (s.phase === 'confirm') return toSum(s, 'got', s.actor, now);
    const t = { ...s, turnNo: s.turnNo + 1 };
    return t.turnNo >= t.turnsTotal ? finish(t) : startReady(t, rng, now);
  },

  result(state) {
    return state.phase === 'over' ? teamResult(state, state.winner) : null;
  },

  removePlayer(state, playerId, { rng, now }) {
    if (state.phase === 'over' || !state.players.includes(playerId) || state.left.includes(playerId)) return state;
    const s = clone(state);
    s.left.push(playerId);
    const team = s.teams[playerId];
    if (present(s, team).length < 2) return { ...finish(s), winner: present(s, 1 - team).length ? 1 - team : null };
    if (s.phase !== 'sum' && s.actor === playerId) return startReady(s, rng, now);
    if (s.judge === playerId) s.judge = judgeOf(s);
    return s;
  },
};

export default rules;
