// Quick match: players who press "Quick match" wait in one queue and are seated together in a
// normal room. Four waiting players are matched at once; two or three are matched once the
// longest-waiting of them has waited MATCH_WAIT_MS. The client gives up on its own after a while
// and plays a computer opponent instead (client/src/utils/quickMatch.js); it cancels first.
//
// Hook used by index.js (one line):
//   registerMatchmaking(io, { createMatchRoom, ready, logEvent })
//     createMatchRoom([{ socket, name }]) seats everyone in a new room and returns
//     [{ socket, reply }] where reply is the same { success, roomId, playerId, token, status }
//     a room:join answer carries.
//
// Events:
//   match:find   { name, deviceId }  -> ack { success, waiting }      join (or refresh) the queue
//   match:cancel {}                  -> ack { success, wasQueued }    leave the queue
//   match:found  (server -> client)  { roomId, playerId, token, status, name, players: [names] }
//                                    name is the seat's name ("Asha 2" when two Ashas meet)
//   match:status (server -> client)  { waiting }                      queue size, while waiting
//
// Export used by index.js: dequeue(socketId) when a socket takes a seat any other way.

import { normalizeName } from './names.js';
import { notifyBingoMatch } from './friends.js';

const MAX_PLAYERS = 4;
const MATCH_WAIT_MS = Number(process.env.BINGO_MATCH_WAIT_MS) > 0 ? Number(process.env.BINGO_MATCH_WAIT_MS) : 8000;
// A queued player who is still here after this long is dropped (the client has long since moved on).
const QUEUE_MAX_AGE_MS = 2 * 60 * 1000;
const NAME_MAX = 20;
const DEVICE_ID_RE = /^[A-Za-z0-9_-]{16,64}$/;

// socket.id -> { socket, name, deviceId, since }
const queue = new Map();
let matchTimer = null;
let createRoomRef = null;
let logRef = () => {};

function waitingEntries() {
  const now = Date.now();
  const list = [];
  for (const [id, e] of queue) {
    if (!e.socket.connected || now - e.since > QUEUE_MAX_AGE_MS) {
      queue.delete(id);
      if (e.socket.connected) e.socket.emit('match:cancelled', { reason: 'expired' });
      continue;
    }
    list.push(e);
  }
  return list.sort((a, b) => a.since - b.since);
}

// Two players in one room cannot share a name; a repeat gets a number.
function distinctNames(entries) {
  const used = new Set();
  return entries.map((e) => {
    let name = e.name;
    let n = 2;
    while (used.has(name.toLowerCase())) {
      const suffix = ` ${n++}`;
      name = e.name.slice(0, NAME_MAX - suffix.length) + suffix;
    }
    used.add(name.toLowerCase());
    return { socket: e.socket, name };
  });
}

function seatGroup(group) {
  for (const e of group) queue.delete(e.socket.id);
  let seats;
  try {
    seats = createRoomRef(distinctNames(group));
  } catch (err) {
    console.error('[match] could not make a room:', err);
    for (const e of group) e.socket.emit('match:failed', { error: 'Could not make a room. Try again.' });
    return;
  }
  const names = seats.map(s => s.reply?.name).filter(Boolean);
  for (const { socket, reply } of seats) {
    if (!reply?.success) continue;
    socket.emit('match:found', {
      roomId: reply.roomId,
      playerId: reply.playerId,
      token: reply.token,
      status: reply.status,
      name: reply.name,
      players: names
    });
    notifyBingoMatch(socket, reply.roomId, reply.playerId); // friends.js: push when the app is in the background
  }
  logRef('info', 'quick-match', `Quick match seated ${seats.length} players in ${seats[0]?.reply?.roomId || '?'}`, {
    roomId: seats[0]?.reply?.roomId, players: seats.length
  });
}

function broadcastWaiting() {
  const list = waitingEntries();
  for (const e of list) e.socket.emit('match:status', { waiting: list.length });
}

// Seat whoever can be seated now, then set a timer for the next moment a group becomes due.
function tryMatch() {
  clearTimeout(matchTimer);
  matchTimer = null;
  let list = waitingEntries();
  while (list.length >= MAX_PLAYERS) {
    seatGroup(list.slice(0, MAX_PLAYERS));
    list = waitingEntries();
  }
  if (list.length >= 2) {
    const dueIn = list[0].since + MATCH_WAIT_MS - Date.now();
    if (dueIn <= 0) {
      seatGroup(list.slice(0, MAX_PLAYERS));
      list = waitingEntries();
    } else {
      matchTimer = setTimeout(tryMatch, dueIn + 10);
    }
  }
  if (list.length > 0) broadcastWaiting();
}

function removeFromQueue(socketId) {
  const had = queue.delete(socketId);
  if (had) broadcastWaiting();
  return had;
}

// A socket that takes a seat some other way (room:create, room:join, rejoin) leaves the queue, so
// it is never matched into a second room behind its back. Safe for sockets not in the queue.
export function dequeue(socketId) {
  return removeFromQueue(socketId);
}

export function registerMatchmaking(io, { createMatchRoom, ready, logEvent } = {}) {
  createRoomRef = createMatchRoom;
  if (typeof logEvent === 'function') logRef = logEvent;
  const whenReady = ready && typeof ready.then === 'function' ? ready : Promise.resolve();

  io.on('connection', (socket) => {
    const on = (event, handler) => {
      socket.on(event, (payload, cb) => {
        if (typeof payload === 'function') { cb = payload; payload = {}; }
        if (!payload || typeof payload !== 'object') payload = {};
        const reply = typeof cb === 'function' ? cb : () => {};
        whenReady.then(() => handler(payload, reply)).catch((err) => {
          console.error(`[match] ${event} failed:`, err);
          reply({ success: false, error: 'Something went wrong on the server. Try again.' });
        });
      });
    };

    on('match:find', ({ name, deviceId }, cb) => {
      name = normalizeName(name, NAME_MAX); // names.js
      if (!name) return cb({ success: false, error: 'Enter a name first.' });
      if (!createRoomRef) return cb({ success: false, error: 'Quick match is not available right now.' });
      const dev = typeof deviceId === 'string' && DEVICE_ID_RE.test(deviceId) ? deviceId : null;
      // The same install searching from a second tab replaces its first place in the queue, so a
      // player is never matched with themselves.
      if (dev) {
        for (const [id, e] of queue) {
          if (id !== socket.id && e.deviceId === dev) {
            queue.delete(id);
            e.socket.emit('match:cancelled', { reason: 'elsewhere' });
          }
        }
      }
      const existing = queue.get(socket.id);
      queue.set(socket.id, { socket, name, deviceId: dev, since: existing ? existing.since : Date.now() });
      cb({ success: true, waiting: waitingEntries().length });
      tryMatch();
    });

    on('match:cancel', (_payload, cb) => {
      cb({ success: true, wasQueued: removeFromQueue(socket.id) });
    });

    socket.on('disconnect', () => { removeFromQueue(socket.id); });
  });
}

// For tests.
export function __queueSize() { return waitingEntries().length; }
