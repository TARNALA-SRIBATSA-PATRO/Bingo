// Prompt ratings shared by the party games. Every prompt is fine for all ages; a few lean on teasing,
// white lies, phones or office life and are marked `rating: 'teen'` (still nothing explicit). The
// room option familySafe (on by default) leaves those out; the host can turn it off.
export const FAMILY_SAFE_OPTION = { values: [true, false], default: true };

export const ratingOf = (p) => (p && p.rating === 'teen' ? 'teen' : 'all');

// Indexes of `bank` allowed in this room.
export function allowedIndexes(bank, familySafe = true) {
  const out = [];
  for (let i = 0; i < bank.length; i++) if (!familySafe || ratingOf(bank[i]) === 'all') out.push(i);
  return out.length ? out : bank.map((_, i) => i);
}

// A random allowed index not in `used`; starts over when every allowed one has been used. Indexes
// keep pointing into the full bank, so views and bots read prompts the same way as before.
export function drawRated(bank, used, rng, familySafe = true) {
  const allowed = allowedIndexes(bank, familySafe !== false);
  const taken = new Set(used || []);
  let free = allowed.filter((i) => !taken.has(i));
  if (!free.length) free = allowed;
  return free[Math.min(free.length - 1, Math.max(0, Math.floor(rng() * free.length)))];
}
