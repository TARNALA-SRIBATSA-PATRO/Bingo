// Sliding puzzle solver for any size up to 5x5, fast enough to run for every bot move. It places the
// tiles the way people do: the top row, then the left column, and so on, keeping what is done, and
// finishes the last 3x3 with a full search. Tile v belongs at cell v - 1; 0 is the blank.

export function neighbours(i, n) {
  const out = [];
  if (i >= n) out.push(i - n);
  if (i < n * n - n) out.push(i + n);
  if (i % n) out.push(i - 1);
  if (i % n < n - 1) out.push(i + 1);
  return out;
}

// The groups of target cells to fill, in order. Each group is solved together.
export function stages(n) {
  const out = [];
  let top = 0;
  let left = 0;
  let rows = n;
  let cols = n;
  while (rows > 3 || cols > 3) {
    const row = rows >= cols;
    const line = [];
    if (row) for (let c = left; c < n; c += 1) line.push(top * n + c);
    else for (let r = top; r < n; r += 1) line.push(r * n + left);
    for (let k = 0; k < line.length - 2; k += 1) out.push([line[k]]);
    out.push(line.slice(-2));
    if (row) { top += 1; rows -= 1; } else { left += 1; cols -= 1; }
  }
  // The last block: first its top row, then everything left.
  const block = [];
  for (let r = top; r < n; r += 1) for (let c = left; c < n; c += 1) block.push(r * n + c);
  block.pop(); // the blank's home
  if (block.length > 5) { out.push(block.slice(0, 3)); out.push(block.slice(3)); } else out.push(block);
  return out;
}

// Breadth first over (blank cell, cells of the wanted tiles). Returns the first blank destination.
function search(n, tiles, goals, locked) {
  const size = n * n;
  const start = [tiles.indexOf(0), ...goals.map((g) => tiles.indexOf(g + 1))];
  const key = (s) => s.reduce((a, v) => a * size + v, 0);
  const done = (s) => goals.every((g, k) => s[k + 1] === g);
  const seen = new Set([key(start)]);
  let frontier = [{ s: start, first: -1 }];
  while (frontier.length) {
    const next = [];
    for (const { s, first } of frontier) {
      for (const j of neighbours(s[0], n)) {
        if (locked.has(j)) continue;
        const t = s.slice();
        for (let k = 1; k < t.length; k += 1) if (t[k] === j) t[k] = s[0];
        t[0] = j;
        const k = key(t);
        if (seen.has(k)) continue;
        seen.add(k);
        const f = first < 0 ? j : first;
        if (done(t)) return f;
        next.push({ s: t, first: f });
      }
    }
    frontier = next;
  }
  return -1;
}

// The cell to tap next (a tile beside the blank), or -1 when solved.
export function nextTap(tiles, n) {
  const locked = new Set();
  for (const goals of stages(n)) {
    if (goals.every((g) => tiles[g] === g + 1)) { for (const g of goals) locked.add(g); continue; }
    return search(n, tiles, goals, locked);
  }
  return -1;
}
