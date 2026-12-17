// Game modes (server/gameModes.js is the authority; this mirrors it for display).
// room.settings = { mode, linesToWin, turnSeconds, pattern }. Missing settings (bot games, old
// rooms) are Classic.
import { t } from '../i18n/index.js';

export const MODES = [
  { id: 'classic', label: 'Classic', desc: 'First to 5 lines. No turn clock.' },
  { id: 'speed', label: 'Speed', desc: '10-second turns. Run out and a number is called for you.' },
  { id: 'blitz', label: 'Blitz', desc: 'First to 3 lines. Short rounds.' },
  { id: 'pattern', label: 'Pattern', desc: 'First to mark every cell of a pattern.' }
];

// Every card holds all of 1-25, so a full-card pattern would always end in a draw on call 25.
// The outer frame is offered instead.
export const PATTERNS = [
  { id: 'corners', label: 'Four corners', cells: [[0, 0], [0, 4], [4, 0], [4, 4]] },
  { id: 'x', label: 'X', cells: [0, 1, 2, 3, 4].flatMap(i => (i === 2 ? [[2, 2]] : [[i, i], [i, 4 - i]])) },
  { id: 'plus', label: 'Plus', cells: [0, 1, 2, 3, 4].flatMap(i => (i === 2 ? [[2, 0], [2, 1], [2, 2], [2, 3], [2, 4]] : [[i, 2]])) },
  { id: 'frame', label: 'Frame', cells: [0, 1, 2, 3, 4].flatMap(r => [0, 1, 2, 3, 4].filter(c => r === 0 || r === 4 || c === 0 || c === 4).map(c => [r, c])) }
];

export const CLASSIC = { mode: 'classic', linesToWin: 5, turnSeconds: null, pattern: null };

export function settingsFor(mode, pattern) {
  if (mode === 'speed') return { mode: 'speed', linesToWin: 5, turnSeconds: 10, pattern: null };
  if (mode === 'blitz') return { mode: 'blitz', linesToWin: 3, turnSeconds: null, pattern: null };
  if (mode === 'pattern') return { mode: 'pattern', linesToWin: null, turnSeconds: null, pattern: PATTERNS.some(p => p.id === pattern) ? pattern : 'corners' };
  return { ...CLASSIC };
}

export function roomSettings(roomData) {
  const s = roomData && roomData.settings;
  return s && s.mode ? s : CLASSIC;
}

export function patternOf(settings) {
  return settings.mode === 'pattern' ? PATTERNS.find(p => p.id === settings.pattern) || PATTERNS[0] : null;
}

// Set of cell indexes (r * 5 + c) in the room's pattern; empty outside Pattern mode.
export function patternIndexSet(settings) {
  const p = patternOf(settings);
  return new Set(p ? p.cells.map(([r, c]) => r * 5 + c) : []);
}

// Display names in the current language (labels above stay English for logs and tests).
export const modeName = (id) => t(`mode.${MODES.some(m => m.id === id) ? id : 'classic'}`);
export const modeDesc = (id) => t(`modeDesc.${MODES.some(m => m.id === id) ? id : 'classic'}`);
export const patternName = (id) => t(`pattern.${PATTERNS.some(p => p.id === id) ? id : 'corners'}`);

// "Blitz · 3 lines", "Pattern · Four corners", "Speed · 10 s turns", "Classic · 5 lines".
export function modeLabel(settings) {
  const m = MODES.find(x => x.id === settings.mode) || MODES[0];
  const mode = modeName(m.id);
  if (settings.mode === 'pattern') return t('mode.labelPattern', { mode, pattern: patternName(patternOf(settings).id) });
  if (settings.mode === 'speed') return t('mode.labelSpeed', { mode, seconds: settings.turnSeconds || 10 });
  return t('mode.labelLines', { mode, count: settings.linesToWin || 5 });
}

// Target for progress counters: lines to win, or the pattern's cell count.
export function targetOf(settings) {
  const p = patternOf(settings);
  return p ? p.cells.length : settings.linesToWin || 5;
}

// A player's progress toward the target: lines, or pattern cells marked (server sends patternHits).
export function progressOf(player, settings, board = null) {
  if (settings.mode === 'pattern') {
    if (typeof player?.patternHits === 'number') return player.patternHits;
    if (Array.isArray(board) && board.length === 5) {
      const marked = new Set(player?.markedCells || []);
      return patternOf(settings).cells.filter(([r, c]) => marked.has(board[r][c])).length;
    }
    return 0;
  }
  return new Set(player?.bingoLines || []).size;
}
