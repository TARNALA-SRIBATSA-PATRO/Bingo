// Seasonal event goal counting (utils/seasonalEvent.js), kept free of browser APIs so it can be
// unit tested.
//
// Wins and games played count in every game: Bingo rounds (utils/stats.js) plus the other games'
// results (play/gameStats.js), online rooms and offline bot games alike, as Bingo has always
// counted its bot rounds. Lines and fast wins are Bingo goals and count Bingo rounds only.
//
// The other games' results are recorded on this device only. So a burst of them cannot fill a
// goal faster than the server would ever accept offline results (server/gameRooms.js g:botResult:
// 40 per 10 minutes), at most that many count in any 10-minute window.
export const OTHER_WINDOW_MS = 10 * 60 * 1000;
export const OTHER_MAX_PER_WINDOW = 40;

// Results that count, oldest first, after the rate cap.
export function cappedResults(results) {
  const list = (Array.isArray(results) ? results : [])
    .filter(e => e && typeof e.at === 'number' && ['win', 'loss', 'draw'].includes(e.r))
    .sort((a, b) => a.at - b.at);
  const kept = [];
  for (const e of list) {
    const recent = kept.filter(k => e.at - k.at < OTHER_WINDOW_MS).length;
    if (recent < OTHER_MAX_PER_WINDOW) kept.push(e);
  }
  return kept;
}

// goal: { type: 'wins' | 'rounds' | 'lines' | 'fastWin', target, maxCalls }.
// bingoRounds: [{ result, lines, calls }], gameResults: [{ g, r, at }].
export function countGoal(goal, bingoRounds = [], gameResults = []) {
  const rounds = Array.isArray(bingoRounds) ? bingoRounds : [];
  const g = goal || {};
  if (g.type === 'wins') {
    return rounds.filter(r => r.result === 'win').length + cappedResults(gameResults).filter(e => e.r === 'win').length;
  }
  if (g.type === 'rounds') {
    return rounds.filter(r => r.result !== 'left').length + cappedResults(gameResults).length;
  }
  if (g.type === 'lines') return rounds.reduce((n, r) => n + (Number.isFinite(r.lines) ? r.lines : 0), 0);
  return rounds.filter(r => r.result === 'win' && Number.isFinite(r.calls) && r.calls <= (g.maxCalls || 25)).length;
}
