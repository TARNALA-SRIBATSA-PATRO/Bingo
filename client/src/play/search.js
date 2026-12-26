// Instant hub search over names, taglines, category names and the Hinglish / Hindi words in
// categories.js. A game matches when every typed word is found somewhere in it.

// Lower case; Latin accents dropped; Hindi nukta and chandrabindu spellings treated alike
// (Devanagari vowel signs must stay).
export function normalize(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-़ͯ'’]/g, '')
    .replace(/ँ/g, 'ं')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim();
}

const squash = (s) => s.replace(/ /g, '');

// entries: [{ id, names: [], words: [] }] -> [{ id, name, all }]
export function buildIndex(entries) {
  return entries.map(e => {
    const name = normalize(e.names.join(' | '));
    const all = normalize([...e.names, ...e.words, e.id].join(' '));
    return { id: e.id, names: e.names.map(n => squash(normalize(n))), name, all, tight: squash(all) };
  });
}

// Ids, best first (name starts with it, name holds it, anything else), else in the given order.
export function searchGames(index, query) {
  const q = normalize(query);
  if (!q) return index.map(e => e.id);
  const tokens = q.split(' ');
  const joined = squash(q);
  const scored = [];
  index.forEach((e, i) => {
    const hit = tokens.every(tk => e.all.includes(tk)) || e.tight.includes(joined);
    if (!hit) return;
    const score = e.names.some(n => n.startsWith(joined)) ? 0 : e.names.some(n => n.includes(joined)) ? 1 : 2;
    scored.push({ id: e.id, score, i });
  });
  return scored.sort((a, b) => a.score - b.score || a.i - b.i).map(s => s.id);
}
