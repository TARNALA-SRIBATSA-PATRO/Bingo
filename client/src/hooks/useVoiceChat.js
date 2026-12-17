import { useEffect, useSyncExternalStore } from 'react';

// Room voice state, shared by every voice control on screen (the header toggle, the talk button by
// the player's chip, the board setup header). It lives at module level so moving from board setup
// to the game keeps the call up. The WebRTC engine (utils/voice.js) is imported only when a player
// turns voice on.
//
// Voice ends when: the player turns it off, no voice control is mounted for a moment (left the
// room or the room/game pages), the room or seat changes, the socket drops, or the page stays
// hidden for more than a minute.

const STOP_GRACE_MS = 1200;
const HIDDEN_LIMIT_MS = 60 * 1000;
const JOIN_TIMEOUT_MS = 6000;

let state = {
  status: 'off',      // off | starting | on
  talking: false,     // this player is holding the talk button
  peers: {},          // id -> connecting | connected | failed
  on: [],             // ids with voice on in this room (from the server)
  talkingIds: [],     // ids talking right now
  muted: {},          // id -> true when this player muted them
  error: ''
};
const listeners = new Set();
function set(patch) {
  state = { ...state, ...patch };
  for (const l of listeners) l();
}
function subscribe(l) {
  listeners.add(l);
  return () => listeners.delete(l);
}
const getState = () => state;

const ctx = { socket: null, roomId: null, selfId: null, seated: new Set(), notify: null };
let session = null;
let joined = false;
let token = 0;
let mounts = 0;
let stopTimer = null;
let hiddenTimer = null;
let boundSocket = null;

function liveIds() {
  return new Set(state.on.filter(id => id !== ctx.selfId && ctx.seated.has(id)));
}

function prune() {
  if (session) session.keepOnly(liveIds());
}

const handlers = {
  'voice:presence': (p) => {
    if (!p || p.roomId !== ctx.roomId) return;
    set({ on: Array.isArray(p.on) ? p.on : [], talkingIds: Array.isArray(p.talking) ? p.talking : [] });
    prune();
  },
  'voice:talk': (p) => {
    if (!p || p.roomId !== ctx.roomId || typeof p.id !== 'string') return;
    const rest = state.talkingIds.filter(id => id !== p.id);
    set({ talkingIds: p.on ? [...rest, p.id] : rest });
  },
  'voice:signal': (msg) => {
    if (session && joined) session.handleSignal(msg);
  },
  disconnect: () => {
    if (state.status !== 'off') stopVoice('Voice turned off because the connection dropped.');
    set({ on: [], talkingIds: [] });
  },
  connect: () => peek()
};

function bindSocket(socket) {
  if (boundSocket === socket) return;
  if (boundSocket) for (const [ev, fn] of Object.entries(handlers)) boundSocket.off(ev, fn);
  boundSocket = socket;
  if (socket) for (const [ev, fn] of Object.entries(handlers)) socket.on(ev, fn);
}

function peek() {
  const s = ctx.socket;
  if (!s || !s.connected || !ctx.roomId) return;
  const roomId = ctx.roomId;
  s.emit('voice:peek', {}, (res) => {
    if (ctx.roomId !== roomId || !res || !Array.isArray(res.on)) return;
    set({ on: res.on });
  });
}

function onVisibility() {
  if (document.visibilityState === 'hidden') {
    setTalking(false);
    clearTimeout(hiddenTimer);
    hiddenTimer = setTimeout(() => {
      if (state.status !== 'off') stopVoice('Voice turned off while the game was in the background.');
    }, HIDDEN_LIMIT_MS);
  } else {
    clearTimeout(hiddenTimer);
    hiddenTimer = null;
  }
}

// Space bar push-to-talk on a keyboard. Ignored while typing, and while a game cell or another
// control has focus (Space presses that control, so the game keeps its keyboard input).
function spaceTarget(e) {
  const el = e.target;
  if (!el || el === document.body || el === document.documentElement) return true;
  if (el.closest && el.closest('[data-voice-talk]')) return true;
  if (el.isContentEditable) return false;
  return !/^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(el.tagName) && !(el.closest && el.closest('button, a, [role="gridcell"], [role="button"], input, textarea, select'));
}
function onKeyDown(e) {
  if (e.code !== 'Space' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) {
    if (e.code === 'Space' && e.repeat && state.talking) e.preventDefault();
    return;
  }
  if (!spaceTarget(e)) return;
  e.preventDefault();
  setTalking(true);
}
function onKeyUp(e) {
  if (e.code !== 'Space' || !state.talking) return;
  e.preventDefault();
  setTalking(false);
}
function onBlur() { setTalking(false); }

function listenPage(on) {
  const fn = on ? 'addEventListener' : 'removeEventListener';
  document[fn]('visibilitychange', onVisibility);
  window[fn]('keydown', onKeyDown);
  window[fn]('keyup', onKeyUp);
  window[fn]('blur', onBlur);
  if (!on) { clearTimeout(hiddenTimer); hiddenTimer = null; }
}

export async function startVoice() {
  if (state.status !== 'off' || !ctx.socket || !ctx.roomId || !ctx.selfId) return;
  const my = ++token;
  const socket = ctx.socket;
  const roomId = ctx.roomId;
  set({ status: 'starting', error: '', peers: {} });
  let mod;
  try {
    mod = await import('../utils/voice.js');
  } catch {
    if (my === token) set({ status: 'off', error: 'Voice could not load. Check the connection and try again.' });
    return;
  }
  if (my !== token) return;
  if (!mod.voiceAvailable()) { set({ status: 'off', error: 'This browser does not support voice.' }); return; }

  const s = new mod.VoiceSession({
    socket,
    selfId: ctx.selfId,
    onPeers: (peers) => { if (session === s) set({ peers }); }
  });
  try {
    await s.openMic();
  } catch (err) {
    s.close();
    if (my === token) set({ status: 'off', error: mod.micErrorMessage(err) });
    return;
  }
  if (my !== token || ctx.roomId !== roomId) { s.close(); return; }
  session = s;

  const res = await new Promise((resolve) => {
    if (!socket.connected) return resolve({ success: false, error: 'You are offline right now.' });
    socket.timeout(JOIN_TIMEOUT_MS).emit('voice:join', {}, (err, r) => resolve(err ? { success: false, error: 'The server did not answer. Try again.' } : r));
  });
  if (my !== token || session !== s) { s.close(); return; }
  if (!res || !res.success) {
    session = null;
    s.close();
    set({ status: 'off', error: (res && res.error) || 'Voice could not start.' });
    return;
  }
  joined = true;
  if (Array.isArray(res.iceServers) && res.iceServers.length) s.iceServers = res.iceServers;
  listenPage(true);
  set({ status: 'on', talking: false });
  for (const id of res.peers || []) if (ctx.seated.has(id)) s.connectTo(id);
}

export function stopVoice(reason = '') {
  token++;
  const s = session;
  session = null;
  if (joined && ctx.socket && ctx.socket.connected) ctx.socket.emit('voice:leave', {});
  joined = false;
  listenPage(false);
  if (s) s.close();
  set({ status: 'off', talking: false, peers: {}, error: reason });
}

export function setTalking(on) {
  on = Boolean(on) && state.status === 'on';
  if (state.talking === on) return;
  if (session) session.setTalking(on);
  set({ talking: on });
  if (ctx.socket && joined) ctx.socket.emit('voice:talk', { on });
}

export function toggleMute(id) {
  const muted = { ...state.muted };
  if (muted[id]) delete muted[id]; else muted[id] = true;
  if (session) session.setMuted(id, Boolean(muted[id]));
  set({ muted });
}

export function clearVoiceError() {
  if (state.error) set({ error: '' });
}

// Binds the store to the current room. Every mounted voice control calls this; voice stops a moment
// after the last one unmounts (so board setup -> game does not drop the call).
export function useVoiceRoom({ socket, roomId, selfId, seatedIds, notify }) {
  const key = seatedIds.join(',');
  useEffect(() => {
    if (ctx.roomId && (ctx.roomId !== roomId || ctx.selfId !== selfId)) {
      if (state.status !== 'off') stopVoice('');
      set({ on: [], talkingIds: [], muted: {} });
    }
    const changed = ctx.roomId !== roomId || ctx.socket !== socket;
    ctx.socket = socket;
    ctx.roomId = roomId;
    ctx.selfId = selfId;
    if (notify) ctx.notify = notify;
    bindSocket(socket);
    if (changed) peek();
  }, [socket, roomId, selfId, notify]);

  useEffect(() => {
    ctx.seated = new Set(key ? key.split(',') : []);
    prune();
  }, [key]);

  useEffect(() => {
    mounts++;
    clearTimeout(stopTimer);
    stopTimer = null;
    return () => {
      mounts--;
      if (mounts > 0) return;
      clearTimeout(stopTimer);
      stopTimer = setTimeout(() => {
        stopTimer = null;
        if (mounts > 0) return;
        if (state.status !== 'off') stopVoice('');
        set({ on: [], talkingIds: [], muted: {}, error: '' });
        bindSocket(null);
        ctx.roomId = null;
        ctx.selfId = null;
      }, STOP_GRACE_MS);
    };
  }, []);
}

export default function useVoiceChat() {
  return useSyncExternalStore(subscribe, getState, getState);
}
