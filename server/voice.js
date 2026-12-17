// Push-to-talk voice for multiplayer rooms. The audio itself goes peer to peer (WebRTC mesh, at most
// four seats); the server only relays the signaling between seats of the same room and keeps a small
// presence list (who has voice on, who is talking). Spectators never take part: they are not seated,
// and every event here starts by checking the sender's seat.
//
//   voice:peek   {}                          -> { success, on: [playerId] }        who has voice on
//   voice:join   {}                          -> { success, peers: [playerId], iceServers }
//   voice:leave  {}                          -> { success }
//   voice:signal { to, kind, sdp?, candidate? }                                    offer / answer / ice
//   voice:talk   { on }                                                            push-to-talk state
//
//   voice:presence { roomId, on: [playerId], talking: [playerId] }   to the room, when the list changes
//   voice:signal   { from, kind, sdp?, candidate? }                  to one seat
//   voice:talk     { roomId, id, on }                                to the room
//
// GET /api/voice/config -> { iceServers }  public STUN plus an optional TURN from the environment
// (VOICE_TURN_URL, VOICE_TURN_USERNAME, VOICE_TURN_CREDENTIAL).
//
// A room whose settings say chat: false has voice off too.

const STUN = { urls: 'stun:stun.l.google.com:19302' };

const MAX_SDP = 16 * 1024;
const MAX_CANDIDATE = 1024;
const SIGNAL_BURST = 120;          // signals per window per connection (offers, answers, ICE)
const SIGNAL_WINDOW_MS = 10 * 1000;
const TALK_BURST = 20;             // talk toggles per window
const TALK_WINDOW_MS = 5 * 1000;
const JOIN_BURST = 8;              // voice on/off per window
const JOIN_WINDOW_MS = 30 * 1000;
const SWEEP_MS = 60 * 1000;

// roomId -> Map(playerId -> { socketId, talking })
const voiceRooms = new Map();

export function iceServers() {
  const list = [STUN];
  const url = String(process.env.VOICE_TURN_URL || '').trim();
  if (url) {
    const urls = url.split(',').map(s => s.trim()).filter(Boolean);
    list.push({
      urls: urls.length === 1 ? urls[0] : urls,
      username: String(process.env.VOICE_TURN_USERNAME || ''),
      credential: String(process.env.VOICE_TURN_CREDENTIAL || '')
    });
  }
  return list;
}

function voiceOff(room) {
  return Boolean(room && room.settings && room.settings.chat === false);
}

// A fixed-window counter per connection and kind.
function allow(socket, key, burst, windowMs) {
  const now = Date.now();
  const bag = socket.data.voiceRate || (socket.data.voiceRate = {});
  const slot = bag[key];
  if (!slot || now - slot.start > windowMs) {
    bag[key] = { start: now, count: 1 };
    return true;
  }
  slot.count += 1;
  return slot.count <= burst;
}

// The room and seat this connection holds right now, or nulls.
function seatOf(socket, getRoom) {
  const roomId = socket.data && socket.data.roomId;
  const room = roomId ? getRoom(roomId) : null;
  if (!room) return { room: null, playerId: null };
  const playerId = socket.data.playerId;
  const player = playerId && Object.hasOwn(room.players, playerId) ? room.players[playerId] : null;
  if (!player || player.socketId !== socket.id) return { room, playerId: null };
  return { room, playerId };
}

// The live voice list of a room: entries whose seat moved, emptied or went away are dropped.
function membersOf(room) {
  const map = voiceRooms.get(room.id);
  if (!map) return null;
  for (const [pid, entry] of map) {
    const p = Object.hasOwn(room.players, pid) ? room.players[pid] : null;
    if (!p || p.socketId !== entry.socketId || p.connected === false) map.delete(pid);
  }
  if (map.size === 0) {
    voiceRooms.delete(room.id);
    return null;
  }
  return map;
}

function presence(room) {
  const map = membersOf(room);
  const on = map ? [...map.keys()] : [];
  const talking = map ? on.filter(id => map.get(id).talking) : [];
  return { roomId: room.id, on, talking };
}

function emitPresence(io, room) {
  io.to(room.id).emit('voice:presence', presence(room));
}

function cleanCandidate(c) {
  if (c === null) return null; // end of candidates
  if (!c || typeof c !== 'object') return undefined;
  const candidate = typeof c.candidate === 'string' ? c.candidate : '';
  if (candidate.length > MAX_CANDIDATE) return undefined;
  const out = { candidate };
  if (typeof c.sdpMid === 'string' && c.sdpMid.length <= 32) out.sdpMid = c.sdpMid;
  if (Number.isInteger(c.sdpMLineIndex) && c.sdpMLineIndex >= 0 && c.sdpMLineIndex < 16) out.sdpMLineIndex = c.sdpMLineIndex;
  if (typeof c.usernameFragment === 'string' && c.usernameFragment.length <= 64) out.usernameFragment = c.usernameFragment;
  return out;
}

// deps: { getRoom(id) }
export function registerVoice(app, io, { getRoom }) {
  app.get('/api/voice/config', (req, res) => {
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.json({ iceServers: iceServers() });
  });

  // Rooms that closed while someone had voice on.
  const sweep = setInterval(() => {
    for (const roomId of voiceRooms.keys()) {
      const room = getRoom(roomId);
      if (!room) voiceRooms.delete(roomId);
      else membersOf(room);
    }
  }, SWEEP_MS);
  sweep.unref?.();

  // Takes this connection off voice wherever it is listed; tells that room.
  const dropSocket = (socket) => {
    const roomId = socket.data && socket.data.voiceRoom;
    if (!roomId) return;
    socket.data.voiceRoom = null;
    const map = voiceRooms.get(roomId);
    if (map) {
      for (const [pid, entry] of map) if (entry.socketId === socket.id) map.delete(pid);
      if (map.size === 0) voiceRooms.delete(roomId);
    }
    const room = getRoom(roomId);
    if (room) emitPresence(io, room);
  };

  io.on('connection', (socket) => {
    const on = (event, handler) => {
      socket.on(event, (payload, cb) => {
        if (typeof payload === 'function') { cb = payload; payload = {}; }
        if (!payload || typeof payload !== 'object') payload = {};
        const reply = typeof cb === 'function' ? cb : () => {};
        try {
          handler(payload, reply);
        } catch (err) {
          console.error(`[voice] ${event} failed:`, err);
          reply({ success: false, error: 'Voice is not available right now.' });
        }
      });
    };

    on('voice:peek', (payload, cb) => {
      const { room, playerId } = seatOf(socket, getRoom);
      if (!room || !playerId) return cb({ success: false, on: [] });
      cb({ success: true, on: voiceOff(room) ? [] : presence(room).on, off: voiceOff(room) });
    });

    on('voice:join', (payload, cb) => {
      const { room, playerId } = seatOf(socket, getRoom);
      if (!room || !playerId) return cb({ success: false, error: 'Voice works for seated players only.' });
      if (voiceOff(room)) return cb({ success: false, error: 'Voice is off in this room.' });
      if (!allow(socket, 'join', JOIN_BURST, JOIN_WINDOW_MS)) return cb({ success: false, error: 'Wait a moment before turning voice on again.' });
      if (socket.data.voiceRoom && socket.data.voiceRoom !== room.id) dropSocket(socket);
      let map = voiceRooms.get(room.id);
      if (!map) { map = new Map(); voiceRooms.set(room.id, map); }
      map.set(playerId, { socketId: socket.id, talking: false });
      socket.data.voiceRoom = room.id;
      const live = presence(room);
      cb({ success: true, peers: live.on.filter(id => id !== playerId), iceServers: iceServers() });
      emitPresence(io, room);
    });

    on('voice:leave', (payload, cb) => {
      dropSocket(socket);
      cb({ success: true });
    });

    socket.on('voice:signal', (payload) => {
      if (!payload || typeof payload !== 'object') return;
      if (!allow(socket, 'signal', SIGNAL_BURST, SIGNAL_WINDOW_MS)) return;
      const { room, playerId } = seatOf(socket, getRoom);
      if (!room || !playerId || voiceOff(room)) return;
      const map = membersOf(room);
      const to = typeof payload.to === 'string' ? payload.to : '';
      // Both ends must be seated in this room with voice on.
      if (!map || !map.has(playerId) || !map.has(to) || to === playerId) return;
      const kind = payload.kind;
      const out = { from: playerId, kind };
      if (kind === 'offer' || kind === 'answer') {
        if (typeof payload.sdp !== 'string' || !payload.sdp || payload.sdp.length > MAX_SDP) return;
        out.sdp = payload.sdp;
      } else if (kind === 'ice') {
        const c = cleanCandidate(payload.candidate);
        if (c === undefined) return;
        out.candidate = c;
      } else {
        return;
      }
      const target = room.players[to];
      if (!target || !target.socketId) return;
      io.to(target.socketId).emit('voice:signal', out);
    });

    socket.on('voice:talk', (payload) => {
      const want = Boolean(payload && payload.on);
      // "Off" always goes through so an indicator never sticks.
      if (want && !allow(socket, 'talk', TALK_BURST, TALK_WINDOW_MS)) return;
      const { room, playerId } = seatOf(socket, getRoom);
      if (!room || !playerId || voiceOff(room)) return;
      const map = membersOf(room);
      const entry = map && map.get(playerId);
      if (!entry || entry.talking === want) return;
      entry.talking = want;
      io.to(room.id).emit('voice:talk', { roomId: room.id, id: playerId, on: want });
    });

    socket.on('disconnect', () => dropSocket(socket));
  });
}
