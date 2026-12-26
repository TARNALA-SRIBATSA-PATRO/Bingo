// Word Chain language helpers: normalisation, chain letters ("keys"), length.
//
// English: lowercase a-z only. The chain letter is the last letter of the word, the next word must
// start with it. Minimum 3 letters.
//
// Hindi (Devanagari): input is NFC-normalised, then every nukta (U+093C) is dropped so क़ and क
// count as the same letter. The chain letter ("akshara key") is defined as follows:
//   * trailing dependent signs are stripped from the end of the word: vowel signs (matras
//     ा ि ी ु ू ृ ॅ ॆ े ै ॉ ॊ ो ौ), halant (्), anusvara (ं), chandrabindu (ँ) and visarga (ः);
//   * the last remaining character is the key: a consonant (क..ह) or an independent vowel (अ..औ).
// The next word must START with that same consonant or independent vowel (its first base letter,
// which is its first character). Examples: कमल ends in ल, पानी ends in न, विद्वान् ends in न,
// मित्र ends in र, गाय ends in य, आम ends in म. A word starting with a vowel such as आम starts
// with the independent vowel आ, so only a word ending in आ itself can lead into it.
// Minimum length is 2 aksharas: an akshara is an independent vowel or a consonant that does not
// follow a halant (so a conjunct like त्र counts once).

export const HINDI_TRAILING = /[\u093E-\u094D\u0901-\u0903\u0945\u0946\u0949\u094A\u0962\u0963]+$/u;
const DEV_WORD = /^[\u0904-\u0939\u093E-\u094D\u0901-\u0903]+$/u;
const CONSONANT = /[\u0915-\u0939]/u;
const INDEP_VOWEL = /[\u0904-\u0914\u0960\u0961]/u;

export const MIN_LEN = { en: 3, hi: 2 };

export function normalize(text, lang) {
  if (typeof text !== 'string') return '';
  let t = text.normalize('NFC').trim();
  if (t.length > 40) return '';
  if (lang === 'hi') return t.replace(/\u093C/g, '').normalize('NFC');
  return t.toLowerCase();
}

// True when the text is made only of letters of the language.
export function shapeOk(word, lang) {
  if (!word) return false;
  if (lang === 'hi') return DEV_WORD.test(word) && !/^[\u093E-\u094D\u0901-\u0903]/u.test(word);
  return /^[a-z]+$/.test(word);
}

export function wordLength(word, lang) {
  if (lang !== 'hi') return word.length;
  let n = 0;
  let afterHalant = false;
  for (const ch of word) {
    if (CONSONANT.test(ch) || INDEP_VOWEL.test(ch)) {
      if (!afterHalant) n++;
      afterHalant = false;
    } else afterHalant = ch === '\u094D';
  }
  return n;
}

export function firstKey(word, lang) {
  if (!word) return '';
  return lang === 'hi' ? [...word][0] : word[0];
}

export function lastKey(word, lang) {
  if (!word) return '';
  if (lang !== 'hi') return word[word.length - 1];
  const core = word.replace(HINDI_TRAILING, '');
  const chars = [...core];
  return chars.length ? chars[chars.length - 1] : '';
}

// Chain letters a word can hand on, newest first: the last letter, then the one before it, and so
// on. Hindi skips the trailing signs and the dependent signs inside the word, so only consonants
// and independent vowels are candidates. Used by chainKey (index.js) to skip a dead-end letter.
export function keyCandidates(word, lang) {
  if (!word) return [];
  if (lang !== 'hi') return [...word].reverse();
  const core = word.replace(HINDI_TRAILING, '');
  return [...core].reverse().filter((ch) => CONSONANT.test(ch) || INDEP_VOWEL.test(ch));
}
