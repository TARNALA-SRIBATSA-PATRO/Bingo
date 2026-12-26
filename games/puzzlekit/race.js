// Shared wrapper for the race puzzles (blockpuzzle, nonogram, kakuro, hanoi, slide15, lightsout).
// Turns a one-player puzzle (spec) into a 1-4 player rules module (games/README.md contract).
//
// Alone: no clock, undo and hint are allowed. In a race everybody gets the same seeded puzzle and
// works on a copy of their own; the others see only a progress number. Solve games: the first to
// solve wins, at the time limit the best progress wins. Score games: the highest score wins.
//
// spec = {
//   id, scoring: false, options: { game options }, times: [3, 5, 10], time: 5,
//   deal(rng, opts) -> { puzzle (public), board (per player, public to its owner), secret }
//   check(board, move, opts, puzzle) -> null | 'error-code'      move.type is not undo/hint/resign
//   play(board, move, opts, puzzle, secret) -> new board         never mutates
//   solved(board, opts, puzzle) -> bool                          solve games
//   stuck(board, opts, puzzle) -> bool                           optional: no move left. In a race the
//                              player is out; alone the game waits for undo or resign
//   progress(board, opts, puzzle) -> number                      percent (or score); public facts only
//   hint(board, opts, puzzle, secret) -> move | null
// }

export const HISTORY_LIMIT = 200;

export function seededRng(seed) {
  let a = (Number(seed) >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
export const inRange = (v, lo, hi) => isInt(v) && v >= lo && v <= hi;
export const hasKeys = (move, keys) => Object.keys(move).sort().join(',') === keys;

export function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const SOLO_ONLY = ['undo', 'hint'];

export function makeRace(spec) {
  const options = { ...spec.options, time: { values: spec.times, default: spec.time } };

  const readOptions = (raw) => {
    const out = {};
    for (const [k, o] of Object.entries(options)) out[k] = o.values.includes(raw?.[k]) ? raw[k] : o.default;
    return out;
  };

  const progressOf = (s, board) => spec.progress(board, s.options, s.puzzle);
  const allOver = (s) => s.players.every((id) => s.boards[id].status !== 'playing');
  const finish = (s) => ({ ...s, phase: 'over' });
  const withBoard = (s, id, pb) => ({ ...s, boards: { ...s.boards, [id]: pb } });

  const rules = {
    id: spec.id,
    minPlayers: 1,
    maxPlayers: 4,
    options,

    setup({ players, options: raw = {}, rng, now }) {
      const opts = readOptions(raw);
      const seed = Math.floor(rng() * 4294967296) >>> 0;
      const { puzzle, board, secret } = spec.deal(seededRng(seed), opts);
      const ids = [...players];
      const boards = {};
      for (const id of ids) boards[id] = { board, status: 'playing', moves: 0, hints: 0, hint: null, at: null, history: [] };
      return {
        players: ids,
        options: opts,
        puzzle,
        secret,
        boards,
        phase: 'play',
        startedAt: now,
        endsAt: ids.length > 1 ? now + opts.time * 60000 : null,
        finishedBy: null,
        forfeitWinner: null,
      };
    },

    view(state, playerId) {
      const s = state;
      const solo = s.players.length === 1;
      const pb = playerId && s.players.includes(playerId) ? s.boards[playerId] : null;
      const progress = {};
      const status = {};
      for (const id of s.players) {
        progress[id] = progressOf(s, s.boards[id].board);
        status[id] = s.boards[id].status;
      }
      return {
        game: spec.id,
        phase: s.phase,
        solo,
        scoring: !!spec.scoring,
        options: { ...s.options },
        puzzle: s.puzzle,
        players: [...s.players],
        status,
        progress,
        mine: pb
          ? {
            board: pb.board,
            moves: pb.moves,
            hints: pb.hints,
            hint: pb.hint,
            at: pb.at,
            stuck: !!pb.stuck,
            canUndo: solo && s.phase === 'play' && pb.status === 'playing' && pb.history.length > 0,
          }
          : null,
        startedAt: s.startedAt,
        deadline: s.phase === 'over' ? null : s.endsAt,
        result: rules.result(s),
      };
    },

    actors(state) {
      if (state.phase !== 'play') return [];
      return state.players.filter((id) => state.boards[id].status === 'playing');
    },

    validate(state, playerId, move) {
      if (state.phase === 'over') return 'game-over';
      if (typeof playerId !== 'string' || !state.players.includes(playerId)) return 'not-in-game';
      const pb = state.boards[playerId];
      if (pb.status !== 'playing') return 'finished';
      if (!move || typeof move !== 'object' || Array.isArray(move) || typeof move.type !== 'string') return 'bad-move';
      if (SOLO_ONLY.includes(move.type) || move.type === 'resign') {
        if (!hasKeys(move, 'type')) return 'bad-move';
        if (move.type === 'resign') return null;
        if (state.players.length > 1) return 'solo-only';
        if (move.type === 'undo') return pb.history.length ? null : 'nothing-to-undo';
        return null;
      }
      return spec.check(pb.board, move, state.options, state.puzzle);
    },

    apply(state, playerId, move, { now = 0 } = {}) {
      if (rules.validate(state, playerId, move)) return state;
      if (state.endsAt !== null && now >= state.endsAt) return finish(state);
      const pb = state.boards[playerId];
      const solo = state.players.length === 1;
      if (move.type === 'resign') {
        const next = withBoard(state, playerId, { ...pb, status: 'out', hint: null, history: [], stuck: false });
        return allOver(next) ? finish(next) : next;
      }
      if (move.type === 'undo') {
        const board = pb.history[pb.history.length - 1];
        return withBoard(state, playerId, { ...pb, board, history: pb.history.slice(0, -1), moves: pb.moves + 1, hint: null, stuck: false, at: null });
      }
      if (move.type === 'hint') {
        const hint = spec.hint(pb.board, state.options, state.puzzle, state.secret);
        return withBoard(state, playerId, { ...pb, hint, hints: pb.hints + 1 });
      }
      const board = spec.play(pb.board, move, state.options, state.puzzle, state.secret);
      const history = solo ? [...pb.history.slice(-(HISTORY_LIMIT - 1)), pb.board] : [];
      const solved = !spec.scoring && spec.solved(board, state.options, state.puzzle);
      const stuck = !solved && spec.stuck ? spec.stuck(board, state.options, state.puzzle) : false;
      const status = solved ? 'done' : stuck && !solo ? 'out' : 'playing';
      const next = withBoard(state, playerId, {
        ...pb, board, history, status, moves: pb.moves + 1, hint: null, at: solved || stuck ? now - state.startedAt : null,
        // Alone and out of room: stay in the game so an undo can still save it.
        ...(stuck && solo ? { stuck: true } : {}),
      });
      if (solved) return finish({ ...next, finishedBy: playerId });
      return allOver(next) ? finish(next) : next;
    },

    deadline(state) {
      return state.phase === 'over' ? null : state.endsAt;
    },

    onDeadline(state, { now }) {
      if (state.phase === 'over' || state.endsAt === null || now < state.endsAt) return state;
      return finish(state);
    },

    result(state) {
      if (state.phase !== 'over') return null;
      const scores = {};
      for (const id of state.players) scores[id] = progressOf(state, state.boards[id].board);
      if (state.forfeitWinner) return { winners: [state.forfeitWinner], draw: false, scores };
      if (state.finishedBy) return { winners: [state.finishedBy], draw: false, scores };
      // Alone there is nobody to beat: a solve is shown by finishedBy, a score run just ends.
      if (state.players.length === 1) return { winners: [], draw: false, scores };
      const live = state.players.filter((id) => state.boards[id].status !== 'left');
      const best = Math.max(0, ...live.map((id) => scores[id]));
      const winners = best > 0 ? live.filter((id) => scores[id] === best) : [];
      return { winners, draw: winners.length !== 1, scores };
    },

    removePlayer(state, playerId) {
      if (state.phase === 'over' || !state.players.includes(playerId)) return state;
      const pb = state.boards[playerId];
      if (pb.status === 'left') return state;
      const next = withBoard(state, playerId, { ...pb, status: 'left', history: [], hint: null });
      const stay = next.players.filter((id) => next.boards[id].status !== 'left');
      if (!stay.length) return finish(next);
      if (next.players.length > 1 && stay.length === 1) return finish({ ...next, forfeitWinner: stay[0] });
      return allOver(next) ? finish(next) : next;
    },
  };
  return rules;
}
