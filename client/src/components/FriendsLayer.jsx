import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { useSocket } from '../context/SocketContext';
import { useGame } from '../context/GameContext';
import { getDeviceId, setFriendCode } from '../utils/identity';
import { getPersistentPlayerNameSync } from '../utils/storageUtils';
import { getSetting, SETTINGS_EVENT } from '../utils/settings';
import {
  OPEN_FRIENDS_EVENT, FRIENDS_CHANGED_EVENT, recordRecentPlayers, setIncomingCount, syncDevicePush
} from '../utils/friends';
import { syncPushLang, currentLang } from '../utils/pushPrefs';
import RouteLoading from './RouteLoading';
import useBackClosable from '../hooks/useBackClosable';
import { watchHeaderBottom } from '../utils/headerInset';
import { t as tr, useT, tServer } from '../i18n';
import './FriendsPanel.css';

// The panel loads on first open (prefetched when the browser is idle, see utils/prefetch.js).
const FriendsPanel = lazy(() => import('./FriendsPanel'));

const INVITE_SHOW_MS = 60 * 1000;
// On the card setup and game screens the invite is a compact strip under the header (the header's
// Leave, menu and sound buttons stay free) and goes sooner, so it does not sit over the card.
const ROOM_SCREENS = ['/game', '/board-setup'];
const ROOM_INVITE_SHOW_MS = 15 * 1000;

// App-wide friends plumbing, mounted once in App: says hello to the server on every connect,
// reports when the app goes to the background, records recent players, shows room invites, and
// hosts the Friends panel (opened with openFriends() from anywhere).
export default function FriendsLayer() {
  const { socket, connected } = useSocket() || {};
  const { playerName, roomData, playerId, joinRoom, showNotif } = useGame() || {};
  const navigate = useNavigate();
  const tx = useT();
  const { pathname } = useLocation();
  const onRoomScreen = ROOM_SCREENS.includes(pathname);
  const [inviteTop, setInviteTop] = useState(null);
  const [panel, setPanel] = useState({ open: false, tab: 'friends' });
  const [invite, setInvite] = useState(null); // { fromName, roomId, at }
  const [joining, setJoining] = useState(false);
  const latest = useRef({});
  latest.current = { playerName, roomData, showNotif };

  const name = (playerName || getPersistentPlayerNameSync() || '').trim();

  // Hello on every connect and whenever the name changes.
  useEffect(() => {
    if (!socket) return undefined;
    const hello = () => {
      socket.emit('presence:hello', {
        deviceId: getDeviceId(),
        name: (latest.current.playerName || getPersistentPlayerNameSync() || '').trim().slice(0, 24),
        hidden: document.visibilityState === 'hidden',
        turnPush: Boolean(getSetting('turnNotify')),
        lang: currentLang()
      }, (res) => {
        if (!res || !res.success) return;
        setFriendCode(res.code);
        setIncomingCount(res.incoming || 0);
        syncDevicePush(socket);
      });
    };
    socket.on('connect', hello);
    if (socket.connected) hello();
    return () => socket.off('connect', hello);
  }, [socket, name]);

  // Broadcast pushes (admin, events, new games intro) use the language stored with the
  // subscription: send it once per language for this device.
  useEffect(() => {
    const t = setTimeout(() => { syncPushLang().catch(() => {}); }, 3000);
    return () => clearTimeout(t);
  }, []);

  // Foreground / background, so the server knows when a push is needed.
  useEffect(() => {
    if (!socket) return undefined;
    const report = () => socket.emit('presence:visibility', { hidden: document.visibilityState === 'hidden' }, () => {});
    document.addEventListener('visibilitychange', report);
    window.addEventListener('pagehide', report);
    return () => {
      document.removeEventListener('visibilitychange', report);
      window.removeEventListener('pagehide', report);
    };
  }, [socket]);

  // The "Turn alerts" setting and the app language follow the device to the server: pushes for
  // every game are written in the device's language.
  useEffect(() => {
    if (!socket) return undefined;
    const onSetting = (e) => {
      if (e?.detail?.name === 'lang') {
        socket.emit('presence:prefs', { lang: currentLang() }, () => {});
        syncPushLang().catch(() => {});
        return;
      }
      if (e?.detail?.name !== 'turnNotify') return;
      socket.emit('presence:prefs', { turnPush: Boolean(e.detail.value) }, () => {});
    };
    window.addEventListener(SETTINGS_EVENT, onSetting);
    return () => window.removeEventListener(SETTINGS_EVENT, onSetting);
  }, [socket]);

  // Live friend events.
  useEffect(() => {
    if (!socket) return undefined;
    const refreshCount = () => {
      socket.emit('friends:list', {}, (res) => {
        if (res && res.success) setIncomingCount(res.incoming?.length || 0);
      });
    };
    const onChanged = (msg = {}) => {
      const notify = latest.current.showNotif;
      if (msg.kind === 'request' && msg.name) notify?.(tr('friends.gotRequest', { name: msg.name }), 'info', 5000);
      if (msg.kind === 'accepted' && msg.name) notify?.(tr('friends.gotAccepted', { name: msg.name }), 'success', 5000);
      if (msg.kind !== 'presence') refreshCount();
      try { window.dispatchEvent(new Event(FRIENDS_CHANGED_EVENT)); } catch {}
    };
    const onInvite = (msg = {}) => {
      const roomId = String(msg.roomId || '').toUpperCase();
      if (!/^[A-Z0-9]{3,12}$/.test(roomId)) return;
      if (latest.current.roomData?.id === roomId) return;
      // rematch: from someone you just played with (server/roomExtras.js), not necessarily a friend.
      // gameId: an invite to a Khelo game room (server/gameRooms.js), opened at /play/<game>/room/<code>.
      const gameId = typeof msg.gameId === 'string' && /^[a-z0-9]{2,20}$/.test(msg.gameId) ? msg.gameId : null;
      setInvite({ fromName: String(msg.fromName || tr('friends.aFriend')).slice(0, 24), roomId, gameId, at: Date.now(), rematch: msg.rematch === true });
    };
    socket.on('friends:changed', onChanged);
    socket.on('friends:invite', onInvite);
    return () => {
      socket.off('friends:changed', onChanged);
      socket.off('friends:invite', onInvite);
    };
  }, [socket]);

  // Invites expire from view after a minute.
  useEffect(() => {
    if (!invite) return undefined;
    const showMs = onRoomScreen ? ROOM_INVITE_SHOW_MS : INVITE_SHOW_MS;
    const t = setTimeout(() => setInvite(null), Math.max(0, invite.at + showMs - Date.now()));
    return () => clearTimeout(t);
  }, [invite, onRoomScreen]);

  // Sit just under the screen's header (room bar, or the Back and menu buttons elsewhere), measured
  // so it follows any header height and never covers a header control.
  useLayoutEffect(() => {
    if (!invite) { setInviteTop(null); return undefined; }
    return watchHeaderBottom((b) => setInviteTop(b > 0 ? b + 6 : null));
  }, [invite, onRoomScreen, pathname]);

  // Remember the people in multiplayer rooms (never bots).
  useEffect(() => {
    if (roomData && !roomData.isBot) recordRecentPlayers(roomData, playerId);
  }, [roomData, playerId]);

  // Open the panel on request, and from a friend-request notification (/?friends=1).
  useEffect(() => {
    const onOpen = (e) => setPanel({ open: true, tab: e?.detail?.tab || 'friends' });
    window.addEventListener(OPEN_FRIENDS_EVENT, onOpen);
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('friends') === '1') {
        params.delete('friends');
        const qs = params.toString();
        window.history.replaceState(window.history.state, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`);
        setPanel({ open: true, tab: 'requests' });
      }
    } catch {}
    return () => window.removeEventListener(OPEN_FRIENDS_EVENT, onOpen);
  }, []);

  // A notification click whose window could not be navigated by the service worker.
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.serviceWorker) return undefined;
    const onMessage = (e) => {
      const url = e?.data?.type === 'BINGO_NAVIGATE' ? e.data.url : null;
      if (typeof url === 'string' && url.startsWith('/') && !url.startsWith('//')) window.location.assign(url);
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, []);

  const closePanel = useCallback(() => setPanel(p => ({ ...p, open: false })), []);
  const dismissInvite = useCallback(() => setInvite(null), []);
  // Back dismisses the invite banner like any other overlay.
  useBackClosable(Boolean(invite), dismissInvite);

  const inRound = Boolean(roomData && !roomData.isBot && roomData.status === 'playing'
    && (roomData.turnOrder || []).includes(playerId));

  const acceptInvite = () => {
    if (!invite) return;
    const code = invite.roomId;
    if (invite.gameId) {
      setInvite(null);
      navigate(`/play/${invite.gameId}/room/${encodeURIComponent(code)}`);
      return;
    }
    if (!name || !joinRoom) {
      setInvite(null);
      navigate(`/lobby?room=${encodeURIComponent(code)}`);
      return;
    }
    setJoining(true);
    joinRoom(name, code, (res) => {
      setJoining(false);
      setInvite(null);
      if (!res || !res.success) showNotif?.(res?.error ? tServer(res.error) : tr('lobby.errJoin'), 'error', 5000);
    });
  };

  return (
    <>
      {panel.open && (
        <Suspense fallback={<RouteLoading inline />}>
          <FriendsPanel open={panel.open} initialTab={panel.tab} onClose={closePanel} />
        </Suspense>
      )}
      {/* Hidden while the connection is down: joining needs it, and the room screens show their reconnecting line in that slot. */}
      {invite && connected !== false && createPortal(
        <div
          className={`friend-invite${onRoomScreen ? ' is-compact' : ''}`}
          style={inviteTop != null ? { top: `${inviteTop}px` } : undefined}
          role="alertdialog" aria-live="assertive" aria-label={tx('invite.label')}>
          <p>
            {tx(invite.rematch ? 'invite.rematch' : 'invite.invited', { name: invite.fromName, room: invite.roomId })}
            {inRound && <small>{tx('invite.leavesRound')}</small>}
          </p>
          <div className="friend-invite-actions">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setInvite(null)} disabled={joining}>{tx('common.dismiss')}</button>
            <button type="button" className="btn btn-primary btn-sm" onClick={acceptInvite} disabled={joining}>
              {joining ? tx('invite.joining') : tx('invite.join')}
            </button>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
