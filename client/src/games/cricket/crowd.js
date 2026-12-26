// Cricket crowd: filtered noise that swells (roar for boundaries, groan for wickets, murmur otherwise). Follows the effects switch and
// volume like the rest of the sounds; nothing is created while muted. Never throws.
import { isSfxMuted } from '../../utils/sfx';
import { getEffectsVolume } from '../../play/feel/sound';

let ctx = null;
let noise = null;

export function crowd(kind) {
  try {
    const volume = getEffectsVolume();
    if (volume <= 0 || isSfxMuted()) return;
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return;
    if (!ctx) {
      ctx = new Ctor();
      noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = noise.getChannelData(0);
      let last = 0;
      for (let i = 0; i < d.length; i += 1) { last = (last + 0.04 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 4 + (Math.random() - 0.5) * 0.3; }
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const t = ctx.currentTime;
    // [loudness, seconds, filter start, filter end]
    const [peak, dur, from, to] = kind === 'roar' ? [0.3, 2.2, 600, 1700] : kind === 'cheer' ? [0.22, 1.6, 700, 1400] : kind === 'groan' ? [0.18, 1.2, 800, 260] : [0.07, 0.8, 600, 800];
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = 0.7;
    band.frequency.setValueAtTime(from, t);
    band.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak * volume, t + dur * 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(band).connect(g).connect(ctx.destination);
    src.start(t);
    src.stop(t + dur + 0.05);
  } catch { /* no sound */ }
}
