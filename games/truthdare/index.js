// Truth or Dare with a spinning bottle. The current spinner spins; the bottle (angle chosen here, on
// the server) points at another player, who picks truth or dare, then says it is done or uses a
// skip. Players may add their own prompts, filtered. Pure rules module (see games/README.md).
import { PROMPTS } from './prompts.js';
import { isObj, clone, opt, pickIndex, isUnsafe, normText } from '../partykit/text.js';
import { FAMILY_SAFE_OPTION, drawRated } from '../partykit/rating.js';

export const SPIN_MS = 3600;
export const TURN_MS = 60000;
export const CHOOSE_MS = 30000;
export const DO_MS = 90000;
export const MAX_CUSTOM = 5;
export const MAX_PROMPT = 100;
const KINDS = ['truth', 'dare'];
const POINTS = { truth: 1, dare: 2 };

const OPTIONS = {
  mode: { values: ['kids', 'family', 'friends'], default: 'family' },
  spins: { values: [2, 3, 5], default: 3 },
  skips: { values: [1, 2, 3], default: 2 },
  lang: { values: ['en', 'hi'], default: 'en' },
  familySafe: FAMILY_SAFE_OPTION,
};

export const moderateFields = ['text'];

const here = (s) => s.players.filter((id) => !s.left.includes(id));
const nextAfter = (s, id) => {
  const i = s.players.indexOf(id);
  for (let k = 1; k <= s.players.length; k++) {
    const p = s.players[(i + k) % s.players.length];
    if (!s.left.includes(p)) return p;
  }
  return null;
};

function winnersOf(s) {
  const ids = here(s);
  const top = Math.max(0, ...ids.map((id) => s.scores[id]));
  const winners = ids.filter((id) => s.scores[id] === top);
  return { winners, draw: winners.length > 1 && winners.length === ids.length };
}
const finish = (s) => ({ ...s, phase: 'over', deadlineAt: null, prompt: null });

function startSpin(s, spinner, now) {
  return { ...s, phase: 'spin', spinner, target: null, prompt: null, deadlineAt: now + TURN_MS };
}

function doSpin(s, rng, now) {
  const others = here(s).filter((id) => id !== s.spinner);
  const target = others[pickIndex(rng, others.length)];
  // Seats sit evenly round the table, seat 0 at the top. The bottle turns a few whole times and
  // stops with its neck within a third of a seat of the target.
  const step = 360 / s.players.length;
  const aim = s.players.indexOf(target) * step + (rng() - 0.5) * step * 0.66;
  const from = s.bottle.angle;
  const turns = 3 + pickIndex(rng, 3);
  const angle = from + turns * 360 + ((((aim - from) % 360) + 360) % 360);
  return { ...s, phase: 'choose', target, bottle: { angle: Math.round(angle * 10) / 10, from, n: s.bottle.n + 1 }, deadlineAt: now + SPIN_MS + CHOOSE_MS };
}

function drawPrompt(s, kind, rng) {
  const own = s.custom.findIndex((c) => c.kind === kind && !c.used && c.by !== s.target);
  if (own >= 0) {
    const custom = s.custom.map((c, i) => (i === own ? { ...c, used: true } : c));
    return { ...s, custom, prompt: { kind, custom: s.custom[own].text, by: s.custom[own].by } };
  }
  const bank = PROMPTS[s.mode][kind];
  const i = drawRated(bank, s.used[kind], rng, s.familySafe);
  return { ...s, used: { ...s.used, [kind]: [...s.used[kind], i].slice(-(bank.length - 1)) }, prompt: { kind, index: i } };
}

function endTurn(s, done, now) {
  const t = s.target;
  if (done) s.scores[t] += POINTS[s.prompt.kind];
  else s.skipsUsed[t] += 1;
  s.last = { id: t, done, kind: s.prompt?.kind || null };
  s.spinsDone += 1;
  if (s.spinsDone >= s.spinsTotal) return finish(s);
  return startSpin(s, s.left.includes(t) ? nextAfter(s, s.spinner) : t, now);
}

const rules = {
  id: 'truthdare',
  minPlayers: 2,
  maxPlayers: 8,
  options: OPTIONS,
  moderateFields,

  setup({ players, options, now }) {
    const ids = Array.isArray(players) ? players.map(String) : [];
    if (ids.length < 2 || ids.length > 8 || new Set(ids).size !== ids.length) throw new Error('truthdare needs 2 to 8 distinct players');
    const zero = Object.fromEntries(ids.map((id) => [id, 0]));
    return startSpin({
      players: ids, left: [], scores: { ...zero }, skipsUsed: { ...zero }, added: { ...zero }, custom: [],
      mode: opt(OPTIONS, options, 'mode'), lang: opt(OPTIONS, options, 'lang'), skips: opt(OPTIONS, options, 'skips'),
      familySafe: opt(OPTIONS, options, 'familySafe'),
      spinsTotal: opt(OPTIONS, options, 'spins') * ids.length, spinsDone: 0, used: { truth: [], dare: [] },
      bottle: { angle: 0, from: 0, n: 0 }, last: null,
    }, ids[0], now);
  },

  view(state, playerId) {
    const me = state.players.includes(playerId) ? playerId : null;
    let prompt = null;
    if (state.prompt) {
      const p = state.prompt;
      prompt = {
        kind: p.kind,
        text: p.custom !== undefined ? p.custom : PROMPTS[state.mode][p.kind][p.index][state.lang],
        by: p.by || null,
      };
    }
    return {
      players: [...state.players], left: [...state.left], scores: { ...state.scores },
      mode: state.mode, lang: state.lang, phase: state.phase, spinner: state.spinner, target: state.target,
      bottle: { ...state.bottle }, prompt,
      skipsLeft: Object.fromEntries(state.players.map((id) => [id, Math.max(0, state.skips - state.skipsUsed[id])])),
      spinsDone: state.spinsDone, spinsTotal: state.spinsTotal,
      // Own prompts are a surprise: only the number waiting is shown.
      waiting: state.custom.filter((c) => !c.used).length,
      canAdd: me ? MAX_CUSTOM - state.added[me] : 0,
      last: state.last ? { ...state.last } : null,
      deadline: state.deadlineAt,
      ...(state.phase === 'over' ? winnersOf(state) : { winners: [], draw: false }),
    };
  },

  actors(state) {
    if (state.phase === 'spin') return [state.spinner];
    if (state.phase === 'choose' || state.phase === 'do') return [state.target];
    return [];
  },

  validate(state, playerId, move) {
    if (state.phase === 'over') return 'game-over';
    if (!state.players.includes(playerId)) return 'not-a-player';
    if (state.left.includes(playerId)) return 'player-left';
    if (!isObj(move) || typeof move.type !== 'string') return 'bad-move';
    switch (move.type) {
      case 'spin':
        if (state.phase !== 'spin') return 'wrong-phase';
        return playerId === state.spinner ? null : 'not-your-turn';
      case 'choose':
        if (state.phase !== 'choose') return 'wrong-phase';
        if (playerId !== state.target) return 'not-your-turn';
        return KINDS.includes(move.kind) ? null : 'bad-move';
      case 'done':
      case 'skip':
        if (state.phase !== 'do') return 'wrong-phase';
        if (playerId !== state.target) return 'not-your-turn';
        return move.type === 'skip' && state.skipsUsed[playerId] >= state.skips ? 'no-skips' : null;
      case 'add': {
        if (!KINDS.includes(move.kind) || typeof move.text !== 'string') return 'bad-move';
        const t = move.text.trim();
        if (normText(t).length < 5 || t.length > MAX_PROMPT) return 'bad-prompt';
        if (state.added[playerId] >= MAX_CUSTOM) return 'too-many';
        return isUnsafe(t) ? 'unsafe-prompt' : null;
      }
      default:
        return 'bad-move';
    }
  },

  apply(state, playerId, move, { rng, now }) {
    const s = clone(state);
    switch (move.type) {
      case 'spin':
        return doSpin(s, rng, now);
      case 'choose':
        return { ...drawPrompt(s, move.kind, rng), phase: 'do', deadlineAt: now + DO_MS };
      case 'done':
        return endTurn(s, true, now);
      case 'skip':
        return endTurn(s, false, now);
      case 'add':
        s.added[playerId] += 1;
        s.custom.push({ kind: move.kind, text: move.text.replace(/\s+/g, ' ').trim(), by: playerId, used: false });
        return s;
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
    if (s.phase === 'spin') return doSpin(s, rng, now);
    if (s.phase === 'choose') return { ...drawPrompt(s, 'truth', rng), phase: 'do', deadlineAt: now + DO_MS };
    return endTurn(s, false, now);
  },

  result(state) {
    if (state.phase !== 'over') return null;
    return { ...winnersOf(state), scores: { ...state.scores } };
  },

  removePlayer(state, playerId, { now }) {
    if (state.phase === 'over' || !state.players.includes(playerId) || state.left.includes(playerId)) return state;
    const s = clone(state);
    s.left.push(playerId);
    if (here(s).length < 2) return finish(s);
    if (playerId === s.target || playerId === s.spinner) {
      return startSpin(s, playerId === s.spinner ? nextAfter(s, playerId) : s.spinner, now);
    }
    return s;
  },
};

export default rules;
