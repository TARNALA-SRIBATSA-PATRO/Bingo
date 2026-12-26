// Realism kit: physical motion. Small Web Animations helpers that give pieces weight: they rise
// with a growing shadow, travel on an arc, land with a squash and settle on a spring. Everything is
// transform/opacity only (compositor friendly) and returns a Promise that resolves when it ends.
// Under html.lite or prefers-reduced-motion each helper resolves at once and moves nothing.
//
// All helpers use FLIP: render the piece at its NEW place first, then call the helper with the
// offset from where it WAS (dx, dy in px; for SVG elements, in user units).

export const EASE = {
  spring: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
  outBack: 'cubic-bezier(0.3, 1.35, 0.5, 1)',
  heavy: 'cubic-bezier(0.22, 0.9, 0.24, 1)',
  fall: 'cubic-bezier(0.55, 0, 0.85, 0.35)',
  settle: 'cubic-bezier(0.2, 0.8, 0.3, 1)',
};

export function calm() {
  if (typeof window === 'undefined') return true;
  if (document.documentElement.classList.contains('lite')) return true;
  return !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

// A damped spring sampled into a CSS linear() easing (falls back to EASE.spring where unsupported).
// stiffness ~ 120-400, damping ~ 10-30. Returns { easing, duration } with the settle time in ms.
const springCache = new Map();
export function spring(stiffness = 220, damping = 18, mass = 1) {
  const key = `${stiffness}|${damping}|${mass}`;
  if (springCache.has(key)) return springCache.get(key);
  const dt = 1 / 120;
  let x = 0, v = 0, t = 0;
  const pts = [];
  let still = 0;
  while (t < 3) {
    const a = (-stiffness * (x - 1) - damping * v) / mass;
    v += a * dt; x += v * dt; t += dt;
    pts.push(x);
    if (Math.abs(x - 1) < 0.002 && Math.abs(v) < 0.02) { if (++still > 6) break; } else still = 0;
  }
  const duration = Math.round(t * 1000);
  const step = Math.max(1, Math.floor(pts.length / 40));
  const samples = [0];
  for (let i = step; i < pts.length; i += step) samples.push(+pts[i].toFixed(4));
  samples.push(1);
  const linear = `linear(${samples.join(', ')})`;
  const ok = typeof CSS !== 'undefined' && CSS.supports?.('animation-timing-function', 'linear(0, 1)');
  const out = { easing: ok ? linear : EASE.spring, duration };
  springCache.set(key, out);
  return out;
}

function prep(el) {
  if (typeof SVGElement !== 'undefined' && el instanceof SVGElement) {
    el.style.transformBox = 'fill-box';
    el.style.transformOrigin = '50% 85%';
  } else if (!el.style.transformOrigin) {
    el.style.transformOrigin = '50% 85%';
  }
}
const done = (anim) => (anim ? anim.finished.then(() => {}, () => {}) : Promise.resolve());
const easeOut = (t) => 1 - Math.pow(1 - t, 3);

// Pick a piece up at (dx, dy) from its new place, carry it on an arc and set it down.
//   el       the piece (HTML element or SVG <g>), already rendered at its destination
//   shadow   optional ground-shadow element, rendered at the destination too: it follows the piece
//            on the ground, grows wider and fainter while the piece is in the air
//   lift     peak height in px (default 14), duration ms (default from distance, 280-560)
export function liftAndPlace(el, { dx = 0, dy = 0, shadow = null, lift = 14, duration } = {}) {
  if (!el || calm() || (!dx && !dy)) return Promise.resolve();
  prep(el);
  const dist = Math.hypot(dx, dy);
  const ms = duration || Math.min(560, Math.max(280, 220 + dist * 1.1));
  const N = 14;
  const travel = 0.78;
  const frames = [];
  const sFrames = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const e = easeOut(t);
    const arc = Math.sin(Math.PI * t);
    const x = dx * (1 - e), y = dy * (1 - e);
    const s = 1 + 0.08 * arc;
    frames.push({ offset: t * travel, transform: `translate(${x}px, ${y - lift * arc}px) scale(${s})` });
    sFrames.push({ offset: t * travel, transform: `translate(${x}px, ${y}px) scale(${1 + 0.35 * arc})`, opacity: 1 - 0.45 * arc });
  }
  frames.push({ offset: 0.88, transform: 'translate(0, 0) scale(1.07, 0.9)' });
  frames.push({ offset: 0.95, transform: 'translate(0, 0) scale(0.98, 1.03)' });
  frames.push({ offset: 1, transform: 'none' });
  sFrames.push({ offset: 0.88, transform: 'scale(1.08, 0.94)', opacity: 1 });
  sFrames.push({ offset: 1, transform: 'none', opacity: 1 });
  const a = el.animate(frames, { duration: ms, easing: 'linear' });
  if (shadow) { prep(shadow); shadow.style.transformOrigin = '50% 50%'; shadow.animate(sFrames, { duration: ms, easing: 'linear' }); }
  return done(a);
}

// Step a piece square by square (Ludo, Snakes and Ladders). points: offsets FROM the final place of
// every stop along the way, first = where it starts, e.g. [{x:-96,y:0},{x:-64,y:0},{x:-32,y:0}].
// Each step is a short hop with a tiny landing squash.
export async function hopAlong(el, points, { hop = 9, stepMs = 150, shadow = null } = {}) {
  if (!el || calm() || !points?.length) return;
  prep(el);
  const path = [...points, { x: 0, y: 0 }];
  const frames = [];
  const sFrames = [];
  const n = path.length - 1;
  for (let i = 0; i < n; i++) {
    const a = path[i], b = path[i + 1];
    for (let k = 0; k <= 6; k++) {
      if (i > 0 && k === 0) continue;
      const t = k / 6;
      const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
      const arc = Math.sin(Math.PI * t);
      const off = (i + t) / n;
      const squash = k === 6 ? ' scale(1.06, 0.92)' : ` scale(${1 + 0.05 * arc})`;
      frames.push({ offset: off, transform: `translate(${x}px, ${y - hop * arc}px)${squash}` });
      sFrames.push({ offset: off, transform: `translate(${x}px, ${y}px) scale(${1 + 0.25 * arc})`, opacity: 1 - 0.35 * arc });
    }
  }
  frames[frames.length - 1] = { offset: 1, transform: 'none' };
  const anim = el.animate(frames, { duration: stepMs * n, easing: 'linear' });
  if (shadow) { prep(shadow); shadow.style.transformOrigin = '50% 50%'; shadow.animate(sFrames, { duration: stepMs * n, easing: 'linear' }); }
  return done(anim);
}

// Drop from above and land (connect-four disc, stone, card onto a pile). from: px above (negative y).
export function dropIn(el, { from = -80, duration = 460 } = {}) {
  if (!el || calm()) return Promise.resolve();
  prep(el);
  return done(el.animate([
    { offset: 0, transform: `translateY(${from}px)`, easing: EASE.fall },
    { offset: 0.62, transform: 'translateY(0) scale(1.06, 0.9)', easing: 'ease-out' },
    { offset: 0.8, transform: `translateY(${Math.max(-8, from * 0.06)}px) scale(0.98, 1.03)`, easing: 'ease-in' },
    { offset: 0.92, transform: 'translateY(0) scale(1.01, 0.99)' },
    { offset: 1, transform: 'none' },
  ], { duration }));
}

// Just the landing: piece already in place, give it the weight of having been set down.
export function landSquash(el, { amount = 1, duration = 260 } = {}) {
  if (!el || calm()) return Promise.resolve();
  prep(el);
  const a = 0.08 * amount;
  return done(el.animate([
    { transform: `scale(${1 + a * 0.75}, ${1 - a})` },
    { transform: `scale(${1 - a * 0.25}, ${1 + a * 0.35})`, offset: 0.55 },
    { transform: 'none' },
  ], { duration, easing: EASE.settle }));
}

// Slide with weight: travels from (dx, dy) to its place, overshoots a hair and settles.
export function slideWeighted(el, { dx = 0, dy = 0, duration } = {}) {
  if (!el || calm() || (!dx && !dy)) return Promise.resolve();
  const s = spring(260, 24);
  return done(el.animate([
    { transform: `translate(${dx}px, ${dy}px)` },
    { transform: 'none' },
  ], { duration: duration || Math.min(520, s.duration), easing: s.easing }));
}

// Flip anything in place around Y with a lift at the midpoint (use Flip3D for two-faced cards).
// mid: called at the halfway point (swap the face there). Resolves when done.
export function flipInPlace(el, { duration = 420, mid } = {}) {
  if (!el || calm()) { mid?.(); return Promise.resolve(); }
  const half = duration / 2;
  const up = el.animate([
    { transform: 'perspective(600px) rotateY(0deg) scale(1)' },
    { transform: 'perspective(600px) rotateY(90deg) scale(1.08)' },
  ], { duration: half, easing: 'ease-in' });
  return up.finished.then(() => {
    mid?.();
    return done(el.animate([
      { transform: 'perspective(600px) rotateY(-90deg) scale(1.08)' },
      { transform: 'perspective(600px) rotateY(0deg) scale(1)' },
    ], { duration: half, easing: EASE.outBack }));
  }, () => mid?.());
}

// Recoil / impact: a short knock in a direction (archery target hit, carrom strike, wrong move).
export function knock(el, { dx = 0, dy = 3, duration = 240 } = {}) {
  if (!el || calm()) return Promise.resolve();
  return done(el.animate([
    { transform: 'none' },
    { transform: `translate(${dx}px, ${dy}px)`, offset: 0.25 },
    { transform: `translate(${-dx * 0.3}px, ${-dy * 0.3}px)`, offset: 0.6 },
    { transform: 'none' },
  ], { duration, easing: 'ease-out' }));
}
