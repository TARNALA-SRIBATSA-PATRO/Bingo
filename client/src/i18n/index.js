// Interface language without a library. Strings live in ./en.js (always bundled) and ./hi.js
// (loaded on demand, so English players never download it).
//
//   t('lobby.create')                         plain string
//   t('lobby.players', { count: 3 })          { one, other } entries pick a plural form
//   t('lobby.joined', { name: 'Asha' })        {name} is replaced
//
// A key missing from the current language falls back to English, then to the key itself.
// Components call useT() so they re-render when the language changes.
import { useSyncExternalStore } from 'react';
import { getSetting, setSetting, SETTINGS_EVENT } from '../utils/settings.js';
import en from './en.js';
import enGame from './en.game.js';
// Room screens' strings (en.game.js / hi.game.js); keys in en.js win on a clash.
// A merged copy, so the imported dictionaries stay as written (test/i18n.test.mjs compares them).
const enAll = { ...enGame, ...en };

export const LANGUAGES = [
  { id: 'en', label: 'English' },
  { id: 'hi', label: 'हिन्दी' }
];

const SETTINGS_KEY = 'bingo_settings_v1';
const dicts = { en: enAll };
let lang = 'en';
let version = 0;
const listeners = new Set();
let pluralRules = null;

function emit() {
  version += 1;
  for (const fn of listeners) fn();
}

function lookup(dict, key) {
  return dict ? dict[key] : undefined;
}

function plural(entry, count) {
  if (!entry || typeof entry !== 'object') return entry;
  let form = count === 1 ? 'one' : 'other';
  try {
    if (!pluralRules || pluralRules.lang !== lang) pluralRules = { lang, rules: new Intl.PluralRules(lang) };
    form = pluralRules.rules.select(count);
  } catch {}
  return entry[form] ?? entry.other ?? entry.one;
}

export function t(key, vars) {
  let entry = lookup(dicts[lang], key);
  if (entry === undefined) entry = lookup(enAll, key);
  if (entry === undefined) return key;
  if (typeof entry === 'object') entry = plural(entry, Number(vars?.count));
  if (typeof entry !== 'string') return key;
  if (!vars) return entry;
  return entry.replace(/\{(\w+)\}/g, (m, name) => (vars[name] === undefined || vars[name] === null ? m : String(vars[name])));
}

// t() with a fallback for keys built at run time (for example achievement ids).
export function tOr(key, fallback, vars) {
  const out = t(key, vars);
  return out === key ? fallback : out;
}

export function getLang() {
  return lang;
}

function applyDocumentLang() {
  try { document.documentElement.lang = lang; } catch {}
}

async function load(next) {
  if (next === 'hi' && !dicts.hi) {
    const [mod, game] = await Promise.all([import('./hi.js'), import('./hi.game.js')]);
    dicts.hi = { ...game.default, ...mod.default };
  }
}

async function switchTo(next) {
  const target = next === 'hi' ? 'hi' : 'en';
  try { await load(target); } catch { return; }
  // A later change may have won the race while hi.js was loading.
  if ((getSetting('lang') === 'hi' ? 'hi' : 'en') !== target) return;
  if (lang === target) return;
  lang = target;
  applyDocumentLang();
  emit();
}

export function setLang(next) {
  setSetting('lang', next === 'hi' ? 'hi' : 'en');
}

// First run: Hindi only when the browser's preferred language is Hindi.
function detectFirstRun() {
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
    if (raw && typeof raw === 'object' && typeof raw.lang === 'string') return;
    const langs = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language]).filter(Boolean);
    const first = String(langs[0] || '').toLowerCase();
    setSetting('lang', first === 'hi' || first.startsWith('hi-') ? 'hi' : 'en');
  } catch {}
}

let started = null;
// Called once from main.jsx before the first render; resolves when the saved language is ready.
export function initI18n() {
  if (started) return started;
  if (typeof window === 'undefined') return (started = Promise.resolve());
  detectFirstRun();
  window.addEventListener(SETTINGS_EVENT, (e) => {
    if (!e.detail || e.detail.name === 'lang') switchTo(getSetting('lang'));
  });
  window.addEventListener('storage', () => switchTo(getSetting('lang')));
  applyDocumentLang();
  started = switchTo(getSetting('lang'));
  return started;
}

function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
const getVersion = () => version;

// Re-renders the caller when the language changes; returns t.
export function useT() {
  useSyncExternalStore(subscribe, getVersion, getVersion);
  return t;
}

export function useLang() {
  useSyncExternalStore(subscribe, getVersion, getVersion);
  return lang;
}

// Server replies carry English text. The common ones map to keys; anything else is shown as sent.
// Keys are the server's text without the final full stop (server/index.js, friends.js, roomExtras.js).
const SERVER_ERRORS = {
  'Room not found': 'err.roomNotFound',
  'The room is full': 'err.roomFull',
  'Enter a name first': 'lobby.errName',
  'Name already taken in this room': 'err.nameTaken',
  'A player with that name is in this round and may come back. Pick another name, or wait for the round to end': 'err.nameAway',
  'A round is in progress in that room. You can watch it and join once it ends': 'err.inProgress',
  'Room code must be 4-8 letters or digits': 'err.badCode',
  'Something went wrong on the server. Try again': 'err.server',
  'Not connected yet. Try again in a moment': 'err.notConnected',
  'Your seat is open in another tab': 'err.otherTab',
  'Not your turn': 'err.notYourTurn',
  'Number already called': 'err.alreadyCalled',
  'Too many tries for now. Check the code and try again in a few minutes': 'err.tooManyTries',
  'Too many requests for now. Try again later': 'err.tooMany',
  'Too many invites for now. Try again later': 'err.tooMany',
  'This room already has as many watchers as it can take': 'err.watchersFull',
  'Slow down a little before the next message': 'err.slowDown',
  'Type a message first': 'err.typeFirst',
  'The host turned chat off in this room': 'chat.off',
  'The admin muted your chat in this room': 'err.muted',
  'No player with that code': 'err.noCode',
  'That is your own code': 'err.ownCode',
  'That request is no longer open': 'err.requestClosed',
  'You have too many requests waiting. Cancel some first': 'err.tooManyOut',
  'That player has too many open requests': 'err.theirRequests',
  'You can only invite friends': 'err.onlyFriends',
  'Invite friends before the round starts or between rounds': 'err.inviteTiming',
  'You can only ask for a rematch with people you played with in the last 10 minutes': 'err.rematchWindow'
};
const ROOM_FULL = /^Room is full \(max \d+ players\)$/;

export function tServer(message) {
  if (!message || typeof message !== 'string') return message;
  const trimmed = message.trim().replace(/[.!]+$/, '');
  const key = SERVER_ERRORS[trimmed] || (ROOM_FULL.test(trimmed) ? 'err.roomFull' : null);
  return key ? t(key) : message;
}
