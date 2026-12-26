// Painting helpers shared by the runner art: the runner child (seen from behind), pickups and
// small drawing utilities. Everything paints into an offscreen canvas once (see renderer.sprite).
import { mix, light, shade, css } from './palette.js';
import { ITEM } from '../../../../games/runner/engine.js';

export const rr = (g, x, y, w, h, r) => {
  const q = Math.max(0, Math.min(r, w / 2, h / 2));
  g.beginPath();
  g.moveTo(x + q, y);
  g.arcTo(x + w, y, x + w, y + h, q);
  g.arcTo(x + w, y + h, x, y + h, q);
  g.arcTo(x, y + h, x, y, q);
  g.arcTo(x, y, x + w, y, q);
  g.closePath();
};
export const disc = (g, x, y, r) => { g.beginPath(); g.arc(x, y, Math.max(0.5, r), 0, Math.PI * 2); };
export const ell = (g, x, y, rx, ry, rot = 0) => { g.beginPath(); g.ellipse(x, y, Math.max(0.5, rx), Math.max(0.5, ry), rot, 0, Math.PI * 2); };
export const line = (g, pts, width, colour) => {
  g.strokeStyle = colour; g.lineWidth = width; g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath(); g.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
  g.stroke();
};
// Vertical light: lit at the top left, shaded at the bottom (the kit's key light).
export const litFill = (g, c, y0, y1, k = 0.18) => {
  const gr = g.createLinearGradient(0, y0, 0, y1);
  gr.addColorStop(0, css(light(c, k)));
  gr.addColorStop(1, css(shade(c, k * 1.4)));
  return gr;
};

export function skin(P) { return shade(mix(P.brass, P.bad, 0.3), 0.42); }

// The runner child from behind. pose 0 run (frame 0..3), 1 jump, 2 slide. style: colours.
export function paintKid(g, w, h, P, pose, frame, tint, style) {
  const sk = skin(P);
  const hair = shade(P.edge, 0.1);
  const top = style.top(P);
  const bottom = style.bottom(P);
  const bag = style.bag(P);
  const u = w;
  if (pose === 2) {
    // Sliding: low and wide, leaning back, one arm out for balance.
    const by = h * 0.62;
    line(g, [u * 0.32, by, u * 0.12, h * 0.9], u * 0.09, css(sk));
    line(g, [u * 0.62, by, u * 0.86, h * 0.93], u * 0.1, css(bottom));
    line(g, [u * 0.42, by, u * 0.6, h * 0.94], u * 0.1, css(bottom));
    g.fillStyle = litFill(g, top, h * 0.3, h * 0.75);
    rr(g, u * 0.26, h * 0.34, u * 0.48, h * 0.38, u * 0.1); g.fill();
    g.fillStyle = litFill(g, bag, h * 0.32, h * 0.62);
    rr(g, u * 0.34, h * 0.36, u * 0.32, h * 0.24, u * 0.06); g.fill();
    g.fillStyle = css(sk); disc(g, u * 0.5, h * 0.25, u * 0.11); g.fill();
    g.fillStyle = css(hair); disc(g, u * 0.5, h * 0.23, u * 0.105); g.fill();
    if (style.cap) { g.fillStyle = css(style.cap(P)); ell(g, u * 0.5, h * 0.17, u * 0.11, h * 0.06); g.fill(); }
    line(g, [u * 0.7, h * 0.42, u * 0.92, h * 0.58], u * 0.06, css(top));
  } else {
    const air = pose === 1;
    const ph = air ? 0 : (frame % 4) / 4 * Math.PI * 2;
    const sw = Math.sin(ph);
    const hipY = h * 0.6;
    // Legs (shorts above, skin below).
    const legs = air
      ? [[u * 0.4, hipY, u * 0.3, h * 0.74, u * 0.38, h * 0.86], [u * 0.6, hipY, u * 0.72, h * 0.72, u * 0.62, h * 0.84]]
      : [[u * 0.42, hipY, u * 0.4 - sw * u * 0.04, h * 0.8, u * 0.41, h * (0.97 - Math.max(0, sw) * 0.1)],
        [u * 0.58, hipY, u * 0.6 + sw * u * 0.04, h * 0.8, u * 0.59, h * (0.97 - Math.max(0, -sw) * 0.1)]];
    for (const L of legs) {
      line(g, L, u * 0.11, css(sk));
      g.fillStyle = css(shade(P.edge, 0.2));
      ell(g, L[4], L[5], u * 0.07, h * 0.022); g.fill();
    }
    g.fillStyle = litFill(g, bottom, h * 0.55, h * 0.7);
    rr(g, u * 0.33, h * 0.54, u * 0.34, h * 0.14, u * 0.04); g.fill();
    // Arms swing opposite to the legs; up in the air.
    const armL = air ? [u * 0.3, h * 0.33, u * 0.14, h * 0.18] : [u * 0.3, h * 0.33, u * 0.2, h * (0.5 + sw * 0.06)];
    const armR = air ? [u * 0.7, h * 0.33, u * 0.86, h * 0.18] : [u * 0.7, h * 0.33, u * 0.8, h * (0.5 - sw * 0.06)];
    line(g, armL, u * 0.085, css(shade(top, 0.08)));
    line(g, armR, u * 0.085, css(shade(top, 0.08)));
    g.fillStyle = css(sk);
    disc(g, armL[2], armL[3], u * 0.045); g.fill();
    disc(g, armR[2], armR[3], u * 0.045); g.fill();
    // Body and school bag.
    g.fillStyle = litFill(g, top, h * 0.26, h * 0.6);
    rr(g, u * 0.29, h * 0.27, u * 0.42, h * 0.33, u * 0.08); g.fill();
    g.fillStyle = litFill(g, bag, h * 0.29, h * 0.52);
    rr(g, u * 0.35, h * 0.3, u * 0.3, h * 0.22, u * 0.06); g.fill();
    g.fillStyle = css(shade(bag, 0.25));
    rr(g, u * 0.38, h * 0.43, u * 0.24, h * 0.05, u * 0.02); g.fill();
    // Head from behind: hair, ears.
    g.fillStyle = css(sk);
    disc(g, u * 0.36, h * 0.17, u * 0.035); g.fill();
    disc(g, u * 0.64, h * 0.17, u * 0.035); g.fill();
    g.fillStyle = css(hair);
    disc(g, u * 0.5, h * 0.155, u * 0.14); g.fill();
    g.fillStyle = css(light(hair, 0.18));
    ell(g, u * 0.45, h * 0.11, u * 0.05, h * 0.02, -0.4); g.fill();
    if (style.cap) {
      g.fillStyle = litFill(g, style.cap(P), h * 0.05, h * 0.14);
      ell(g, u * 0.5, h * 0.11, u * 0.145, h * 0.06); g.fill();
      g.fillStyle = css(light(style.cap(P), 0.4)); disc(g, u * 0.5, h * 0.05, u * 0.035); g.fill();
    }
  }
  if (tint) {
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = tint;
    g.globalAlpha = 0.6;
    g.fillRect(0, 0, w, h);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }
}

// Pickups (indexed by ITEM). `bonus` is the game's own bonus painter (marigold, apricot).
export function makeItems(bonus) {
  const coin = (g, w, h, P) => {
    const r = Math.min(w, h) * 0.46;
    g.fillStyle = css(P['brass-deep']); disc(g, w / 2, h / 2, r); g.fill();
    g.fillStyle = litFill(g, P.brass, h / 2 - r, h / 2 + r, 0.22); disc(g, w / 2, h / 2, r * 0.84); g.fill();
    g.strokeStyle = css(shade(P['brass-deep'], 0.1)); g.lineWidth = r * 0.1; disc(g, w / 2, h / 2, r * 0.5); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.55)'; ell(g, w * 0.4, h * 0.36, r * 0.22, r * 0.12, -0.6); g.fill();
  };
  const magnet = (g, w, h, P) => {
    const r = w * 0.3;
    g.lineCap = 'butt';
    g.strokeStyle = css(P.bad); g.lineWidth = w * 0.2;
    g.beginPath(); g.arc(w / 2, h * 0.42, r, Math.PI, 0, true); g.stroke();
    g.fillStyle = css(light(P.ink, 0.1));
    g.fillRect(w / 2 - r - w * 0.1, h * 0.2, w * 0.2, h * 0.16);
    g.fillRect(w / 2 + r - w * 0.1, h * 0.2, w * 0.2, h * 0.16);
  };
  const double = (g, w, h, P) => {
    const r = Math.min(w, h) * 0.46;
    g.fillStyle = litFill(g, P.ok, h / 2 - r, h / 2 + r, 0.2); disc(g, w / 2, h / 2, r); g.fill();
    g.fillStyle = css(shade(P.ok, 0.6));
    g.font = `800 ${Math.round(r * 0.95)}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('2x', w / 2, h / 2 + r * 0.05);
  };
  const shield = (g, w, h, P) => {
    const r = Math.min(w, h) * 0.44;
    g.fillStyle = css(P.info, 0.3); disc(g, w / 2, h / 2, r); g.fill();
    g.strokeStyle = css(P.info); g.lineWidth = r * 0.16; disc(g, w / 2, h / 2, r * 0.9); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.6)'; ell(g, w * 0.4, h * 0.36, r * 0.25, r * 0.12, -0.6); g.fill();
  };
  const out = [];
  out[ITEM.COIN] = { w: 0.5, h: 0.5, paint: coin };
  out[ITEM.BONUS] = { w: 0.6, h: 0.6, paint: bonus };
  out[ITEM.MAGNET] = { w: 0.6, h: 0.6, paint: magnet };
  out[ITEM.DOUBLE] = { w: 0.6, h: 0.6, paint: double };
  out[ITEM.SHIELD] = { w: 0.65, h: 0.65, paint: shield };
  return out;
}

// Flat ground decal across one lane: an ellipse (puddle) or a band (gap), projected point by point.
export function groundEllipse(ctx, project, x, z0, depth, halfW, fill) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  const zc = z0 + depth / 2;
  for (let i = 0; i <= 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const [px, py] = project(x + Math.cos(a) * halfW, 0, zc + Math.sin(a) * depth / 2);
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}
export function groundQuad(ctx, project, x0, x1, z0, z1, fill, y = 0) {
  const [ax, ay] = project(x0, y, z1);
  const [bx, by] = project(x1, y, z1);
  const [cx, cy] = project(x1, y, z0);
  const [dx, dy] = project(x0, y, z0);
  ctx.fillStyle = fill;
  ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.lineTo(cx, cy); ctx.lineTo(dx, dy); ctx.closePath(); ctx.fill();
}
// Vertical quad facing across the track (a wall at x from z0 to z1, y0 to y1).
export function wallQuad(ctx, project, x, z0, z1, y0, y1, fill) {
  const [ax, ay] = project(x, y1, z1);
  const [bx, by] = project(x, y0, z1);
  const [cx, cy] = project(x, y0, z0);
  const [dx, dy] = project(x, y1, z0);
  ctx.fillStyle = fill;
  ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.lineTo(cx, cy); ctx.lineTo(dx, dy); ctx.closePath(); ctx.fill();
}

export const hashi = (a, b) => {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12;
  return h >>> 0;
};

// ---------------------------------------------------------------------------------------------
// Shared helpers for the character, icon and scenery painters (added with the village art).

// Polygon path from [[x, y], ...] (no fill).
export const poly = (g, pts) => {
  g.beginPath();
  g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
  g.closePath();
};
export const lerp = (a, b, t) => a + (b - a) * t;
export const lerp2 = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];

// Vertical gradient lit at yTop (works in any transform, including y-up metre spaces).
export const vgrad = (g, c, yTop, yBot, k = 0.18) => {
  const gr = g.createLinearGradient(0, yTop, 0, yBot);
  gr.addColorStop(0, css(light(c, k)));
  gr.addColorStop(1, css(shade(c, k * 1.3)));
  return gr;
};

// Painters in metres: origin at the bottom centre of the sprite, y up.
export const metres = (g, w, h, wM, hM) => g.setTransform(w / wM, 0, 0, -h / hM, w / 2, h);

// Small seeded generator (mulberry32) for deterministic painters.
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A blank canvas at paint time (never at import time).
export function newCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(Math.max(1, w), Math.max(1, h));
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = Math.max(1, w); c.height = Math.max(1, h);
    return c;
  }
  return null;
}

// Paints into a scratch canvas, stamps a dark silhouette around it, then the painting on top:
// a crisp outline that keeps small figures readable. Falls back to plain painting.
export function withOutline(g, w, h, colour, px, paintFn) {
  const tmp = px > 0 ? newCanvas(w, h) : null;
  if (!tmp) { paintFn(g); return; }
  const t = tmp.getContext('2d');
  paintFn(t);
  const sil = newCanvas(w, h);
  const s = sil.getContext('2d');
  s.drawImage(tmp, 0, 0);
  s.globalCompositeOperation = 'source-in';
  s.fillStyle = colour;
  s.fillRect(0, 0, w, h);
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    g.drawImage(sil, Math.round(Math.cos(a) * px), Math.round(Math.sin(a) * px));
  }
  g.drawImage(tmp, 0, 0);
  g.restore();
}

// Colour over everything already painted (ghost tint, haze, night).
export function tintOver(g, w, h, colour, alpha) {
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = 'source-atop';
  g.globalAlpha = alpha;
  g.fillStyle = colour;
  g.fillRect(0, 0, w, h);
  g.restore();
}

// Named colours mixed from the tokens (cached per palette object).
const roleCache = new WeakMap();
export function roles(P) {
  let r = roleCache.get(P);
  if (r) return r;
  const wood = mix(P['brass-deep'], P.edge, 0.5);
  const earth = shade(mix(P['brass-deep'], P.bad, 0.25), 0.4);
  const leaf = shade(mix(P.ok, P.brass, 0.15), 0.42);
  r = {
    wood, woodL: light(wood, 0.22), woodD: shade(wood, 0.3),
    earth, mud: light(earth, 0.25), clay: light(earth, 0.42),
    brick: shade(mix(P.bad, P['brass-deep'], 0.35), 0.3),
    terracotta: shade(mix(P.bad, P['brass-deep'], 0.45), 0.18),
    straw: light(mix(P.brass, P['brass-deep'], 0.3), 0.3),
    thatch: shade(mix(P.brass, P['brass-deep'], 0.5), 0.3),
    grass: shade(mix(P.ok, P.brass, 0.3), 0.3),
    leaf, leafD: shade(leaf, 0.35), leafL: light(leaf, 0.18),
    white: mix(P.ink, P.brass, 0.05),
    cream: light(mix(P.brass, P.ink, 0.6), 0.25),
    navy: shade(mix(P.info, P.glow, 0.6), 0.3),
    khaki: shade(mix(P['brass-deep'], P['ink-3'], 0.5), 0.15),
    saffron: mix(P.brass, P.bad, 0.45),
    marigold: mix(P.brass, P.bad, 0.32),
    red: P.bad,
    maroon: shade(mix(P.bad, P.glow, 0.3), 0.3),
    pink: light(mix(P.bad, P.glow, 0.35), 0.18),
    plum: light(mix(P.glow, P.bad, 0.4), 0.15),
    violet: light(mix(P.glow, P.info, 0.3), 0.3),
    teal: mix(P.info, P.ok, 0.5),
    blue: shade(P.info, 0.15),
    sky: light(P.info, 0.3),
    green: shade(P.ok, 0.15),
    yellow: P.brass,
    gold: P.brass,
    goldD: P['brass-deep'],
    silver: mix(P['ink-3'], P.ink, 0.45),
    steel: shade(mix(P['ink-3'], P.info, 0.25), 0.15),
    black: light(P.edge, 0.06),
    hair: mix(P.edge, P['brass-deep'], 0.12),
    grey: mix(P['ink-3'], P.ink, 0.55),
    skin: skin(P),
    water: shade(mix(P.info, P.ok, 0.25), 0.2),
    outline: P.edge,
  };
  roleCache.set(P, r);
  return r;
}

// Unclamped circle / ellipse paths for painters working in metres (disc/ell clamp to 0.5 px).
export const circ = (g, x, y, r) => { g.beginPath(); g.arc(x, y, Math.max(1e-4, Math.abs(r)), 0, Math.PI * 2); };
export const oval = (g, x, y, rx, ry, rot = 0) => { g.beginPath(); g.ellipse(x, y, Math.max(1e-4, Math.abs(rx)), Math.max(1e-4, Math.abs(ry)), rot, 0, Math.PI * 2); };

// ---------------------------------------------------------------------------------------------
// Screen overlays shared by the runner themes (rain, snow, mist, warm glow, holi colour, fireworks).
// Each is a few blits or gradients per frame; tiles are painted once and reused.
const fxTiles = new Map();
function fxTile(key, size, paintFn) {
  let t = fxTiles.get(key);
  if (t) return t;
  t = newCanvas(size, size);
  if (!t) return null;
  paintFn(t.getContext('2d'), size);
  if (fxTiles.size > 24) fxTiles.clear();
  fxTiles.set(key, t);
  return t;
}
function tileOver(ctx, tile, W, H, ox, oy) {
  const s = tile.width;
  const x0 = -(((ox % s) + s) % s);
  const y0 = -(((oy % s) + s) % s);
  for (let y = y0; y < H; y += s) for (let x = x0; x < W; x += s) ctx.drawImage(tile, x, y);
}

// Slanted rain streaks falling over the whole screen. colour: [r, g, b].
export function fxRain(ctx, W, H, t, colour, heavy = 1) {
  const size = 256;
  const tile = fxTile('rain' + colour.join(',') + heavy, size, (g, s) => {
    const r = rng(7);
    g.strokeStyle = css(colour, 0.35); g.lineWidth = 1.2; g.lineCap = 'round';
    g.beginPath();
    for (let i = 0; i < 46 * heavy; i++) {
      const x = r() * s; const y = r() * s; const l = 10 + r() * 14;
      g.moveTo(x, y); g.lineTo(x - l * 0.22, y + l);
      if (y + l > s) { g.moveTo(x, y - s); g.lineTo(x - l * 0.22, y - s + l); }
    }
    g.stroke();
  });
  if (!tile) return;
  tileOver(ctx, tile, W, H, -t * 0.05, -t * 0.9);
  ctx.globalAlpha = 0.6;
  tileOver(ctx, tile, W, H, -t * 0.04 + 97, -t * 0.62 + 41);
  ctx.globalAlpha = 1;
}

// Soft snowflakes drifting down.
export function fxSnow(ctx, W, H, t, colour) {
  const tile = fxTile('snow' + colour.join(','), 256, (g, s) => {
    const r = rng(11);
    g.fillStyle = css(colour, 0.85);
    for (let i = 0; i < 40; i++) { g.beginPath(); g.arc(r() * s, r() * s, 0.8 + r() * 2.2, 0, Math.PI * 2); g.fill(); }
  });
  if (!tile) return;
  tileOver(ctx, tile, W, H, Math.sin(t / 1400) * 20, -t * 0.06);
  ctx.globalAlpha = 0.55;
  tileOver(ctx, tile, W, H, 120 + Math.sin(t / 900) * 14, -t * 0.035 + 60);
  ctx.globalAlpha = 1;
}

// Gradients for the full-screen washes, rebuilt only when the size, horizon or colour changes
// (not every frame).
const gradCache = new WeakMap();
function cachedGrad(ctx, id, W, H, hz, colour, alpha, make) {
  let m = gradCache.get(ctx);
  if (!m) { m = {}; gradCache.set(ctx, m); }
  const ck = ((colour[0] | 0) << 16) | ((colour[1] | 0) << 8) | (colour[2] | 0);
  const e = m[id];
  if (e && e.W === W && e.H === H && e.hz === hz && e.ck === ck && e.alpha === alpha) return e.g;
  const g = make();
  m[id] = { W, H, hz, ck, alpha, g };
  return g;
}

// A band of mist sitting on the horizon.
export function fxMist(ctx, W, H, hz, colour, alpha = 0.35) {
  const gr = cachedGrad(ctx, 'mist', W, H, hz, colour, alpha, () => {
    const g = ctx.createLinearGradient(0, hz - H * 0.12, 0, hz + H * 0.3);
    g.addColorStop(0, css(colour, 0));
    g.addColorStop(0.4, css(colour, alpha));
    g.addColorStop(1, css(colour, 0));
    return g;
  });
  ctx.fillStyle = gr;
  ctx.fillRect(0, hz - H * 0.12, W, H * 0.42);
}

// A warm wash from the bottom of the screen (lamps, evening light) and a darker top.
export function fxGlow(ctx, W, H, hz, warm, alpha = 0.18, dark = null, darkA = 0) {
  const gr = cachedGrad(ctx, 'glow', W, H, hz, warm, alpha, () => {
    const g = ctx.createLinearGradient(0, hz, 0, H);
    g.addColorStop(0, css(warm, 0));
    g.addColorStop(1, css(warm, alpha));
    return g;
  });
  ctx.fillStyle = gr;
  ctx.fillRect(0, hz, W, H - hz);
  if (dark && darkA > 0) {
    const v = cachedGrad(ctx, 'vignette', W, H, 0, dark, darkA, () => {
      const g = ctx.createRadialGradient(W / 2, H * 0.62, Math.min(W, H) * 0.35, W / 2, H * 0.62, Math.max(W, H) * 0.8);
      g.addColorStop(0, css(dark, 0));
      g.addColorStop(1, css(dark, darkA));
      return g;
    });
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, W, H);
  }
}

// Drifting clouds of holi colour near the ground. cols: [[r, g, b], ...].
export function fxColourClouds(ctx, W, H, hz, t, cols) {
  for (let i = 0; i < 5; i++) {
    const c = cols[i % cols.length];
    const tile = fxTile('holi' + c.join(','), 128, (g, s) => {
      const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      gr.addColorStop(0, css(c, 0.42)); gr.addColorStop(0.6, css(c, 0.18)); gr.addColorStop(1, css(c, 0));
      g.fillStyle = gr; g.fillRect(0, 0, s, s);
    });
    if (!tile) return;
    const p = ((t / (9000 + i * 1700)) + i * 0.23) % 1;
    const x = (i % 2 ? 1 - p : p) * (W * 1.4) - W * 0.2;
    const y = hz + (H - hz) * (0.15 + (i % 3) * 0.22) + Math.sin(t / 1300 + i) * H * 0.02;
    const r = Math.min(W, H) * (0.28 + (i % 2) * 0.1);
    ctx.drawImage(tile, x - r, y - r, r * 2, r * 2);
  }
}

// Bursts of light in the sky above the horizon (diwali night).
export function fxFireworks(ctx, W, hz, t, cols) {
  for (let k = 0; k < 2; k++) {
    const period = 2600 + k * 900;
    const n = Math.floor((t + k * 1300) / period);
    const p = ((t + k * 1300) % period) / period;
    if (p > 0.55) continue;
    const h = hashi(n, 91 + k);
    const x = W * (0.15 + ((h % 1000) / 1000) * 0.7);
    const y = hz * (0.2 + (((h >>> 10) % 100) / 100) * 0.4);
    const r = Math.min(W, hz) * 0.12 * Math.sqrt(p / 0.55);
    const c = cols[h % cols.length];
    ctx.fillStyle = css(c, Math.max(0, 1 - p / 0.55));
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      ctx.beginPath(); ctx.arc(x + Math.cos(a) * r, y + Math.sin(a) * r + p * 10, 2.2, 0, Math.PI * 2); ctx.fill();
    }
  }
}

// Petals or confetti falling (festival days).
export function fxPetals(ctx, W, H, t, cols) {
  for (let i = 0; i < 14; i++) {
    const h = hashi(i, 404);
    const sp = 0.04 + (h % 50) / 1000;
    const x = ((h % 997) / 997) * W + Math.sin(t / 700 + i) * 14;
    const y = ((((h >>> 8) % 1000) / 1000) * H + t * sp) % H;
    ctx.fillStyle = css(cols[i % cols.length], 0.85);
    ctx.beginPath(); ctx.ellipse(x, y, 3.2, 1.8, t / 400 + i, 0, Math.PI * 2); ctx.fill();
  }
}

// Seeded hash for scenery placement: (index, salt, seed).
export const hash3 = (a, b, seed) => hashi(a ^ Math.imul(seed | 0, 0x27d4eb2d), b);
