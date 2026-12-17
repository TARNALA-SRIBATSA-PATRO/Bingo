// Game modes chosen when a room is made (and changeable by the host while cards are being filled).
//
//   room.settings = { mode, linesToWin, turnSeconds, pattern }
//     classic  5 lines to win, no turn clock for players who are here (today's game)
//     speed    5 lines to win, 10-second turns: a number is called for you when time runs out
//     blitz    first to 3 lines
//     pattern  first to mark every cell of the host's pattern (corners, x, plus, frame)
//
// Every card holds all of 1-25, so a "full card" pattern would complete for everyone on the 25th
// call and always be a draw. The outer frame (16 cells) is offered instead.

// BINGO_SPEED_TURN_SECONDS shortens the clock for tests only.
export const SPEED_TURN_SECONDS = Number(process.env.BINGO_SPEED_TURN_SECONDS) > 0 ? Number(process.env.BINGO_SPEED_TURN_SECONDS) : 10;

export const PATTERNS = {
  corners: { label: 'Four corners', goal: 'the four corners', cells: [[0, 0], [0, 4], [4, 0], [4, 4]] },
  x: { label: 'X', goal: 'both diagonals', cells: [0, 1, 2, 3, 4].flatMap(i => (i === 2 ? [[2, 2]] : [[i, i], [i, 4 - i]])) },
  plus: { label: 'Plus', goal: 'the middle row and column', cells: [0, 1, 2, 3, 4].flatMap(i => (i === 2 ? [[2, 0], [2, 1], [2, 2], [2, 3], [2, 4]] : [[i, 2]])) },
  frame: { label: 'Frame', goal: 'the outer frame', cells: [0, 1, 2, 3, 4].flatMap(r => [0, 1, 2, 3, 4].filter(c => r === 0 || r === 4 || c === 0 || c === 4).map(c => [r, c])) }
};

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five'];

export const CLASSIC = Object.freeze({ mode: 'classic', linesToWin: 5, turnSeconds: null, pattern: null });

// Anything a client sends (or an old snapshot without settings) becomes a valid settings object.
export function normalizeSettings(input) {
  const mode = input && typeof input === 'object' ? String(input.mode || '').toLowerCase() : '';
  if (mode === 'speed') return { mode: 'speed', linesToWin: 5, turnSeconds: SPEED_TURN_SECONDS, pattern: null };
  if (mode === 'blitz') return { mode: 'blitz', linesToWin: 3, turnSeconds: null, pattern: null };
  if (mode === 'pattern') {
    const pattern = Object.prototype.hasOwnProperty.call(PATTERNS, input.pattern) ? input.pattern : 'corners';
    return { mode: 'pattern', linesToWin: null, turnSeconds: null, pattern };
  }
  return { ...CLASSIC };
}

export function settingsOf(room) {
  return room && room.settings ? room.settings : CLASSIC;
}

// "five lines", "three lines", "the four corners": used in result text.
export function goalText(settings) {
  if (settings.mode === 'pattern') return PATTERNS[settings.pattern]?.goal || 'the pattern';
  return `${WORDS[settings.linesToWin] || settings.linesToWin} lines`;
}

function patternValues(board, pattern) {
  const def = PATTERNS[pattern];
  if (!def || !Array.isArray(board) || board.length !== 5) return [];
  return def.cells.map(([r, c]) => board[r] && board[r][c]);
}

// How many cells of the pattern are marked on this card.
export function patternHits(board, markedSet, pattern) {
  return patternValues(board, pattern).filter(v => markedSet.has(v)).length;
}

export function patternSize(pattern) {
  return PATTERNS[pattern]?.cells.length || 0;
}

// Has this player met the room's win condition?
export function hasWon(player, settings) {
  if (!Array.isArray(player.board) || player.board.length !== 5) return false;
  if (settings.mode === 'pattern') {
    const values = patternValues(player.board, settings.pattern);
    return values.length > 0 && values.every(v => player.markedCells.has(v));
  }
  return (player.bingoLines ? player.bingoLines.size : 0) >= (settings.linesToWin || 5);
}

// Progress toward the goal for "Closest call": lines, or pattern cells in Pattern mode.
function progressOf(player, settings) {
  if (settings.mode === 'pattern') return patternHits(player.board, player.markedCells, settings.pattern);
  return player.bingoLines ? player.bingoLines.size : 0;
}

export function freshRoundStats() {
  return { firstLine: null, callerLines: {} };
}

// Called after each number is marked: who completed a line first, and whose calls completed lines
// for other players. gains is [{ player, gained }] for players whose line count went up.
export function noteCall(room, caller, gains, callIndex) {
  if (!room.roundStats) room.roundStats = freshRoundStats();
  const stats = room.roundStats;
  const scorers = gains.filter(g => g.gained > 0);
  if (!stats.firstLine && scorers.length) {
    stats.firstLine = { ids: scorers.map(g => g.player.id), names: scorers.map(g => g.player.name), call: callIndex };
  }
  if (!caller) return;
  for (const g of scorers) {
    if (g.player.id === caller.id) continue;
    stats.callerLines[caller.id] = (stats.callerLines[caller.id] || 0) + g.gained;
  }
}

// One to three short awards for the round. Names only; no cards are revealed.
export function computeAwards(room, winners, roundPlayers) {
  const settings = settingsOf(room);
  const stats = room.roundStats || freshRoundStats();
  const awards = [];
  if (stats.firstLine) {
    awards.push({
      key: 'fastest-line',
      title: 'Fastest line',
      ids: stats.firstLine.ids,
      names: stats.firstLine.names,
      detail: `First line on call ${stats.firstLine.call}`
    });
  }
  const winnerIds = new Set(winners.map(w => w.id));
  const others = roundPlayers.filter(p => !winnerIds.has(p.id) && Array.isArray(p.board) && p.board.length === 5);
  if (others.length && winners.length) {
    const best = Math.max(...others.map(p => progressOf(p, settings)));
    if (best > 0) {
      const top = others.filter(p => progressOf(p, settings) === best);
      const of = settings.mode === 'pattern'
        ? `${best} of ${patternSize(settings.pattern)} pattern cells`
        : `${best} of ${settings.linesToWin} lines`;
      awards.push({ key: 'closest-call', title: 'Closest call', ids: top.map(p => p.id), names: top.map(p => p.name), detail: of });
    }
  }
  const entries = Object.entries(stats.callerLines).filter(([, n]) => n > 0);
  if (entries.length) {
    const most = Math.max(...entries.map(([, n]) => n));
    const ids = entries.filter(([, n]) => n === most).map(([id]) => id);
    const names = ids.map(id => (room.players[id] || room.leftPlayers?.[id] || {}).name).filter(Boolean);
    if (names.length) {
      awards.push({
        key: 'lucky-caller',
        title: 'Lucky caller',
        ids,
        names,
        detail: `Their calls completed ${most} line${most === 1 ? '' : 's'} for others`
      });
    }
  }
  return awards.slice(0, 3);
}
