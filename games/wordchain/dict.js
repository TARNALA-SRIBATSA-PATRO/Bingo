// Word Chain dictionary access. The server loads both languages at start-up; the browser loads
// only the language in play, on demand (loadDict). Lookups are synchronous once loaded.
const cache = {}; // lang -> { rank: Map(word->index), cats: {places:Set,food:Set,animals:Set}, list: string[], byKey: Map }
const pending = {};

export function setDict(lang, raw) {
  const list = raw.w.split(' ').filter(Boolean);
  const rank = new Map(list.map((w, i) => [w, i]));
  const cats = {};
  for (const k of ['places', 'food', 'animals']) cats[k] = new Set((raw[k] || '').split(' ').filter(Boolean));
  cache[lang] = { rank, cats, list };
  return cache[lang];
}
export const getDict = (lang) => cache[lang] || null;
export const hasDict = (lang) => !!cache[lang];

export function inDict(lang, category, word) {
  const d = cache[lang];
  if (!d || !d.rank.has(word)) return false;
  return category === 'any' || (d.cats[category] ? d.cats[category].has(word) : false);
}

// Playable words for a language and category, grouped by first letter (chain key). Cached; only
// words of the minimum length count. Needs the dictionary loaded (returns null otherwise).
const starterCache = {};
export function starters(lang, category, firstKeyOf, minLen, lengthOf) {
  const d = cache[lang];
  if (!d) return null;
  const k = `${lang}|${category}`;
  if (starterCache[k]) return starterCache[k];
  const m = new Map();
  for (const w of d.list) {
    if (category !== 'any' && !(d.cats[category] && d.cats[category].has(w))) continue;
    if (lengthOf(w, lang) < minLen) continue;
    const f = firstKeyOf(w, lang);
    if (!m.has(f)) m.set(f, []);
    m.get(f).push(w);
  }
  starterCache[k] = m;
  return m;
}

const isNode = typeof process !== 'undefined' && !!process.versions?.node && typeof window === 'undefined';

export async function loadDict(lang) {
  if (cache[lang]) return cache[lang];
  if (lang !== 'en' && lang !== 'hi') return null;
  if (!pending[lang]) {
    pending[lang] = (async () => {
      if (isNode) {
        const fsName = 'node:fs/promises';
        const urlName = 'node:url';
        const fs = await import(/* @vite-ignore */ fsName);
        const { fileURLToPath } = await import(/* @vite-ignore */ urlName);
        const file = fileURLToPath(new URL(`./words-${lang}.json`, import.meta.url));
        return setDict(lang, JSON.parse(await fs.readFile(file, 'utf8')));
      }
      const mod = lang === 'hi' ? await import('./words-hi.json') : await import('./words-en.json');
      return setDict(lang, mod.default || mod);
    })().catch((e) => { delete pending[lang]; throw e; });
  }
  return pending[lang];
}
