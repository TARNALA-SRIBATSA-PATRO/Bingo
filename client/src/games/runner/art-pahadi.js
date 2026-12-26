// Pahadi Dash art: a stone trail through a pine forest under snow peaks. Prayer-flag lines cross
// overhead, rope bridges span the gaps, and a wooden rail closes the trail at every bend.
// Seven themes (day, dusk, snow, monsoon, diwali, holi, pongal) tint the sky, peaks, ground and a
// few props. Every colour is a token mix (palette.js).
import { mix, light, shade, css } from './palette.js';
import {
  rr, disc, ell, line, litFill, groundEllipse, groundQuad, hashi, hash3, roles, tintOver, newCanvas,
  fxRain, fxSnow, fxMist, fxGlow, fxColourClouds, fxFireworks,
} from './paint.js';
import { itemsFrom } from './icons.js';
import { paintCharacter, figureSize } from './characters.js';

const LW = 1.35;
const RW = LW * 1.5 + 0.25;

const THEMES = ['day', 'dusk', 'snow', 'monsoon', 'diwali', 'holi', 'pongal'];

function canvasOf(w, h) {
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = Math.max(1, w); c.height = Math.max(1, h);
    return c;
  }
  return newCanvas(w, h);
}

// Theme colours, cached per palette.
const thCache = new WeakMap();
function PT(P, theme) {
  let m = thCache.get(P);
  if (!m) { m = {}; thCache.set(P, m); }
  const key = THEMES.includes(theme) ? theme : 'day';
  if (m[key]) return m[key];
  const snowW = light(P.ink, 0.25);
  const skies = {
    day: [mix(P.info, P.glow, 0.55), mix(P.info, P.glow, 0.15), light(mix(P.info, P.brass, 0.15), 0.4)],
    dusk: [mix(P.glow, P.info, 0.25), mix(P.bad, P.glow, 0.35), light(mix(P.brass, P.bad, 0.4), 0.15)],
    snow: [mix(P['ink-3'], P.info, 0.3), light(mix(P['ink-3'], P.info, 0.2), 0.3), light(P['ink-2'], 0.35)],
    monsoon: [shade(mix(P['ink-3'], P.edge, 0.35), 0.12), mix(P['ink-3'], P.info, 0.12), light(P['ink-3'], 0.15)],
    diwali: [shade(P.glow, 0.5), shade(P.glow, 0.15), mix(P.glow, P.brass, 0.3)],
    holi: [mix(P.info, P.glow, 0.35), light(mix(P.info, P.glow, 0.25), 0.3), light(mix(P.bad, P.brass, 0.3), 0.5)],
    pongal: [mix(P.info, P.glow, 0.3), light(P.info, 0.3), light(P.brass, 0.4)],
  };
  const night = { dusk: 0.18, monsoon: 0.18, diwali: 0.45 }[key] || 0;
  const t = {
    key,
    night,
    sky: skies[key],
    snow: key === 'snow',
    snowW,
    tint: key === 'diwali' ? shade(P.glow, 0.4) : key === 'dusk' ? mix(P.bad, P.brass, 0.5) : key === 'monsoon' ? mix(P['ink-3'], P.edge, 0.4) : key === 'snow' ? light(P.info, 0.6) : null,
    tintA: key === 'diwali' ? 0.4 : key === 'dusk' ? 0.14 : key === 'monsoon' ? 0.18 : key === 'snow' ? 0.12 : 0,
  };
  m[key] = t;
  return t;
}
// Wraps a pixel-space painter with the theme's night / weather tint.
const themed = (paint, theme, k = 1) => (g, w, h, P) => {
  paint(g, w, h, P, theme);
  const T = PT(P, theme);
  if (T.tint) tintOver(g, w, h, css(T.tint), T.tintA * k);
};

const flagCols = (P) => [P.info, light(P.ink, 0.1), P.bad, P.ok, P.brass];
const wood = (P) => mix(P['brass-deep'], P.edge, 0.5);
const rock = (P) => mix(P['ink-3'], P.edge, 0.42);
const pineC = (P) => mix(P.ok, P.edge, 0.58);

function rocks(g, w, h, P, n, seed, top) {
  const c = rock(P);
  for (let i = 0; i < n; i++) {
    const x = 0.12 + ((hashi(i, seed) % 100) / 100) * 0.76;
    const layer = i / n;
    const y = 0.92 - layer * (0.92 - top) * 0.9;
    const r = 0.1 + ((hashi(i, seed + 1) % 100) / 100) * 0.08;
    g.fillStyle = litFill(g, mix(c, P.brass, (hashi(i, seed + 2) % 10) / 60), h * (y - r), h * (y + r), 0.22);
    ell(g, w * x, h * y, w * r, h * r * 0.9, (i % 3) * 0.4); g.fill();
  }
}

const kinds = {
  rockfall: { w: 1.4, h: 1.0, paint: (g, w, h, P) => rocks(g, w, h, P, 11, 4, 0.2) },
  boulder: {
    w: 1.3, h: 1.15,
    paint(g, w, h, P) {
      const c = mix(rock(P), P.info, 0.08);
      g.fillStyle = litFill(g, c, 0, h, 0.25);
      ell(g, w * 0.5, h * 0.55, w * 0.46, h * 0.44); g.fill();
      g.strokeStyle = css(shade(c, 0.3)); g.lineWidth = w * 0.015;
      g.beginPath(); g.moveTo(w * 0.3, h * 0.3); g.lineTo(w * 0.42, h * 0.55); g.lineTo(w * 0.38, h * 0.8); g.stroke();
      g.fillStyle = css(mix(P.ok, P.edge, 0.35), 0.8); ell(g, w * 0.62, h * 0.2, w * 0.16, h * 0.06); g.fill();
    },
  },
  logs: {
    w: 1.4, h: 0.85,
    paint(g, w, h, P) {
      const c = wood(P);
      const rowsY = [0.75, 0.75, 0.75, 0.47, 0.47, 0.2];
      const rowsX = [0.2, 0.5, 0.8, 0.35, 0.65, 0.5];
      for (let i = 0; i < rowsY.length; i++) {
        g.fillStyle = litFill(g, c, h * (rowsY[i] - 0.2), h * (rowsY[i] + 0.2), 0.2);
        disc(g, w * rowsX[i], h * rowsY[i], h * 0.19); g.fill();
        g.fillStyle = css(light(mix(c, P.brass, 0.4), 0.15)); disc(g, w * rowsX[i], h * rowsY[i], h * 0.13); g.fill();
        g.strokeStyle = css(shade(c, 0.2)); g.lineWidth = h * 0.012; disc(g, w * rowsX[i], h * rowsY[i], h * 0.07); g.stroke();
      }
    },
  },
  root: {
    w: 1.4, h: 0.45,
    paint(g, w, h, P) {
      const c = shade(wood(P), 0.1);
      line(g, [w * 0.02, h * 0.95, w * 0.25, h * 0.25, w * 0.55, h * 0.4, w * 0.8, h * 0.2, w * 0.98, h * 0.9], h * 0.18, css(c));
      line(g, [w * 0.25, h * 0.3, w * 0.4, h * 0.95], h * 0.08, css(shade(c, 0.15)));
      line(g, [w * 0.04, h * 0.85, w * 0.25, h * 0.2, w * 0.55, h * 0.33], h * 0.05, css(light(c, 0.2)));
    },
  },
  gap: {
    decal(ctx, P, project, x, z, depth, lw) {
      groundQuad(ctx, project, x - lw / 2, x + lw / 2, z, z + depth, css(shade(P.edge, 0.3)));
      groundQuad(ctx, project, x - lw / 2, x + lw / 2, z + depth * 0.82, z + depth, css(mix(rock(P), P.edge, 0.5)), 0);
    },
  },
  branch: {
    w: 1.6, h: 1.45, shadow: false,
    paint(g, w, h, P) {
      const c = wood(P);
      line(g, [w * 0.03, h, w * 0.05, h * 0.1], w * 0.06, css(shade(c, 0.1)));
      line(g, [w * 0.05, h * 0.3, w * 0.5, h * 0.36, w * 0.98, h * 0.3], h * 0.07, css(c));
      const leaf = pineC(P);
      for (let i = 0; i < 16; i++) {
        const x = 0.12 + i * 0.055;
        g.fillStyle = css(i % 2 ? leaf : light(leaf, 0.12));
        ell(g, w * x, h * (0.43 + (i % 3) * 0.035), w * 0.05, h * 0.07, (i % 2 ? 0.5 : -0.5)); g.fill();
      }
    },
  },
  flags: {
    w: 1.6, h: 1.45, shadow: false,
    paint(g, w, h, P) {
      const pole = wood(P);
      line(g, [w * 0.03, h, w * 0.03, h * 0.12], w * 0.02, css(pole));
      line(g, [w * 0.97, h, w * 0.97, h * 0.12], w * 0.02, css(pole));
      line(g, [w * 0.03, h * 0.16, w * 0.5, h * 0.22, w * 0.97, h * 0.16], w * 0.006, css(P['ink-3']));
      const cols = flagCols(P);
      for (let i = 0; i < 9; i++) {
        const x = 0.07 + i * 0.1;
        const y = 0.17 + Math.sin(((i + 0.5) / 9) * Math.PI) * 0.05;
        g.fillStyle = litFill(g, cols[i % cols.length], h * y, h * (y + 0.3), 0.12);
        g.fillRect(w * x, h * y, w * 0.08, h * 0.3);
      }
    },
  },
  drop: {
    // The open side of a rope bridge: the valley below, a rope rail; the left side also lays the planks.
    decal(ctx, P, project, x, z, depth, lw, f) {
      const inner = x < 0 ? x + lw / 2 : x - lw / 2;
      const outer = x < 0 ? x - lw / 2 - 0.4 : x + lw / 2 + 0.4;
      groundQuad(ctx, project, Math.min(inner, outer), Math.max(inner, outer), z, z + depth, css(mix(P.info, P.glow, 0.55)));
      if (x < 0) {
        groundQuad(ctx, project, -lw / 2, lw / 2, z, z + depth, css(shade(wood(P), 0.05)));
        if (!f.lite) {
          for (let k = 0.3; k < depth; k += 0.6) groundQuad(ctx, project, -lw / 2, lw / 2, z + k, z + k + 0.07, css(shade(wood(P), 0.35)));
        }
      }
      const rail = x < 0 ? -lw / 2 : lw / 2;
      const [ax, ay] = project(rail, 0.95, z);
      const [bx, by] = project(rail, 0.95, z + depth);
      const [cx, cy] = project(rail, 0, z);
      ctx.strokeStyle = css(mix(P.brass, P['ink-3'], 0.4));
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
      ctx.strokeStyle = css(wood(P));
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(cx, cy); ctx.stroke();
    },
  },
};

// Every obstacle gets the theme tint (lighter than scenery: obstacles stay at full contrast).
for (const k of Object.values(kinds)) {
  if (!k.paint) continue;
  const base = k.paint;
  k.paint = (g, w, h, P, theme) => themed(base, theme, 0.45)(g, w, h, P);
}

function makeSky(P, w, h, theme = 'day') {
  const c = canvasOf(w, Math.max(1, h));
  if (!c) return null;
  const g = c.getContext('2d');
  const T = PT(P, theme);
  const R = roles(P);
  const gr = g.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, css(T.sky[0]));
  gr.addColorStop(0.7, css(T.sky[1]));
  gr.addColorStop(1, css(T.sky[2]));
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  const k = T.key;
  if (k === 'diwali') {
    g.fillStyle = 'rgba(255,255,255,0.8)';
    for (let i = 0; i < 70; i++) { disc(g, (hashi(i, 5) % 1000) / 1000 * w, ((hashi(i, 6) % 1000) / 1000) * h * 0.75, 0.6 + (i % 3) * 0.5); g.fill(); }
    g.fillStyle = css(light(R.cream, 0.5)); disc(g, w * 0.2, h * 0.22, h * 0.055); g.fill();
  } else if (k === 'dusk') {
    const gg = g.createRadialGradient(w * 0.7, h * 0.9, 2, w * 0.7, h * 0.9, h * 0.5);
    gg.addColorStop(0, css(light(R.yellow, 0.3), 0.8)); gg.addColorStop(1, css(R.yellow, 0));
    g.fillStyle = gg; g.fillRect(0, 0, w, h);
  } else if (k === 'monsoon' || k === 'snow') {
    for (let i = 0; i < 8; i++) {
      g.fillStyle = css(k === 'snow' ? light(P['ink-2'], 0.2) : mix(P['ink-3'], P.edge, 0.3 + (i % 3) * 0.1), 0.75);
      ell(g, (hashi(i, 2) % 1000) / 1000 * w, h * (0.12 + (i % 4) * 0.12), w * 0.12, h * 0.05); g.fill();
    }
  } else {
    g.fillStyle = 'rgba(255,255,255,0.3)';
    for (let i = 0; i < 5; i++) { ell(g, (hashi(i, 2) % 1000) / 1000 * w, h * (0.15 + (i % 3) * 0.12), w * 0.09, h * 0.025); g.fill(); }
  }
  if (k === 'pongal' || k === 'holi') {
    const cols = [R.red, R.yellow, R.green, R.pink, R.saffron];
    for (let i = 0; i < 7; i++) {
      const x = (hashi(i, 8) % 1000) / 1000 * w; const y = h * (0.15 + ((hashi(i, 9) % 100) / 100) * 0.45); const s2 = h * 0.018;
      g.fillStyle = css(cols[i % cols.length]);
      g.beginPath(); g.moveTo(x, y - s2); g.lineTo(x + s2 * 0.8, y); g.lineTo(x, y + s2); g.lineTo(x - s2 * 0.8, y); g.closePath(); g.fill();
    }
  }
  return c;
}
const skyTop = (P, theme) => css(PT(P, theme).sky[0]);

// Snow peaks and a forested ridge.
function makeFar(P, w, h, theme = 'day') {
  const c = canvasOf(w, Math.max(1, h));
  if (!c) return null;
  const g = c.getContext('2d');
  const T = PT(P, theme);
  const peak = shade(mix(mix(P.info, P.edge, 0.35), T.sky[2], T.snow ? 0.35 : 0.12), T.night);
  g.fillStyle = css(peak);
  g.beginPath(); g.moveTo(0, h);
  const pts = [];
  for (let i = 0; i <= 14; i++) {
    const x = (i / 14) * w;
    const y = h * (0.12 + ((hashi(i, 31) % 100) / 100) * 0.45) * (i % 2 ? 1.6 : 1);
    pts.push([x, Math.min(h * 0.8, y)]);
    g.lineTo(x, Math.min(h * 0.8, y));
  }
  g.lineTo(w, h); g.closePath(); g.fill();
  g.fillStyle = css(shade(light(P.ink, 0.2), T.night * 0.6), 0.9);
  for (let i = 0; i < pts.length; i++) {
    const [x, y] = pts[i];
    if (i % 2 && !T.snow) continue;
    const d = T.snow ? 0.2 : 0.1;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x - w * 0.025 * d * 10, y + h * d); g.lineTo(x + w * 0.025 * d * 10, y + h * d); g.closePath(); g.fill();
  }
  const ridge = shade(T.snow ? mix(mix(P.ok, P.edge, 0.68), T.snowW, 0.5) : T.key === 'monsoon' ? mix(P.ok, P.edge, 0.6) : mix(P.ok, P.edge, 0.68), T.night * 0.5);
  g.fillStyle = css(ridge);
  g.beginPath(); g.moveTo(0, h);
  for (let x = 0; x <= w; x += w / 60) {
    const y = h * (0.62 + Math.sin(x / w * 7) * 0.06) - ((Math.floor(x / (w / 60)) % 2) ? h * 0.06 : 0);
    g.lineTo(x, y);
  }
  g.lineTo(w, h); g.closePath(); g.fill();
  // Hamlets on the ridge: lit windows at night, smoke by day.
  for (let i = 0; i < 6; i++) {
    const x = ((hashi(i, 61) % 1000) / 1000) * w;
    const y = h * (0.7 + Math.sin(x / w * 7) * 0.06);
    if (T.night > 0.1 || T.key === 'diwali') {
      g.fillStyle = css(light(P.brass, 0.3));
      for (let k = 0; k < 4; k++) g.fillRect(x + k * 6, y - (k % 2) * 4, 2.5, 2.5);
    } else {
      g.fillStyle = css(shade(mix(P.brass, P.edge, 0.5), 0.2), 0.8);
      for (let k = 0; k < 3; k++) g.fillRect(x + k * 7, y - 4, 5, 4);
    }
  }
  return c;
}

const pine = (g, w, h, P, theme) => {
  const T = PT(P, theme);
  const c = pineC(P);
  line(g, [w / 2, h, w / 2, h * 0.7], w * 0.08, css(wood(P)));
  for (let k = 0; k < 4; k++) {
    const y0 = h * (0.08 + k * 0.17);
    const y1 = h * (0.4 + k * 0.17);
    const half = w * (0.22 + k * 0.08);
    g.fillStyle = css(k % 2 ? c : light(c, 0.08));
    g.beginPath(); g.moveTo(w / 2, y0); g.lineTo(w / 2 + half, y1); g.lineTo(w / 2 - half, y1); g.closePath(); g.fill();
  }
  g.fillStyle = css(light(P.ink, 0.3), T.snow ? 0.95 : 0.35);
  g.beginPath(); g.moveTo(w / 2, h * 0.08); g.lineTo(w / 2 + w * 0.08, h * 0.2); g.lineTo(w / 2 - w * 0.08, h * 0.2); g.closePath(); g.fill();
  if (T.snow) {
    for (let k = 0; k < 4; k++) {
      const y1 = h * (0.4 + k * 0.17);
      const half = w * (0.22 + k * 0.08);
      ell(g, w / 2, y1 - h * 0.015, half * 0.9, h * 0.022); g.fill();
    }
  }
};
const stone = (g, w, h, P) => rocks(g, w, h, P, 4, 9, 0.5);
const flagLine = (g, w, h, P, theme) => {
  const T = PT(P, theme);
  line(g, [0, h * 0.2, w * 0.5, h * 0.45, w, h * 0.2], Math.max(1, h * 0.02), css(P['ink-3']));
  const cols = flagCols(P);
  for (let i = 0; i < 18; i++) {
    const u = (i + 0.5) / 18;
    const y = 0.2 + Math.sin(u * Math.PI) * 0.25;
    g.fillStyle = css(cols[i % cols.length]);
    g.fillRect(w * (u - 0.02), h * y, w * 0.035, h * 0.4);
    if (T.key === 'diwali' && i % 4 === 1) {
      g.fillStyle = css(mix(P.brass, P.bad, 0.4));
      g.beginPath(); g.moveTo(w * u, h * (y + 0.05)); g.lineTo(w * (u + 0.025), h * (y + 0.3)); g.lineTo(w * u, h * (y + 0.55)); g.lineTo(w * (u - 0.025), h * (y + 0.3)); g.closePath(); g.fill();
      g.fillStyle = css(light(P.brass, 0.5)); disc(g, w * u, h * (y + 0.3), h * 0.06); g.fill();
    }
  }
};

// Theme props by the trail: a diya on a stone (diwali), plates of gulal (holi), sugarcane (pongal),
// a snow-covered cairn (snow), a stack of prayer stones (other days).
const prop = (g, w, h, P, theme) => {
  const T = PT(P, theme);
  const R = roles(P);
  const stoneC = rock(P);
  g.fillStyle = litFill(g, stoneC, h * 0.55, h, 0.2);
  ell(g, w * 0.5, h * 0.82, w * 0.4, h * 0.17); g.fill();
  if (T.key === 'diwali' || T.key === 'dusk') {
    g.fillStyle = css(R.terracotta); ell(g, w * 0.5, h * 0.66, w * 0.16, h * 0.05); g.fill();
    g.fillStyle = css(light(R.yellow, 0.4)); ell(g, w * 0.5, h * 0.56, w * 0.05, h * 0.09); g.fill();
  } else if (T.key === 'holi') {
    const cols = [R.pink, R.yellow, R.green, R.violet];
    cols.forEach((c2, i) => { g.fillStyle = css(c2); ell(g, w * (0.26 + i * 0.16), h * 0.66, w * 0.09, h * 0.07); g.fill(); });
  } else if (T.key === 'pongal') {
    for (let i = 0; i < 4; i++) line(g, [w * (0.32 + i * 0.12), h * 0.8, w * (0.3 + i * 0.13), h * 0.05], w * 0.05, css(i % 2 ? R.plum : shade(R.plum, 0.2)));
    line(g, [w * 0.3, h * 0.1, w * 0.12, h * 0.25], w * 0.03, css(R.leaf));
  } else if (T.snow) {
    g.fillStyle = css(T.snowW); ell(g, w * 0.5, h * 0.66, w * 0.3, h * 0.12); g.fill(); ell(g, w * 0.5, h * 0.48, w * 0.18, h * 0.1); g.fill();
  } else {
    for (let i = 0; i < 3; i++) { g.fillStyle = litFill(g, mix(stoneC, P.brass, i * 0.08), h * (0.5 - i * 0.12), h * (0.66 - i * 0.12), 0.2); ell(g, w * 0.5, h * (0.6 - i * 0.13), w * (0.25 - i * 0.05), h * 0.06); g.fill(); }
  }
};

function scenery(camZ, zNear, zFar, emit, lite, theme = 'day', seed = 0) {
  const sd = seed | 0;
  const S = lite ? 6 : 3.2;
  for (let i = Math.floor(zNear / S); i * S < zFar; i++) {
    const h = hash3(i, 77, sd);
    const z = i * S + (h % 100) / 100 * S * 0.6;
    if (z < zNear) continue;
    for (const side of [-1, 1]) {
      const hh = hash3(i, side > 0 ? 78 : 79, sd);
      const x = side * (RW + 0.9 + (hh % 100) / 100 * 3.5);
      emit(z, hh % 5 === 0 ? 2 : 1, x, hh);
    }
  }
  if (lite) return;
  for (let i = Math.ceil(zNear / 38); i * 38 < zFar; i++) emit(i * 38, 3, 0, i);
  for (let i = Math.ceil(zNear / 17); i * 17 < zFar; i++) {
    const h = hash3(i, 83, sd);
    if (h % 3 === 0) continue;
    emit(i * 17 + 2, 4, (h & 1 ? 1 : -1) * (RW + 0.7 + ((h >>> 3) % 40) / 100), h);
  }
}

function drawScenery(ctx, c, proj, get, sprite, P, f) {
  const theme = (f && f.theme) || 'day';
  if (c.c === 1) {
    const big = 3.6 + (c.d % 7) * 0.35;
    const img = sprite('pine.' + theme, 1.9 * 0.6, 4.6 * 0.6, themed(pine, theme));
    proj(c.b, 0, c.z);
    const [x, y, s] = get();
    const w = 1.9 * s * big / 4.6 * 1.2; const h = big * s;
    if (img) ctx.drawImage(img, x - w / 2, y - h, w, h);
  } else if (c.c === 2) {
    const img = sprite('stone.' + theme, 1.2, 0.7, themed((g, w, h, PP) => {
      stone(g, w, h, PP);
      if (PT(PP, theme).snow) { g.fillStyle = css(PT(PP, theme).snowW); ell(g, w * 0.5, h * 0.42, w * 0.32, h * 0.1); g.fill(); }
    }, theme));
    proj(c.b, 0, c.z);
    const [x, y, s] = get();
    if (img) ctx.drawImage(img, x - 0.6 * s, y - 0.7 * s, 1.2 * s, 0.7 * s);
  } else if (c.c === 3) {
    const img = sprite('flagline.' + theme, 6.6, 1.2, themed(flagLine, theme));
    proj(0, 4.6, c.z);
    const [x, y, s] = get();
    if (img) ctx.drawImage(img, x - 3.3 * s, y, 6.6 * s, 1.2 * s);
  } else if (c.c === 4) {
    const img = sprite('prop.' + theme, 0.8, 0.9, themed(prop, theme));
    proj(c.b, 0, c.z);
    const [x, y, s] = get();
    if (img) ctx.drawImage(img, x - 0.4 * s, y - 0.9 * s, 0.8 * s, 0.9 * s);
  }
}

function overlay(ctx, P, W, H, hz, f) {
  if (f && f.lite) return;
  const T = PT(P, f && f.theme);
  const R = roles(P);
  const t = (f && f.t) || 0;
  switch (T.key) {
    case 'day': fxMist(ctx, W, H, hz, light(P.info, 0.7), 0.18); break;
    case 'dusk': fxGlow(ctx, W, H, hz, mix(P.brass, P.bad, 0.4), 0.15, P.edge, 0.22); break;
    case 'snow': fxMist(ctx, W, H, hz, light(P.ink, 0.3), 0.3); fxSnow(ctx, W, H, t, light(P.ink, 0.4)); break;
    case 'monsoon': fxMist(ctx, W, H, hz, light(P['ink-3'], 0.3), 0.32); fxRain(ctx, W, H, t, light(P.info, 0.55), 1); break;
    case 'diwali': fxGlow(ctx, W, H, hz, P.brass, 0.16, P.edge, 0.35); fxFireworks(ctx, W, hz, t, [R.yellow, R.pink, R.saffron, R.sky]); break;
    case 'holi': fxColourClouds(ctx, W, H, hz, t, [R.pink, R.yellow, R.green, R.violet]); break;
    case 'pongal': fxGlow(ctx, W, H, hz, P.brass, 0.08); break;
    default:
  }
}

function ambientFor(theme) {
  switch (theme) {
    case 'dusk': return [{ sound: 'cowbell', gap: [6, 14] }, { sound: 'birds', gap: [10, 20] }];
    case 'snow': return [{ sound: 'wind', gap: [4, 9] }];
    case 'monsoon': return [{ sound: 'rain', gap: [3, 6] }, { sound: 'stream', gap: [8, 16] }];
    case 'diwali': return [{ sound: 'chatter', gap: [7, 14] }, { sound: 'wind', gap: [14, 26] }];
    case 'holi': return [{ sound: 'chatter', gap: [5, 10] }, { sound: 'birds', gap: [10, 20] }];
    case 'pongal': return [{ sound: 'cowbell', gap: [6, 12] }, { sound: 'birds', gap: [8, 16] }];
    default: return [{ sound: 'birds', gap: [4, 9] }, { sound: 'wind', gap: [10, 20] }, { sound: 'stream', gap: [12, 24] }];
  }
}

// At a bend: a wooden rail across the straight trail, with an arrow board the way to turn.
function turnMark(ctx, P, dir, project, z) {
  const w = wood(P);
  const [ax, ay] = project(-RW, 0.9, z + 0.6);
  const [bx, by] = project(RW, 0.9, z + 0.6);
  const [cx, cy] = project(-RW, 0, z + 0.6);
  const [dx, dy, s] = project(RW, 0, z + 0.6);
  ctx.strokeStyle = css(w);
  ctx.lineWidth = Math.max(2, 0.1 * s);
  ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.moveTo(ax, ay + 0.35 * s); ctx.lineTo(bx, by + 0.35 * s);
  ctx.moveTo(ax, ay); ctx.lineTo(cx, cy); ctx.moveTo(bx, by); ctx.lineTo(dx, dy);
  ctx.stroke();
  const [mx, my, ms] = project(0, 1.6, z + 0.6);
  ctx.fillStyle = css(P.brass);
  rr(ctx, mx - 0.6 * ms, my - 0.25 * ms, 1.2 * ms, 0.5 * ms, 0.08 * ms); ctx.fill();
  ctx.fillStyle = css(shade(P.brass, 0.7));
  ctx.beginPath();
  const t = dir;
  ctx.moveTo(mx - t * 0.35 * ms, my - 0.06 * ms); ctx.lineTo(mx + t * 0.1 * ms, my - 0.06 * ms); ctx.lineTo(mx + t * 0.1 * ms, my - 0.17 * ms);
  ctx.lineTo(mx + t * 0.4 * ms, my); ctx.lineTo(mx + t * 0.1 * ms, my + 0.17 * ms); ctx.lineTo(mx + t * 0.1 * ms, my + 0.06 * ms);
  ctx.lineTo(mx - t * 0.35 * ms, my + 0.06 * ms); ctx.closePath(); ctx.fill();
}

const RIDE = { ride: 'pony', glide: 'wing' };
const RIDE_RAIN = { ...RIDE, rain: true };

export default {
  id: 'pahadidash',
  laneW: LW,
  kerb: 0.25,
  sideW: 0,
  camBack: 4,
  horizon: 0.33,
  far: 70,
  curve: 0.0018,
  bendK: 0.5,
  themes: THEMES,
  makeSky,
  skyTop,
  makeFar,
  groundFill: (P, theme) => { const T = PT(P, theme); return css(shade(T.snow ? mix(mix(P.ok, P.edge, 0.62), T.snowW, 0.7) : mix(P.ok, P.edge, T.key === 'monsoon' ? 0.55 : 0.62), T.night * 0.6)); },
  roadA: (P, theme) => { const T = PT(P, theme); const b = shade(mix(P['ink-3'], P['brass-deep'], 0.3), 0.42); return css(shade(T.snow ? mix(b, T.snowW, 0.35) : b, T.night * 0.5)); },
  roadB: (P, theme) => { const T = PT(P, theme); const b = shade(mix(P['ink-3'], P['brass-deep'], 0.3), 0.36); return css(shade(T.snow ? mix(b, T.snowW, 0.3) : b, T.night * 0.5)); },
  edgeA: (P, theme) => { const T = PT(P, theme); return css(shade(T.snow ? mix(rock(P), T.snowW, 0.6) : rock(P), T.night * 0.5)); },
  edgeB: (P, theme) => { const T = PT(P, theme); return css(shade(T.snow ? mix(rock(P), T.snowW, 0.45) : shade(rock(P), 0.15), T.night * 0.5)); },
  stepLines: (P) => css(shade(P.edge, 0.2), 0.5),
  kinds,
  items: itemsFrom({ bonus: 'apricot', ...RIDE }),
  runnerSize: (pose) => figureSize(pose, RIDE),
  paintRunner: (g, w, h, P, pose, frame, tint, look, theme) => paintCharacter(g, w, h, P, pose, frame, tint, look, theme === 'monsoon' ? RIDE_RAIN : RIDE),
  overlay,
  ambientFor,
  scenery,
  drawScenery,
  turnMark,
};

export { groundEllipse };
