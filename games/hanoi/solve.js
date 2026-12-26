// The first move of a shortest solution from any legal position to "all discs on peg 2".
export function nextMove(pegs, discs) {
  const at = [];
  pegs.forEach((p, i) => p.forEach((d) => { at[d] = i; }));
  let target = 2;
  let move = null;
  for (let d = discs; d >= 1; d -= 1) {
    if (at[d] === target) continue;
    move = { type: 'move', from: at[d], to: target };
    target = 3 - at[d] - target; // smaller discs must first get out of the way
  }
  return move;
}
