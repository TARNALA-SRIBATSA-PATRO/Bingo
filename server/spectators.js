// Spectators: someone who opens a room link while a round is running can watch it instead of being
// turned away. A watcher holds no seat. They see the called numbers, whose turn it is, each player's
// line count, public chat and reactions. No card (and no marked cells) is ever sent to them.
// When the round ends they can take a seat with the ordinary room:join, which works between rounds.
//
//   room:watch   { roomId, name? }  -> { success, view }   start watching (max MAX_WATCHERS per room)
//   room:unwatch {}                 -> { success }         stop watching
//   watch:update  view                                     sent on every room change
//   watch:closed  { roomId }                               the room closed
//
// Watchers are kept in memory only (not in the snapshot); after a restart their page asks again.
//
// Starting to watch is limited to WATCH_BURST times per WATCH_WINDOW_MS per connection (a page
// that mounts twice, as React does in development, still gets in), and the room re-broadcast that shows players the watcher count is coalesced per room (CHANGE_DEBOUNCE_MS),
// so toggling watch on and off cannot flood the room.

import { settingsOf, patternHits } from './gameModes.js';
import { normalizeName } from './names.js';

export const MAX_WATCHERS = 10;
const WATCH_WINDOW_MS = 10 * 1000;
const WATCH_BURST = 4;
const CHANGE_DEBOUNCE_MS = 250;
const pendingChange = new Map(); // roomId -> timer

export function watchRoomName(roomId) {
  return `watch:${roomId}`;
}

export function watcherCount(room) {
  return room && room.watchers ? room.watchers.size : 0;
}

// What a watcher sees. Built from the room alone; boards stay on the server.
export function spectatorView(room) {
  const settings = settingsOf(room);
  return {
    id: room.id,
    version: room.version || 0,
    status: room.status,
    creatorId: room.creatorId,
    settings,
    currentGameIndex: room.currentGameIndex,
    currentTurnIndex: room.currentTurnIndex,
    turnOrder: room.turnOrder || [],
    calledNumbers: room.calledNumbers || [],
    calledHistory: room.calledHistory || [],
    turnDeadline: room.turnDeadline || null,
    turnTotalMs: room.turnDeadline ? (room.turnTotalMs || null) : null,
    gameHistory: (room.gameHistory || []).map(g => ({
      gameIndex: g.gameIndex,
      winners: g.winners,
      draw: g.draw,
      tied: g.tied,
      reason: g.reason,
      leftNames: g.leftNames,
      goal: g.goal,
      awards: g.awards
    })),
    players: Object.values(room.players).map(p => ({
      id: p.id,
      name: p.name,
      wins: p.wins || 0,
      connected: p.connected !== false,
      inRound: (room.turnOrder || []).includes(p.id),
      lines: p.bingoLines ? p.bingoLines.size : 0,
      patternHits: settings.mode === 'pattern' && Array.isArray(p.board) && p.board.length === 5
        ? patternHits(p.board, p.markedCells || new Set(), settings.pattern)
        : null
    })),
    watchers: watcherCount(room),
    serverNow: Date.now()
  };
}

export function emitWatchView(io, room) {
  if (!room || !watcherCount(room)) return;
  io.to(watchRoomName(room.id)).emit('watch:update', spectatorView(room));
}

export function emitWatchClosed(io, room) {
  if (!room || !watcherCount(room)) return;
  io.to(watchRoomName(room.id)).emit('watch:closed', { roomId: room.id });
}

// Stop watching (on leave, on taking a seat, on disconnect). Returns the room it watched, if any.
export function stopWatching(socket, rooms) {
  const roomId = socket.data && socket.data.watching;
  if (!roomId) return null;
  socket.data.watching = null;
  socket.leave(watchRoomName(roomId));
  const room = rooms[roomId];
  if (room && room.watchers) room.watchers.delete(socket.id);
  return room || null;
}

// deps: { rooms, roomsReady, onChange(room) }  onChange re-broadcasts the room so players see the count.
export function registerSpectators(io, socket, { rooms, roomsReady, onChange }) {
  const changed = (room) => {
    if (!room || pendingChange.has(room.id)) return;
    const t = setTimeout(() => {
      pendingChange.delete(room.id);
      if (rooms[room.id] !== room) return; // closed (or replaced) meanwhile
      try { onChange(room); } catch {}
    }, CHANGE_DEBOUNCE_MS);
    t.unref?.();
    pendingChange.set(room.id, t);
  };

  socket.on('room:watch', (payload, cb) => {
    const reply = typeof cb === 'function' ? cb : () => {};
    Promise.resolve(roomsReady).then(() => {
      const roomId = String((payload && payload.roomId) || '').trim().toUpperCase();
      const room = rooms[roomId];
      if (!room) return reply({ success: false, error: 'Room not found' });
      // A seated player of this room does not also watch it.
      if (socket.data.roomId === roomId && room.players[socket.data.playerId]?.socketId === socket.id) {
        return reply({ success: false, error: 'You already have a seat in this room.', seated: true });
      }
      if (!room.watchers) room.watchers = new Map();
      if (socket.data.watching === roomId && room.watchers.has(socket.id)) {
        return reply({ success: true, view: spectatorView(room) });
      }
      const now = Date.now();
      const recent = (socket.data.watchStarts || []).filter(t => now - t < WATCH_WINDOW_MS);
      if (recent.length >= WATCH_BURST) {
        socket.data.watchStarts = recent;
        return reply({ success: false, error: 'One moment, then try again.', retryAfterMs: WATCH_WINDOW_MS - (now - recent[0]) });
      }
      if (room.watchers.size >= MAX_WATCHERS) return reply({ success: false, error: 'This room already has as many watchers as it can take.' });
      recent.push(now);
      socket.data.watchStarts = recent;
      const previous = stopWatching(socket, rooms);
      if (previous && previous !== room) changed(previous);
      const name = normalizeName(payload && payload.name) || 'Guest';
      room.watchers.set(socket.id, { name, at: Date.now() });
      socket.data.watching = roomId;
      socket.join(watchRoomName(roomId));
      reply({ success: true, view: spectatorView(room) });
      changed(room);
    }).catch(() => reply({ success: false, error: 'Something went wrong on the server. Try again.' }));
  });

  socket.on('room:unwatch', (_payload, cb) => {
    const reply = typeof cb === 'function' ? cb : (typeof _payload === 'function' ? _payload : () => {});
    changed(stopWatching(socket, rooms));
    reply({ success: true });
  });

  socket.on('disconnect', () => {
    changed(stopWatching(socket, rooms));
  });
}
