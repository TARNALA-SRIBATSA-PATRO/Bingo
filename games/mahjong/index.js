// Mahjong solitaire: take away matching pairs of free tiles until the layout is empty. A tile is free
// when nothing lies on it and one of its long sides is open. Every deal and shuffle can be cleared.
// Board: { tiles: face per spot (-1 once removed), shuffles left, lines: pairs removed }.
// Moves: { type: 'pair', a, b } and { type: 'shuffle' }.
import { makeRace, inRange, hasKeys, seededRng } from '../puzzlekit/race.js';
import POLICY from './policy.json' with { type: 'json' };
import { LAYOUT_IDS, TILES, PAIRS, geometry, isFree, matches, openPairs, deal, reshuffle, canClear, bestPair, visibleTiles } from './field.js';

export const SHUFFLES = 3;

const canShuffle = (board, layout) => board.shuffles > 0 && board.lines < PAIRS && canClear(layout, board.tiles);

export const spec = {
  id: 'mahjong',
  options: { layout: { values: LAYOUT_IDS, default: 'temple' } },
  times: [5, 10, 15],
  time: 10,
  deal(rng, opts) {
    const { tiles } = deal(opts.layout, rng);
    const seed = Math.floor(rng() * 4294967296) >>> 0;
    return { puzzle: { layout: opts.layout }, board: { tiles, shuffles: SHUFFLES, lines: 0 }, secret: { seed } };
  },
  check(board, move, opts) {
    if (move.type === 'shuffle') {
      if (!hasKeys(move, 'type')) return 'bad-move';
      return canShuffle(board, opts.layout) ? null : 'no-shuffle';
    }
    if (move.type !== 'pair' || !hasKeys(move, 'a,b,type') || !inRange(move.a, 0, TILES - 1) || !inRange(move.b, 0, TILES - 1) || move.a === move.b) return 'bad-move';
    const g = geometry(opts.layout);
    const has = (i) => board.tiles[i] >= 0;
    if (!has(move.a) || !has(move.b)) return 'bad-move';
    if (!isFree(g, has, move.a) || !isFree(g, has, move.b)) return 'blocked';
    return matches(board.tiles[move.a], board.tiles[move.b]) ? null : 'no-match';
  },
  play(board, move, opts, puzzle, secret) {
    if (move.type === 'shuffle') {
      // The same position always shuffles the same way, so racers are treated alike.
      let h = (secret.seed ^ board.shuffles) >>> 0;
      board.tiles.forEach((f, i) => { if (f >= 0) h = Math.imul(h ^ (i + 1), 16777619) >>> 0; });
      const tiles = reshuffle(opts.layout, board.tiles, seededRng(h)) || board.tiles;
      return { ...board, tiles, shuffles: board.shuffles - 1 };
    }
    const tiles = [...board.tiles];
    tiles[move.a] = -1;
    tiles[move.b] = -1;
    return { ...board, tiles, lines: board.lines + 1 };
  },
  solved: (board) => board.lines === PAIRS,
  progress: (board) => Math.floor((100 * board.lines) / PAIRS),
  hint(board, opts) {
    const pair = bestPair(opts.layout, board.tiles, POLICY.weights);
    if (pair) return { type: 'pair', a: pair[0], b: pair[1] };
    return canShuffle(board, opts.layout) ? { type: 'shuffle' } : null;
  },
};

const base = makeRace(spec);

// In a race a player with no open pair and no shuffle left is out (alone, undo can still help).
export default {
  ...base,
  // Faces under other tiles never leave the server.
  view(state, playerId) {
    const v = base.view(state, playerId);
    if (!v.mine) return v;
    const tiles = visibleTiles(geometry(v.options.layout), v.mine.board.tiles);
    return { ...v, mine: { ...v.mine, board: { ...v.mine.board, tiles } } };
  },
  apply(state, playerId, move, ctx) {
    const next = base.apply(state, playerId, move, ctx);
    if (next === state || next.phase !== 'play' || next.players.length === 1) return next;
    const pb = next.boards[playerId];
    const { layout } = next.options;
    if (pb.status !== 'playing' || openPairs(geometry(layout), pb.board.tiles).length || canShuffle(pb.board, layout)) return next;
    const boards = { ...next.boards, [playerId]: { ...pb, status: 'out', hint: null } };
    const over = next.players.every((id) => boards[id].status !== 'playing');
    return { ...next, boards, phase: over ? 'over' : 'play' };
  },
};
