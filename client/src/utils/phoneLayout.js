// When the installed app is opened on a phone whose browser has "Desktop site"
// switched on, the browser ignores the viewport meta and lays the page out at
// about 980px wide. Media queries then pick the desktop layout and everything
// renders tiny. There is no API to turn desktop mode off, so the app compensates:
// it zooms the root so the layout width matches a phone, and adds classes that
// turn on the same rules the width-based media queries would have (the build
// duplicates every `@media (max-width: Npx)` block under `html.phone-N`, see
// vite.config.js). Viewport units in CSS divide by --zoom to stay correct.
//
// It runs in the installed app and in browser tabs on phones (a game is not
// usable at 980px on a phone); the "Phone layout" setting in the menu can
// force it on or switch it off.
import { useSyncExternalStore } from 'react';
import { getSetting, SETTINGS_EVENT } from './settings';

// Must list every `@media (max-width: Npx)` value used in the CSS, or that
// block never applies in desktop-site mode.
export const PHONE_BREAKPOINTS = [360, 380, 400, 420, 440, 480, 500, 520, 560, 600, 640, 700, 720, 768, 820, 900, 980, 1024];

const PORTRAIT_TARGET = 412;     // typical phone CSS width
const MAX_PHYSICAL_WIDTH = 1500; // phones top out around 1440 physical px on the short side
const MAX_CSS_SHORT_SIDE = 600;  // anything wider on the short side is a tablet
const DESKTOP_MODE_RATIO = 1.25; // layout width this much wider than the screen = desktop mode

const PWA_FLAG = 'bingo_pwa';
const DISPLAY_MODES = ['standalone', 'fullscreen', 'minimal-ui', 'window-controls-overlay'];
const INSTALLED_EVENT = 'bingo:installed-change';

// The manifest starts the app at /?source=pwa. Remember that for this window
// (sessionStorage is per window, so a browser tab never sees it) and drop the
// parameter from the address. Call before the router reads the URL.
export function captureLaunchSource() {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.get('source') !== 'pwa') return;
    try { sessionStorage.setItem(PWA_FLAG, '1'); } catch {}
    url.searchParams.delete('source');
    const search = url.searchParams.toString();
    window.history.replaceState(window.history.state, '', url.pathname + (search ? `?${search}` : '') + url.hash);
  } catch {}
}

function displayModeMatches() {
  try {
    return DISPLAY_MODES.some(m => window.matchMedia(`(display-mode: ${m})`).matches);
  } catch {
    return false;
  }
}

// True when the page runs as the installed app (home-screen PWA, TWA, or a
// desktop app window), whatever the browser's display settings are.
export function isInstalledApp() {
  if (typeof window === 'undefined') return false;
  if (displayModeMatches()) return true;
  if (window.navigator.standalone === true) return true;
  try {
    if (typeof document !== 'undefined' && (document.referrer || '').startsWith('android-app://')) return true;
  } catch {}
  try {
    if (sessionStorage.getItem(PWA_FLAG) === '1') return true;
  } catch {}
  return false;
}

function subscribeInstalled(cb) {
  window.addEventListener(INSTALLED_EVENT, cb);
  return () => window.removeEventListener(INSTALLED_EVENT, cb);
}

// React hook: re-renders when the display mode changes (e.g. a tab is moved
// into the app window after installing).
export function useIsInstalledApp() {
  return useSyncExternalStore(subscribeInstalled, isInstalledApp, () => false);
}

function isTouchDevice() {
  try {
    return (navigator.maxTouchPoints || 0) > 0 && window.matchMedia('(pointer: coarse)').matches;
  } catch {
    return false;
  }
}

// Screen width in CSS px for the current orientation. Android reports
// screen.width per orientation, iOS always reports portrait, so derive it.
function screenWidthForOrientation() {
  const sw = window.screen?.width || 0;
  const sh = window.screen?.height || 0;
  if (!sw || !sh) return 0;
  const landscape = window.innerWidth > window.innerHeight;
  return landscape ? Math.max(sw, sh) : Math.min(sw, sh);
}

function looksLikePhone() {
  if (!isTouchDevice()) return false;
  const sw = window.screen?.width || 0;
  const sh = window.screen?.height || 0;
  const cssShort = Math.min(sw, sh);
  if (cssShort <= 0) return false;
  const dpr = window.devicePixelRatio || 1;
  return cssShort <= MAX_CSS_SHORT_SIDE || cssShort * dpr <= MAX_PHYSICAL_WIDTH;
}

// Chrome's desktop-site mode swaps the user agent for a desktop Linux one but
// leaves navigator.platform (and on most builds the UA client hints platform)
// saying ARM / Android. A touch device with that mismatch is a phone or tablet
// asking for the desktop site.
function uaClaimsDesktopOnArm() {
  try {
    const ua = navigator.userAgent || '';
    if (/Android|iPhone|iPad|Mobile/i.test(ua)) return false;
    const platform = (navigator.platform || '').toLowerCase();
    const hintPlatform = (navigator.userAgentData?.platform || '').toLowerCase();
    return /arm|aarch64/.test(platform) || hintPlatform === 'android';
  } catch {
    return false;
  }
}

// The layout viewport is much wider than the screen: the browser is in
// desktop-site mode. Some builds also report the 980px desktop width as the
// screen width, so a desktop user agent on an ARM touch device counts too.
function inDesktopMode() {
  const screenW = screenWidthForOrientation();
  if (screenW > 0 && window.innerWidth > screenW * DESKTOP_MODE_RATIO) return true;
  if (window.innerWidth > 600 && uaClaimsDesktopOnArm()) return true;
  if (screenW <= 0) return window.innerWidth > 600;
  return false;
}

// Short side of the device in CSS px when it can be trusted. When the screen
// reports the desktop width too, fall back to the typical phone width.
function phoneTargetWidth(portrait) {
  const screenW = screenWidthForOrientation();
  const spoofed = screenW <= 0 || screenW >= window.innerWidth * 0.9;
  if (!spoofed) return Math.min(1024, Math.max(320, Math.round(screenW)));
  return portrait
    ? PORTRAIT_TARGET
    : Math.min(915, Math.round(PORTRAIT_TARGET * (window.innerWidth / window.innerHeight)));
}

function layoutPreference() {
  const v = getSetting('phoneLayout');
  return v === 'on' || v === 'off' ? v : 'auto';
}

export function getLayoutZoom() {
  if (typeof window === 'undefined') return 1;
  const v = parseFloat(document.documentElement.style.getPropertyValue('--zoom'));
  return Number.isFinite(v) && v > 0 ? v : 1;
}

function clearPhoneLayout(root) {
  root.classList.remove('force-phone');
  PHONE_BREAKPOINTS.forEach(n => root.classList.remove(`phone-${n}`));
  root.style.removeProperty('--zoom');
  root.style.zoom = '';
}

export function applyPhoneLayout() {
  if (typeof window === 'undefined') return;
  const root = document.documentElement;
  const installed = isInstalledApp();
  root.classList.toggle('standalone', installed);

  // A game on a phone should always lay out as a phone, so this applies in a
  // browser tab as well as in the installed app (an install made before this
  // build may open without any display-mode signal). The menu setting can
  // force it on, or turn it off for players who want the desktop site.
  const pref = layoutPreference();
  const phoneish = looksLikePhone() || (isTouchDevice() && uaClaimsDesktopOnArm());
  const wanted = pref === 'on'
    ? phoneish && window.innerWidth > 600
    : pref === 'auto' && phoneish && inDesktopMode();
  if (!wanted) {
    clearPhoneLayout(root);
    return;
  }

  const portrait = window.innerHeight >= window.innerWidth;
  const target = phoneTargetWidth(portrait);
  const zoom = Math.round((window.innerWidth / target) * 1000) / 1000;
  if (zoom <= 1) {
    clearPhoneLayout(root);
    return;
  }

  root.classList.add('force-phone');
  PHONE_BREAKPOINTS.forEach(n => root.classList.toggle(`phone-${n}`, target <= n));
  root.style.setProperty('--zoom', String(zoom));
  root.style.zoom = String(zoom);
}

export function installPhoneLayout() {
  if (typeof window === 'undefined') return;
  captureLaunchSource();
  applyPhoneLayout();
  let timer = null;
  const rerun = () => {
    clearTimeout(timer);
    timer = setTimeout(applyPhoneLayout, 120);
  };
  const onModeChange = () => {
    rerun();
    try { window.dispatchEvent(new Event(INSTALLED_EVENT)); } catch {}
  };
  window.addEventListener('resize', rerun);
  window.addEventListener('orientationchange', rerun);
  window.addEventListener(SETTINGS_EVENT, (e) => {
    if (!e.detail || e.detail.name === 'phoneLayout') applyPhoneLayout();
  });
  DISPLAY_MODES.forEach((m) => {
    try {
      window.matchMedia(`(display-mode: ${m})`).addEventListener('change', onModeChange);
    } catch {}
  });
}
