// Overlapping card layouts (Pyramid, TriPeaks): every spot is its own one-card pile 'p<n>' at a
// column x (in card widths) and a row. A card is covered while any spot half a card to the side in
// the row below still holds a card. Pure data, shared by the rules, the bots and the table.

export function makeSpots(rows) {
  const spots = [];
  rows.forEach((xs, row) => xs.forEach((x) => spots.push({ id: `p${spots.length}`, x, row })));
  for (const s of spots) s.under = spots.filter((o) => o.row === s.row + 1 && Math.abs(o.x - s.x) === 0.5).map((o) => o.id);
  return spots;
}

export const PYRAMID_SPOTS = makeSpots(
  Array.from({ length: 7 }, (_, r) => Array.from({ length: r + 1 }, (__, c) => 3 - r / 2 + c)),
);
export const TRIPEAKS_SPOTS = makeSpots([
  [1.5, 4.5, 7.5],
  [1, 2, 4, 5, 7, 8],
  [0.5, 1.5, 2.5, 3.5, 4.5, 5.5, 6.5, 7.5, 8.5],
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
]);

export const holds = (board, id) => board.piles[id].c.length > 0;
// True when a card sits on top of this one.
export const coveredBy = (board, spot) => spot.under.some((id) => holds(board, id));
export const occupied = (board, spots) => spots.reduce((n, s) => n + (holds(board, s.id) ? 1 : 0), 0);
