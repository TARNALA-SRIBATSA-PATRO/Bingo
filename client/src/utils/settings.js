// Small player preferences kept in localStorage. Components read with
// getSetting / useSetting and write with setSetting; a window event keeps
// every open component in step.
import { useEffect, useState } from 'react';

const KEY = 'bingo_settings_v1';
const EVENT = 'bingo:settings-change';

export const DEFAULT_SETTINGS = {
  // In-game guide that suggests the next step and which number to call.
  coach: false,
  // 'auto' fixes the layout when a phone browser is in desktop-site mode,
  // 'on' always lays out as a phone on touch phones, 'off' never interferes.
  phoneLayout: 'auto',
  // Turn alerts: pushes in every game (your turn, rematch, match found, room waiting) while the app is in the background.
  turnNotify: false,
  // Short vibrations for your turn, marks, lines, bingo and reactions (utils/haptics.js).
  vibration: true,
  // Card look: 'classic' | 'felt' | 'paper' | 'night' | 'contrast' (utils/cardTheme.js).
  cardTheme: 'classic',
  // Interface language: 'en' | 'hi' (src/i18n). The first run picks Hindi when the browser asks for it.
  lang: 'en',
};

export const SETTINGS_EVENT = EVENT;

function readAll() {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return { ...DEFAULT_SETTINGS, ...(parsed && typeof parsed === 'object' ? parsed : {}) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function getSetting(name) {
  return readAll()[name];
}

export function setSetting(name, value) {
  const next = { ...readAll(), [name]: value };
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch {}
  try { window.dispatchEvent(new CustomEvent(EVENT, { detail: { name, value } })); } catch {}
}

export function useSetting(name) {
  const [value, setValue] = useState(() => getSetting(name));
  useEffect(() => {
    const sync = () => setValue(getSetting(name));
    window.addEventListener(EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, [name]);
  return [value, (v) => setSetting(name, v)];
}
