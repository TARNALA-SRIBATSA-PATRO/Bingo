// Jigsaw: 1 to 4 players build the same picture, each on their own board; first to finish wins.
//
// Moves: { type: 'drop', p, x, y, r }: piece p let go with its centre at (x, y) in picture units,
// turned r quarter turns. It is accepted only when it is upright and close enough to its home;
// accepted pieces are locked. Loose pieces are the client's own business.
// { type: 'group', ps, x, y, r }: pieces joined off the board (see glue in pieces.js) placed
// together, ps[0] let go at (x, y). They must form one connected patch, none placed yet; they all
// lock in one move, so a big group is not slowed by the move rate limit.
//
// The picture is not a secret: it is rebuilt from `seed` on every device. Views carry the viewer's
// own placed pieces and, for everyone else, only a whole-number percent. At the time limit the
// most pieces wins.
import { THEMES, W, H } from '../scenes/scene.js';
import { GRIDS, snaps, connected } from './pieces.js';

const OPTIONS = {
  pieces: { values: [12, 24, 48, 96], default: 24 },
  picture: { values: ['any', ...THEMES], default: 'any' },
  rotate: { values: ['off', 'on'], default: 'off' },
};
export const MINUTES = { 12: 10, 24: 20, 48: 30, 96: 45 };

const clone = (s) => JSON.parse(JSON.stringify(s));
const finished = (s, id) => s.placed[id].length === s.options.pieces;

const rules = {
  id: 'jigsaw',
  minPlayers: 1,
  maxPlayers: 4,
  options: OPTIONS,

  setup({ players, options = {}, rng, now }) {
    const o = {};
    for (const [k, spec] of Object.entries(OPTIONS)) o[k] = spec.values.includes(options?.[k]) ? options[k] : spec.default;
    const seed = Math.floor(rng() * 4294967296) >>> 0;
    const theme = o.picture === 'any' ? THEMES[Math.floor(rng() * THEMES.length)] : o.picture;
    return {
      players: [...players],
      active: [...players],
      options: o,
      seed,
      theme,
      placed: Object.fromEntries(players.map((p) => [p, []])),
      phase: 'play',
      startedAt: now,
      endsAt: now + MINUTES[o.pieces] * 60000,
      endedAt: null,
      finishedBy: null,
      forfeitWinner: null,
    };
  },

  view(state, playerId) {
    const s = state;
    const [cols, rows] = GRIDS[s.options.pieces];
    const progress = {};
    for (const id of s.players) progress[id] = Math.floor((100 * s.placed[id].length) / s.options.pieces);
    return {
      game: 'jigsaw',
      phase: s.phase,
      pieces: s.options.pieces,
      cols,
      rows,
      rotate: s.options.rotate === 'on',
      seed: s.seed,
      theme: s.theme,
      players: [...s.players],
      active: [...s.active],
      progress,
      mine: playerId && s.players.includes(playerId) ? { placed: [...s.placed[playerId]] } : null,
      startedAt: s.startedAt,
      endedAt: s.endedAt,
      deadline: s.phase === 'over' ? null : s.endsAt,
      result: s.phase === 'over' ? rules.result(s) : null,
    };
  },

  actors(state) {
    return state.phase === 'play' ? [...state.active] : [];
  },

  validate(state, playerId, move) {
    if (state.phase === 'over') return 'game-over';
    if (!state.active.includes(playerId)) return 'not-in-game';
    if (!move || typeof move !== 'object' || Array.isArray(move)) return 'bad-move';
    const keys = Object.keys(move).sort().join(',');
    const group = move.type === 'group';
    if (group ? keys !== 'ps,r,type,x,y' : keys !== 'p,r,type,x,y' || move.type !== 'drop') return 'bad-move';
    const n = state.options.pieces;
    if (group && (!Array.isArray(move.ps) || move.ps.length < 2 || move.ps.length > n)) return 'bad-move';
    const ps = group ? move.ps : [move.p];
    const { x, y, r } = move;
    if (ps.some((p) => !Number.isInteger(p) || p < 0 || p >= n)) return 'bad-piece';
    if (new Set(ps).size !== ps.length) return 'bad-move';
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x > W || y > H) return 'bad-spot';
    if (!Number.isInteger(r) || r < 0 || r > 3) return 'bad-move';
    if (ps.some((p) => state.placed[playerId].includes(p))) return 'already-placed';
    if (r !== 0) return 'turned';
    const [cols, rows] = GRIDS[n];
    if (group && !connected(ps, cols, rows)) return 'not-joined';
    return snaps(ps[0], x, y, cols, rows) ? null : 'not-there';
  },

  apply(state, playerId, move, { now }) {
    const s = clone(state);
    s.placed[playerId].push(...(move.type === 'group' ? move.ps : [move.p]));
    if (finished(s, playerId)) {
      s.phase = 'over';
      s.endedAt = now;
      s.finishedBy = playerId;
    }
    return s;
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.endsAt;
  },

  onDeadline(state, { now }) {
    if (state.phase === 'over' || now < state.endsAt) return state;
    const s = clone(state);
    s.phase = 'over';
    s.endedAt = s.endsAt;
    return s;
  },

  result(state) {
    if (state.phase !== 'over') return null;
    const scores = Object.fromEntries(state.players.map((id) => [id, state.placed[id].length]));
    if (state.forfeitWinner) return { winners: [state.forfeitWinner], draw: false, scores };
    if (state.finishedBy) return { winners: [state.finishedBy], draw: false, scores };
    // Time is up. Alone, an unfinished puzzle is not a win.
    if (state.players.length < 2 || !state.active.length) return { winners: [], draw: true, scores };
    const best = Math.max(...state.active.map((id) => scores[id]));
    const winners = state.active.filter((id) => scores[id] === best);
    return { winners, draw: winners.length > 1, scores };
  },

  removePlayer(state, playerId, { now }) {
    if (state.phase === 'over' || !state.active.includes(playerId)) return state;
    const s = clone(state);
    s.active = s.active.filter((id) => id !== playerId);
    if (s.active.length < 2) {
      s.phase = 'over';
      s.endedAt = now;
      s.forfeitWinner = s.active[0] || null;
    }
    return s;
  },
};

export default rules;
