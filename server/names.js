// Player names, the same everywhere a name is typed (rooms, quick match, watching, friends):
// no control or invisible formatting characters, runs of spaces made one, at most NAME_MAX
// characters, and abusive words masked like chat (moderation.js).
import { maskAbuse } from './moderation.js';

export const NAME_MAX = 20;

// C0/C1 controls, zero-width and bidi formatting characters, line/paragraph separators, BOM.
const INVISIBLE = /[\u0000-\u001F\u007F-\u009F\u00AD\u200B-\u200F\u2028-\u202E\u2060-\u206F\uFEFF]/g;

export function normalizeName(value, max = NAME_MAX) {
  if (typeof value !== 'string') return '';
  const flat = value.replace(INVISIBLE, '').replace(/\s+/g, ' ').trim();
  // Cut by characters, not UTF-16 units, so an emoji is never split in half.
  const cut = Array.from(flat).slice(0, max).join('').trim();
  if (!cut) return '';
  return maskAbuse(cut).text;
}
