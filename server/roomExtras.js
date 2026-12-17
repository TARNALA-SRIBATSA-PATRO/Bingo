// Host room options, the open-rooms list, kicking before a round, and rematch invites.
//
//   room.access = { visibility: 'private' | 'public', chat: boolean }
//     private  (default) joined by code or link only
//     public   also listed under "Open rooms" in the lobby while cards are being filled and a
//              seat is free
//     chat     false: chat:send refuses messages and reactions for everyone in the room
//
// Socket events (registerRoomExtras):
//   room:access   { visibility?, chat? }  host only; any time
//   rooms:public  {}                      -> { rooms: [{ id, hostName, players, maxPlayers, settings, createdAt }] }
//   room:kick     { playerId }            host only, before a round or between rounds; the player is
//                                         told (room:destroyed with kicked: true) and cannot take a
//                                         seat in that room again for KICK_MS (moderation.js list)
//   room:rematch  { roomId, name? }       anyone who was in that room in the last REMATCH_WINDOW_MS:
//                                         a new room with the same game mode and options, the
//                                         requester as host; everyone else from the old room who is
//                                         online gets the usual invite banner (friends:invite with
//                                         rematch: true)
import { blockFromRoom } from './moderation.js';

export const KICK_MS = 10 * 60 * 1000;
export const KICKED_MESSAGE = 'The host removed you from this room. You can join it again in 10 minutes, or join another room now.';
export const REMATCH_WINDOW_MS = 10 * 60 * 1000;
const PUBLIC_LIST_MAX = 20;
const PUBLIC_LIST_MIN_GAP_MS = 1500;   // per connection; a quicker repeat gets the last answer
const REMATCH_MIN_GAP_MS = 15 * 1000;  // per connection
const ROSTER_MAX_ROOMS = 2000;
const ROSTER_TTL_MS = REMATCH_WINDOW_MS + 5 * 60 * 1000;

export const DEFAULT_ACCESS = Object.freeze({ visibility: 'private', chat: true });

export function accessOf(room) {
  const a = room && room.access;
  return a ? { visibility: a.visibility === 'public' ? 'public' : 'private', chat: a.chat !== false } : { ...DEFAULT_ACCESS };
}

// A patch from a client (or a snapshot) applied over the current options; unknown fields are ignored.
export function normalizeAccess(input, prev = DEFAULT_ACCESS) {
  const base = { visibility: prev.visibility === 'public' ? 'public' : 'private', chat: prev.chat !== false };
  if (!input || typeof input !== 'object') return base;
  if (input.visibility === 'public' || input.visibility === 'private') base.visibility = input.visibility;
  if (typeof input.chat === 'boolean') base.chat = input.chat;
  return base;
}

export function chatAllowed(room) {
  return accessOf(room).chat;
}

// ---------------------------------------------------------------------------------------------
// Who sat in which room, for rematch: roomId -> { at, members: Map(key -> { name, deviceId, at }) }.
// In memory only and short lived; a restart forgets it (a live room still answers from its seats).
// ---------------------------------------------------------------------------------------------
const rosters = new Map();
const isBotSeat = (p) => Boolean(p && (p.isBot || String(p.id || '').startsWith('bot')));
const memberKey = (p) => (p.deviceId ? `dev:${p.deviceId}` : `name:${String(p.name || '').toLowerCase()}`);

function pruneRosters(now = Date.now()) {
  for (const [id, r] of rosters) if (now - r.at > ROSTER_TTL_MS) rosters.delete(id);
  while (rosters.size > ROSTER_MAX_ROOMS) rosters.delete(rosters.keys().next().value);
}

function noteMember(room, player, at = Date.now()) {
  if (!room || !room.id || !player || !player.name || isBotSeat(player)) return;
  let r = rosters.get(room.id);
  if (!r) {
    if (rosters.size >= ROSTER_MAX_ROOMS) pruneRosters();
    r = { at, members: new Map() };
    rosters.set(room.id, r);
  }
  r.at = at;
  // One entry per person: a name entry made before the device was known gives way to the device one.
  if (player.deviceId) r.members.delete(`name:${String(player.name).toLowerCase()}`);
  r.members.set(memberKey(player), { name: player.name, deviceId: player.deviceId || null, at });
}

// Hooks from index.js: a seat was taken (attachSocket) or given up (removeSeat).
export function noteRosterSeat(room, player) {
  try { noteMember(room, player); } catch (err) { console.warn('[RoomExtras] noteRosterSeat failed:', err.message); }
}
export function noteRosterLeave(room, player) {
  try { noteMember(room, player); } catch (err) { console.warn('[RoomExtras] noteRosterLeave failed:', err.message); }
}

setInterval(() => pruneRosters(), 5 * 60 * 1000).unref?.();

// ---------------------------------------------------------------------------------------------
// Socket handlers. deps (from index.js):
//   rooms, roomsReady, mySeat(), removeSeat(room, id, reason), broadcastRoom(room),
//   markChanged(room), touchRoomActivity(room), openRoomFor(socket, name, settings) -> { room, player },
//   seatReply(room, player), maxPlayers, rejected(event, room, reason)
// ---------------------------------------------------------------------------------------------
export function registerRoomExtras(io, socket, deps) {
  const {
    rooms, roomsReady, mySeat, removeSeat, broadcastRoom, markChanged, touchRoomActivity,
    openRoomFor, seatReply, maxPlayers, rejected
  } = deps;

  const on = (event, handler) => {
    socket.on(event, (payload, cb) => {
      if (typeof payload === 'function') { cb = payload; payload = {}; }
      if (!payload || typeof payload !== 'object') payload = {};
      const reply = typeof cb === 'function' ? cb : () => {};
      roomsReady.then(() => handler(payload, reply)).catch((err) => {
        console.error(`[RoomExtras] ${event} failed:`, err);
        reply({ success: false, error: 'Something went wrong on the server. Try again.' });
      });
    });
  };

  on('room:access', (payload, cb) => {
    const { room, player } = mySeat();
    if (!room) return cb(rejected('room:access', null, 'Room not found'));
    if (!player || room.creatorId !== player.id) return cb(rejected('room:access', room, 'Only the host can change room settings.', false));
    const next = normalizeAccess(payload, accessOf(room));
    const prev = accessOf(room);
    if (next.visibility === prev.visibility && next.chat === prev.chat) return cb({ success: true, access: prev });
    room.access = next;
    touchRoomActivity(room);
    markChanged(room);
    cb({ success: true, access: next });
    broadcastRoom(room);
    if (prev.chat !== next.chat) {
      socket.to(room.id).emit('room:notice', { roomId: room.id, text: next.chat ? 'The host turned chat on.' : 'The host turned chat off.' });
    }
  });

  let lastList = null;
  on('rooms:public', (_, cb) => {
    const now = Date.now();
    if (lastList && now - lastList.at < PUBLIC_LIST_MIN_GAP_MS) return cb({ success: true, rooms: lastList.rooms, cached: true });
    const list = [];
    for (const room of Object.values(rooms)) {
      if (!room || room.status !== 'filling' || accessOf(room).visibility !== 'public') continue;
      const seats = Object.values(room.players || {});
      if (seats.length >= maxPlayers || seats.length === 0) continue;
      if (!seats.some(p => p.connected !== false)) continue; // nobody here to play with
      if (room.deletionTimer) continue;                       // about to close for inactivity
      const host = room.players[room.creatorId];
      list.push({
        id: room.id,
        hostName: host ? host.name : seats[0].name,
        players: seats.length,
        maxPlayers,
        settings: room.settings || null,
        chat: accessOf(room).chat,
        createdAt: room.createdAt || null,
        lastActivity: room.lastActivity || 0
      });
    }
    // Rooms that were active most recently first; a room that has sat idle drops down the list.
    list.sort((a, b) => b.lastActivity - a.lastActivity);
    const out = list.slice(0, PUBLIC_LIST_MAX).map(({ lastActivity, ...r }) => r);
    lastList = { at: now, rooms: out };
    cb({ success: true, rooms: out });
  });

  on('room:kick', ({ playerId }, cb) => {
    const { room, player } = mySeat();
    if (!room) return cb(rejected('room:kick', null, 'Room not found'));
    if (!player || room.creatorId !== player.id) return cb(rejected('room:kick', room, 'Only the host can remove players.', false));
    if (room.status === 'playing') return cb(rejected('room:kick', room, 'Players can only be removed before the round starts or between rounds.', false));
    const target = typeof playerId === 'string' && Object.hasOwn(room.players, playerId) ? room.players[playerId] : null;
    if (!target) return cb(rejected('room:kick', room, 'That player is no longer in the room.', false));
    if (target.id === player.id) return cb(rejected('room:kick', room, 'You cannot remove yourself. Use Leave instead.', false));

    // Tell the player's own connection first and detach it, so it does not keep the seat alive.
    if (target.socketId) {
      const s = io.sockets.sockets.get(target.socketId);
      if (s) {
        s.emit('room:destroyed', { roomId: room.id, removed: true, kicked: true, message: KICKED_MESSAGE });
        s.leave(room.id);
        if (s.data) { s.data.roomId = null; s.data.playerId = null; }
      }
    }
    blockFromRoom(room, { name: target.name, deviceId: target.deviceId }, KICK_MS, 'host');
    const name = target.name;
    removeSeat(room, target.id, 'kicked');
    // A kicked seat cannot be reclaimed with its old token or its name's wins.
    // removeSeat has already broadcast; the next frame carries this too.
    if (room.leftPlayers && room.leftPlayers[target.id]) {
      delete room.leftPlayers[target.id];
      if (rooms[room.id]) { markChanged(room); broadcastRoom(room); }
    }
    cb({ success: true, name });
  });

  let lastRematchAt = 0;
  on('room:rematch', ({ roomId, name }, cb) => {
    const now = Date.now();
    const oldId = String(roomId || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{4,8}$/.test(oldId)) return cb({ success: false, error: 'That room is not known.' });
    if (now - lastRematchAt < REMATCH_MIN_GAP_MS) return cb({ success: false, error: 'One moment before trying that again.' });

    const live = rooms[oldId] || null;
    const roster = rosters.get(oldId) || null;
    const dev = socket.data.deviceId || socket.data.joinDeviceId || null;

    // The live room refreshes the roster: everyone seated there now was there just now.
    if (live) for (const p of Object.values(live.players || {})) noteMember(live, p, now);
    const members = roster || rosters.get(oldId);
    const fresh = (m) => m && now - m.at <= REMATCH_WINDOW_MS;

    // The requester must have been in that room recently: a seat there now, or this install in the roster.
    const seatedHere = live && socket.data.roomId === oldId && live.players[socket.data.playerId]?.socketId === socket.id;
    const mine = dev && members ? members.members.get(`dev:${dev}`) : null;
    if (!seatedHere && !fresh(mine)) return cb({ success: false, error: 'You can only ask for a rematch with people you played with in the last 10 minutes.' });

    const myName = (typeof name === 'string' && name.trim()) || (seatedHere ? live.players[socket.data.playerId].name : mine?.name) || '';
    const myKey = seatedHere ? memberKey(live.players[socket.data.playerId]) : `dev:${dev}`;
    const others = [];
    for (const [key, m] of (members ? members.members : new Map())) {
      if (key === myKey || (dev && m.deviceId === dev) || !fresh(m)) continue;
      others.push(m);
    }
    if (others.length === 0) return cb({ success: false, error: 'Nobody else from that room is around to invite.' });

    const settings = live ? live.settings : null;
    const access = live ? accessOf(live) : null;
    lastRematchAt = now;
    const opened = openRoomFor(socket, myName, settings);
    if (!opened || !opened.room) return cb(opened && opened.error ? { success: false, error: opened.error } : { success: false, error: 'Could not make the room. Try again.' });
    const { room, player } = opened;
    if (access) room.access = { ...access };
    room.rematchOf = oldId;
    markChanged(room);

    // Invite everyone else who is online: their connections by install, or their seat if they are
    // still in the old room (a seat with no install known).
    const devices = new Set(others.map(m => m.deviceId).filter(Boolean));
    const seatSockets = new Set();
    if (live) {
      for (const p of Object.values(live.players || {})) {
        if (p.socketId && p.socketId !== socket.id && others.some(m => memberKey(p) === memberKey(m))) seatSockets.add(p.socketId);
      }
    }
    const invite = { fromId: null, fromName: player.name, roomId: room.id, at: now, rematch: true };
    let delivered = 0;
    for (const s of io.sockets.sockets.values()) {
      if (s.id === socket.id) continue;
      const sDev = s.data?.deviceId || s.data?.joinDeviceId;
      if ((sDev && devices.has(sDev) && sDev !== dev) || seatSockets.has(s.id)) {
        s.emit('friends:invite', invite);
        delivered++;
      }
    }
    cb({ ...seatReply(room, player), name: player.name, invited: others.map(m => m.name), delivered });
    broadcastRoom(room);
  });
}
