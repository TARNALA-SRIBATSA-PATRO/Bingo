// Seasonal festival events (planned on the server, server/seasonalEvents.js). The running event is
// fetched once per app load at most every five minutes (GET /api/event/current, HTTP-cached) and
// kept current by the socket event 'event:update' (components/EventBanner.jsx). It is cached on
// the device so the festival card theme and the goal survive a reload or a lost connection.
//
// Goal progress is counted from this device's finished games between the event's start and end:
// wins and games played in every game (Bingo rounds, utils/stats.js, and the other games,
// play/gameStats.js), lines and fast wins in Bingo (utils/eventCount.js). Meeting the goal keeps
// the festival card theme for good.
import { useEffect, useRef, useState } from 'react';
import { getRoundsBetween, STATS_EVENT } from './stats';
import { getGameResultsBetween, GAME_STATS_EVENT } from '../play/gameStats';
import { countGoal } from './eventCount';
import { settingsFor, modeLabel } from './gameModes';
import { t, tOr, getLang, useLang } from '../i18n/index.js';

const EVENT_KEY = 'bingo_event_v1'; // { event, fetchedAt }
const REWARDS_KEY = 'bingo_event_rewards_v1'; // { themes: [themeId], events: [eventId] }
const DECLINED_KEY = 'bingo_event_theme_declined'; // event id whose theme the player turned off
const FETCH_TTL_MS = 5 * 60 * 1000;
export const EVENT_CHANGE = 'bingo:event-change';

// Festival card themes (colours in styles/festivalThemes.css). Ids match the server allow-list.
export const FESTIVAL_THEMES = [
  { id: 'fest-lights', label: 'Lights', desc: 'Lamp gold on deep brown' },
  { id: 'fest-colours', label: 'Colours', desc: 'Rose and sky on the felt' },
  { id: 'fest-crescent', label: 'Crescent', desc: 'Deep green with gold edges' },
  { id: 'fest-pine', label: 'Pine', desc: 'Pine green with berry edges' },
  { id: 'fest-midnight', label: 'Midnight', desc: 'Midnight blue with gold edges' },
  { id: 'fest-harvest', label: 'Harvest', desc: 'Sunlit gold with leaf green' },
  { id: 'fest-marigold', label: 'Marigold', desc: 'Marigold orange and red' },
  { id: 'fest-tricolour', label: 'Tricolour', desc: 'Saffron, white and green' },
  { id: 'fest-thread', label: 'Thread', desc: 'Rose red with gold thread' }
];
const THEME_IDS = new Set(FESTIVAL_THEMES.map(t => t.id));
const MODES = new Set(['classic', 'blitz', 'pattern', 'speed']);
const GOALS = { wins: 'wins', rounds: 'rounds', lines: 'lines', fastWin: 'fast wins' };

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}
function writeJson(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
}
function emit(detail = {}) {
  try { window.dispatchEvent(new CustomEvent(EVENT_CHANGE, { detail })); } catch {}
}

// Only a well-formed event is used; anything else (an old cache, a bad answer) counts as none.
function sane(ev) {
  if (!ev || typeof ev !== 'object' || typeof ev.id !== 'string') return null;
  if (!Number.isFinite(ev.startsAt) || !Number.isFinite(ev.endsAt) || ev.endsAt <= ev.startsAt) return null;
  if (!THEME_IDS.has(ev.themeId) || !ev.mode || !MODES.has(ev.mode.mode)) return null;
  const g = ev.goal || {};
  if (!GOALS[g.type] || !Number.isInteger(g.target) || g.target < 1) return null;
  const hi = getLang() === 'hi' && ev.hi && typeof ev.hi === 'object' ? ev.hi : null;
  return {
    id: ev.id,
    name: String((hi && hi.name) || ev.name || ''),
    festivalName: String(ev.festivalName || ''),
    startsAt: ev.startsAt,
    endsAt: ev.endsAt,
    endDate: String(ev.endDate || ''),
    themeId: ev.themeId,
    mode: { mode: ev.mode.mode, pattern: ev.mode.pattern || null },
    goal: { type: g.type, target: g.target, maxCalls: Number.isInteger(g.maxCalls) ? g.maxCalls : null },
    reward: { themeId: THEME_IDS.has(ev.reward?.themeId) ? ev.reward.themeId : ev.themeId },
    copy: { banner: String((hi && hi.banner) || ev.copy?.banner || ''), goalText: String((hi && hi.goalText) || ev.copy?.goalText || '') }
  };
}

export function getCurrentEvent(now = Date.now()) {
  const ev = sane(readJson(EVENT_KEY, null)?.event);
  return ev && now >= ev.startsAt && now < ev.endsAt ? ev : null;
}

export function setCurrentEvent(event) {
  const clean = sane(event);
  const prev = readJson(EVENT_KEY, null)?.event ?? null;
  writeJson(EVENT_KEY, { event: clean, fetchedAt: Date.now() });
  if (JSON.stringify(sane(prev)) !== JSON.stringify(clean)) emit();
  grantIfDone();
}

let inflight = null;
// At most one request per five minutes per device; the socket push covers changes in between.
export function refreshEvent({ force = false } = {}) {
  const cached = readJson(EVENT_KEY, null);
  if (!force && cached && Date.now() - (cached.fetchedAt || 0) < FETCH_TTL_MS) return Promise.resolve(getCurrentEvent());
  if (inflight) return inflight;
  inflight = fetch('/api/event/current')
    .then(r => (r.ok ? r.json() : null))
    .then(json => { if (json && json.success) setCurrentEvent(json.event || null); return getCurrentEvent(); })
    .catch(() => getCurrentEvent())
    .finally(() => { inflight = null; });
  return inflight;
}

// ---------------------------------------------------------------------------------------------
// Goal and reward.
// ---------------------------------------------------------------------------------------------
function rewards() {
  const r = readJson(REWARDS_KEY, null);
  return {
    themes: Array.isArray(r?.themes) ? r.themes.filter(t => THEME_IDS.has(t)) : [],
    events: Array.isArray(r?.events) ? r.events.filter(e => typeof e === 'string') : []
  };
}

export function eventProgress(ev) {
  if (!ev) return null;
  const rounds = getRoundsBetween(ev.startsAt, ev.endsAt);
  const g = ev.goal;
  const others = g.type === 'wins' || g.type === 'rounds' ? getGameResultsBetween(ev.startsAt, ev.endsAt) : [];
  const count = countGoal(g, rounds, others);
  const earned = rewards().events.includes(ev.id);
  const shown = Math.min(count, g.target);
  return {
    count: shown,
    target: g.target,
    done: earned || count >= g.target,
    label: t(`event.progress.${GOALS[g.type] ? g.type : 'wins'}`, { count: earned ? g.target : shown, target: g.target })
  };
}

// Called after every recorded round: the first time the goal is met, the theme is kept.
function grantIfDone() {
  const ev = getCurrentEvent();
  if (!ev) return;
  const r = rewards();
  if (r.events.includes(ev.id)) return;
  const p = eventProgress(ev);
  if (!p || p.count < p.target) return;
  writeJson(REWARDS_KEY, {
    themes: [...new Set([...r.themes, ev.reward.themeId])],
    events: [...r.events, ev.id].slice(-50)
  });
  emit({ rewarded: ev.id, themeId: ev.reward.themeId });
}

export function festivalTheme(id) {
  return FESTIVAL_THEMES.find(t => t.id === id) || null;
}

// 'owned' (earned for good), 'event' (free while the event runs) or null (not available).
export function festivalThemeStatus(id) {
  if (rewards().themes.includes(id)) return 'owned';
  const ev = getCurrentEvent();
  return ev && ev.themeId === id ? 'event' : null;
}

// Picker line for a festival theme.
export function festivalThemeDesc(id) {
  const ft = festivalTheme(id);
  const desc = ft ? tOr(`themeDesc.${ft.id}`, ft.desc) : t('theme.festivalCard');
  const status = festivalThemeStatus(id);
  if (status === 'owned') return t('theme.eventReward', { desc });
  const ev = getCurrentEvent();
  if (status === 'event' && ev) return t('theme.freeDuring', { name: ev.name, progress: eventProgress(ev).label });
  return ft ? desc : '';
}

// The event's theme is used on the card while the event runs, unless the player picked another
// theme (any saved choice other than Classic wins) or switched back to Classic during this event.
export function offeredEventTheme() {
  const ev = getCurrentEvent();
  if (!ev) return null;
  let declined = '';
  try { declined = localStorage.getItem(DECLINED_KEY) || ''; } catch {}
  return declined === ev.id ? null : ev.themeId;
}

export function setEventThemeDeclined(declined) {
  const ev = getCurrentEvent();
  if (!ev) return;
  try {
    if (declined) localStorage.setItem(DECLINED_KEY, ev.id);
    else localStorage.removeItem(DECLINED_KEY);
  } catch {}
}

// Room settings for the event's mode, and a short label ("Blitz · 3 lines").
export function eventSettings(ev) {
  return settingsFor(ev?.mode?.mode, ev?.mode?.pattern);
}
export function eventModeLabel(ev) {
  return modeLabel(eventSettings(ev));
}

export function endsLabel(ev, now = Date.now()) {
  if (!ev) return '';
  const left = ev.endsAt - now;
  if (left <= 0) return t('event.ended');
  const hours = Math.ceil(left / 3600000);
  if (hours <= 24) return hours <= 1 ? t('event.endsHour') : t('event.endsHours', { count: hours });
  try {
    // The last day of the event (endsAt is 00:00 IST the day after).
    const date = new Date(ev.endsAt - 1).toLocaleDateString(getLang() === 'hi' ? 'hi-IN' : undefined, { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
    return t('event.until', { date });
  } catch {
    return t('event.endsDays', { count: Math.ceil(left / 86400000) });
  }
}

// The running event and this device's progress; re-renders on changes and when the event ends.
export function useSeasonalEvent() {
  const read = () => {
    const event = getCurrentEvent();
    return { event, progress: eventProgress(event) };
  };
  const [state, setState] = useState(read);
  // The progress label is text: build it again when the language changes.
  const lang = useLang();
  const firstLang = useRef(lang);
  useEffect(() => {
    if (firstLang.current === lang) return;
    firstLang.current = lang;
    setState(read());
  }, [lang]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const sync = () => setState(read());
    window.addEventListener(EVENT_CHANGE, sync);
    window.addEventListener(STATS_EVENT, sync);
    window.addEventListener(GAME_STATS_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(EVENT_CHANGE, sync);
      window.removeEventListener(STATS_EVENT, sync);
      window.removeEventListener(GAME_STATS_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  const endsAt = state.event?.endsAt || 0;
  useEffect(() => {
    if (!endsAt) return undefined;
    const wait = endsAt - Date.now();
    if (wait <= 0) return undefined;
    const t = setTimeout(() => { setState(read()); emit(); }, Math.min(wait + 250, 2 ** 31 - 1));
    return () => clearTimeout(t);
  }, [endsAt]);
  return state;
}

if (typeof window !== 'undefined') {
  window.addEventListener(STATS_EVENT, grantIfDone);
  window.addEventListener(GAME_STATS_EVENT, grantIfDone);
}
