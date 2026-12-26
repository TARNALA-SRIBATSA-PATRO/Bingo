// Shared by the five word game boards: typing (English letters or Hindi aksharas), the turn clock
// and small helpers.
import { useEffect, useRef, useState } from 'react';
import { split } from '../../../../games/wordkit/akshar.js';

export const fill = (str, vars) => String(str).replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k])));
export const show = (ch, lang) => (lang === 'en' ? ch.toUpperCase() : ch);

export const MATRAS = ['\u093E', '\u093F', '\u0940', '\u0941', '\u0942', '\u0943', '\u0947', '\u0948', '\u094B', '\u094C', '\u0949'];
export const SIGNS = ['\u0902', '\u0901', '\u094D'];
export const VOWELS = [...'अआइईउऊऋएऐओऔऑ'];
export const CONSONANTS = [...'कखगघङचछजझञटठडढणतथदधनपफबभमयरलवशषसह'];

const isSign = (ch) => MATRAS.includes(ch) || SIGNS.includes(ch) || ch === '\u0903';
const NASAL = /[\u0901-\u0903]$/u;

// The akshara `cell` after adding the sign `ch`; null when it cannot carry it.
export function addSign(cell, ch) {
  if (!cell) return null;
  const vowel = VOWELS.includes([...cell][0]);
  if (SIGNS.includes(ch) && ch !== '\u094D') {
    return cell.replace(NASAL, '').replace(/\u094D$/u, '') + ch;
  }
  if (vowel) return null;
  return cell.replace(/[\u093E-\u094D\u0901-\u0903]+$/u, '') + ch;
}

// The list of letters after pressing a key.
export function typeKey(letters, ch, lang, max) {
  if (lang === 'hi') {
    const last = letters[letters.length - 1];
    if (isSign(ch)) {
      const next = addSign(last, ch);
      return next ? [...letters.slice(0, -1), next] : letters;
    }
    if (last?.endsWith('\u094D') && CONSONANTS.includes(ch)) return [...letters.slice(0, -1), last + ch];
  }
  return letters.length < max ? [...letters, ch] : letters;
}

export function backKey(letters, lang) {
  if (!letters.length) return letters;
  if (lang === 'hi') {
    const chars = [...letters[letters.length - 1]].slice(0, -1).join('');
    return chars ? [...letters.slice(0, -1), chars] : letters.slice(0, -1);
  }
  return letters.slice(0, -1);
}

export const lettersOf = split;

// Physical keyboards (and Hindi input layouts) work too.
export function useHardwareKeys(lang, active, handlers) {
  const ref = useRef(handlers);
  ref.current = handlers;
  useEffect(() => {
    if (!active) return undefined;
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      const h = ref.current;
      if (e.key === 'Backspace') { h.back?.(); e.preventDefault(); }
      else if (e.key === 'Enter') { if (t?.tagName !== 'BUTTON') { h.enter?.(); e.preventDefault(); } }
      else if (lang === 'en' && /^[a-z]$/i.test(e.key)) h.key?.(e.key.toLowerCase());
      else if (lang === 'hi' && /^[\u0901-\u0939\u093E-\u094D]+$/u.test(e.key)) for (const c of e.key) h.key?.(c);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lang, active]);
}

// Time left, without trusting the device clock: turnMs is used when the two disagree.
export function useCountdown(key, endsAt, turnMs, active) {
  const ref = useRef({ key: null, end: 0 });
  if (ref.current.key !== key) {
    const now = Date.now();
    const naive = (endsAt || 0) - now;
    const left = naive < -1000 || naive > turnMs + 1000 ? turnMs : Math.min(turnMs, Math.max(0, naive));
    ref.current = { key, end: now + left };
  }
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return undefined;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [active, key]);
  const left = Math.max(0, ref.current.end - now);
  return { secs: Math.ceil(left / 1000), frac: Math.min(1, left / Math.max(1, turnMs)) };
}

export const clockText = (secs) => `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
