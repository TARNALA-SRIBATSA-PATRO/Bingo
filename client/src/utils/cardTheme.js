// Card themes: the look of the 5x5 card on the setup and game screens. The chosen theme is a
// class on <html> (card-theme-<id>); styles/cardThemes.css remaps the App.css tokens inside the
// card only. Some themes unlock with wins on this device (utils/stats.js); daily play streak
// milestones add bonus wins (utils/streak.js). The Invite theme is a reward from the server
// (utils/rewards.js): someone who joined your room finished a round with you.
// Importing this module applies the saved theme and keeps it in step with the setting.
import { getSetting, setSetting, SETTINGS_EVENT } from './settings';
import { getTotalWins, STATS_EVENT } from './stats';
import { getStreak, STREAK_EVENT } from './streak';
import { hasReward, REWARDS_EVENT } from './rewards';
import {
  FESTIVAL_THEMES, festivalThemeStatus, festivalThemeDesc, offeredEventTheme, setEventThemeDeclined, EVENT_CHANGE
} from './seasonalEvent';
import '../styles/cardThemes.css';
import { t } from '../i18n/index.js';
import '../styles/festivalThemes.css';

export const CARD_THEMES = [
  { id: 'classic', label: 'Classic', winsNeeded: 0, desc: 'The bingo hall card' },
  { id: 'contrast', label: 'High contrast', winsNeeded: 0, desc: 'Strong edges and bright numbers' },
  { id: 'felt', label: 'Felt', winsNeeded: 5, desc: 'Deep green table felt' },
  { id: 'paper', label: 'Paper', winsNeeded: 15, desc: 'A printed paper card' },
  { id: 'night', label: 'Night', winsNeeded: 30, desc: 'Cool blue for late rounds' },
  { id: 'invite', label: 'Invite', winsNeeded: 0, reward: 'invite', desc: 'Warm coral, for bringing a friend' },
  // Festival themes (utils/seasonalEvent.js): free while their event runs, kept for good once the
  // event goal is met, and not listed otherwise (see isThemeListed).
  ...FESTIVAL_THEMES.map(t => ({ id: t.id, label: t.label, winsNeeded: 0, festival: true, get desc() { return festivalThemeDesc(t.id); } }))
];

// Festival themes only show in the picker while they can be used.
export function isThemeListed(theme) {
  return Boolean(theme) && (!theme.festival || Boolean(festivalThemeStatus(theme.id)));
}

// Wins that count toward themes: rounds won plus the play streak bonus.
export function themeWins() {
  let bonus = 0;
  try { bonus = getStreak().bonusWins; } catch {}
  return getTotalWins() + bonus;
}

export function isThemeUnlocked(theme, wins = themeWins()) {
  if (!theme) return false;
  if (theme.festival) return Boolean(festivalThemeStatus(theme.id));
  if (theme.reward) return hasReward(theme.reward);
  return wins >= theme.winsNeeded;
}

// What a locked theme needs, in words.
export function themeLockText(theme, wins = themeWins()) {
  if (!theme) return '';
  if (theme.reward === 'invite') return t('theme.lockInvite');
  if (theme.festival) return t('theme.lockFestival');
  return t('theme.lockWins', { needed: theme.winsNeeded, have: Math.min(wins, theme.winsNeeded) });
}

// The theme actually in use: the saved one when it exists and is unlocked, Classic otherwise.
// While a festival event runs, a player on Classic gets the event's theme unless they switched
// back to Classic during the event; any other saved theme is left alone.
export function activeCardTheme() {
  const id = getSetting('cardTheme');
  const theme = CARD_THEMES.find(t => t.id === id);
  const chosen = theme && isThemeUnlocked(theme) ? theme.id : 'classic';
  return chosen === 'classic' ? offeredEventTheme() || 'classic' : chosen;
}

export function setCardTheme(id) {
  const theme = CARD_THEMES.find(t => t.id === id);
  if (!theme || !isThemeUnlocked(theme)) return false;
  setEventThemeDeclined(id === 'classic');
  setSetting('cardTheme', id);
  return true;
}

function apply() {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const active = activeCardTheme();
  for (const t of CARD_THEMES) root.classList.toggle(`card-theme-${t.id}`, t.id === active && t.id !== 'classic');
}

if (typeof window !== 'undefined') {
  apply();
  window.addEventListener(SETTINGS_EVENT, apply);
  window.addEventListener(STATS_EVENT, apply); // a reset can lock the theme in use
  window.addEventListener(STREAK_EVENT, apply);
  window.addEventListener(REWARDS_EVENT, apply);
  window.addEventListener(EVENT_CHANGE, apply); // a festival event starts or ends
  window.addEventListener('storage', apply);
}
