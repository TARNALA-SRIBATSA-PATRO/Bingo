// Colours for the arcade canvases (copied from client/src/games/runner/palette.js), read from the
// App.css tokens at run time: every colour is a token or a mix of tokens with white or black.
const TOKENS = ['bg', 'bg-raised', 'surface', 'surface-2', 'surface-3', 'line', 'line-strong', 'ink', 'ink-2', 'ink-3',
  'brass', 'brass-deep', 'ok', 'bad', 'info', 'edge', 'glow'];

let probe = null;
function toRgb(value) {
  if (!value) return null;
  try {
    if (!probe) probe = document.createElement('canvas').getContext('2d');
    probe.fillStyle = '#010203';
    probe.fillStyle = value.trim();
    const s = probe.fillStyle;
    if (s === '#010203' && value.trim() !== '#010203') return null;
    if (s[0] === '#') return [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
    const m = s.match(/rgba?\(([^)]+)\)/);
    if (m) { const p = m[1].split(',').map(Number); return [p[0], p[1], p[2]]; }
  } catch { /* no canvas */ }
  return null;
}

const W = [255, 255, 255];
const K = [0, 0, 0];

// mix(a, b, t): t = 0 gives a, 1 gives b.
export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const light = (a, t) => mix(a, W, t);
export const shade = (a, t) => mix(a, K, t);
export const css = (c, alpha = 1) => (alpha >= 1
  ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`
  : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${alpha})`);

export function readPalette(el) {
  const cs = getComputedStyle(el || document.documentElement);
  const P = {};
  for (const t of TOKENS) P[t] = toRgb(cs.getPropertyValue('--' + t));
  // A token that is missing falls back to a grey derived from the ink and background tokens.
  const ink = P.ink || [235, 235, 235];
  const bg = P.bg || [20, 20, 30];
  for (const t of TOKENS) if (!P[t]) P[t] = mix(bg, ink, t.startsWith('ink') ? 0.8 : 0.3);
  return P;
}

// Six distinct piece colours (gems, bubbles, bricks) from the tokens: amber, red, green, blue, and
// two mixes (violet from the glow, orange). Each entry: { base, hi, lo } as rgb arrays.
export function pieceColours(P) {
  const violet = light(mix(P.glow, P.info, 0.25), 0.35);
  const orange = mix(P.bad, P.brass, 0.5);
  return [P.brass, P.bad, P.ok, P.info, violet, orange].map((c) => ({ base: c, hi: light(c, 0.55), lo: shade(c, 0.45) }));
}
