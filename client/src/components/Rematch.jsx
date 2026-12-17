import { useEffect, useRef, useState } from 'react';
import { useSocket } from '../context/SocketContext';
import { useGame } from '../context/GameContext';
import { getPersistentPlayerNameSync } from '../utils/storageUtils';
import {
  emitAck, readLastRoom, writeLastRoom, namesText, LAST_ROOM_EVENT, REMATCH_WINDOW_MS
} from '../utils/roomExtras';
import { RefreshIcon } from './Icons';
import { t, useT, tServer } from '../i18n';
import './Rematch.css';

const REFRESH_MS = 30 * 1000;

// App-wide: remembers the last multiplayer room with other people in it, so the lobby can offer
// "Play again with them" for 10 minutes after leaving. Renders nothing.
export function LastRoomTracker() {
  const { roomData, playerId } = useGame() || {};
  const last = useRef({ key: '', at: 0, value: null });

  useEffect(() => {
    if (!roomData || roomData.isBot || !roomData.id) {
      // Left the room: the time of leaving is the time the 10 minutes start from.
      const v = last.current.value;
      if (v) { writeLastRoom({ ...v, at: Date.now() }); last.current = { key: '', at: 0, value: null }; }
      return;
    }
    if (last.current.value && last.current.value.roomId !== roomData.id) last.current = { key: '', at: 0, value: null };
    const here = (roomData.players || []).filter(p => p.id !== playerId).map(p => p.name);
    const gone = Object.values(roomData.leftPlayers || {})
      .filter(p => p.leftAt && Date.now() - p.leftAt < REMATCH_WINDOW_MS)
      .map(p => p.name);
    const names = Array.from(new Set([...here, ...gone])).slice(0, 3);
    if (!names.length) return;
    const value = { roomId: roomData.id, names, mode: roomData.settings || null };
    const key = `${value.roomId}|${names.join(',')}`;
    const now = Date.now();
    if (key === last.current.key && now - last.current.at < REFRESH_MS) { last.current.value = value; return; }
    last.current = { key, at: now, value };
    writeLastRoom({ ...value, at: now });
  }, [roomData, playerId]);

  return null;
}

// Ask the server for a new room with the same mode and options, and invites for the others.
export function useRematch() {
  const { socket } = useSocket() || {};
  const { acceptMatch, showNotif, playerName } = useGame() || {};
  const [pending, setPending] = useState(false);
  const start = (roomId, after) => {
    if (pending || !roomId) return;
    const name = (playerName || getPersistentPlayerNameSync() || '').trim();
    setPending(true);
    emitAck(socket, 'room:rematch', { roomId, name }, (res) => {
      setPending(false);
      if (!res?.success) {
        showNotif?.(res?.error ? tServer(res.error) : t('rematch.fail'), 'error', 5000);
        if (/10 minutes|Nobody else/.test(res?.error || '')) writeLastRoom(null);
        return;
      }
      writeLastRoom(null);
      acceptMatch?.(name, res);
      const who = namesText(res.invited);
      showNotif?.(who ? t('rematch.readyInvites', { names: who }) : t('rematch.ready'), 'success', 4500);
      after?.(res);
    });
  };
  return { start, pending };
}

// Lobby: one compact row after leaving a room with other people.
export function RematchPanel() {
  const tr = useT();
  const [last, setLast] = useState(readLastRoom);
  const { start, pending } = useRematch();

  useEffect(() => {
    const sync = () => setLast(readLastRoom());
    window.addEventListener(LAST_ROOM_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(LAST_ROOM_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  // Goes away on its own when the 10 minutes are up.
  useEffect(() => {
    if (!last) return undefined;
    const t = setTimeout(() => setLast(readLastRoom()), Math.max(0, last.at + REMATCH_WINDOW_MS - Date.now()) + 50);
    return () => clearTimeout(t);
  }, [last]);

  if (!last) return null;
  return (
    <div className="rematch-panel" role="region" aria-label={tr('rematch.region')}>
      <span className="rematch-text">
        <span className="eyebrow">{tr('rematch.lastRoom')}</span>
        <span className="rematch-names">{namesText(last.names)}</span>
      </span>
      <button type="button" className="btn btn-sm btn-primary" onClick={() => start(last.roomId)} disabled={pending}>
        <RefreshIcon size={14} />
        <span>{pending ? tr('rematch.settingUp') : tr('rematch.playAgain')}</span>
      </button>
      <button type="button" className="rematch-close" onClick={() => writeLastRoom(null)} aria-label={tr('common.dismiss')} title={tr('common.dismiss')}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <line x1="6" y1="6" x2="18" y2="18" />
          <line x1="18" y1="6" x2="6" y2="18" />
        </svg>
      </button>
    </div>
  );
}
