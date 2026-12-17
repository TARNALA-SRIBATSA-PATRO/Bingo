import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSetting } from '../utils/settings';
import { canVibrate, haptic } from '../utils/haptics';
import useBackClosable from '../hooks/useBackClosable';
import RouteLoading from './RouteLoading';

// The sheet loads on first open (prefetched when the browser is idle, see utils/prefetch.js).
const ProfileSheet = lazy(() => import('./ProfileSheet'));
import { ChevronRightIcon } from './Icons';
import { useT } from '../i18n';

const OPEN_EVENT = 'bingo:open-profile';

export function openProfile() {
  try { window.dispatchEvent(new Event(OPEN_EVENT)); } catch {}
}

function ProfileIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1" />
    </svg>
  );
}

// "Profile" row for the app menu. onNavigate closes the menu first.
export function ProfileMenuItem({ onNavigate }) {
  const t = useT();
  return (
    <button
      type="button"
      className="app-menu-item"
      onClick={() => { onNavigate?.(); openProfile(); }}
    >
      <ProfileIcon />
      <span>{t('menu.profile')}</span>
      <ChevronRightIcon size={16} className="app-menu-chevron" />
    </button>
  );
}

// The profile sheet itself; mount once next to the menu (it stays mounted while the menu closes).
export function ProfileLayer() {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  useBackClosable(open, close);
  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_EVENT, onOpen);
  }, []);
  // Mounted from the first open on, so its close animation still plays afterwards.
  const [used, setUsed] = useState(false);
  useEffect(() => { if (open) setUsed(true); }, [open]);
  if (!used && !open) return null;
  return createPortal(
    <Suspense fallback={open ? <RouteLoading inline /> : null}>
      <ProfileSheet isOpen={open} onClose={close} />
    </Suspense>,
    document.body
  );
}

// "Vibration" switch; hidden where the device cannot vibrate.
export function VibrationToggle() {
  const [on, setOn] = useSetting('vibration');
  const t = useT();
  if (!canVibrate()) return null;
  return (
    <label className="app-menu-toggle">
      <span className="app-menu-toggle-text">
        <span>{t('menu.vibration')}</span>
        <small>{t('menu.vibrationHint')}</small>
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={on !== false}
        onChange={(e) => { setOn(e.target.checked); if (e.target.checked) setTimeout(() => haptic('turn'), 0); }}
      />
    </label>
  );
}
