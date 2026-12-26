// Game-feel sound kit: every effect is synthesised with WebAudio, so nothing is downloaded and it
// works offline. `play('place')` from anywhere; boards use `useGameSound()`.
// Follows the effects switch (utils/sfx.js, shared with the Bingo screens) and an effects volume
// kept in settings as `sfxVolume` (0..1). Muted means no AudioContext is even created. Never throws.
import { useCallback, useEffect, useRef } from 'react';
import { isSfxMuted } from '../../utils/sfx';
import { getSetting, setSetting, SETTINGS_EVENT } from '../../utils/settings';

export const SOUND_NAMES = [
  'tap', 'place', 'drop', 'flip', 'dice', 'deal', 'card', 'capture', 'splash', 'explosion',
  'tick', 'tickLast', 'turn', 'move', 'win', 'lose', 'draw', 'emote',
  'goal', 'ladder', 'snake', 'strike', 'foul', 'bow', 'thunk',
  'trick', 'pick', 'wild', 'match', 'miss', 'night', 'dawn', 'check'
];

const DEFAULT_VOLUME = 0.8;
let ctx = null;
let master = null;
let noiseBuf = null;
let volume = readVolume();
const lastAt = Object.create(null);
let lastBoardAt = 0;

// True when a board played its own sound within `ms`; the room shell then skips its generic
// "someone moved" sound so the two do not stack.
export function boardPlayedWithin(ms) { return performance.now() - lastBoardAt < ms; }

function readVolume() {
  try {
    const v = Number(getSetting('sfxVolume'));
    return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : DEFAULT_VOLUME;
  } catch {
    return DEFAULT_VOLUME;
  }
}

export function getEffectsVolume() { return volume; }
export function setEffectsVolume(v) {
  const n = Math.min(1, Math.max(0, Number(v) || 0));
  setSetting('sfxVolume', n);
}

if (typeof window !== 'undefined') {
  const sync = () => {
    volume = readVolume();
    if (master && ctx) { try { master.gain.setTargetAtTime(volume, ctx.currentTime, 0.02); } catch {} }
  };
  window.addEventListener(SETTINGS_EVENT, sync);
  window.addEventListener('storage', sync);
  // Browsers keep audio locked until a gesture: resume an existing context on the first one.
  const unlock = () => {
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    if (ctx && ctx.state === 'running') {
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
    }
  };
  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('keydown', unlock, true);
}

function audio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return null;
  ctx = new Ctor();
  master = ctx.createGain();
  master.gain.value = volume;
  master.connect(ctx.destination);
  // One second of white noise, reused (at random offsets) by every noisy sound.
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

function env(g, t0, peak, attack, dur) {
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
}

function tone(c, { f, to = f, type = 'sine', at = 0, dur = 0.12, gain = 0.15, attack = 0.005 }) {
  const t0 = c.currentTime + at;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t0);
  if (to !== f) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
  env(g, t0, gain, attack, dur);
  o.connect(g).connect(master);
  o.start(t0);
  o.stop(t0 + dur + 0.03);
}

function noise(c, { at = 0, dur = 0.08, gain = 0.12, filter = 'lowpass', freq = 2000, to = freq, q = 0.8, attack = 0.003 }) {
  const t0 = c.currentTime + at;
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  const bq = c.createBiquadFilter();
  bq.type = filter;
  bq.Q.value = q;
  bq.frequency.setValueAtTime(freq, t0);
  if (to !== freq) bq.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
  const g = c.createGain();
  env(g, t0, gain, attack, dur);
  src.connect(bq).connect(g).connect(master);
  src.start(t0, Math.random() * 0.5);
  src.stop(t0 + dur + 0.03);
}

// A soft bell: a sine with a quieter, slightly detuned overtone.
function bell(c, f, at, dur = 0.5, gain = 0.12) {
  tone(c, { f, at, dur, gain, attack: 0.004 });
  tone(c, { f: f * 2.01, at, dur: dur * 0.6, gain: gain * 0.35, attack: 0.004 });
}

const SOUNDS = {
  tap(c) { tone(c, { f: 880, type: 'sine', dur: 0.045, gain: 0.08 }); },
  place(c) {
    noise(c, { dur: 0.035, gain: 0.1, filter: 'bandpass', freq: 2400, q: 1.2 });
    tone(c, { f: 420, to: 260, type: 'triangle', dur: 0.1, gain: 0.16 });
  },
  drop(c) {
    tone(c, { f: 700, to: 180, type: 'sine', dur: 0.16, gain: 0.12 });
    tone(c, { f: 140, to: 70, type: 'triangle', at: 0.14, dur: 0.12, gain: 0.2 });
    noise(c, { at: 0.14, dur: 0.05, gain: 0.08, freq: 900 });
  },
  flip(c) {
    noise(c, { dur: 0.09, gain: 0.1, filter: 'bandpass', freq: 1200, to: 4200, q: 1.5 });
    tone(c, { f: 620, to: 980, type: 'sine', at: 0.02, dur: 0.07, gain: 0.05 });
  },
  dice(c) {
    for (let i = 0; i < 6; i++) {
      const at = i * 0.055 + Math.random() * 0.02;
      noise(c, { at, dur: 0.03, gain: 0.14 - i * 0.015, filter: 'bandpass', freq: 1800 + Math.random() * 1600, q: 3 });
      tone(c, { f: 300 + Math.random() * 200, type: 'square', at, dur: 0.02, gain: 0.02 });
    }
  },
  deal(c) { noise(c, { dur: 0.1, gain: 0.12, filter: 'highpass', freq: 1800, to: 5200, q: 0.6, attack: 0.02 }); },
  card(c) {
    noise(c, { dur: 0.05, gain: 0.14, filter: 'bandpass', freq: 3000, q: 1 });
    tone(c, { f: 240, to: 160, type: 'triangle', at: 0.01, dur: 0.07, gain: 0.1 });
  },
  capture(c) {
    noise(c, { dur: 0.04, gain: 0.12, filter: 'bandpass', freq: 2600, q: 2 });
    tone(c, { f: 520, type: 'triangle', at: 0.02, dur: 0.09, gain: 0.13 });
    tone(c, { f: 780, type: 'triangle', at: 0.09, dur: 0.14, gain: 0.12 });
  },
  splash(c) {
    noise(c, { dur: 0.45, gain: 0.16, filter: 'lowpass', freq: 3600, to: 400, attack: 0.01 });
    tone(c, { f: 900, to: 300, type: 'sine', dur: 0.12, gain: 0.05 });
  },
  explosion(c) {
    noise(c, { dur: 0.7, gain: 0.3, filter: 'lowpass', freq: 1600, to: 120, attack: 0.004 });
    tone(c, { f: 120, to: 35, type: 'sine', dur: 0.6, gain: 0.3 });
  },
  tick(c) { tone(c, { f: 1250, type: 'square', dur: 0.03, gain: 0.035 }); },
  tickLast(c) { tone(c, { f: 1600, type: 'square', dur: 0.05, gain: 0.05 }); },
  turn(c) {
    bell(c, 784, 0, 0.35, 0.11);
    bell(c, 1175, 0.11, 0.55, 0.1);
  },
  move(c) { tone(c, { f: 520, to: 400, type: 'sine', dur: 0.07, gain: 0.07 }); },
  // A token reaches home / a goal.
  goal(c) { [659, 880, 1175].forEach((f, i) => bell(c, f, i * 0.07, 0.3, 0.08)); },
  // Climbing a ladder: a quick rising run.
  ladder(c) { [392, 494, 587, 698, 784].forEach((f, i) => tone(c, { f, type: 'triangle', at: i * 0.06, dur: 0.08, gain: 0.09 })); },
  // A snake bite: a hiss and a falling slide.
  snake(c) {
    noise(c, { dur: 0.35, gain: 0.08, filter: 'highpass', freq: 4000, q: 0.7, attack: 0.03 });
    tone(c, { f: 520, to: 130, type: 'sawtooth', at: 0.1, dur: 0.45, gain: 0.06 });
  },
  // The striker (or a cue) hitting: a sharp wooden knock.
  strike(c) {
    noise(c, { dur: 0.03, gain: 0.18, filter: 'bandpass', freq: 1800, q: 2 });
    tone(c, { f: 300, to: 180, type: 'triangle', dur: 0.06, gain: 0.16 });
  },
  // A foul: a low double buzz.
  foul(c) {
    tone(c, { f: 160, type: 'square', dur: 0.12, gain: 0.05 });
    tone(c, { f: 150, type: 'square', at: 0.15, dur: 0.16, gain: 0.05 });
  },
  // Bow release: a twang.
  bow(c) {
    tone(c, { f: 180, to: 140, type: 'sawtooth', dur: 0.18, gain: 0.07 });
    noise(c, { dur: 0.12, gain: 0.06, filter: 'highpass', freq: 2500, to: 6000 });
  },
  // An arrow landing in the target.
  thunk(c) {
    tone(c, { f: 160, to: 90, type: 'sine', dur: 0.12, gain: 0.22 });
    noise(c, { dur: 0.04, gain: 0.12, filter: 'lowpass', freq: 1400 });
  },
  // A trick collected: cards swept together and a small confirm.
  trick(c) {
    noise(c, { dur: 0.16, gain: 0.1, filter: 'bandpass', freq: 900, to: 2600, q: 0.9, attack: 0.03 });
    tone(c, { f: 587, type: 'triangle', at: 0.12, dur: 0.12, gain: 0.08 });
  },
  // A card taken from the stock or discard pile: a short slide.
  pick(c) { noise(c, { dur: 0.07, gain: 0.1, filter: 'bandpass', freq: 3800, to: 2000, q: 1.2, attack: 0.01 }); },
  // A wild card: a shimmering upward sweep.
  wild(c) {
    noise(c, { dur: 0.05, gain: 0.12, filter: 'bandpass', freq: 3000, q: 1 });
    [784, 988, 1175, 1568].forEach((f, i) => tone(c, { f, type: 'sine', at: 0.03 + i * 0.045, dur: 0.16, gain: 0.06 }));
  },
  // A pair found.
  match(c) { bell(c, 880, 0, 0.25, 0.09); bell(c, 1319, 0.08, 0.4, 0.08); },
  // Not a pair: a soft low pair of notes.
  miss(c) {
    tone(c, { f: 330, type: 'sine', dur: 0.1, gain: 0.06 });
    tone(c, { f: 262, type: 'sine', at: 0.1, dur: 0.14, gain: 0.05 });
  },
  // Night falls: a low, slow falling pair.
  night(c) {
    tone(c, { f: 392, to: 370, type: 'sine', dur: 0.5, gain: 0.08, attack: 0.08 });
    tone(c, { f: 262, to: 247, type: 'sine', at: 0.3, dur: 0.8, gain: 0.08, attack: 0.1 });
  },
  // Dawn: soft rising chimes.
  dawn(c) { [523, 659, 784, 1047].forEach((f, i) => bell(c, f, i * 0.12, 0.6, 0.06)); },
  // Check: a short two-note alert.
  check(c) {
    tone(c, { f: 988, type: 'square', dur: 0.06, gain: 0.04 });
    tone(c, { f: 1319, type: 'square', at: 0.08, dur: 0.09, gain: 0.04 });
  },
  emote(c) { tone(c, { f: 660, to: 990, type: 'sine', dur: 0.09, gain: 0.06 }); },
  win(c) {
    [523, 659, 784, 1047].forEach((f, i) => tone(c, { f, type: 'triangle', at: i * 0.1, dur: 0.2, gain: 0.14 }));
    [523, 659, 784, 1047].forEach(f => tone(c, { f, type: 'triangle', at: 0.44, dur: 0.9, gain: 0.06, attack: 0.02 }));
    bell(c, 2093, 0.44, 0.8, 0.04);
  },
  lose(c) {
    tone(c, { f: 392, to: 370, type: 'triangle', dur: 0.24, gain: 0.11 });
    tone(c, { f: 330, to: 311, type: 'triangle', at: 0.22, dur: 0.26, gain: 0.1 });
    tone(c, { f: 262, to: 220, type: 'triangle', at: 0.46, dur: 0.5, gain: 0.09 });
  },
  draw(c) {
    tone(c, { f: 523, type: 'triangle', dur: 0.18, gain: 0.1 });
    tone(c, { f: 523, type: 'triangle', at: 0.2, dur: 0.18, gain: 0.08 });
    tone(c, { f: 659, type: 'sine', at: 0.2, dur: 0.4, gain: 0.06 });
  }
};
// Aliases so board code can use the names that read naturally.
SOUNDS.cardPlay = SOUNDS.card;
SOUNDS.cardDeal = SOUNDS.deal;
SOUNDS.diceRoll = SOUNDS.dice;

// Play one effect. Repeats of the same sound inside 35 ms are merged (a board that fires twice).
export function play(name) {
  try {
    if (typeof window !== 'undefined' && window.__feelLog) window.__feelLog.push(name); // test hook
    if (volume <= 0 || isSfxMuted()) return;
    const fn = SOUNDS[name];
    if (!fn || typeof window === 'undefined') return;
    const now = performance.now();
    if (lastAt[name] && now - lastAt[name] < 35) return;
    lastAt[name] = now;
    const c = audio();
    if (!c) return;
    fn(c);
  } catch {}
}

// For boards: `const sound = useGameSound(); sound('capture');`
export function useGameSound() {
  return useCallback((name) => {
    lastBoardAt = typeof performance !== 'undefined' ? performance.now() : 0;
    play(name);
  }, []);
}

export default play;

// The deal that happened before the board was on screen (useViewSound only hears changes): plays
// 'deal' once on the first view if `fresh(view)` says nothing has been played yet, and again when
// a finished game is dealt afresh.
export function useDealSound(view, fresh) {
  const sound = useGameSound();
  const prev = useRef(null);
  useEffect(() => {
    if (!view) return;
    const p = prev.current;
    prev.current = view;
    if (p && !(p.phase === 'over' && view.phase !== 'over')) return;
    try { if (fresh(view)) sound('deal'); } catch {}
  }, [view]); // eslint-disable-line react-hooks/exhaustive-deps
}

// For boards: call `diff(prev, next, sound)` whenever the view changes (not on first render and
// not on re-renders with the same view), so sounds follow what actually changed on the table.
export function useViewSound(view, diff) {
  const sound = useGameSound();
  const prev = useRef(view);
  useEffect(() => {
    const p = prev.current;
    prev.current = view;
    if (!p || !view || p === view) return;
    try { diff(p, view, sound); } catch {}
  }, [view]); // eslint-disable-line react-hooks/exhaustive-deps
}
