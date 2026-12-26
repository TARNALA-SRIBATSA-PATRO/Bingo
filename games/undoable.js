// Which games offer Undo against the computer (server/gameRooms.js and client/src/play/localEngine.js).
// Undo is only ever offered when every other seat is a visible bot; never with another person.
// Turn-based board games with no hidden information and no dice are in by default; any other game
// opts in with `undo: true` on its rules module, and a listed game opts out with `undo: false`.
export const UNDO_GAMES = new Set([
  'tictactoe', 'connect4', 'gomoku', 'chess', 'checkers', 'reversi', 'mancala', 'go', 'morris',
  'starcheckers', 'dots', 'baghchal', 'hex', 'senapati', 'shogi', 'xiangqi'
]);

export const UNDO_DEPTH = 40; // moves kept

export function gameAllowsUndo(gameId, rules) {
  if (rules && rules.undo === false) return false;
  if (rules && rules.undo === true) return true;
  return UNDO_GAMES.has(gameId);
}

// players: [{ id, isBot, disguised?, left? }]. True when `me` is the only person ever seated and at
// least one visible bot plays. A disguised bot (quick match fill) would give itself away, so no.
export function soloWithBots(players, me) {
  if (!Array.isArray(players)) return false;
  const people = players.filter(p => !p.isBot);
  if (people.length !== 1 || people[0].id !== me) return false;
  if (players.some(p => p.isBot && p.disguised)) return false;
  return players.some(p => p.isBot && !p.left);
}
