// Helpers for the party games' tutorial scripts: the usual four players, and a way to look at the
// state a script has reached, so later moves can name the cards the seed actually dealt.
import { replay } from '../../play/tutorial/script.js';

export const FOUR = [
  { id: 'you', name: { en: 'You', hi: 'आप' } },
  { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  { id: 'ravi', name: { en: 'Ravi', hi: 'रवि' }, isBot: true },
  { id: 'meena', name: { en: 'Meena', hi: 'मीना' }, isBot: true },
];

export const step = (chapter, ms, en, hi, extra) => ({ chapter, ms, caption: { en, hi }, ...extra });

export const stateAfter = (script, rules, steps) => replay({ ...script, steps }, rules, { now: 0 }).state;
