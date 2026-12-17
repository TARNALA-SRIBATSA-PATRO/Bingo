import { useState } from 'react';
import { useSocket } from '../context/SocketContext';
import { useGame } from '../context/GameContext';
import { useSetting } from '../utils/settings';
import { openFriends, useIncomingCount, enableDevicePush, notificationPermission } from '../utils/friends';
import { ChevronRightIcon } from './Icons';
import { useT } from '../i18n';

function FriendsIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

// "Friends" row for the app menu. onNavigate closes the menu first.
export function FriendsMenuItem({ onNavigate }) {
  const incoming = useIncomingCount();
  const t = useT();
  return (
    <button
      type="button"
      className="app-menu-item"
      onClick={() => { onNavigate?.(); openFriends(incoming > 0 ? 'requests' : 'friends'); }}
    >
      <FriendsIcon />
      <span>{t('menu.friends')}</span>
      {incoming > 0 && <span className="app-menu-badge" aria-label={t('menu.friendRequests', { count: incoming })}>{incoming}</span>}
      <ChevronRightIcon size={16} className="app-menu-chevron" />
    </button>
  );
}

// "Notify me when it's my turn" switch. Turning it on asks for notification permission (from the
// tap) and links this device's push subscription to the server.
export function TurnNotifyToggle() {
  const { socket } = useSocket() || {};
  const { showNotif } = useGame() || {};
  const [on, setOn] = useSetting('turnNotify');
  const [busy, setBusy] = useState(false);
  const t = useT();
  const supported = notificationPermission() !== 'unsupported';

  const change = async (e) => {
    const next = e.target.checked;
    if (!next) { setOn(false); return; }
    setBusy(true);
    const res = await enableDevicePush(socket);
    setBusy(false);
    if (res.ok) {
      setOn(true);
      return;
    }
    setOn(false);
    if (res.reason === 'denied') showNotif?.(t('notify.blocked'), 'info', 5000);
    else if (res.reason === 'unsupported') showNotif?.(t('notify.unsupported'), 'info', 5000);
    else showNotif?.(t('notify.failed'), 'error', 4000);
  };

  return (
    <label className="app-menu-toggle">
      <span className="app-menu-toggle-text">
        <span>{t('menu.turnAlerts')}</span>
        <small>{supported ? t('menu.turnAlertsHint') : t('menu.notAvailable')}</small>
      </span>
      <input type="checkbox" role="switch" checked={Boolean(on)} disabled={busy || !supported} onChange={change} />
    </label>
  );
}
