// Quiet synthesised village and mountain sounds (no audio files): birds, cowbells, a train horn,
// chatter, a stream, wind, rain, the cycle bell, a splash and a comic "whoa". Respects the app's
// sound switch and effects volume; makes no AudioContext while muted. Never throws.
import { isSfxMuted } from '../../utils/sfx';
import { getEffectsVolume } from '../../play/feel/sound';

let ac = null;
function ctx() {
  if (isSfxMuted() || getEffectsVolume() <= 0) return null;
  try {
    if (!ac) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return null; ac = new A(); }
    if (ac.state === 'suspended') ac.resume().catch(() => {});
    return ac;
  } catch { return null; }
}

function gainNode(a, level, t0, dur, attack = 0.01) {
  const g = a.createGain();
  const v = Math.max(0.0001, level * getEffectsVolume());
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(v, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  g.connect(a.destination);
  return g;
}
function tone(a, type, f0, f1, t0, dur, level, attack) {
  const o = a.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t0);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
  o.connect(gainNode(a, level, t0, dur, attack));
  o.start(t0); o.stop(t0 + dur + 0.02);
}
let noiseBuf = null;
function noise(a, t0, dur, level, freq, q = 1, type = 'bandpass') {
  if (!noiseBuf) {
    noiseBuf = a.createBuffer(1, a.sampleRate, a.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const s = a.createBufferSource();
  s.buffer = noiseBuf;
  const f = a.createBiquadFilter();
  f.type = type; f.frequency.value = freq; f.Q.value = q;
  s.connect(f); f.connect(gainNode(a, level, t0, dur, 0.02));
  s.start(t0); s.stop(t0 + dur + 0.02);
}

const SOUNDS = {
  birds(a, t) { for (let i = 0; i < 3; i++) tone(a, 'sine', 2600 + i * 300, 3600, t + i * 0.14, 0.09, 0.05); },
  cowbell(a, t) { tone(a, 'triangle', 540, 530, t, 0.5, 0.05); tone(a, 'triangle', 800, 790, t, 0.35, 0.03); tone(a, 'triangle', 540, 530, t + 0.4, 0.4, 0.035); },
  horn(a, t) { tone(a, 'sawtooth', 311, 300, t, 1.1, 0.03, 0.08); tone(a, 'sawtooth', 370, 360, t, 1.1, 0.025, 0.08); },
  chatter(a, t) { for (let i = 0; i < 5; i++) noise(a, t + i * 0.12, 0.09, 0.025, 600 + (i % 3) * 300, 4); },
  stream(a, t) { noise(a, t, 1.6, 0.02, 1800, 0.6); },
  wind(a, t) { noise(a, t, 2.2, 0.025, 400, 0.4, 'lowpass'); },
  rain(a, t) { noise(a, t, 1.8, 0.02, 5000, 0.4, 'highpass'); },
  bell(a, t) { tone(a, 'sine', 2100, 2100, t, 0.25, 0.08); tone(a, 'sine', 2100, 2100, t + 0.16, 0.35, 0.07); },
  splash(a, t) { noise(a, t, 0.35, 0.12, 1200, 0.8); noise(a, t + 0.05, 0.25, 0.06, 3000, 1); },
  whoa(a, t) { tone(a, 'triangle', 420, 260, t + 0.05, 0.45, 0.06, 0.04); },
};

export function playAmbient(name) {
  const fn = SOUNDS[name];
  if (!fn) return;
  const a = ctx();
  if (!a) return;
  try { fn(a, a.currentTime + 0.01); } catch { /* audio is a nicety */ }
}

// Schedules the theme's ambient sounds while a run is on screen. Returns a stop function.
export function startAmbient(list, isOn) {
  if (!Array.isArray(list) || !list.length) return () => {};
  const timers = list.map(() => 0);
  let live = true;
  const plan = (item, i) => {
    const [lo, hi] = item.gap || [8, 16];
    const ms = (lo + Math.random() * (hi - lo)) * 1000;
    timers[i] = setTimeout(() => { if (!live) return; if (isOn()) playAmbient(item.sound); plan(item, i); }, ms);
  };
  list.forEach(plan);
  return () => { live = false; for (const t of timers) clearTimeout(t); };
}
