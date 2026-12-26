// An online game room (server/gameRooms.js): takes the seat (saved token first, then by code),
// follows g:room frames and g:chat, and takes the seat back after every reconnect.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSocket } from '../context/SocketContext';
import { getDeviceId } from '../utils/identity';
import { getSeat, saveSeat, dropSeat } from './gameStats';
import { socketCall } from './socketCall';

const CHAT_KEEP = 60;
const RETRY_FOR_MS = 12000; // how long a move whose answer was lost is resent after a reconnect
const RETRY_GAP_MS = 700;

// An idempotency key per move (server/gameRooms.js remembers the answer to each).
function moveId() {
  try {
    const a = new Uint32Array(3);
    crypto.getRandomValues(a);
    return Array.from(a, n => n.toString(36)).join('-');
  } catch {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }
}
const pause = (ms) => new Promise(r => setTimeout(r, ms));

// phase: 'connecting' | 'need-name' | 'joined' | 'error' | 'closed' | 'elsewhere'
export default function useOnlineRoom({ enabled, gameId, code, name }) {
  const { socket, connected } = useSocket() || {};
  const [frame, setFrame] = useState(null);
  const [chat, setChat] = useState([]);
  const [phase, setPhase] = useState('connecting');
  const [error, setError] = useState(null);
  const nameRef = useRef(name);
  nameRef.current = name;
  const leaving = useRef(false);
  // The seat was opened in another tab: this tab stops taking it back by itself (two tabs would
  // otherwise pull the seat back and forth on every reconnect) until the player asks.
  const elsewhere = useRef(false);
  const lastSeq = useRef(-1);
  const frameRef = useRef(null);
  frameRef.current = frame;

  const take = useCallback(async () => {
    if (!socket || !enabled || leaving.current || elsewhere.current) return;
    const seat = getSeat(code);
    if (seat && seat.gameId === gameId) {
      const res = await socketCall(socket, 'g:rejoin', { code, playerId: seat.playerId, token: seat.token });
      if (res.success) { setPhase('joined'); setError(null); return; }
      if (res.code === 'no-room' || res.code === 'room-updated') { dropSeat(code); setPhase('error'); setError(res.code); return; }
      if (res.code === 'offline' || res.code === 'timeout') return; // the next connect tries again
      dropSeat(code);
    }
    const n = nameRef.current;
    if (!n) { setPhase('need-name'); return; }
    const res = await socketCall(socket, 'g:join', { code, name: n, deviceId: getDeviceId() });
    if (res.success) {
      if (res.gameId && res.gameId !== gameId) { setPhase('error'); setError('wrong-game'); return; }
      saveSeat(code, res);
      setPhase('joined');
      setError(null);
    } else if (res.code !== 'offline' && res.code !== 'timeout') {
      setPhase('error');
      setError(res.code || 'server');
    }
  }, [socket, enabled, code, gameId]);

  useEffect(() => {
    if (!socket || !enabled) return undefined;
    leaving.current = false;
    lastSeq.current = -1;
    const onRoom = (f) => {
      if (!f || f.code !== code) return;
      // Frames only move forward (seq never goes back in a room, also across a server restart).
      if (typeof f.seq === 'number') {
        if (f.seq < lastSeq.current) return;
        lastSeq.current = f.seq;
      }
      setFrame({ ...f, receivedAt: Date.now() });
    };
    const onChat = (m) => {
      if (!m || m.roomId !== code) return;
      setChat(prev => (prev.some(x => x.id === m.id) ? prev : [...prev, m].slice(-CHAT_KEEP)));
    };
    const onClosed = (m) => { if (m?.code === code) { dropSeat(code); setPhase('closed'); } };
    const onElsewhere = (m) => { if (m?.code === code) { elsewhere.current = true; setPhase('elsewhere'); } };
    // The host removed this seat from the waiting room (gameRooms.js g:kick).
    const onKicked = (m) => { if (m?.code === code) { leaving.current = true; dropSeat(code); setPhase('error'); setError('kicked'); } };
    // Back from the background (phone locked, app switched): a fresh frame, or the seat again.
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || !socket.connected || leaving.current || elsewhere.current) return;
      socketCall(socket, 'g:sync', {}, 5000).then((res) => { if (!res.success && res.code === 'no-seat') take(); });
    };
    document.addEventListener('visibilitychange', onVisible);
    socket.on('g:room', onRoom);
    socket.on('g:chat', onChat);
    socket.on('g:closed', onClosed);
    socket.on('g:elsewhere', onElsewhere);
    socket.on('g:kicked', onKicked);
    socket.on('connect', take);
    if (socket.connected) take();
    return () => {
      socket.off('g:room', onRoom);
      socket.off('g:chat', onChat);
      socket.off('g:closed', onClosed);
      socket.off('g:elsewhere', onElsewhere);
      socket.off('g:kicked', onKicked);
      socket.off('connect', take);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [socket, enabled, code, take]);

  // A name typed after the room asked for one.
  useEffect(() => {
    if (phase === 'need-name' && name) take();
  }, [phase, name, take]);

  const call = useCallback((event, payload) => socketCall(socket, event, payload), [socket]);

  // A move whose answer was lost (connection dropped, slow network) is resent with the same id
  // once the seat is back: the server applies it at most once, and refuses it as 'stale' if the
  // game moved on meanwhile.
  const move = useCallback(async (m) => {
    const payload = { move: m, seq: frameRef.current?.seq, mid: moveId() };
    let res = await socketCall(socket, 'g:move', payload);
    const end = Date.now() + RETRY_FOR_MS;
    const lost = (r) => r && (r.code === 'timeout' || r.code === 'offline' || r.code === 'no-room');
    while (lost(res) && Date.now() < end && !leaving.current) {
      await pause(RETRY_GAP_MS);
      if (!socket?.connected) continue;
      res = await socketCall(socket, 'g:move', { ...payload, retry: true }, 5000);
    }
    return res;
  }, [socket]);

  const retake = useCallback(() => {
    elsewhere.current = false;
    return take();
  }, [take]);

  const leave = useCallback(async () => {
    leaving.current = true;
    dropSeat(code);
    if (socket?.connected) await socketCall(socket, 'g:leave', {}, 3000);
  }, [socket, code]);

  const sendChat = useCallback(({ kind = 'text', text, to = null } = {}, cb) => {
    call('g:chat', { kind, text, to }).then((res) => cb && cb(res));
  }, [call]);

  return {
    frame,
    chat,
    phase,
    error,
    connected,
    retake,
    move,
    rematch: () => call('g:rematch'),
    undo: () => call('g:undo'),
    start: (fillBots) => call('g:start', { fillBots: Boolean(fillBots) }),
    addBot: (difficulty) => call('g:addBot', { difficulty }),
    kick: (playerId) => call('g:kick', { playerId }),
    invite: (friendId) => call('g:invite', { friendId }),
    sendChat,
    leave
  };
}
