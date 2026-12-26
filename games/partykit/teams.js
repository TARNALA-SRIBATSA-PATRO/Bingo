// Two teams dealt round the table: seats 0, 2, 4, 6 against seats 1, 3, 5, 7.
export function dealTeams(players) {
  const teams = {};
  players.forEach((id, i) => { teams[id] = i % 2; });
  return teams;
}
export const present = (state, team) => state.players.filter((id) => state.teams[id] === team && !state.left.includes(id));
export function teamResult(state, winner) {
  const winners = winner === null ? [] : state.players.filter((id) => state.teams[id] === winner && !state.left.includes(id));
  const scores = {};
  for (const id of state.players) scores[id] = state.scores ? state.scores[state.teams[id]] : (state.teams[id] === winner ? 1 : 0);
  return { winners, draw: winner === null, scores };
}
