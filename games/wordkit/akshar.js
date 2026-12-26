// Shared by the word games (shabd, crossword, anagram, wordladder, antakshari): one definition of
// "a letter". English: one a-z letter. Hindi: one Devanagari grapheme cluster (Intl.Segmenter), with
// clusters ending in a halant joined to the next one, so old and new Unicode segmentation rules give
// the same answer on the server and in every browser. Nukta is dropped (क़ counts as क).

const HALANT = '\u094D';
const segmenter = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('hi', { granularity: 'grapheme' }) : null;
const FALLBACK = /[^\u0900-\u0903\u093A-\u094F\u0951-\u0957\u0962\u0963][\u0900-\u0903\u093A-\u094F\u0951-\u0957\u0962\u0963]*/gu;

const seen = new Map();

export function graphemes(text) {
  let hit = seen.get(text);
  if (!hit) {
    if (seen.size > 20000) seen.clear();
    seen.set(text, (hit = cluster(text)));
  }
  return hit.slice();
}

function cluster(text) {
  const raw = segmenter ? Array.from(segmenter.segment(text), (s) => s.segment) : text.match(FALLBACK) || [];
  const out = [];
  for (const part of raw) {
    if (out.length && out[out.length - 1].endsWith(HALANT)) out[out.length - 1] += part;
    else out.push(part);
  }
  return out;
}

export const split = (word, lang) => (lang === 'hi' ? graphemes(word) : [...word]);
export const lengthOf = (word, lang) => split(word, lang).length;

export function normalize(text, lang) {
  if (typeof text !== 'string' || text.length > 40) return '';
  const t = text.normalize('NFC').trim();
  return lang === 'hi' ? t.replace(/\u093C/g, '') : t.toLowerCase();
}

// One well formed Hindi akshara: a consonant (or conjunct) with at most one matra and one nasal
// sign, or an independent vowel with an optional nasal sign. A final halant is allowed.
const AKSHARA = /^(?:[\u0915-\u0939](?:\u094D[\u0915-\u0939])*(?:[\u093E-\u094C]?[\u0901-\u0903]?|\u094D)|[\u0905-\u0914][\u0901-\u0903]?)$/u;
export const isLetter = (ch, lang) => (lang === 'hi' ? AKSHARA.test(ch) : /^[a-z]$/.test(ch));
export const wellFormed = (word, lang) => !!word && split(word, lang).every((ch) => isLetter(ch, lang));

// The consonant or vowel an akshara is built on.
export const baseOf = (ch) => (ch ? [...ch][0] : '');

export function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function shuffle(list, rng) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const pickFrom = (list, rng) => list[Math.min(list.length - 1, Math.floor(rng() * list.length))];

// Calendar date in India for a time in ms.
export const istDay = (now) => new Date((Number(now) || 0) + 19800000).toISOString().slice(0, 10);

export const readOptions = (spec, options) => {
  const o = {};
  for (const [k, s] of Object.entries(spec)) o[k] = s.values.includes(options?.[k]) ? options[k] : s.default;
  return o;
};

export const clone = (s) => JSON.parse(JSON.stringify(s));
export const words = (s) => String(s || '').split(/\s+/).filter(Boolean);
