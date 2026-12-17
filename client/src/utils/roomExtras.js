// Client side of the host's room options, the open rooms list, kick and rematch (server/roomExtras.js).
import { t } from '../i18n/index.js';

const ACK_TIMEOUT_MS = 6000;
const LAST_ROOM_KEY = 'bingo_last_room';
export const REMATCH_WINDOW_MS = 10 * 60 * 1000;
export const LAST_ROOM_EVENT = 'bingo:last-room';

// Emit and answer locally when the server does not reply in time or the socket is down.
export function emitAck(socket, event, payload, cb, timeoutMs = ACK_TIMEOUT_MS) {
  const done = typeof cb === 'function' ? cb : () => {};
  if (!socket || !socket.connected) {
    done({ success: false, error: 'Reconnecting. Try again in a moment.', offline: true });
    return;
  }
  let answered = false;
  const timer = setTimeout(() => {
    if (answered) return;
    answered = true;
    done({ success: false, error: 'The connection timed out. Try again.', timedOut: true });
  }, timeoutMs);
  socket.emit(event, payload || {}, (res) => {
    if (answered) return;
    answered = true;
    clearTimeout(timer);
    done(res || { success: false, error: 'No answer from the server.' });
  });
}

export function accessOf(roomData) {
  const a = roomData?.access;
  return { visibility: a?.visibility === 'public' ? 'public' : 'private', chat: a?.chat !== false };
}

export const chatOff = (roomData) => Boolean(roomData && !roomData.isBot && roomData.access && roomData.access.chat === false);

// The last multiplayer room this device sat in, for "Play again with them":
// { roomId, names: [other players], at, mode }.
export function readLastRoom() {
  try {
    const v = JSON.parse(localStorage.getItem(LAST_ROOM_KEY) || 'null');
    if (!v || typeof v.roomId !== 'string' || !Array.isArray(v.names) || !v.names.length) return null;
    if (!Number.isFinite(v.at) || Date.now() - v.at > REMATCH_WINDOW_MS) return null;
    return v;
  } catch { return null; }
}

export function writeLastRoom(value) {
  try {
    if (value) localStorage.setItem(LAST_ROOM_KEY, JSON.stringify(value));
    else localStorage.removeItem(LAST_ROOM_KEY);
    window.dispatchEvent(new Event(LAST_ROOM_EVENT));
  } catch {}
}

// "Asha", "Asha and Ravi", "Asha, Ravi and Omar"
export function namesText(names) {
  const list = (names || []).slice(0, 3);
  if (list.length <= 1) return list[0] || '';
  return `${list.slice(0, -1).join(', ')} ${t('common.and')} ${list[list.length - 1]}`;
}
