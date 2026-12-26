// Fair play in room chat: masks strings a player must not say right now (the Draw and Guess word,
// the quiz answer), as reported by a game module's optional chatSecrets(state, playerId) hook.
//
// Matching ignores case, Latin diacritics (é = e), spaces and the usual separators (so "a p.p-l e"
// still matches "apple"), zero-width joiners, and Devanagari vs ASCII digits; Hindi is compared
// after NFC normalisation. Secrets shorter than 3 characters only match as a whole word, so a quiz
// answer of "4" does not mask "40" or every message with a 4 in a longer word.

const SKIP = /[\s\-_.,:;*'"`~|/\\+!?()[\]{}<>=#^&%$@\u200b-\u200d\u2060\ufeff]/u;
const WORDISH = /[\p{L}\p{N}\p{M}]/u;

function foldChar(ch) {
  if (SKIP.test(ch)) return '';
  const code = ch.codePointAt(0);
  if (code >= 0x0966 && code <= 0x096f) return String(code - 0x0966); // Devanagari digits
  return ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

export function foldSecret(s) {
  let out = '';
  for (const ch of String(s ?? '').normalize('NFC')) out += foldChar(ch);
  return out;
}

// -> { text, hit }: text with every secret occurrence replaced by '*' (spaces kept).
export function maskSecrets(text, secrets) {
  const chars = Array.from(String(text ?? '').normalize('NFC'));
  const list = [...new Set((Array.isArray(secrets) ? secrets : []).map(foldSecret).filter(Boolean))];
  if (!list.length || !chars.length) return { text: chars.join(''), hit: false };
  // Folded stream with the source char index of every folded unit.
  let folded = '';
  const src = [];
  chars.forEach((ch, i) => {
    const f = foldChar(ch);
    for (let k = 0; k < f.length; k++) src.push(i);
    folded += f;
  });
  const masked = new Array(chars.length).fill(false);
  let hit = false;
  for (const secret of list) {
    const whole = Array.from(secret).length < 3;
    let from = 0;
    for (;;) {
      const at = folded.indexOf(secret, from);
      if (at < 0) break;
      from = at + 1;
      const a = src[at];
      const b = src[at + secret.length - 1];
      if (whole && ((a > 0 && WORDISH.test(chars[a - 1])) || (b + 1 < chars.length && WORDISH.test(chars[b + 1])))) continue;
      hit = true;
      for (let i = a; i <= b; i++) masked[i] = true;
    }
  }
  if (!hit) return { text: chars.join(''), hit: false };
  return { text: chars.map((ch, i) => (masked[i] && !/\s/u.test(ch) ? '*' : ch)).join(''), hit: true };
}
