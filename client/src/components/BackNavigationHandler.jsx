import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useGame } from '../context/GameContext';
import { isInstalledApp } from '../utils/phoneLayout';
import { openOverlayCount } from '../hooks/useBackClosable';
import ConfirmModal from './ConfirmModal';
import { t } from '../i18n';

// Overlays (the app menu and anything opened from it) listen for this
// cancelable event; calling preventDefault() means "I closed myself".
export const OVERLAY_BACK_EVENT = 'bingo:overlay-back';
// An overlay that opens dispatches this so Back is caught even on a page that
// normally lets Back through (the home page in a browser tab).
export const OVERLAY_OPEN_EVENT = 'bingo:overlay-open';
// Sent when an overlay closes (any way). If that left a guard that was pushed
// only for the overlay, the handler steps back over it.
export const OVERLAY_CLOSE_EVENT = 'bingo:overlay-close';

// True while the player is leaving the app through Exit. Pages that redirect
// or auto-join on load (an invite link at the start of history) stand down.
export function isAppExiting() {
  return Boolean(typeof window !== 'undefined' && window.__BINGO_EXITING__);
}

const isGuardState = (state) => Boolean(state && state.bingoGuard);

// Chrome on Android sends the system Back gesture to an open CloseWatcher
// before it touches history. History guards are unreliable there: an entry
// pushed without a fresh tap (on launch, or right after a Back) is marked
// skippable by Chrome's history-manipulation intervention, so Back jumps
// over it and closes the app or lands on an older page. A CloseWatcher needs
// no history entry and no tap, and keeps history.length at 1 on a fresh
// launch so Exit can really close the app with window.close().
const USE_CLOSE_WATCHER = typeof window !== 'undefined'
  && typeof window.CloseWatcher === 'function'
  && /Android/i.test((typeof navigator !== 'undefined' && navigator.userAgent) || '');

// The home page in a browser tab is an ordinary web page: Back goes back.
// Everywhere else (and on the home page of the installed app) Back is caught.
function routeWantsGuard(pathname) {
  if (pathname === '/') return isInstalledApp();
  return true;
}

// The guard entry copies the router's state so the router sees the same
// location (key, idx, state) whether it lands on the guard or the real entry.
function pushGuard() {
  try {
    window.history.pushState({ ...(window.history.state || {}), bingoGuard: true }, '');
  } catch {}
}

export default function BackNavigationHandler() {
  const location = useLocation();
  const navigate = useNavigate();
  const { showLeaveModal, setShowLeaveModal, showNotif } = useGame();
  const [modalConfig, setModalConfig] = useState(null);

  // Latest values for the single popstate listener.
  const latest = useRef({});
  latest.current = { showLeaveModal, setShowLeaveModal, showNotif, modalConfig, navigate };

  // Whether the current history entry is one of our guards.
  const onGuard = useRef(false);
  // Set while leaving the app so Back is no longer intercepted.
  const exiting = useRef(null); // { at: timestamp } or null
  const exitTimer = useRef(null);
  // A guard pushed only because an overlay opened on a page that normally
  // lets Back through (home page in a browser tab).
  const overlayGuard = useRef(false);
  // Our own history.back() over such a guard; the next popstate is ignored.
  const ignorePop = useRef(false);
  // CloseWatcher mode: the armed watcher, the Back handler it calls, and the
  // time of the last Escape key (Escape also fires a CloseWatcher, but
  // overlays already close themselves on Escape).
  const watcher = useRef(null);
  const onWatcherBack = useRef(null);
  const lastEscape = useRef(0);
  // Admin portal: its sections live in the URL hash (#games, #support). A hash
  // typed or followed by a link moves within the page, not Back to home.
  // The URL before this popstate: kept by the popstate listener itself and by
  // an effect after each route change (never during render, which can run first).
  const adminUrl = useRef(typeof window !== 'undefined' ? window.location.pathname + window.location.hash : '');
  useEffect(() => { adminUrl.current = window.location.pathname + window.location.hash; }, [location.key]);

  const disarmWatcher = useCallback(() => {
    const w = watcher.current;
    watcher.current = null;
    try { w?.destroy(); } catch {}
  }, []);

  const ensureGuard = useCallback((force = false) => {
    if (exiting.current) return;
    if (!force && !routeWantsGuard(window.location.pathname)) return;
    if (USE_CLOSE_WATCHER) {
      if (watcher.current) return;
      try {
        const w = new window.CloseWatcher();
        w.onclose = () => {
          if (watcher.current !== w) return;
          watcher.current = null;
          if (exiting.current) return;
          if (Date.now() - lastEscape.current < 500) { ensureGuard(); return; }
          onWatcherBack.current?.();
        };
        watcher.current = w;
      } catch {}
      return;
    }
    if (isGuardState(window.history.state)) { onGuard.current = true; return; }
    pushGuard();
    onGuard.current = true;
    if (force && !routeWantsGuard(window.location.pathname)) overlayGuard.current = true;
  }, []);

  // After every route change: re-arm the guard, and end an earlier exit
  // attempt once the player has moved on by themselves.
  useEffect(() => {
    onGuard.current = isGuardState(window.history.state);
    if (exiting.current) {
      // The first change after Exit is our own jump to the first entry; keep
      // standing down for that one. Any later change is the player's.
      if (!exiting.current.landed && Date.now() - exiting.current.at < 1500) {
        exiting.current.landed = true;
        return;
      }
      exiting.current = null;
      window.__BINGO_EXITING__ = false;
    }
    overlayGuard.current = false;
    // A page that lets Back through (home page in a browser tab) drops a
    // watcher left over from the previous page.
    if (USE_CLOSE_WATCHER && !routeWantsGuard(location.pathname) && openOverlayCount() === 0) disarmWatcher();
    ensureGuard();
  }, [location.pathname, location.key, ensureGuard, disarmWatcher]);

  const leaveApp = useCallback(() => {
    exiting.current = { at: Date.now(), landed: false };
    // Pages that auto-join from ?room= or redirect on load stand down while
    // we jump back to the first entry (which may be an invite link).
    window.__BINGO_EXITING__ = true;
    const wasOnGuard = onGuard.current;
    onGuard.current = false;
    disarmWatcher();
    try {
      if (window.history.length <= 1) {
        // Only one entry (a fresh launch in CloseWatcher mode): window.close()
        // below is allowed to close the app.
      } else if (window.history.length >= 50) {
        // Browsers cap history.length at 50, so the first entry can no longer
        // be located: stay here with the guards off and let Back do the rest.
        exiting.current.landed = true;
        if (wasOnGuard && isGuardState(window.history.state)) window.history.back();
      } else {
        // Drop any forward entries so history.length - 1 is exactly how far
        // back the first entry of this session is, then jump there. One more
        // system Back from the first entry closes the app.
        window.history.pushState({ ...(window.history.state || {}), bingoGuard: false }, '');
        const steps = window.history.length - 1;
        if (steps > 0) window.history.go(-steps);
      }
    } catch {}
    try { window.close(); } catch {}
    clearTimeout(exitTimer.current);
    exitTimer.current = setTimeout(() => {
      if (document.visibilityState === 'hidden') return;
      latest.current.showNotif?.(t('back.again'), 'info', 4000);
    }, 400);
  }, [disarmWatcher]);

  useEffect(() => {
    // One Back press that reached a guard (history entry or CloseWatcher).
    const handleBack = () => {
      overlayGuard.current = false;

      const rearm = () => ensureGuard();
      const { showLeaveModal: leaveOpen, setShowLeaveModal: setLeaveOpen, modalConfig: confirmOpen, navigate: nav } = latest.current;

      // 1. The most recently opened overlay (sheet, popup, menu) closes
      // first. If another one stays open, keep a guard for it.
      const overlaysOpen = openOverlayCount();
      const overlayEvent = new CustomEvent(OVERLAY_BACK_EVENT, { cancelable: true });
      if (!window.dispatchEvent(overlayEvent)) { ensureGuard(overlaysOpen > 1); return; }

      // 2. An open leave/exit prompt closes on Back.
      if (leaveOpen) { setLeaveOpen(false); rearm(); return; }
      if (confirmOpen) { setModalConfig(null); rearm(); return; }

      const pathname = window.location.pathname;

      // Admin portal: return to home.
      if (pathname.startsWith('/sys-admin')) { nav('/'); return; }

      // In a match or card setup: ask before leaving the room.
      if (pathname === '/game' || pathname === '/board-setup') {
        setLeaveOpen(true);
        rearm();
        return;
      }

      // Lobby: a sub-form goes back to the mode list, otherwise ask.
      if (pathname === '/lobby') {
        rearm();
        const lobbyEvent = new CustomEvent('bingo:lobby-back', { cancelable: true });
        if (!window.dispatchEvent(lobbyEvent)) return;
        setModalConfig({
          title: t('back.lobbyTitle'),
          message: t('back.lobbyText'),
          confirmText: t('back.leave'),
          cancelText: t('back.stay'),
          confirmVariant: 'danger',
          onConfirm: () => {
            setModalConfig(null);
            nav('/');
          }
        });
        return;
      }

      if (pathname === '/how-to-play' || pathname === '/legal' || pathname === '/help') { nav('/'); return; }

      // Home page of the installed app: ask before closing.
      if (pathname === '/' && isInstalledApp()) {
        rearm();
        setModalConfig({
          title: t('back.appTitle'),
          message: t('back.appText'),
          confirmText: t('back.exit'),
          cancelText: t('back.stay'),
          confirmVariant: 'danger',
          onConfirm: () => {
            setModalConfig(null);
            leaveApp();
          }
        });
        return;
      }

      // Anything else (home page in a browser tab after an overlay was
      // dismissed by other means): the guard was consumed, nothing to do.
      rearm();
    };
    onWatcherBack.current = handleBack;

    const onPopState = () => {
      const fromGuard = onGuard.current;
      onGuard.current = isGuardState(window.history.state);

      const { pathname, hash } = window.location;
      const prevAdmin = adminUrl.current;
      adminUrl.current = pathname + hash;
      if (pathname.startsWith('/sys-admin') && prevAdmin.startsWith(pathname) && prevAdmin !== pathname + hash) {
        if (fromGuard) ensureGuard();
        return;
      }

      // Our own step back over a guard left by an overlay closed with X.
      if (ignorePop.current) { ignorePop.current = false; return; }
      if (exiting.current) return;
      // A normal history move (e.g. Back from the home page in a browser tab
      // into an earlier page of the app): let the router handle it.
      if (!fromGuard) return;
      handleBack();
    };

    // An overlay asked for a guard on a page that does not normally keep one.
    const onOverlayOpen = () => ensureGuard(true);

    // An overlay closed by X, scrim or Escape on such a page: its guard is
    // still the current entry, so step back over it (and ignore that pop).
    const onOverlayClose = () => {
      if (USE_CLOSE_WATCHER) {
        setTimeout(() => {
          if (openOverlayCount() > 0 || routeWantsGuard(window.location.pathname)) return;
          disarmWatcher();
        }, 0);
        return;
      }
      setTimeout(() => {
        if (openOverlayCount() > 0 || !overlayGuard.current || exiting.current) return;
        if (routeWantsGuard(window.location.pathname)) return;
        if (!isGuardState(window.history.state)) { overlayGuard.current = false; return; }
        overlayGuard.current = false;
        ignorePop.current = true;
        try { window.history.back(); } catch { ignorePop.current = false; }
      }, 0);
    };

    const onKeyDown = (e) => { if (e.key === 'Escape') lastEscape.current = Date.now(); };

    window.addEventListener('popstate', onPopState);
    window.addEventListener(OVERLAY_OPEN_EVENT, onOverlayOpen);
    window.addEventListener(OVERLAY_CLOSE_EVENT, onOverlayClose);
    if (USE_CLOSE_WATCHER) window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener(OVERLAY_OPEN_EVENT, onOverlayOpen);
      window.removeEventListener(OVERLAY_CLOSE_EVENT, onOverlayClose);
      window.removeEventListener('keydown', onKeyDown, true);
      onWatcherBack.current = null;
      clearTimeout(exitTimer.current);
    };
  }, [ensureGuard, leaveApp, disarmWatcher]);

  // Drop the watcher when the handler unmounts.
  useEffect(() => disarmWatcher, [disarmWatcher]);

  return (
    <ConfirmModal
      isOpen={Boolean(modalConfig)}
      title={modalConfig?.title}
      message={modalConfig?.message}
      confirmText={modalConfig?.confirmText}
      cancelText={modalConfig?.cancelText}
      confirmVariant={modalConfig?.confirmVariant}
      onConfirm={modalConfig?.onConfirm}
      onCancel={() => setModalConfig(null)}
    />
  );
}
