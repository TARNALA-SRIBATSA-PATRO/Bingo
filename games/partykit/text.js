// Small text and option helpers shared by the party games (no dependencies, browser and server).

export const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
export const clone = (o) => JSON.parse(JSON.stringify(o));
export const pickIndex = (rng, n) => Math.min(n - 1, Math.max(0, Math.floor(rng() * n)));
export const opt = (spec, options, key) => {
  const v = isObj(options) ? options[key] : undefined;
  return spec[key].values.includes(v) ? v : spec[key].default;
};
export function shuffle(list, rng) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = pickIndex(rng, i + 1);
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}
// A random index below `size` that is not in `used`; starts over when every index has been used.
export function drawFresh(size, used, rng) {
  const taken = new Set(used);
  let free = [];
  for (let i = 0; i < size; i++) if (!taken.has(i)) free.push(i);
  if (!free.length) free = Array.from({ length: size }, (_, i) => i);
  return free[pickIndex(rng, free.length)];
}

// Lower case, Latin accents and the Devanagari nukta dropped, chandrabindu read as anusvara,
// punctuation turned into single spaces.
export function normText(s) {
  return String(s ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f\u093c\u200b-\u200d]/g, '')
    .replace(/\u0901/g, '\u0902')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ')
    .trim();
}
export const squash = (s) => normText(s).replace(/ /g, '');
export const words = (s) => normText(s).split(' ').filter(Boolean);
// English plurals and common endings, so "lions" counts as "lion".
export const stem = (w) => (/^[a-z]+$/.test(w) && w.length > 3 ? w.replace(/(ies)$/, 'y').replace(/(ing|ed|es|s)$/, '') || w : w);

export function editDistance(a, b) {
  const x = Array.from(a); const y = Array.from(b);
  let prev = Array.from({ length: y.length + 1 }, (_, i) => i);
  for (let i = 1; i <= x.length; i++) {
    const cur = [i];
    for (let j = 1; j <= y.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[y.length];
}

// Family filters for text players write into a game. The server also masks abusive words
// (server/moderation.js); these cover offline play. isRude: abuse and adult words (clues).
// isUnsafe: the same plus anything risky to act out (custom truths and dares).
const RUDE = ('sex sexy sexual nude naked underwear boob porn drunk alcohol beer wine vodka rum cigarette drug suicide '
  + 'fuck shit bitch bastard asshole dick chutiya chutiye bhenchod behenchod madarchod gandu harami randi').split(' ');
const RISKY = ('kiss kissing strip undress breast drink smoke smoking weed knife blade fire flame burn lighter gun kill die death blood cut jump roof balcony road traffic '
  + 'electric socket poison bleach choke slap punch hit').split(' ');
const RUDE_HI = ['नंगा', 'नंगी', 'शराब', 'दारू', 'सिगरेट', 'आत्महत्या', 'चूतिया', 'बहनचोद', 'मादरचोद', 'गांडू', 'हरामी', 'रंडी', 'सेक्स'];
const RISKY_HI = ['चूम', 'किस करो', 'कपड़े उतार', 'नशा', 'चाकू', 'आग', 'बंदूक', 'मार डाल', 'खून', 'छत से', 'कूदो', 'सड़क', 'बिजली', 'ज़हर', 'जहर', 'थप्पड़'];
const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't' };
const RUDE_SET = new Set(RUDE);
const UNSAFE_SET = new Set([...RUDE, ...RISKY]);
function matches(text, set, hindi) {
  const raw = String(text ?? '');
  if (raw.includes('*')) return true;
  const plain = normText(raw.replace(/@/g, 'a').replace(/\$/g, 's')).split(' ')
    .map((w) => (/[a-z]/.test(w) ? w.replace(/[013457]/g, (d) => LEET[d]) : w));
  let run = '';
  const joined = [];
  for (const w of plain) {
    if (w.length === 1) { run += w; continue; }
    if (run) joined.push(run);
    run = '';
    joined.push(w);
  }
  if (run) joined.push(run);
  if (joined.some((w) => set.has(w) || set.has(w.replace(/s$/, '')) || set.has(w.replace(/(.)\1+/g, '$1')))) return true;
  const all = ` ${normText(raw)} `;
  return hindi.some((p) => all.includes(` ${normText(p)}`));
}
export const isRude = (text) => matches(text, RUDE_SET, RUDE_HI);
export const isUnsafe = (text) => matches(text, UNSAFE_SET, [...RUDE_HI, ...RISKY_HI]);
