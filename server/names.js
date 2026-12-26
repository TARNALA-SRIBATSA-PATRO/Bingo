// Player names, the same everywhere a name is typed (rooms, quick match, watching, friends):
// no control or invisible formatting characters, runs of spaces made one, at most NAME_MAX
// characters, at least one letter or digit (a name of only punctuation or symbols is no name), and
// abusive words masked like chat (moderation.js).
import { maskAbuse } from './moderation.js';

export const NAME_MAX = 20;

// C0/C1 controls, zero-width and bidi formatting characters, line/paragraph separators, BOM.
const INVISIBLE = /[\u0000-\u001F\u007F-\u009F\u00AD\u200B-\u200F\u2028-\u202E\u2060-\u206F\uFEFF]/g;

export function normalizeName(value, max = NAME_MAX) {
  if (typeof value !== 'string') return '';
  const flat = value.replace(INVISIBLE, '').replace(/\s+/g, ' ').trim();
  // Cut by characters, not UTF-16 units, so an emoji is never split in half.
  const cut = Array.from(flat).slice(0, max).join('').trim();
  if (!cut || !/[\p{L}\p{N}]/u.test(cut)) return '';
  return maskAbuse(cut).text;
}

// Indian first names for computer players seated by quick match (gameRooms.js) when nobody else
// is waiting. The same kind of list the client uses for Bingo (client/src/utils/botNames.js).
export const BOT_NAMES = [
  'Aarav', 'Vivaan', 'Aditya', 'Rohan', 'Ankit', 'Rahul', 'Amit', 'Saurabh', 'Vikas', 'Nikhil',
  'Pooja', 'Neha', 'Priya', 'Anjali', 'Shreya', 'Kavya', 'Riya', 'Sakshi', 'Divya', 'Nisha',
  'Arijit', 'Sourav', 'Anirban', 'Riddhi', 'Ananya', 'Payel', 'Arnab', 'Karthik', 'Arun',
  'Vignesh', 'Prakash', 'Lakshmi', 'Meena', 'Kavitha', 'Gayathri', 'Srinivas', 'Venkat', 'Ravi',
  'Sai', 'Teja', 'Harika', 'Keerthi', 'Naveen', 'Omkar', 'Sagar', 'Aniket', 'Sayali', 'Shruti',
  'Pranav', 'Hardik', 'Krupa', 'Dhruv', 'Jaspreet', 'Harleen', 'Gurpreet', 'Simran', 'Manpreet',
  'Arjun', 'Nandini', 'Ishaan', 'Tanvi', 'Kabir', 'Meher', 'Yash', 'Aditi'
];

// A bot name not already used in the room (case-insensitive). rng: () => [0, 1).
export function pickBotName(rng, taken = []) {
  const used = new Set(taken.map(n => String(n).toLowerCase()));
  const free = BOT_NAMES.filter(n => !used.has(n.toLowerCase()));
  const list = free.length ? free : BOT_NAMES;
  return list[Math.min(list.length - 1, Math.floor(rng() * list.length))];
}
