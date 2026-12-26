// What fills one cell. English: one letter. Hindi: one akshara, i.e. a consonant (or an independent
// vowel) with its nukta, any conjunct joined by a virama, and its vowel signs. This is written out
// rather than using Intl.Segmenter because segmenters disagree about conjuncts between engines, and
// the server and the phone must cut a word the same way.
const CONSONANT = /[\u0915-\u0939\u0958-\u095F\u0978-\u097F]/u;
const SIGN = /[\u0900-\u0903\u093A-\u093C\u093E-\u094C\u094E\u094F\u0951-\u0957\u0962\u0963\u200C\u200D]/u;
const VIRAMA = '\u094D';

export function clusters(word) {
  const chars = [...String(word).normalize('NFC')];
  const out = [];
  let joining = false;
  for (const ch of chars) {
    const last = out.length - 1;
    if (joining && CONSONANT.test(ch)) out[last] += ch;
    else if (last >= 0 && (SIGN.test(ch) || ch === VIRAMA)) out[last] += ch;
    else out.push(ch);
    joining = ch === VIRAMA || (joining && /[\u200C\u200D]/u.test(ch));
  }
  return out;
}

export const cellsOf = (word, lang) => (lang === 'hi' ? clusters(word) : [...word.toUpperCase()]);
