// WebRTC engine for push-to-talk room voice. Loaded on demand (dynamic import) the first time a
// player turns voice on, so the main bundle carries none of it.
//
// One RTCPeerConnection per other player (mesh, at most three). The player who turns voice on
// offers to everyone already on voice; the others answer, so two sides never offer to each other at
// once. The microphone track is sent all the time but stays disabled (silence, nothing audible)
// unless the talk button is held. Signaling goes through the room socket (server/voice.js).

const OPUS_PARAMS = { stereo: '0', 'sprop-stereo': '0', maxaveragebitrate: '28000', useinbandfec: '1', usedtx: '1' };
const MAX_BITRATE = 32000;

export const NETWORK_FAIL = 'Voice could not connect on this network';

export function voiceAvailable() {
  return typeof window !== 'undefined'
    && typeof window.RTCPeerConnection === 'function'
    && Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
}

// Mono, about 28 kbps Opus with forward error correction. Applied to the SDP we send, which tells
// the other side how to encode what it sends us.
export function tuneOpus(sdp) {
  const m = /a=rtpmap:(\d+) opus\/48000/i.exec(sdp);
  if (!m) return sdp;
  const pt = m[1];
  const re = new RegExp(`a=fmtp:${pt} ([^\\r\\n]*)`);
  const fmtp = re.exec(sdp);
  if (!fmtp) return sdp.replace(m[0], `${m[0]}\r\na=fmtp:${pt} ${Object.entries(OPUS_PARAMS).map(([k, v]) => `${k}=${v}`).join(';')}`);
  const params = new Map(fmtp[1].split(';').map(s => s.trim()).filter(Boolean).map(kv => {
    const i = kv.indexOf('=');
    return i === -1 ? [kv, ''] : [kv.slice(0, i), kv.slice(i + 1)];
  }));
  for (const [k, v] of Object.entries(OPUS_PARAMS)) params.set(k, v);
  const line = `a=fmtp:${pt} ${[...params].map(([k, v]) => (v === '' ? k : `${k}=${v}`)).join(';')}`;
  return sdp.replace(fmtp[0], line);
}

export function micErrorMessage(err) {
  const name = err && err.name;
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
    return 'Microphone access was blocked. Allow it in the browser settings to use voice.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') {
    return 'No microphone was found on this device.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'The microphone is in use by another app.';
  }
  return 'Voice could not start on this device.';
}

export class VoiceSession {
  // opts: { socket, selfId, iceServers, hasTurn, onPeers(peersState) }
  constructor({ socket, selfId, iceServers, onPeers }) {
    this.socket = socket;
    this.selfId = selfId;
    this.iceServers = Array.isArray(iceServers) && iceServers.length ? iceServers : [{ urls: 'stun:stun.l.google.com:19302' }];
    this.onPeers = onPeers || (() => {});
    this.peers = new Map(); // id -> { pc, audio, initiator, restarted, pending: [], state }
    this.muted = new Set();
    this.stream = null;
    this.track = null;
    this.closed = false;
  }

  async openMic() {
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
      video: false
    });
    this.track = this.stream.getAudioTracks()[0] || null;
    if (this.track) this.track.enabled = false;
    if (this.closed) this.releaseMic();
  }

  releaseMic() {
    if (this.stream) for (const t of this.stream.getTracks()) { try { t.stop(); } catch {} }
    this.stream = null;
    this.track = null;
  }

  setTalking(on) {
    if (this.track) this.track.enabled = Boolean(on);
  }

  setMuted(id, muted) {
    if (muted) this.muted.add(id); else this.muted.delete(id);
    const p = this.peers.get(id);
    if (p && p.audio) p.audio.muted = Boolean(muted);
  }

  report() {
    const out = {};
    for (const [id, p] of this.peers) out[id] = p.state;
    this.onPeers(out);
  }

  send(to, kind, extra) {
    this.socket.emit('voice:signal', { to, kind, ...extra });
  }

  makePeer(id, initiator) {
    this.dropPeer(id, false);
    const pc = new RTCPeerConnection({ iceServers: this.iceServers, bundlePolicy: 'max-bundle' });
    const peer = { pc, audio: null, initiator, restarted: false, pending: [], state: 'connecting', failTimer: null };
    this.peers.set(id, peer);

    if (this.track && this.stream) {
      const sender = pc.addTrack(this.track, this.stream);
      try {
        const params = sender.getParameters();
        if (params && Array.isArray(params.encodings) && params.encodings.length) {
          params.encodings[0].maxBitrate = MAX_BITRATE;
          sender.setParameters(params).catch(() => {});
        }
      } catch {}
    } else {
      pc.addTransceiver('audio', { direction: 'recvonly' });
    }

    pc.onicecandidate = (e) => {
      if (this.peers.get(id) !== peer) return;
      this.send(id, 'ice', { candidate: e.candidate ? e.candidate.toJSON() : null });
    };
    pc.ontrack = (e) => {
      if (this.peers.get(id) !== peer) return;
      if (!peer.audio) {
        peer.audio = new Audio();
        peer.audio.autoplay = true;
        peer.audio.setAttribute('playsinline', '');
      }
      peer.audio.srcObject = e.streams && e.streams[0] ? e.streams[0] : new MediaStream([e.track]);
      peer.audio.muted = this.muted.has(id);
      peer.audio.play().catch(() => {});
    };
    pc.onconnectionstatechange = () => this.onState(id, peer);
    pc.oniceconnectionstatechange = () => this.onState(id, peer);
    return peer;
  }

  onState(id, peer) {
    if (this.peers.get(id) !== peer) return;
    const { pc } = peer;
    const s = pc.connectionState || pc.iceConnectionState;
    if (s === 'connected' || pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') {
      clearTimeout(peer.failTimer);
      peer.failTimer = null;
      this.setState(peer, 'connected');
      return;
    }
    if (s === 'failed' || pc.iceConnectionState === 'failed') {
      clearTimeout(peer.failTimer);
      peer.failTimer = null;
      // One ICE restart from the side that offered, then give up on this peer only.
      if (peer.initiator && !peer.restarted) {
        peer.restarted = true;
        this.setState(peer, 'connecting');
        this.offer(id, peer, true);
      } else {
        this.setState(peer, 'failed');
      }
      return;
    }
    if (s === 'disconnected' && !peer.failTimer) {
      // Often comes back by itself; if not within a few seconds, treat it as failed.
      peer.failTimer = setTimeout(() => {
        peer.failTimer = null;
        if (this.peers.get(id) === peer && peer.pc.connectionState !== 'connected') this.setState(peer, 'failed');
      }, 8000);
    }
  }

  setState(peer, state) {
    if (peer.state === state) return;
    peer.state = state;
    this.report();
  }

  async offer(id, peer, iceRestart = false) {
    try {
      const offer = await peer.pc.createOffer(iceRestart ? { iceRestart: true } : undefined);
      if (this.peers.get(id) !== peer) return;
      await peer.pc.setLocalDescription(offer);
      if (this.peers.get(id) !== peer) return;
      this.send(id, 'offer', { sdp: tuneOpus(peer.pc.localDescription.sdp) });
    } catch {
      if (this.peers.get(id) === peer) this.setState(peer, 'failed');
    }
  }

  // Called for everyone already on voice when this player turns voice on.
  connectTo(id) {
    if (this.closed || id === this.selfId) return;
    const peer = this.makePeer(id, true);
    this.report();
    this.offer(id, peer);
  }

  async flushPending(peer) {
    const list = peer.pending;
    peer.pending = [];
    for (const c of list) {
      try { await peer.pc.addIceCandidate(c || undefined); } catch {}
    }
  }

  async handleSignal(msg) {
    if (this.closed || !msg || typeof msg.from !== 'string' || msg.from === this.selfId) return;
    const id = msg.from;
    try {
      if (msg.kind === 'offer') {
        let peer = this.peers.get(id);
        // A fresh offer from a peer we already talk to is an ICE restart on the same connection;
        // anything else (they turned voice off and on again) starts a new connection.
        const restart = peer && peer.pc.signalingState === 'stable' && peer.pc.remoteDescription && !peer.initiator;
        if (!restart) peer = this.makePeer(id, false);
        try {
          await peer.pc.setRemoteDescription({ type: 'offer', sdp: msg.sdp });
        } catch (err) {
          if (!restart) throw err;
          peer = this.makePeer(id, false); // not a restart after all: a new session from that peer
          await peer.pc.setRemoteDescription({ type: 'offer', sdp: msg.sdp });
        }
        if (this.peers.get(id) !== peer) return;
        await this.flushPending(peer);
        const answer = await peer.pc.createAnswer();
        if (this.peers.get(id) !== peer) return;
        await peer.pc.setLocalDescription(answer);
        if (this.peers.get(id) !== peer) return;
        this.send(id, 'answer', { sdp: tuneOpus(peer.pc.localDescription.sdp) });
        this.report();
      } else if (msg.kind === 'answer') {
        const peer = this.peers.get(id);
        if (!peer || peer.pc.signalingState !== 'have-local-offer') return;
        await peer.pc.setRemoteDescription({ type: 'answer', sdp: msg.sdp });
        await this.flushPending(peer);
      } else if (msg.kind === 'ice') {
        const peer = this.peers.get(id);
        if (!peer) return;
        if (!peer.pc.remoteDescription) { peer.pending.push(msg.candidate); return; }
        try { await peer.pc.addIceCandidate(msg.candidate || undefined); } catch {}
      }
    } catch {
      const peer = this.peers.get(id);
      if (peer) this.setState(peer, 'failed');
    }
  }

  dropPeer(id, notify = true) {
    const p = this.peers.get(id);
    if (!p) return;
    this.peers.delete(id);
    clearTimeout(p.failTimer);
    try { p.pc.onicecandidate = null; p.pc.ontrack = null; p.pc.onconnectionstatechange = null; p.pc.oniceconnectionstatechange = null; } catch {}
    try { p.pc.close(); } catch {}
    if (p.audio) {
      try { p.audio.pause(); } catch {}
      p.audio.srcObject = null;
    }
    if (notify) this.report();
  }

  // Keep connections only to the given ids (players still on voice and seated).
  keepOnly(ids) {
    for (const id of [...this.peers.keys()]) if (!ids.has(id)) this.dropPeer(id);
  }

  close() {
    this.closed = true;
    for (const id of [...this.peers.keys()]) this.dropPeer(id, false);
    this.releaseMic();
    this.onPeers({});
  }
}
