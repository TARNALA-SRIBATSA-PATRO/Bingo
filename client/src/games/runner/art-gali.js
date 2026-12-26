// Gali Runner art: a living Indian village. A dirt-and-brick 3-lane village road with grass verges;
// on both sides, seeded per run: mud houses with thatched roofs and warli wall paintings, banyan,
// peepal, mango and coconut trees, a pond with ducks, a river with ghat steps and boats, mustard
// and paddy fields, haystacks, a hand pump, a well, a small shrine with flags, tea stall and the
// weekly haat, and village life in 2-4 frame loops (grazing cows and buffaloes, goats, dogs, hens,
// a bullock cart, women with matkas, a farmer ploughing, kids at gilli-danda and kites, an elder
// on a charpai, cyclists, a tractor). A railway runs parallel at x = +20 m with a train now and
// then. Seven themes recolour the sky, ground and props. Every colour is a token mix (palette.js).
//
// Painters in this file work in metres (paint.metres: origin bottom centre, y up), run once into
// cached sprites (renderer.sprite) and are deterministic.
import { mix, light, shade, css } from './palette.js';
import {
  line, circ, oval, poly, vgrad, metres, roles, hashi, rng, newCanvas, tintOver, hash3,
  fxRain, fxMist, fxGlow, fxColourClouds, fxFireworks, fxPetals,
} from './paint.js';
import { itemsFrom } from './icons.js';
import { paintCharacter, figureSize } from './characters.js';
import { addPlaces, table, idx, zoneAt, zoneBlend, blocked, places, railX, railTrigger, hillsAt, mountains, K as PK } from './art-gali-places.js';

const LW = 1.6;
const KERB = 0.3;
const RW = LW * 1.5 + KERB; // 2.7: half the road
const SIDE = 1.2; // grass verge painted by the renderer
const EDGE = RW + 0.6; // scenery stays outside this
const THEMES = ['morning', 'evening', 'festival', 'monsoon', 'diwali', 'holi', 'pongal'];
const C = css;
const fill = (g, c) => { g.fillStyle = typeof c === 'string' ? c : C(c); g.fill(); };
const rect = (g, x, y, w, h, c) => { g.fillStyle = typeof c === 'string' ? c : C(c); g.fillRect(x, y, w, h); };
const reset = (g) => g.setTransform(1, 0, 0, 1, 0, 0);

function canvasOf(w, h) {
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = Math.max(1, w); c.height = Math.max(1, h);
    return c;
  }
  return newCanvas(w, h);
}

// ---- themes --------------------------------------------------------------------------------------

const thCache = new WeakMap();
function TH(P, theme) {
  let m = thCache.get(P);
  if (!m) { m = {}; thCache.set(P, m); }
  const key = THEMES.includes(theme) ? theme : 'morning';
  if (m[key]) return m[key];
  const R = roles(P);
  const skies = {
    morning: [light(P.info, 0.2), light(mix(P.info, P.brass, 0.18), 0.48), light(mix(P.info, P.brass, 0.5), 0.52)],
    evening: [mix(P.glow, P.info, 0.3), mix(P.bad, P.glow, 0.3), light(mix(P.brass, P.bad, 0.35), 0.18)],
    festival: [shade(P.info, 0.04), light(P.info, 0.35), light(P.info, 0.62)],
    monsoon: [shade(mix(P['ink-3'], P.edge, 0.35), 0.1), mix(P['ink-3'], P.info, 0.15), light(P['ink-3'], 0.25)],
    diwali: [shade(P.glow, 0.5), shade(P.glow, 0.15), mix(P.glow, P.brass, 0.32)],
    holi: [light(P.info, 0.12), light(mix(P.info, P.glow, 0.2), 0.42), light(mix(P.bad, P.brass, 0.3), 0.55)],
    pongal: [P.info, light(P.info, 0.4), light(P.brass, 0.42)],
  };
  const night = { evening: 0.16, monsoon: 0.2, diwali: 0.48 }[key] || 0;
  const g0 = key === 'monsoon' ? shade(mix(R.grass, P.ok, 0.3), 0.08)
    : key === 'pongal' || key === 'evening' ? mix(R.grass, P.brass, 0.14) : light(R.grass, 0.06);
  const t = {
    key,
    night,
    sky: skies[key],
    haze: skies[key][2],
    grass: shade(g0, night),
    verge: shade(light(g0, 0.1), night),
    road: shade(key === 'monsoon' ? shade(R.mud, 0.12) : R.mud, night),
    rut: shade(R.earth, night + 0.05),
    brick: shade(R.brick, night),
    tint: key === 'diwali' ? shade(P.glow, 0.4) : key === 'evening' ? mix(P.bad, P.brass, 0.5) : key === 'monsoon' ? mix(P['ink-3'], P.edge, 0.4) : null,
    tintA: key === 'diwali' ? 0.42 : key === 'evening' ? 0.14 : key === 'monsoon' ? 0.2 : 0,
    lamps: key === 'diwali' || key === 'evening',
    gala: key === 'festival' || key === 'diwali' || key === 'holi' || key === 'pongal',
    cols: [R.red, R.yellow, R.green, R.blue, R.saffron, R.pink, R.violet],
  };
  m[key] = t;
  return t;
}

// ---- small figures in metres (side views) ----------------------------------------------------------

// A villager in profile, about 1.65 m * s tall. ph: walk phase.
function person(g, R, o) {
  const s = o.s || 1;
  const x = o.x || 0;
  const y = o.y || 0;
  const dir = o.dir || 1;
  const ph = o.ph || 0;
  const top = o.top || R.white;
  const bot = o.bottom || R.cream;
  const sw = Math.sin(ph) * 0.13 * s;
  const hip = y + 0.82 * s;
  if (o.saree) {
    poly(g, [[x - 0.15 * s, hip + 0.1 * s], [x + 0.15 * s, hip + 0.1 * s], [x + 0.2 * s + sw * 0.3, y + 0.05 * s], [x - 0.2 * s - sw * 0.3, y + 0.05 * s]]);
    g.fillStyle = vgrad(g, bot, hip, y); g.fill();
    rect(g, x - 0.2 * s, y + 0.05 * s, 0.4 * s, 0.06 * s, o.border || R.red);
  } else {
    line(g, [x, hip, x + sw, y + 0.05 * s], 0.1 * s, C(shade(bot, 0.12)));
    line(g, [x, hip, x - sw, y + 0.05 * s], 0.1 * s, C(bot));
  }
  g.fillStyle = C(shade(R.skin, 0.2));
  oval(g, x + sw + 0.04 * s * dir, y + 0.03 * s, 0.07 * s, 0.03 * s); g.fill();
  oval(g, x - sw + 0.04 * s * dir, y + 0.03 * s, 0.07 * s, 0.03 * s); g.fill();
  poly(g, [[x - 0.14 * s, hip], [x + 0.14 * s, hip], [x + 0.12 * s, y + 1.36 * s], [x - 0.12 * s, y + 1.36 * s]]);
  g.fillStyle = vgrad(g, top, y + 1.36 * s, hip); g.fill();
  if (o.saree) { poly(g, [[x - 0.12 * s, y + 1.36 * s], [x + 0.05 * s, y + 1.36 * s], [x - 0.15 * s, hip]]); fill(g, shade(bot, 0.1)); }
  const arm = o.arm != null ? o.arm : -sw * 4;
  const hx = x + Math.sin(arm) * 0.5 * s;
  const hy = y + 1.3 * s - Math.cos(arm) * 0.5 * s;
  line(g, [x, y + 1.3 * s, hx, hy], 0.075 * s, C(o.sleeve ? top : R.skin));
  const hdx = x + 0.03 * s * dir;
  const hdy = y + 1.5 * s;
  circ(g, hdx, hdy, 0.12 * s); fill(g, R.skin);
  g.beginPath(); g.arc(hdx - 0.01 * dir * s, hdy + 0.01 * s, 0.125 * s, 0, Math.PI); fill(g, o.hair || R.hair);
  if (o.head === 'turban') { oval(g, hdx - 0.01 * dir * s, hdy + 0.07 * s, 0.15 * s, 0.08 * s); fill(g, o.headC || R.saffron); }
  if (o.head === 'veil') { poly(g, [[hdx - 0.14 * s, hdy + 0.1 * s], [hdx + 0.08 * s * dir, hdy + 0.14 * s], [hdx - 0.18 * dir * s, hdy - 0.2 * s]]); fill(g, bot); }
  if (o.pot) {
    circ(g, hdx, hdy + 0.26 * s, 0.13 * s); g.fillStyle = vgrad(g, o.pot, hdy + 0.4 * s, hdy + 0.13 * s); g.fill();
    rect(g, hdx - 0.06 * s, hdy + 0.37 * s, 0.12 * s, 0.04 * s, shade(o.pot, 0.3));
    line(g, [x, y + 1.3 * s, hdx + 0.08 * s * dir, hdy + 0.25 * s], 0.07 * s, C(R.skin));
  }
  if (o.umbrella) {
    line(g, [hx, hy, hx, y + 2.05 * s], 0.025 * s, C(R.black));
    g.beginPath(); g.moveTo(hx - 0.55 * s, y + 1.9 * s); g.quadraticCurveTo(hx, y + 2.35 * s, hx + 0.55 * s, y + 1.9 * s); g.closePath(); fill(g, o.umbrella);
  }
}

// A four-legged animal in profile facing dir. L length, H height (m).
function beast(g, R, o) {
  const { L, H, col, dir = 1, ph = 0 } = o;
  const x0 = o.x || 0;
  const by = H * 0.66;
  const rx = L / 2;
  const ry = H * 0.21;
  const legC = shade(col, 0.2);
  [-0.72, -0.5, 0.5, 0.7].forEach((k, i) => {
    const sw = Math.sin(ph + i * 1.7) * 0.05 * L;
    const lx = x0 + k * rx * dir;
    line(g, [lx, by - ry * 0.3, lx + sw * dir, 0.03], L * 0.075, C(i % 2 ? legC : shade(legC, 0.12)));
    rect(g, lx + sw * dir - L * 0.04, 0, L * 0.08, 0.04, R.black);
  });
  if (o.tail !== false) {
    const tx = x0 - rx * 0.96 * dir;
    const wag = o.wag || 0;
    line(g, [tx, by + ry * 0.4, tx - (0.06 + wag) * L * dir, by - ry * 1.4 + (o.tailUp ? ry * 3 : 0)], L * 0.03, C(shade(col, 0.25)));
  }
  oval(g, x0, by, rx, ry); g.fillStyle = vgrad(g, col, by + ry, by - ry, 0.16); g.fill();
  if (o.patch) { oval(g, x0 - rx * 0.2 * dir, by + ry * 0.2, rx * 0.25, ry * 0.5, 0.3); fill(g, o.patch); }
  if (o.hump) { oval(g, x0 + rx * 0.55 * dir, by + ry * 0.9, rx * 0.17, ry * 0.5); fill(g, light(col, 0.04)); }
  const nx = x0 + rx * 0.82 * dir;
  const down = !!o.down;
  const hx = nx + L * 0.26 * dir;
  const hy = down ? H * 0.16 : by + ry * 1.0;
  line(g, [nx, by + ry * 0.2, hx - L * 0.05 * dir, hy + (down ? 0.08 * H : 0)], ry * 1.15, C(col));
  if (o.dewlap) { poly(g, [[nx, by - ry * 0.4], [hx - L * 0.08 * dir, hy - H * 0.05], [nx + L * 0.05 * dir, by - ry * 1.3]]); fill(g, shade(col, 0.06)); }
  oval(g, hx, hy, L * 0.12, H * 0.075, down ? -1.0 * dir : -0.3 * dir); fill(g, shade(col, 0.04));
  oval(g, hx + L * 0.09 * dir, hy - (down ? H * 0.06 : H * 0.025), L * 0.05, H * 0.045); fill(g, o.muzzle || shade(col, 0.35));
  circ(g, hx - L * 0.01 * dir, hy + H * 0.025, H * 0.014); fill(g, R.black);
  if (o.ears !== false) { oval(g, hx - L * 0.09 * dir, hy + H * (o.pointy ? 0.08 : 0.03), L * 0.06, H * 0.025, o.pointy ? 1.2 : -0.5 * dir); fill(g, shade(col, 0.15)); }
  if (o.horns === 'up') line(g, [hx - L * 0.06 * dir, hy + H * 0.06, hx - L * 0.1 * dir, hy + H * 0.17], L * 0.025, C(R.cream));
  if (o.horns === 'back') {
    g.strokeStyle = C(shade(R.grey, 0.4)); g.lineWidth = L * 0.035;
    g.beginPath(); g.moveTo(hx - L * 0.04 * dir, hy + H * 0.06); g.quadraticCurveTo(hx - L * 0.22 * dir, hy + H * 0.14, hx - L * 0.16 * dir, hy - H * 0.02); g.stroke();
  }
  if (down) { for (let k = -1; k <= 1; k++) line(g, [hx + (0.1 + k * 0.04) * L * dir, 0, hx + (0.12 + k * 0.06) * L * dir, H * 0.1], 0.02, C(light(R.grass, 0.1))); }
  if (o.bell) { circ(g, nx + L * 0.06 * dir, by - ry * 1.2, H * 0.03); fill(g, R.gold); }
}

// ---- scenery painters (metres) --------------------------------------------------------------------
// paint(g, R, P, T, fr, v): T = theme colours, fr = frame, v = variant hash.

const zebu = (R) => mix(R.white, R.grey, 0.3);
const S = {};

S.cow = { vars: 3, w: 1.9, h: 1.5, n: 2, ms: 900, paint(g, R, P, T, fr, v) {
  beast(g, R, { L: 1.3, H: 1.3, col: v % 3 ? zebu(R) : light(R.wood, 0.2), dir: 1, down: fr === 0, hump: true, horns: 'up', dewlap: true, wag: fr * 0.06, bell: T.gala });
} };
S.buffalo = { w: 2.0, h: 1.4, n: 2, ms: 1100, paint(g, R, P, T, fr) {
  beast(g, R, { L: 1.4, H: 1.25, col: light(R.black, 0.12), dir: 1, down: fr === 1, horns: 'back', muzzle: R.grey, wag: fr * 0.05 });
} };
S.goats = { vars: 3, w: 1.5, h: 0.8, n: 2, ms: 700, paint(g, R, P, T, fr, v) {
  const cols = [R.black, R.white, light(R.wood, 0.25)];
  beast(g, R, { x: -0.3, L: 0.55, H: 0.62, col: cols[v % 3], dir: 1, down: fr === 0, horns: 'up', tailUp: true, ph: fr });
  beast(g, R, { x: 0.38, L: 0.45, H: 0.5, col: cols[(v + 1) % 3], dir: -1, down: fr === 1, tailUp: true, ph: 1 - fr });
} };
S.dog = { vars: 2, w: 0.9, h: 0.65, n: 2, ms: 300, paint(g, R, P, T, fr, v) {
  beast(g, R, { L: 0.6, H: 0.55, col: v % 2 ? light(R.wood, 0.35) : light(R.earth, 0.3), dir: 1, pointy: true, tailUp: true, wag: fr ? 0.12 : -0.05, patch: shade(R.wood, 0.2) });
} };
S.hens = { vars: 2, w: 1.1, h: 0.5, n: 2, ms: 450, paint(g, R, P, T, fr, v) {
  for (let i = 0; i < 3; i++) {
    const x = -0.35 + i * 0.35;
    const peck = (fr + i) % 2 === 0;
    const col = i === 1 ? R.white : light(mix(R.wood, R.saffron, 0.4), 0.1);
    line(g, [x, 0.12, x, 0], 0.02, C(R.saffron));
    oval(g, x, 0.18, 0.12, 0.08); fill(g, col);
    poly(g, [[x - 0.1, 0.2], [x - 0.2, 0.32], [x - 0.14, 0.17]]); fill(g, shade(col, 0.25));
    const hx = x + 0.11; const hy = peck ? 0.08 : 0.28;
    circ(g, hx, hy, 0.05); fill(g, col);
    poly(g, [[hx + 0.04, hy], [hx + 0.09, hy - 0.01], [hx + 0.04, hy - 0.02]]); fill(g, R.yellow);
    oval(g, hx, hy + 0.05, 0.03, 0.02); fill(g, R.red);
    if (v & 1) break;
  }
} };
S.pump = { w: 0.9, h: 1.3, n: 1, paint(g, R) {
  rect(g, -0.45, 0, 0.9, 0.12, light(R.grey, 0.1));
  rect(g, -0.08, 0.12, 0.16, 0.8, R.steel);
  rect(g, -0.1, 0.9, 0.2, 0.12, shade(R.steel, 0.2));
  line(g, [0.08, 0.7, 0.26, 0.62], 0.05, C(shade(R.steel, 0.1)));
  line(g, [-0.02, 1.0, -0.4, 1.2], 0.04, C(shade(R.steel, 0.3)));
  poly(g, [[0.2, 0.12], [0.38, 0.12], [0.4, 0.38], [0.18, 0.38]]); fill(g, R.silver);
  oval(g, 0.29, 0.38, 0.11, 0.03); fill(g, shade(R.silver, 0.3));
} };
S.well = { w: 1.7, h: 2.0, n: 1, paint(g, R) {
  rect(g, -0.75, 0, 1.5, 0.75, R.brick);
  g.strokeStyle = C(shade(R.brick, 0.3)); g.lineWidth = 0.02;
  for (let y = 0.15; y < 0.75; y += 0.15) { g.beginPath(); g.moveTo(-0.75, y); g.lineTo(0.75, y); g.stroke(); }
  oval(g, 0, 0.75, 0.75, 0.12); fill(g, light(R.grey, 0.15));
  oval(g, 0, 0.75, 0.6, 0.08); fill(g, R.black);
  line(g, [-0.6, 0.8, -0.6, 1.85], 0.07, C(R.wood));
  line(g, [0.6, 0.8, 0.6, 1.85], 0.07, C(R.wood));
  line(g, [-0.68, 1.82, 0.68, 1.82], 0.07, C(R.woodD));
  circ(g, 0, 1.72, 0.09); fill(g, R.steel);
  line(g, [0, 1.65, 0, 1.15], 0.015, C(R.straw));
  poly(g, [[-0.1, 1.15], [0.1, 1.15], [0.08, 0.95], [-0.08, 0.95]]); fill(g, R.silver);
} };
S.shrine = { w: 1.4, h: 2.8, n: 2, ms: 500, paint(g, R, P, T, fr) {
  rect(g, -0.6, 0, 1.2, 0.3, light(R.cream, 0.1));
  rect(g, -0.4, 0.3, 0.8, 0.75, light(R.white, 0.05));
  poly(g, [[-0.48, 1.05], [0.48, 1.05], [0, 1.4]]); fill(g, R.saffron);
  g.beginPath(); g.moveTo(-0.17, 0.4); g.lineTo(-0.17, 0.72); g.arc(0, 0.72, 0.17, Math.PI, 0, true); g.lineTo(0.17, 0.4); g.closePath(); fill(g, shade(R.earth, 0.3));
  oval(g, 0, 0.47, 0.07, 0.025); fill(g, R.terracotta);
  oval(g, 0, 0.53, 0.025, 0.045); fill(g, R.yellow);
  rect(g, -0.4, 0.3, 0.8, 0.07, R.saffron);
  line(g, [0.55, 0.3, 0.55, 2.75], 0.04, C(R.woodL));
  const fl = fr ? 0.06 : -0.04;
  poly(g, [[0.55, 2.75], [1.1 + fl, 2.6 - fl], [0.55, 2.4]]); fill(g, R.saffron);
  poly(g, [[0.55, 2.35], [0.95 - fl, 2.25 + fl], [0.55, 2.12]]); fill(g, R.red);
} };
S.woman = { vars: 3, w: 1.2, h: 2.3, n: 4, ms: 260, paint(g, R, P, T, fr, v) {
  const cols = [R.pink, R.green, R.saffron, R.violet, R.red];
  const rain = T.key === 'monsoon';
  person(g, R, {
    ph: (fr / 4) * Math.PI * 2, saree: true, top: cols[v % 5], bottom: cols[(v + 2) % 5], border: R.gold,
    pot: rain ? null : (v % 3 === 2 ? R.silver : R.terracotta), head: 'veil', umbrella: rain ? R.black : null, arm: rain ? 0.4 : null,
  });
} };
S.walker = { vars: 3, w: 1.2, h: 2.3, n: 4, ms: 260, paint(g, R, P, T, fr, v) {
  const rain = T.key === 'monsoon';
  person(g, R, { ph: (fr / 4) * Math.PI * 2, top: [R.white, R.sky, R.cream][v % 3], bottom: R.white, head: v % 2 ? 'turban' : 'hair', headC: [R.saffron, R.white, R.red][v % 3], umbrella: rain ? R.navy : null, arm: rain ? 0.4 : null });
  if (!rain && v % 4 === 1) { line(g, [0.3, 0, 0.36, 1.25], 0.035, C(R.woodL)); }
} };
S.kids = { vars: 2, w: 1.8, h: 1.4, n: 2, ms: 400, paint(g, R, P, T, fr, v) {
  person(g, R, { x: -0.45, s: 0.72, dir: 1, top: [R.yellow, R.blue][v % 2], bottom: R.navy, arm: fr ? -1.6 : 0.6, sleeve: true });
  line(g, [-0.45 + Math.sin(fr ? -1.6 : 0.6) * 0.36, 0.94 - Math.cos(fr ? -1.6 : 0.6) * 0.36, -0.45 + Math.sin(fr ? -1.6 : 0.6) * 0.7, 0.94 - Math.cos(fr ? -1.6 : 0.6) * 0.7], 0.03, C(R.woodL));
  line(g, [0.05, fr ? 1.1 : 0.05, 0.2, fr ? 1.18 : 0.08], 0.03, C(R.wood));
  person(g, R, { x: 0.55, s: 0.68, dir: -1, top: R.red, bottom: R.green, arm: fr ? 2.4 : -0.4, sleeve: true });
} };
S.kitekid = { vars: 3, w: 1.4, h: 3.6, n: 2, ms: 600, paint(g, R, P, T, fr, v) {
  person(g, R, { x: -0.3, s: 0.72, dir: 1, top: [R.saffron, R.sky, R.green][v % 3], bottom: R.navy, arm: 2.4, sleeve: true });
  const kx = 0.3 + (fr ? 0.1 : -0.05); const ky = 3.2 + (fr ? 0.05 : -0.05);
  g.strokeStyle = C(R.white, 0.8); g.lineWidth = 0.012; g.beginPath(); g.moveTo(-0.15, 1.3); g.quadraticCurveTo(0.2, 2.0, kx, ky - 0.2); g.stroke();
  poly(g, [[kx, ky + 0.25], [kx + 0.22, ky], [kx, ky - 0.25], [kx - 0.22, ky]]); fill(g, [R.pink, R.yellow, R.green][v % 3]);
  poly(g, [[kx, ky + 0.25], [kx + 0.22, ky], [kx, ky]]); fill(g, light([R.pink, R.yellow, R.green][v % 3], 0.3));
  line(g, [kx, ky - 0.25, kx + 0.05, ky - 0.42, kx - 0.03, ky - 0.55], 0.02, C(R.red));
} };
S.elder = { w: 2.1, h: 1.5, n: 2, ms: 700, paint(g, R, P, T, fr) {
  const wd = R.woodL;
  line(g, [-0.9, 0, -0.9, 0.45], 0.06, C(wd)); line(g, [0.9, 0, 0.9, 0.45], 0.06, C(wd));
  rect(g, -0.98, 0.4, 1.96, 0.08, wd);
  g.strokeStyle = C(R.straw); g.lineWidth = 0.02;
  for (let x = -0.9; x < 0.9; x += 0.1) { g.beginPath(); g.moveTo(x, 0.42); g.lineTo(x + 0.08, 0.46); g.stroke(); }
  oval(g, 0.1, 0.55, 0.32, 0.1); fill(g, R.white);
  person(g, R, { x: 0.1, y: -0.32, s: 0.95, dir: -1, top: R.white, bottom: R.white, head: 'turban', headC: R.white, arm: fr ? -2.3 : -1.9, sleeve: true, hair: R.grey });
  const fx = 0.1 + Math.sin(fr ? -2.3 : -1.9) * 0.5; const fy = 0.92 - Math.cos(fr ? -2.3 : -1.9) * 0.5;
  oval(g, fx - 0.05, fy + 0.08, 0.12, 0.1, fr ? 0.4 : -0.2); fill(g, R.straw);
} };
S.cyclist = { vars: 3, w: 1.9, h: 1.8, n: 2, ms: 220, paint(g, R, P, T, fr, v) {
  g.translate(0, 0.03);
  bikeSide(g, R, 0, 0.32, fr, true);
  const pa = (fr ? 1 : 0) * Math.PI;
  const kx = 0.05 + Math.cos(pa) * 0.15; const ky = 0.32 + Math.sin(pa) * 0.15;
  person(g, R, { x: -0.15, y: 0.25, s: 0.9, dir: 1, top: [R.white, R.sky, R.khaki][v % 3], bottom: R.cream, head: v % 2 ? 'turban' : 'hair', headC: R.white, arm: 1.5, ph: 0 });
  line(g, [-0.15, 1.0, kx, ky], 0.08, C(R.cream));
} };
function bikeSide(g, R, x, r, fr, rider) {
  const fx = x + 0.5; const bx = x - 0.5;
  for (const cx of [bx, fx]) {
    circ(g, cx, r, r); g.lineWidth = 0.05; g.strokeStyle = C(R.black); g.stroke();
    g.lineWidth = 0.01; g.strokeStyle = C(R.silver);
    for (let k = 0; k < 4; k++) { const a = (k / 4) * Math.PI + fr * 0.4; g.beginPath(); g.moveTo(cx - Math.cos(a) * r, r - Math.sin(a) * r); g.lineTo(cx + Math.cos(a) * r, r + Math.sin(a) * r); g.stroke(); }
  }
  const fc = R.black;
  line(g, [bx, r, x, r, x - 0.12, r + 0.5, bx, r], 0.045, C(fc));
  line(g, [x, r, fx - 0.08, r + 0.48, x - 0.12, r + 0.5], 0.045, C(fc));
  line(g, [fx, r, fx - 0.1, r + 0.62, fx - 0.2, r + 0.66], 0.04, C(R.silver));
  line(g, [x - 0.12, r + 0.5, x - 0.15, r + 0.6], 0.035, C(fc));
  oval(g, x - 0.17, r + 0.62, 0.12, 0.04); fill(g, shade(R.wood, 0.3));
  line(g, [bx - 0.1, r + 0.45, bx + 0.35, r + 0.45], 0.035, C(R.silver));
  if (!rider) return;
  circ(g, x, r, 0.06); fill(g, R.silver);
}
S.haystack = { vars: 2, w: 2.2, h: 2.6, n: 1, paint(g, R, P, T, fr, v) {
  line(g, [0, 0, 0, 2.55], 0.06, C(R.woodD));
  g.beginPath(); g.moveTo(-1.05, 0); g.quadraticCurveTo(-1.1, 1.3, -0.1, 2.35); g.lineTo(0.1, 2.35); g.quadraticCurveTo(1.1, 1.3, 1.05, 0); g.closePath();
  g.fillStyle = vgrad(g, T.key === 'monsoon' ? shade(R.straw, 0.2) : R.straw, 2.3, 0, 0.2); g.fill();
  const r = rng(v | 1);
  g.strokeStyle = C(shade(R.straw, 0.3)); g.lineWidth = 0.02;
  for (let i = 0; i < 22; i++) { const y = r() * 2.1; const hw = 1.02 * (1 - y / 2.4); const x = (r() - 0.5) * 2 * hw; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 0.08, y + 0.22); g.stroke(); }
  oval(g, 0, 2.4, 0.18, 0.08); fill(g, shade(R.straw, 0.25));
} };
S.cline = { vars: 2, w: 2.6, h: 1.9, n: 2, ms: 800, paint(g, R, P, T, fr, v) {
  line(g, [-1.2, 0, -1.2, 1.8], 0.05, C(R.woodL)); line(g, [1.2, 0, 1.2, 1.8], 0.05, C(R.woodL));
  line(g, [-1.2, 1.72, 0, 1.64, 1.2, 1.72], 0.012, C(R.grey));
  const cols = T.cols;
  for (let i = 0; i < 4; i++) {
    const x = -1.0 + i * 0.52; const w = 0.38; const sw = (fr ? 0.04 : -0.03) * (i % 2 ? 1 : -1);
    const c = cols[(i + v) % cols.length];
    poly(g, [[x, 1.67], [x + w, 1.67], [x + w + sw, 1.0 + (i % 2) * 0.2], [x + sw, 1.0 + (i % 2) * 0.2]]); g.fillStyle = vgrad(g, c, 1.67, 1.0); g.fill();
    rect(g, x + sw, 1.0 + (i % 2) * 0.2, w, 0.05, light(c, 0.3));
  }
} };
S.tea = { w: 2.8, h: 2.6, n: 3, ms: 260, paint(g, R, P, T, fr) {
  for (const x of [-1.25, 1.25]) line(g, [x, 0, x, 2.25], 0.07, C(R.woodL));
  poly(g, [[-1.45, 2.15], [1.45, 2.3], [1.45, 2.42], [-1.45, 2.3]]); fill(g, R.steel);
  rect(g, -1.1, 0, 1.4, 0.9, R.wood); rect(g, -1.15, 0.86, 1.5, 0.08, R.woodL);
  rect(g, -1.1, 1.8, 1.0, 0.32, R.yellow); rect(g, -1.05, 1.9, 0.9, 0.04, R.red);
  rect(g, -0.6, 0.94, 0.4, 0.12, R.black);
  oval(g, -0.4, 1.06, 0.06, 0.03); fill(g, R.saffron);
  poly(g, [[-0.58, 1.06], [-0.24, 1.06], [-0.27, 1.3], [-0.55, 1.3]]); fill(g, R.silver);
  line(g, [-0.27, 1.22, -0.14, 1.3], 0.03, C(R.silver));
  for (const x of [0.0, 0.1, 0.2]) { rect(g, x, 0.94, 0.06, 0.1, light(R.sky, 0.4)); rect(g, x, 0.94, 0.06, 0.06, R.saffron); }
  g.fillStyle = C(R.white, 0.55);
  for (let k = 0; k < 3; k++) { const y = 1.4 + ((k + fr) % 3) * 0.18; circ(g, -0.38 + Math.sin(y * 7) * 0.05, y, 0.05 + ((k + fr) % 3) * 0.02); g.fill(); }
  rect(g, 0.5, 0.4, 0.9, 0.08, R.woodL); line(g, [0.55, 0, 0.55, 0.4], 0.05, C(R.wood)); line(g, [1.35, 0, 1.35, 0.4], 0.05, C(R.wood));
  person(g, R, { x: 0.9, y: -0.4, s: 0.9, dir: -1, top: R.khaki, bottom: R.white, head: 'hair', arm: -1.4 });
} };
S.house = { w: 4.4, h: 3.5, n: 1, vars: 6, paint(g, R, P, T, fr, v) {
  const walls = [light(R.clay, 0.1), light(R.cream, 0.15), shade(R.terracotta, 0.05)];
  const wall = walls[v % 3];
  const door = v % 2 ? 0.8 : -0.8;
  rect(g, -2.0, 0, 4.0, 0.32, shade(R.clay, 0.15));
  rect(g, -1.85, 0.32, 3.7, 1.95, wall);
  rect(g, -1.85, 0.32, 3.7, 0.45, v % 3 === 1 ? R.sky : R.terracotta);
  rect(g, door - 0.42, 0.32, 0.84, 1.55, R.woodL);
  rect(g, door - 0.34, 0.32, 0.68, 1.47, shade(R.wood, 0.25));
  const wx = -door * 0.85;
  rect(g, wx - 0.3, 1.15, 0.6, 0.55, R.woodL);
  rect(g, wx - 0.24, 1.2, 0.48, 0.45, T.lamps ? light(R.yellow, 0.2) : shade(R.wood, 0.4));
  for (let k = 1; k < 4; k++) rect(g, wx - 0.24 + k * 0.12 - 0.01, 1.2, 0.02, 0.45, R.woodD);
  // Warli painting: a sun, stick figures in a ring dance.
  const px = -door * 0.15 + (door > 0 ? -0.6 : 0.6);
  g.strokeStyle = C(R.white, 0.9); g.fillStyle = C(R.white, 0.9); g.lineWidth = 0.025;
  if (v === 4) {
    for (let k = 0; k < 3; k++) for (let x = px - 0.5 + (k % 2) * 0.12; x < px + 0.5; x += 0.24) { circ(g, x, 0.95 + k * 0.22, 0.09); fill(g, shade(R.earth, 0.15)); }
  } else if (v % 3 !== 1) {
    circ(g, px, 1.85, 0.1); g.fill();
    for (let k = 0; k < 4; k++) {
      const x = px - 0.36 + k * 0.24; const y = 0.95;
      circ(g, x, y + 0.36, 0.035); g.fill();
      poly(g, [[x - 0.06, y + 0.3], [x + 0.06, y + 0.3], [x, y + 0.18]]); g.fill();
      poly(g, [[x - 0.06, y + 0.06], [x + 0.06, y + 0.06], [x, y + 0.18]]); g.fill();
      g.beginPath(); g.moveTo(x - 0.12, y + 0.22); g.lineTo(x, y + 0.28); g.lineTo(x + 0.12, y + 0.22); g.moveTo(x - 0.04, y + 0.06); g.lineTo(x - 0.07, y - 0.04); g.moveTo(x + 0.04, y + 0.06); g.lineTo(x + 0.07, y - 0.04); g.stroke();
    }
  }
  if (v >= 3) {
    // Khaprail: rows of half-round clay tiles on a sloping roof.
    const tc = shade(R.terracotta, 0.04);
    g.beginPath(); g.moveTo(-2.3, 2.2); g.lineTo(2.3, 2.2); g.lineTo(1.6, 3.3); g.lineTo(-1.6, 3.3); g.closePath();
    g.fillStyle = vgrad(g, tc, 3.3, 2.2, 0.15); g.fill();
    g.strokeStyle = C(shade(tc, 0.32)); g.lineWidth = 0.03;
    for (let y = 2.36; y < 3.3; y += 0.2) {
      const k = (y - 2.2) / 1.1; const a = -2.3 + k * 0.7; const b = 2.3 - k * 0.7;
      g.beginPath();
      for (let x = a; x < b - 0.1; x += 0.2) { g.moveTo(x, y); g.arc(x + 0.1, y, 0.1, Math.PI, 0, true); }
      g.stroke();
    }
    rect(g, -1.65, 3.26, 3.3, 0.09, shade(tc, 0.2));
    rect(g, -2.3, 2.16, 4.6, 0.07, shade(tc, 0.3));
  } else {
  // Thatched roof.
  g.beginPath(); g.moveTo(-2.2, 2.2); g.lineTo(2.2, 2.2); g.lineTo(1.5, 3.4); g.lineTo(-1.5, 3.4); g.closePath();
  g.fillStyle = vgrad(g, R.thatch, 3.4, 2.2, 0.2); g.fill();
  g.strokeStyle = C(shade(R.thatch, 0.35)); g.lineWidth = 0.025;
  for (let x = -2.0; x <= 2.0; x += 0.22) { g.beginPath(); g.moveTo(x, 2.22); g.lineTo(x * 0.72, 3.35); g.stroke(); }
  rect(g, -2.2, 2.18, 4.4, 0.08, shade(R.thatch, 0.3));
  rect(g, -1.55, 3.36, 3.1, 0.08, light(R.thatch, 0.1));
  }
  if (T.key === 'holi') {
    for (let k = 0; k < 5; k++) { circ(g, -1.5 + k * 0.72, 0.6 + (k % 2) * 0.5, 0.16); fill(g, C(T.cols[k], 0.75)); }
  }
  if (T.key === 'festival' || T.key === 'pongal' || T.key === 'diwali') {
    for (let k = 0; k < 9; k++) { const x = door - 0.42 + k * 0.105; const y = 1.88 - Math.sin((k / 8) * Math.PI) * 0.12; circ(g, x, y, 0.05); fill(g, k % 2 ? R.marigold : (T.key === 'pongal' ? R.leaf : R.saffron)); }
  }
  if (T.key === 'pongal') {
    line(g, [door + 0.55, 0.32, door + 0.7, 2.1], 0.05, C(R.plum)); line(g, [door + 0.65, 0.32, door + 0.55, 2.15], 0.05, C(shade(R.plum, 0.15)));
  }
}, glow(g, R, P, T, fr, v) {
  const door = v % 2 ? 0.8 : -0.8;
  const wx = -door * 0.85;
  rect(g, wx - 0.24, 1.2, 0.48, 0.45, C(light(R.yellow, 0.3), 0.85));
  for (let k = 0; k < 5; k++) {
    const x = -1.6 + k * 0.8;
    oval(g, x, 0.36, 0.07, 0.03); fill(g, R.terracotta);
    oval(g, x, 0.42, 0.025, 0.05); fill(g, light(R.yellow, 0.4));
  }
  if (T.key === 'diwali') {
    line(g, [-door * 0.2, 2.2, -door * 0.2, 1.95], 0.015, C(R.black));
    poly(g, [[-door * 0.2, 1.95], [-door * 0.2 + 0.16, 1.78], [-door * 0.2, 1.55], [-door * 0.2 - 0.16, 1.78]]); fill(g, R.saffron);
    oval(g, -door * 0.2, 1.76, 0.07, 0.07); fill(g, light(R.yellow, 0.4));
  }
} };
function canopy(g, cx, cy, rx, ry, cols, seed, n) {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2; const d = Math.sqrt(r());
    const x = cx + Math.cos(a) * rx * d * 0.8; const y = cy + Math.sin(a) * ry * d * 0.75;
    oval(g, x, y, rx * (0.28 + r() * 0.14), ry * (0.26 + r() * 0.12)); fill(g, cols[Math.min(cols.length - 1, Math.floor((y - cy + ry) / (2 * ry) * cols.length))]);
  }
}
S.banyan = { w: 7.4, h: 6.8, n: 1, paint(g, R) {
  rect(g, -1.8, 0, 3.6, 0.55, light(R.cream, 0.1));
  rect(g, -1.8, 0.45, 3.6, 0.1, R.terracotta);
  rect(g, -0.45, 0.55, 0.9, 2.4, R.woodD);
  g.strokeStyle = C(R.wood); g.lineWidth = 0.06;
  for (let k = 0; k < 7; k++) { g.beginPath(); g.moveTo(-0.4 + k * 0.13, 0.55); g.lineTo(-0.38 + k * 0.12, 2.9); g.stroke(); }
  for (const x of [-2.8, -2.1, -1.3, 1.4, 2.2, 2.9]) line(g, [x, 3.3, x + 0.05, 0.6 + (Math.abs(x) % 0.7)], 0.04, C(shade(R.wood, 0.1)));
  canopy(g, 0, 4.6, 3.6, 2.0, [R.leafD, R.leaf, R.leafL], 21, 30);
} };
S.peepal = { w: 5.2, h: 6.4, n: 2, ms: 900, paint(g, R, P, T, fr) {
  line(g, [0, 0, -0.1, 2.2, 0.2, 3.3], 0.45, C(light(R.wood, 0.1)));
  line(g, [-0.05, 2.0, -1.2, 3.4], 0.18, C(R.wood)); line(g, [0.1, 2.4, 1.3, 3.6], 0.16, C(R.wood));
  canopy(g, 0, 4.3, 2.5, 2.0, fr ? [R.leaf, R.leafL, light(R.leafL, 0.15)] : [R.leafD, R.leaf, R.leafL], 33, 26);
} };
S.mango = { w: 4.4, h: 4.8, n: 1, paint(g, R) {
  line(g, [0, 0, 0, 1.6], 0.4, C(R.woodD));
  line(g, [0, 1.3, -0.8, 2.3], 0.15, C(R.woodD)); line(g, [0, 1.4, 0.9, 2.2], 0.14, C(R.woodD));
  canopy(g, 0, 3.0, 2.1, 1.6, [shade(R.leafD, 0.15), R.leafD, R.leaf], 45, 26);
  const r = rng(46);
  for (let i = 0; i < 8; i++) { oval(g, (r() - 0.5) * 3, 2.0 + r() * 1.6, 0.07, 0.1); fill(g, mix(R.yellow, R.green, 0.4)); }
} };
S.coconut = { vars: 2, w: 3.4, h: 6.8, n: 2, ms: 1000, paint(g, R, P, T, fr, v) {
  const lean = (v % 2 ? 1 : -1) * 0.5;
  g.strokeStyle = C(light(R.wood, 0.15)); g.lineWidth = 0.26; g.lineCap = 'round';
  g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(lean * 0.2, 3.5, lean, 6.0); g.stroke();
  g.strokeStyle = C(shade(R.wood, 0.1)); g.lineWidth = 0.02;
  for (let k = 1; k < 18; k++) { const t = k / 18; const x = lean * (0.4 * t * (1 - t) * 1 + t * t); const y = 6.0 * t; g.beginPath(); g.moveTo(x - 0.12, y); g.lineTo(x + 0.12, y); g.stroke(); }
  const sway = fr ? 0.08 : -0.04;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + sway;
    const ex = lean + Math.cos(a) * 1.6; const ey = 6.0 + Math.sin(a) * 0.5 - 0.6 * Math.abs(Math.cos(a));
    g.strokeStyle = C(i % 2 ? R.leaf : R.leafD); g.lineWidth = 0.16;
    g.beginPath(); g.moveTo(lean, 6.0); g.quadraticCurveTo((lean + ex) / 2, Math.max(ey, 6.0) + 0.4, ex, ey); g.stroke();
  }
  for (const [dx, dy] of [[-0.1, 5.85], [0.1, 5.8], [0, 5.7]]) { circ(g, lean + dx, dy, 0.12); fill(g, mix(R.green, R.wood, 0.4)); }
} };
S.stall = { w: 3.0, h: 2.6, n: 1, vars: 5, paint(g, R, P, T, fr, v) {
  const kind = v % 5;
  const aw = [R.red, R.blue, R.saffron, R.green, R.violet][(kind * 2 + 1) % 5];
  for (const x of [-1.35, 1.35]) line(g, [x, 0, x, 2.2], 0.06, C(R.woodL));
  person(g, R, { x: 0.2, y: -0.15, s: 0.95, dir: -1, top: [R.white, R.khaki, R.pink][v % 3], bottom: R.cream, head: v % 2 ? 'turban' : 'hair', headC: R.saffron });
  rect(g, -1.4, 0, 2.8, 0.75, R.wood); rect(g, -1.45, 0.72, 2.9, 0.08, R.woodL);
  const r = rng(v | 7);
  if (kind === 0) {
    const cols = [R.red, R.green, R.yellow, R.saffron];
    for (let i = 0; i < 22; i++) { const x = -1.25 + (i % 11) * 0.23; const y = 0.88 + Math.floor(i / 11) * 0.14; circ(g, x, y, 0.09); fill(g, cols[Math.floor(i / 6) % 4]); }
  } else if (kind === 1) {
    for (let i = 0; i < 5; i++) { const x = -1.1 + i * 0.55; circ(g, x, 1.02, 0.22); g.fillStyle = vgrad(g, R.terracotta, 1.24, 0.8); g.fill(); rect(g, x - 0.08, 1.2, 0.16, 0.06, shade(R.terracotta, 0.3)); }
  } else if (kind === 2) {
    for (let i = 0; i < 6; i++) for (let k = 0; k < 6; k++) { oval(g, -1.15 + i * 0.46, 0.9 + k * 0.1, 0.12, 0.03); g.lineWidth = 0.025; g.strokeStyle = C(T.cols[(i + k) % T.cols.length]); g.stroke(); }
  } else if (kind === 3) {
    for (let i = 0; i < 5; i++) { const x = -1.1 + i * 0.55; const y = 1.6 + (i % 2) * 0.15; poly(g, [[x, y + 0.22], [x + 0.18, y], [x, y - 0.22], [x - 0.18, y]]); fill(g, T.cols[(i + v) % T.cols.length]); }
    for (let i = 0; i < 4; i++) { oval(g, -1.0 + i * 0.6, 0.92, 0.12, 0.12); fill(g, R.woodL); oval(g, -1.0 + i * 0.6, 0.92, 0.05, 0.05); fill(g, R.white); }
  } else {
    const cols = [R.red, R.yellow, R.earth, R.green, R.saffron];
    for (let i = 0; i < 5; i++) { const x = -1.1 + i * 0.55; rect(g, x - 0.22, 0.8, 0.44, 0.3, R.straw); g.beginPath(); g.ellipse(x, 1.1, 0.22, 0.14 + r() * 0.06, 0, 0, Math.PI); fill(g, cols[i]); }
  }
  poly(g, [[-1.6, 2.0], [1.6, 2.0], [1.4, 2.55], [-1.4, 2.55]]); fill(g, aw);
  for (let k = 0; k < 8; k++) { if (k % 2) continue; poly(g, [[-1.6 + k * 0.4, 2.0], [-1.2 + k * 0.4, 2.0], [-1.2 + k * 0.35 + 0.05, 2.55], [-1.4 + k * 0.35, 2.55]]); fill(g, light(aw, 0.4)); }
  for (let k = 0; k < 8; k++) { g.beginPath(); g.arc(-1.4 + k * 0.4, 2.0, 0.2, Math.PI, 0); fill(g, aw); }
} };
S.bcart = { w: 3.8, h: 2.2, n: 2, ms: 450, paint(g, R, P, T, fr) {
  beast(g, R, { x: 1.0, L: 1.3, H: 1.25, col: zebu(R), dir: 1, hump: true, horns: 'up', dewlap: true, ph: fr * 1.6, bell: true });
  line(g, [-0.6, 0.9, 1.4, 1.25], 0.07, C(R.woodD));
  rect(g, -1.85, 0.85, 1.6, 0.14, R.wood);
  poly(g, [[-1.8, 0.99], [-0.3, 0.99], [-0.5, 1.55], [-1.6, 1.55]]); g.fillStyle = vgrad(g, R.straw, 1.55, 1.0); g.fill();
  circ(g, -1.05, 0.6, 0.6); g.lineWidth = 0.08; g.strokeStyle = C(R.woodD); g.stroke();
  g.lineWidth = 0.035;
  for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI + fr * 0.26; g.beginPath(); g.moveTo(-1.05 - Math.cos(a) * 0.58, 0.6 - Math.sin(a) * 0.58); g.lineTo(-1.05 + Math.cos(a) * 0.58, 0.6 + Math.sin(a) * 0.58); g.stroke(); }
  circ(g, -1.05, 0.6, 0.08); fill(g, R.woodD);
  person(g, R, { x: -0.35, y: 0.3, s: 0.85, dir: 1, top: R.white, bottom: R.white, head: 'turban', headC: R.red, arm: 1.2 + fr * 0.2 });
} };
S.tractor = { w: 3.2, h: 2.4, n: 2, ms: 300, paint(g, R, P, T, fr) {
  const body = R.red;
  poly(g, [[-0.4, 0.55], [1.3, 0.55], [1.35, 1.15], [-0.2, 1.2]]); g.fillStyle = vgrad(g, body, 1.2, 0.55); g.fill();
  rect(g, 1.0, 0.6, 0.3, 0.5, R.silver);
  circ(g, -0.75, 0.75, 0.75); fill(g, R.black); circ(g, -0.75, 0.75, 0.38); fill(g, R.yellow); circ(g, -0.75, 0.75, 0.12); fill(g, R.black);
  circ(g, 1.05, 0.4, 0.4); fill(g, R.black); circ(g, 1.05, 0.4, 0.2); fill(g, R.yellow);
  g.strokeStyle = C(shade(R.black, 0.4)); g.lineWidth = 0.05;
  for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2 + fr * 0.3; g.beginPath(); g.moveTo(-0.75 + Math.cos(a) * 0.62, 0.75 + Math.sin(a) * 0.62); g.lineTo(-0.75 + Math.cos(a) * 0.75, 0.75 + Math.sin(a) * 0.75); g.stroke(); }
  rect(g, -0.75, 1.2, 0.5, 0.08, R.black);
  line(g, [0.6, 1.15, 0.6, 1.85], 0.07, C(R.steel));
  g.fillStyle = C(R.grey, 0.6); circ(g, 0.65 + fr * 0.1, 2.0 + fr * 0.15, 0.1 + fr * 0.06); g.fill();
  person(g, R, { x: -0.5, y: 0.45, s: 0.85, dir: 1, top: R.white, bottom: R.khaki, head: 'turban', headC: R.yellow, arm: 1.3 });
} };
S.plough = { w: 3.0, h: 1.8, n: 2, ms: 500, paint(g, R, P, T, fr) {
  beast(g, R, { x: 0.75, L: 1.25, H: 1.2, col: zebu(R), dir: 1, hump: true, horns: 'up', dewlap: true, ph: fr * 1.6 });
  line(g, [-0.75, 0.6, 0.3, 0.95], 0.05, C(R.woodD));
  line(g, [-0.75, 0.6, -0.6, 0.0, -0.4, -0.05], 0.06, C(R.woodD));
  line(g, [-0.75, 0.6, -0.95, 0.95], 0.04, C(R.woodD));
  person(g, R, { x: -1.15, s: 0.95, dir: 1, top: R.white, bottom: R.white, head: 'turban', headC: R.white, ph: fr * Math.PI, arm: 1.0 });
} };
S.ducks = { w: 1.6, h: 0.5, n: 2, ms: 600, paint(g, R, P, T, fr) {
  for (let i = 0; i < 3; i++) {
    const x = -0.55 + i * 0.55; const y = 0.08 + ((i + fr) % 2) * 0.03;
    oval(g, x, y + 0.08, 0.18, 0.08); fill(g, R.white);
    circ(g, x + 0.14, y + 0.22, 0.06); fill(g, R.white);
    poly(g, [[x + 0.19, y + 0.23], [x + 0.28, y + 0.21], [x + 0.19, y + 0.19]]); fill(g, R.saffron);
    line(g, [x - 0.24, y, x + 0.24, y], 0.012, C(R.white, 0.5));
  }
} };
S.boat = { w: 3.8, h: 1.9, n: 2, ms: 700, paint(g, R, P, T, fr) {
  const by = fr ? 0.04 : 0;
  g.beginPath(); g.moveTo(-1.85, 0.55 + by); g.quadraticCurveTo(0, -0.1 + by, 1.85, 0.6 + by); g.lineTo(1.6, 0.42 + by); g.quadraticCurveTo(0, 0.25 + by, -1.6, 0.4 + by); g.closePath();
  g.fillStyle = vgrad(g, R.wood, 0.6, 0.1); g.fill();
  rect(g, -0.7, 0.32 + by, 1.0, 0.35, R.straw);
  person(g, R, { x: 1.0, y: 0.3 + by, s: 0.85, dir: -1, top: R.white, bottom: R.cream, head: 'turban', headC: R.red, arm: fr ? 0.5 : 0.2 });
  line(g, [1.0 + Math.sin(fr ? 0.5 : 0.2) * 0.42, 1.4 + by, 0.4 + (fr ? 0.2 : 0), -0.2], 0.04, C(R.woodL));
} };
S.ghat = { w: 5.2, h: 1.9, n: 1, paint(g, R, P, T) {
  const st = light(R.grey, 0.05);
  for (let k = 0; k < 6; k++) { rect(g, -2.5 + k * 0.4, 0, 5.0 - k * 0.8, 1.5 - k * 0.25, k % 2 ? st : shade(st, 0.12)); }
  person(g, R, { x: 1.5, y: 0, s: 0.8, dir: -1, saree: true, top: R.green, bottom: R.green, head: 'veil', arm: 1.4 });
  rect(g, 0.6, 0.02, 0.6, 0.12, T.cols[3]);
  circ(g, -1.6, 1.62, 0.12); fill(g, R.gold); circ(g, -1.3, 1.6, 0.1); fill(g, R.terracotta);
} };
S.pole = { w: 1.0, h: 6.2, n: 1, paint(g, R) {
  line(g, [0, 0, 0, 6.0], 0.12, C(R.steel));
  rect(g, -0.45, 5.6, 0.9, 0.07, R.steel);
  for (const x of [-0.38, 0.38]) { rect(g, x - 0.03, 5.67, 0.06, 0.12, R.white); }
} };
S.diyas = { w: 1.4, h: 0.3, n: 2, ms: 180, paint(g, R) {
  for (let i = 0; i < 5; i++) { const x = -0.56 + i * 0.28; g.beginPath(); g.ellipse(x, 0.05, 0.1, 0.05, 0, 0, Math.PI, true); fill(g, R.terracotta); }
}, glow(g, R, P, T, fr) {
  for (let i = 0; i < 5; i++) { const x = -0.56 + i * 0.28; oval(g, x, 0.14 + ((i + fr) % 2) * 0.01, 0.025, 0.06); fill(g, light(R.yellow, 0.45)); }
} };
S.pongalpot = { w: 1.3, h: 2.6, n: 3, ms: 250, paint(g, R, P, T, fr) {
  for (const x of [-0.3, 0, 0.3]) rect(g, x - 0.1, 0, 0.2, 0.25, R.brick);
  for (let k = 0; k < 3; k++) { oval(g, -0.15 + k * 0.15, 0.3 + ((k + fr) % 3) * 0.03, 0.06, 0.12); fill(g, k % 2 ? R.yellow : R.saffron); }
  circ(g, 0, 0.62, 0.3); g.fillStyle = vgrad(g, R.terracotta, 0.9, 0.35); g.fill();
  rect(g, -0.32, 0.65, 0.64, 0.06, R.yellow);
  for (let k = 0; k < 4; k++) { circ(g, -0.18 + k * 0.12, 0.92 + (k + fr) % 2 * 0.04, 0.07); fill(g, R.white); }
  for (const x of [-0.55, 0.55]) { line(g, [x, 0, x * 1.05, 2.5], 0.06, C(R.plum)); line(g, [x * 1.05, 2.4, x * 1.4, 2.0], 0.04, C(R.leaf)); }
} };
S.holikids = { vars: 2, w: 2.0, h: 1.5, n: 2, ms: 350, paint(g, R, P, T, fr, v) {
  person(g, R, { x: -0.6, s: 0.72, dir: 1, top: R.white, bottom: R.white, arm: 1.5, sleeve: true });
  rect(g, -0.32, 0.92, 0.3, 0.06, R.yellow);
  const c = T.cols[(v + fr) % T.cols.length];
  g.strokeStyle = C(c, 0.8); g.lineWidth = 0.06; g.beginPath(); g.moveTo(0, 0.95); g.quadraticCurveTo(0.35, 1.3, 0.55 + fr * 0.08, 0.9); g.stroke();
  person(g, R, { x: 0.7, s: 0.7, dir: -1, top: light(R.white, 0), bottom: R.white, arm: fr ? 2.6 : 2.2 });
  for (let k = 0; k < 6; k++) { circ(g, 0.55 + (k % 3) * 0.12, 0.5 + Math.floor(k / 3) * 0.4, 0.07); fill(g, C(T.cols[k], 0.8)); }
} };
S.scarecrow = { w: 1.3, h: 2.3, n: 1, paint(g, R) {
  line(g, [0, 0, 0, 2.0], 0.06, C(R.woodD)); line(g, [-0.6, 1.55, 0.6, 1.55], 0.05, C(R.woodD));
  poly(g, [[-0.55, 1.6], [0.55, 1.6], [0.3, 0.9], [-0.3, 0.9]]); fill(g, R.saffron);
  circ(g, 0, 1.95, 0.2); fill(g, R.terracotta);
  circ(g, -0.07, 1.98, 0.03); fill(g, R.white); circ(g, 0.07, 1.98, 0.03); fill(g, R.white);
  oval(g, 0, 2.12, 0.28, 0.06); fill(g, R.straw);
} };
S.bush = { vars: 3, w: 1.6, h: 1.1, n: 1, paint(g, R, P, T, fr, v) {
  canopy(g, 0, 0.5, 0.75, 0.48, [R.leafD, R.leaf, R.leafL], 50 + (v % 5), 9);
  if (v % 3 === 0) for (let k = 0; k < 5; k++) { circ(g, -0.5 + k * 0.25, 0.4 + (k % 2) * 0.35, 0.05); fill(g, [R.pink, R.yellow][k % 2]); }
} };
S.cane = { w: 1.3, h: 2.8, n: 1, paint(g, R) {
  for (let i = 0; i < 6; i++) {
    const x = -0.4 + i * 0.16; const top = 2.3 + (i % 3) * 0.15; const tilt = (i - 2.5) * 0.06;
    line(g, [x, 0, x + tilt, top], 0.07, C(i % 2 ? R.plum : shade(R.plum, 0.15)));
    for (let y = 0.3; y < top; y += 0.35) rect(g, x + tilt * (y / top) - 0.04, y, 0.08, 0.02, shade(R.plum, 0.35));
    line(g, [x + tilt, top, x + tilt + 0.3, top - 0.4], 0.04, C(R.leaf));
  }
} };

addPlaces(S, { person, beast, canopy, bikeSide, zebu });

const TYPES = Object.keys(S);
const TI = Object.fromEntries(TYPES.map((k, i) => [k, i]));
// Ground and line features drawn with the projection (not sprites).
const G = { field: 100, pond: 101, river: 102, rail: 103, over: 104, wires: 105, rangoli: 106, mud: 107, pothole: 108, yard: 110 };

// ---- seeded placement -----------------------------------------------------------------------------
// The run passes through places (art-gali-places.js): each stretch sets the zone on each side and a
// landmark set piece. People and animals are about one in three of the roadside props.

const pick = (list, h) => list[h % list.length];
// Props come from a shuffled bag per round of the list (a seeded permutation), not uniformly at
// random, so the same prop does not line up again and again.
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
function bag(list, i, salt, sd) {
  const L = list.length;
  const round = Math.floor(i / L);
  const h = hash3(round, salt, sd);
  let a = 1 + (h % (L - 1 || 1));
  while (gcd(a, L) !== 1) a++;
  return list[(a * (i - round * L) + (h >>> 8)) % L];
}
const NEAR = {
  village: ['pump', 'bush', 'cline', 'chulha', 'cow', 'haystack', 'bush', 'milkcycle', 'pump', 'tea', 'bush', 'woman', 'cline', 'buffalo', 'elder', 'bush', 'hens', 'walker'],
  fields: ['bush', 'cow', 'haystack', 'bush', 'buffalo', 'walker', 'bcart', 'bush', 'goats', 'pump', 'haystack', 'kitekid', 'milkcycle', 'bush'],
  pond: ['buffalo', 'bush', 'woman', 'bush', 'pump', 'goats', 'bush', 'cline'],
  haat: ['vegseller', 'tea', 'woman', 'bush', 'cyclist', 'vegseller', 'cow', 'walker', 'kids', 'bush'],
  grove: ['goats', 'bush', 'rocks', 'cow', 'bush', 'walker', 'bcart', 'shrine', 'bush', 'rocks'],
  river: ['woman', 'bush', 'buffalo', 'dhobi', 'bush', 'walker', 'goats', 'bush'],
};
const MID = {
  village: ['house', 'pucca', 'banyan', 'house', 'kirana', 'mango', 'dungwall', 'house', 'peepal', 'pucca', 'haystack', 'coconut', 'house', 'wallad'],
  fields: ['haystack', 'scarecrow', 'tractor', 'mango', 'plough', 'haystack', 'coconut', 'trolley', 'mango'],
  pond: ['coconut', 'mango', 'peepal', 'banyan', 'house'],
  haat: ['stall', 'stall', 'kirana', 'tea', 'stall', 'pucca', 'coconut', 'stall'],
  grove: ['mango', 'coconut', 'peepal', 'mango', 'banyan', 'rocks'],
  river: ['banyan', 'coconut', 'house', 'mango'],
};
const ROW = new Set(['house', 'stall', 'pucca', 'kirana', 'dungwall', 'wallad']);
const TREE = new Set(['banyan', 'peepal', 'coconut', 'mango']);
const THEME_NEAR = { diwali: 'diyas', evening: 'diyas', pongal: 'pongalpot', holi: 'holikids', festival: 'kids' };
// Crops by season: 0 young wheat, 1 paddy, 2 stubble, 3 mustard in flower, 4 ripe wheat.
// Each zone's own ground beside the verge: 0 village earth, 1 haat dust, 2 grove and hill grass, 3 pond grass.
const YARD = { village: 0, haat: 1, grove: 2, pond: 3, river: 0 };
const CROP = { morning: [3, 4, 0], evening: [4, 2, 3], festival: [0, 1, 4], monsoon: [1, 1, 0], diwali: [1, 2, 0], holi: [3, 4, 2], pongal: [3, 1, 4] };

function scenery(camZ, zNear, zFar, emit, lite, theme = 'morning', seed = 0) {
  const sd = seed | 0;
  const tb = table(sd);
  // Landmarks of every stretch in view (a set piece starts up to ~200 m into its stretch).
  for (let i = idx(tb, zNear - 220); i < tb.n && tb.z0[i] < zFar; i++) places(tb, i, zNear, zFar, emit, TI, G, lite, EDGE);
  // Near band on the verge: pumps, washing lines, a chulha, now and then people and animals.
  const SN = lite ? 10 : 5.6;
  for (let i = Math.floor(zNear / SN); i * SN < zFar; i++) {
    for (const side of [-1, 1]) {
      const h = hash3(i * 2 + (side > 0 ? 1 : 0), 0x31, sd);
      const z = i * SN + ((h % 100) / 100) * SN * 0.6;
      if (z < zNear || h % 4 === 0) continue;
      const si = idx(tb, z);
      if (blocked(tb, si, z, side, 0)) continue;
      const zone = zoneBlend(tb, z, side, h >>> 3);
      let name = bag(NEAR[zone], i, 0x3a + side, sd);
      if (THEME_NEAR[theme] && (h >>> 20) % 5 === 0) name = THEME_NEAR[theme];
      if (theme === 'pongal' && (h >>> 20) % 9 === 1) name = 'cane';
      const x = side * (EDGE + 0.35 + ((h >>> 4) % 100) / 100 * 1.3);
      emit(z, TI[name], x, h);
    }
  }
  // Middle band: houses, shops, trees, field work.
  const SM = lite ? 13 : 7.5;
  for (let i = Math.floor(zNear / SM); i * SM < zFar; i++) {
    for (const side of [-1, 1]) {
      const h = hash3(i * 2 + (side > 0 ? 1 : 0), 0x47, sd);
      const z = i * SM + ((h % 100) / 100) * SM * 0.5;
      if (z < zNear) continue;
      const si = idx(tb, z);
      if (blocked(tb, si, z, side, 1)) continue;
      const zone = zoneBlend(tb, z, side, h >>> 3);
      // The first stretch is a plain village: houses and trees only.
      const name = si === 0 ? pick(['house', 'mango', 'house', 'banyan', 'house', 'coconut'], h >>> 8) : bag(MID[zone], i, 0x4c + side, sd);
      const big = TREE.has(name);
      const x = side * ((ROW.has(name) ? 7.2 : big ? 9.5 : 8.2) + ((h >>> 4) % 100) / 100 * 2.2);
      if (zone === 'river' && side < 0 && name !== 'banyan') continue;
      if (zone === 'pond' && h % 3 === 0) continue;
      emit(z, TI[name], x, h);
      if (name === 'house' && !lite) emit(z - 0.01, G.rangoli, side * (EDGE + 0.4 + ((h >>> 4) % 100) / 100 * 0.4), h);
    }
  }
  if (lite) {
    for (let k = Math.ceil(zNear / 8); k * 8 < zFar; k++) emit(k * 8 + 8, G.rail, 0, 0);
    return;
  }
  // Far band: trees and haystacks beyond the fields.
  const SF = 12;
  for (let i = Math.floor(zNear / SF); i * SF < zFar; i++) {
    for (const side of [-1, 1]) {
      const h = hash3(i * 2 + (side > 0 ? 1 : 0), 0x5b, sd);
      const z = i * SF + ((h % 100) / 100) * SF;
      if (z < zNear) continue;
      const si = idx(tb, z);
      const zone = zoneBlend(tb, z, side, h >>> 3);
      if (zone === 'river' && side < 0) { if (h % 2 === 0) emit(z, TI.boat, -21 - (h >>> 5) % 6, h); continue; }
      if (blocked(tb, si, z, side, 2)) continue;
      const name = pick(['mango', 'coconut', 'haystack', 'coconut', 'peepal', 'mango'], h >>> 8);
      const x = side > 0 ? 13.5 + ((h >>> 4) % 100) / 100 * 3.5 : -(13.5 + ((h >>> 4) % 100) / 100 * 12);
      emit(z, TI[name], x, h | 1);
    }
  }
  // Ground: fields, the river, potholes and dust at the road edge, the railway, in 4 m strips
  // (emitted at the far end of each strip).
  const crops = CROP[theme] || CROP.morning;
  for (let k = Math.floor(zNear / 4); k * 4 < zFar; k++) {
    const z1 = k * 4 + 4;
    const si = idx(tb, k * 4);
    for (const side of [-1, 1]) {
      const zone = zoneBlend(tb, k * 4, side, hash3(k, 0x63 + side, sd));
      const zi = idx(tb, k * 4);
      if (zone === 'fields') emit(z1, G.field, side, crops[hash3(zi * 2 + (side > 0 ? 1 : 0), 0x61, sd) % 3]);
      else if (k % 3 === 0 && zone !== 'pond' && (zone !== 'river' || side > 0)) emit(z1 + 8, G.yard, side, YARD[zone] || 0);
      if (zoneAt(tb, si, side) === 'river' && side < 0) emit(z1, G.river, -15, k);
      const hp = hash3(k, 0x81 + side, sd);
      if (theme === 'monsoon' && hp % 4 === 0) emit(z1, G.mud, side * (EDGE + 0.6), k);
      else if (hp % 7 === 1 && z1 - zNear < 45) emit(z1, G.pothole, side * (RW + 0.42), hp);
    }
    if (k % 2 === 1) emit(z1, G.rail, 0, k);
  }
  // Ponds: in a stretch with a pond side, emitted while any of it is in view.
  for (let i = idx(tb, zNear - 200); i < tb.n && tb.z0[i] < zFar; i++) {
    for (const side of [-1, 1]) {
      if (zoneAt(tb, i, side) !== 'pond') continue;
      for (let p = 0; p < 2; p++) {
        const pz = tb.z0[i] + 55 + p * 110;
        if (pz + 30 > tb.z0[i + 1] || pz + 11 < zNear || pz - 11 > zFar) continue;
        emit(pz + 11, G.pond, side * 10, hash3(i, 0x71 + side + p, sd));
        if (pz - 8 > zNear) emit(pz - 8, TI.ducks, side * 10, i);
        if (pz > zNear) emit(pz, TI.wallow, side * 9.4, i);
      }
    }
  }
  // Telegraph poles along the railway, with their wires.
  for (let k = Math.ceil(zNear / 16); k * 16 < zFar; k++) { const x = railX(tb, k * 16) - 2.4; emit(k * 16, TI.pole, x, k); emit(k * 16 + 0.01, G.wires, x, k); }
  // Overhead festive lines across the road.
  if (theme !== 'morning' && theme !== 'monsoon') {
    const SO = theme === 'evening' ? 48 : 26;
    for (let k = Math.ceil(zNear / SO); k * SO < zFar; k++) emit(k * SO + 3, G.over, 0, k);
  }
}

// The train: oncoming on the railway, relative to the camera. In a rail stretch one comes through as
// you arrive; elsewhere now and then (seeded). One result object, reused.
const TRAIN_PERIOD = 36000;
const TRAIN_LEN = 18 + 5 * 15;
const TR = { z0: 0, z1: 0 };
const TS = { seed: -1, key: -1, t0: 0 };
function trainAt(camZ, tMs, seed = 0) {
  const sd = seed | 0;
  const zt = railTrigger(table(sd), camZ);
  if (zt >= 0) {
    if (TS.seed !== sd || TS.key !== zt || tMs < TS.t0) { TS.seed = sd; TS.key = zt; TS.t0 = tMs; }
    const z0 = camZ + 130 - (tMs - TS.t0) * 0.04;
    if (z0 + TRAIN_LEN >= camZ - 2) { TR.z0 = z0; TR.z1 = z0 + TRAIN_LEN; return TR; }
  }
  // The occasional train elsewhere stays away from the rail stretches (no train within ~400 m).
  const tb = table(sd);
  const ci = idx(tb, camZ);
  if (tb.kind[ci] === PK.rail || (ci > 0 && tb.kind[ci - 1] === PK.rail && camZ - tb.z0[ci] < 400) || (ci + 1 < tb.n && tb.kind[ci + 1] === PK.rail && tb.z0[ci + 1] - camZ < 400)) return null;
  const n = Math.floor(tMs / TRAIN_PERIOD);
  const t0 = n * TRAIN_PERIOD + 6000 + (hash3(n, 0x7a, sd) % 16000);
  const dt = tMs - t0;
  if (dt < 0) return null;
  const z0 = camZ + 130 - dt * 0.04;
  if (z0 + TRAIN_LEN < camZ - 2) return null;
  TR.z0 = z0; TR.z1 = z0 + TRAIN_LEN;
  return TR;
}

// ---- drawing --------------------------------------------------------------------------------------

// Projected points come from a small ring of reused arrays (no allocation per point per frame); a
// caller may hold up to 64 at once.
const RING = Array.from({ length: 64 }, () => [0, 0, 0]);
let ringI = 0;
function P3(proj, get, x, y, z) {
  proj(x, y, z); const r = get();
  const o = RING[ringI]; ringI = (ringI + 1) & 63;
  o[0] = r[0]; o[1] = r[1]; o[2] = r[2];
  return o;
}
// Colours derived from a theme, worked out once per theme (not every frame).
function memo(T, k, fn) {
  const m = T.memo || (T.memo = Object.create(null));
  let v = m[k];
  if (v === undefined) { v = fn(); m[k] = v; }
  return v;
}
function gquad(ctx, proj, get, x0, x1, z0, z1, fillC, y = 0) {
  const a = P3(proj, get, x0, y, z1); const b = P3(proj, get, x1, y, z1);
  const c = P3(proj, get, x1, y, z0); const d = P3(proj, get, x0, y, z0);
  ctx.fillStyle = fillC;
  ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(c[0], c[1]); ctx.lineTo(d[0], d[1]); ctx.closePath(); ctx.fill();
}
function wquad(ctx, proj, get, x, z0, z1, y0, y1, fillC) {
  const a = P3(proj, get, x, y1, z1); const b = P3(proj, get, x, y0, z1);
  const c = P3(proj, get, x, y0, z0); const d = P3(proj, get, x, y1, z0);
  ctx.fillStyle = fillC;
  ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(c[0], c[1]); ctx.lineTo(d[0], d[1]); ctx.closePath(); ctx.fill();
}
// Ground and wall quads whose x changes along z (the railway swinging in and out).
function squad(ctx, proj, get, a0, a1, z0, b0, b1, z1, fillC, y = 0) {
  const a = P3(proj, get, b0, y, z1); const b = P3(proj, get, b1, y, z1);
  const c = P3(proj, get, a1, y, z0); const d = P3(proj, get, a0, y, z0);
  ctx.fillStyle = fillC;
  ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(c[0], c[1]); ctx.lineTo(d[0], d[1]); ctx.closePath(); ctx.fill();
}
function swquad(ctx, proj, get, xa, xb, z0, z1, y0, y1, fillC) {
  const a = P3(proj, get, xb, y1, z1); const b = P3(proj, get, xb, y0, z1);
  const c = P3(proj, get, xa, y0, z0); const d = P3(proj, get, xa, y1, z0);
  ctx.fillStyle = fillC;
  ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(c[0], c[1]); ctx.lineTo(d[0], d[1]); ctx.closePath(); ctx.fill();
}
function gEllipse(ctx, proj, get, cx, cz, rx, rz, fillC, n = 18, wob = 0, seed = 0, zMin = -Infinity) {
  ctx.fillStyle = fillC;
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const k = wob ? 1 + (((hashi(i % n, seed) % 100) / 100) - 0.5) * wob : 1;
    const p = P3(proj, get, cx + Math.cos(a) * rx * k, 0, Math.max(zMin, cz + Math.sin(a) * rz * k));
    if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]);
  }
  ctx.closePath(); ctx.fill();
}

function spritePainter(def, theme, fr, v, far) {
  return (g, w, h, P) => {
    const R = roles(P);
    const T = TH(P, theme);
    metres(g, w, h, def.w, def.h);
    def.paint(g, R, P, T, fr, v);
    reset(g);
    if (T.tint) tintOver(g, w, h, C(T.tint), T.tintA);
    tintOver(g, w, h, C(T.haze), far ? 0.34 : 0.13);
    if (def.glow && T.lamps) { metres(g, w, h, def.w, def.h); def.glow(g, R, P, T, fr, v); reset(g); }
  };
}

// Per theme: one entry per (type, variant, frame, far) holding the sprite keys and painters, made
// once, so a frame builds no strings or closures per sprite.
const entryCache = new Map();
function entryFor(theme, type, vv, fr, far, def) {
  let arr = entryCache.get(theme);
  if (!arr) { arr = []; entryCache.set(theme, arr); }
  const i = ((type * 8 + (vv & 7)) * 4 + (fr & 3)) * 2 + (far ? 1 : 0);
  let e = arr[i];
  if (!e) {
    const key = 'g' + type + '.' + vv + '.' + fr + '.' + theme + (far ? 'f' : '');
    e = { key, keyM: key + 'm', paint: spritePainter(def, theme, fr, vv, far), base: null, mirror: null };
    e.mirror = (g, w, h) => { g.translate(w, 0); g.scale(-1, 1); g.drawImage(e.base, 0, 0, w, h); };
    arr[i] = e;
  }
  return e;
}
const TREE_SC = new Set(['banyan', 'peepal', 'mango']);

function drawScenery(ctx, c, proj, get, sprite, P, f) {
  const theme = (f && f.theme) || 'morning';
  const type = c.c;
  if (type >= 100) {
    const t = (f && f.t) || 0;
    const zN = (f && f.zNear) || c.z - 50;
    drawGround(ctx, c, proj, get, P, roles(P), TH(P, theme), f, t, !!(f && f.lite), zN);
    return;
  }
  const name = TYPES[type];
  const def = S[name];
  if (!def) return;
  const v = c.d >>> 0;
  // Cull before any sprite work: off screen or too small.
  proj(c.b, 0, c.z);
  const g0 = get();
  const sx = g0[0]; const sy = g0[1]; const s = g0[2];
  const sc = TREE_SC.has(name) ? 0.85 + (v % 5) * 0.06 : def.big ? 1 : 0.92 + ((v >>> 5) % 5) * 0.04;
  const w = def.w * sc * s;
  const h = def.h * sc * s;
  if (h < 1.5 || sx + w / 2 < 0 || sx - w / 2 > ctx.canvas.width || sy - h > ctx.canvas.height) return;
  const lite = !!(f && f.lite);
  const far = Math.abs(c.b) > 12.5;
  const n = def.n || 1;
  const fr = lite || n === 1 ? 0 : Math.floor(((f && f.t) || 0) / (def.ms || 500) + (v % 7)) % n;
  const vv = v % (def.vars || 1);
  // Scenery sprites are painted at reduced resolution (they are hazy and mostly mid-distance).
  // Landmarks get a higher cap: they are big and seen close.
  const k = Math.min(far ? 0.4 : 0.6, (def.big ? 2.8 : 2.0) / Math.max(def.w, def.h));
  const e = entryFor(theme, type, vv, fr, far, def);
  const flip = !def.noflip && (c.b < 0) !== ((v >>> 3) % 3 === 0);
  // Mirrored scenery is its own cached sprite (no transform change per draw).
  const base = sprite(e.key, def.w * k, def.h * k, e.paint);
  if (!base) return;
  let img = base;
  if (flip) { e.base = base; img = sprite(e.keyM, def.w * k, def.h * k, e.mirror); if (!img) return; }
  ctx.drawImage(img, sx - w / 2, sy - h, w, h);
}

function drawGround(ctx, c, proj, get, P, R, T, f, t, lite, zN) {
  const z1 = c.z;
  const z0 = Math.max(zN + 0.05, z1 - (c.c === G.rail ? 8 : c.c === G.yard ? 12 : 4));
  const nightK = T.night;
  switch (c.c) {
    case G.field: {
      if (z1 <= z0) return;
      const side = c.b;
      const v = c.d >>> 0;
      const crop = v % 5;
      const fc = memo(T, 'field', () => [0, 1, 2, 3, 4].map((cr) => {
        const base = cr === 0 ? light(mix(P.brass, P.ok, 0.18), 0.12) : cr === 1 ? light(mix(P.ok, P.brass, 0.22), 0.05) : cr === 2 ? mix(R.straw, P.ok, 0.15)
          : cr === 3 ? light(mix(P.brass, P.ok, 0.12), 0.2) : light(mix(P.brass, P['brass-deep'], 0.35), 0.18);
        const col = shade(T.key === 'monsoon' && cr === 1 ? mix(base, R.water, 0.35) : base, nightK);
        return [C(col), C(shade(col, 0.2))];
      }))[crop];
      const xa = side * 6.0; const xb = side > 0 ? 17.4 : -34;
      gquad(ctx, proj, get, Math.min(xa, xb), Math.max(xa, xb), z0, z1, fc[0]);
      if (!lite) {
        const zr = Math.max(z0, z1 - 0.5);
        gquad(ctx, proj, get, Math.min(xa, xb), Math.max(xa, xb), zr, z1, fc[1]);
      }
      break;
    }
    case G.river: {
      if (z1 <= z0) return;
      const rc = memo(T, 'river', () => {
        const water = shade(mix(T.sky[1], R.water, 0.45), nightK * 0.5);
        return [C(water), C(shade(light(R.clay, 0.25), nightK)), C(light(water, 0.35), 0.6)];
      });
      gquad(ctx, proj, get, -60, -15.6, z0, z1, rc[0]);
      gquad(ctx, proj, get, -15.6, -14.6, z0, z1, rc[1]);
      if (!lite && (c.d & 1)) {
        const ph = (t / 900 + c.d) % 1;
        gquad(ctx, proj, get, -40 + ph * 6, -32 + ph * 6, z0 + 1.4, z0 + 1.6, rc[2]);
      }
      break;
    }
    case G.pond: {
      const v = c.d >>> 0;
      const cz = z1 - 11;
      if (cz + 10 < zN) return;
      const pc = memo(T, 'pond', () => [C(shade(light(R.clay, 0.15), nightK)), C(shade(mix(T.sky[1], R.water, 0.5), nightK * 0.5)), C(shade(R.leaf, nightK)), C(R.pink)]);
      gEllipse(ctx, proj, get, c.b, cz, 4.6, 10, pc[0], 20, 0.12, v, zN + 0.05);
      gEllipse(ctx, proj, get, c.b, cz, 4.0, 9, pc[1], 20, 0.1, v + 1, zN + 0.05);
      if (!lite) {
        const r = rng(v);
        for (let i = 0; i < 9; i++) {
          const lx = c.b + (r() - 0.5) * 6; const lz = cz + (r() - 0.5) * 14;
          if (lz < zN + 0.3) continue;
          gEllipse(ctx, proj, get, lx, lz, 0.45, 0.5, pc[2], 8);
          if (i % 3 === 0) { const p = P3(proj, get, lx, 0.15, lz); ctx.fillStyle = pc[3]; ctx.beginPath(); ctx.arc(p[0], p[1], Math.max(1, 0.14 * p[2]), 0, Math.PI * 2); ctx.fill(); }
        }
      }
      break;
    }
    case G.mud: {
      if (z1 <= z0) return;
      gEllipse(ctx, proj, get, c.b, z1 - 2, 0.6, 1.2, C(shade(mix(T.sky[1], R.water, 0.5), 0.15), 0.8), 12, 0.2, c.d, zN + 0.05);
      break;
    }
    case G.yard: {
      if (z1 <= z0) return;
      const yc = memo(T, 'yard', () => [
        // Subtle: each zone's ground leans a little from the base grass, with no hard edge to the eye.
        mix(T.grass, R.clay, 0.16), mix(T.grass, light(R.clay, 0.1), 0.42), mix(T.grass, R.leafD, 0.14), mix(T.grass, P.ok, 0.1),
      ].map((c0) => C(c0)));
      const side = c.b;
      const xa = side * (EDGE + 0.9); const xb = side * 16;
      gquad(ctx, proj, get, Math.min(xa, xb), Math.max(xa, xb), z0, z1, yc[c.d | 0]);
      break;
    }
    case G.pothole: {
      if (z1 - 2 < zN + 0.3) return;
      const pc = memo(T, 'pot', () => [C(shade(R.earth, 0.2 + nightK), 0.75), C(shade(R.mud, 0.05 + nightK), 0.6)]);
      gEllipse(ctx, proj, get, c.b, z1 - 2, 0.26, 0.42, pc[1], 10, 0.25, c.d, zN + 0.05);
      gEllipse(ctx, proj, get, c.b, z1 - 2, 0.18, 0.3, pc[0], 10, 0.3, c.d + 3, zN + 0.05);
      break;
    }
    case G.rangoli: {
      if (c.z < zN + 0.5) return;
      const v = c.d >>> 0;
      const cols = T.key === 'pongal' ? [R.white, R.white, R.white] : [T.cols[v % 7], T.cols[(v + 2) % 7], R.white];
      gEllipse(ctx, proj, get, c.b, c.z, 0.55, 0.55, C(cols[0], 0.85), 10);
      gEllipse(ctx, proj, get, c.b, c.z, 0.36, 0.36, C(cols[1], 0.9), 8);
      gEllipse(ctx, proj, get, c.b, c.z, 0.16, 0.16, C(cols[2]), 6);
      break;
    }
    case G.rail: {
      if (z1 <= z0) return;
      const lc = memo(T, 'rail', () => [C(shade(mix(R.grass, R.clay, 0.4), nightK)), C(shade(R.grey, 0.35 + nightK)), C(shade(R.wood, 0.2 + nightK)), C(light(R.steel, 0.25))]);
      const tb = table((f && f.seed) | 0);
      const xa = railX(tb, z0); const xb = railX(tb, z1);
      const xk = (xb - xa) / (z1 - z0);
      // Off to the right of the screen (most of the near track on a phone): nothing to draw.
      const cw = ctx.canvas.width;
      if (P3(proj, get, xa - 2.6, 0, z0)[0] > cw && P3(proj, get, xb - 2.6, 0, z1)[0] > cw) break;
      squad(ctx, proj, get, xa - 2.2, xa + 2.2, z0, xb - 2.2, xb + 2.2, z1, lc[0]);
      squad(ctx, proj, get, xa - 1.2, xa + 1.2, z0, xb - 1.2, xb + 1.2, z1, lc[1]);
      if (!lite && z0 - zN < 30) {
        ctx.fillStyle = lc[2];
        ctx.beginPath();
        for (let z = Math.ceil(z0 / 0.8) * 0.8; z < z1; z += 0.8) {
          const xr = xa + (z - z0) * xk;
          const a = P3(proj, get, xr - 0.95, 0.02, z + 0.22); const b = P3(proj, get, xr + 0.95, 0.02, z + 0.22);
          const d = P3(proj, get, xr - 0.95, 0.02, z); const e = P3(proj, get, xr + 0.95, 0.02, z);
          ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(e[0], e[1]); ctx.lineTo(d[0], d[1]); ctx.closePath();
        }
        ctx.fill();
      }
      ctx.strokeStyle = lc[3]; ctx.lineWidth = Math.max(1, 0.06 * get()[2]);
      ctx.beginPath();
      for (let ri = -1; ri <= 1; ri += 2) {
        const a = P3(proj, get, xa + ri * 0.72, 0.12, z0); const b = P3(proj, get, xb + ri * 0.72, 0.12, z1);
        ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
      }
      ctx.stroke();
      const tr = trainAt(zN - 0.8, t, (f && f.seed) || 0);
      if (tr && tr.z1 > z0 && tr.z0 < z1) drawTrainSlice(ctx, proj, get, R, T, Math.max(z0, tr.z0), Math.min(z1, tr.z1), tr, t, lite, xa - z0 * xk, xk);
      break;
    }
    case G.wires: {
      if (c.z < zN + 1) return;
      ctx.strokeStyle = memo(T, 'wire', () => C(shade(R.grey, 0.4), 0.8)); ctx.lineWidth = 1;
      const x1 = railX(table((f && f.seed) | 0), c.z + 16) - 2.4;
      for (let wi = -1; wi <= 1; wi += 2) {
        const dx = wi * 0.38;
        ctx.beginPath();
        for (let i = 0; i <= 6; i++) {
          const z = c.z + (i / 6) * 16; const y = 5.75 - Math.sin((i / 6) * Math.PI) * 0.45;
          const p = P3(proj, get, c.b + (x1 - c.b) * (i / 6) + dx, y, z);
          if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]);
        }
        ctx.stroke();
      }
      break;
    }
    case G.over:
      drawOverhead(ctx, c, proj, get, R, T, t, lite, zN);
      break;
    default:
  }
}

function drawTrainSlice(ctx, proj, get, R, T, za, zb, tr, t, lite, x0, xk) {
  // The near side of the train at z: the track centre (x0 + z * xk along this strip) less 1.3 m.
  const X = (z) => x0 + z * xk - 1.3;
  const n = T.night;
  const coach = shade(mix(R.maroon, R.red, 0.2), n * 0.6);
  const engine = shade(mix(R.blue, R.navy, 0.3), n * 0.6);
  // Body per car (engine 18 m, coaches 15 m with a 0.8 m gap), clipped to this strip.
  const first = Math.max(0, Math.floor((za - tr.z0 - 18) / 15));
  for (let ci = -1; ci < 5; ci++) {
    if (ci >= 0 && ci < first) continue;
    const c0 = tr.z0 + (ci < 0 ? 0 : 18 + ci * 15);
    const c1 = c0 + (ci < 0 ? 18 : 14.2);
    const a = Math.max(za, c0); const b = Math.min(zb, c1);
    if (b <= a) { if (c0 > zb) break; continue; }
    const isEng = ci < 0;
    const body = isEng ? engine : coach;
    const xa = X(a); const xb = X(b);
    swquad(ctx, proj, get, xa, xb, a, b, 0.9, 3.7, C(body));
    swquad(ctx, proj, get, xa, xb, a, b, 0.5, 0.9, C(shade(R.black, 0.3)));
    squad(ctx, proj, get, xa, xa + 2.6, a, xb, xb + 2.6, b, C(shade(body, 0.25)), 3.85);
    swquad(ctx, proj, get, xa, xb, a, b, 1.5, 1.65, C(isEng ? R.yellow : light(R.cream, 0.1)));
    if (isEng || lite) continue;
    // Windows every 2 m along the coach, some with a head and a waving arm.
    for (let wz = c0 + 1; wz + 0.8 < c1; wz += 2) {
      if (wz + 0.8 <= a || wz >= b) continue;
      const w0 = Math.max(a, wz); const w1 = Math.min(b, wz + 0.8);
      swquad(ctx, proj, get, X(w0) - 0.01, X(w1) - 0.01, w0, w1, 2.15, 2.95, C(shade(R.black, 0.1)));
      const k = Math.floor((wz - tr.z0) / 2);
      if (wz + 0.4 < a || wz + 0.4 > b || hashi(k, 5) % 3 === 0) continue;
      const p = P3(proj, get, X(wz + 0.4) - 0.02, 2.55, wz + 0.4);
      ctx.fillStyle = C(R.skin); ctx.beginPath(); ctx.arc(p[0], p[1], Math.max(1, 0.18 * p[2]), 0, Math.PI * 2); ctx.fill();
      if (hashi(k, 6) % 3 === 0) {
        const wave = Math.sin(t / 120 + k) * 0.25;
        const q = P3(proj, get, X(wz + 0.4) - 0.05, 3.1 + wave * 0.2, wz + 0.4 + wave);
        ctx.strokeStyle = C(R.skin); ctx.lineWidth = Math.max(1, 0.08 * p[2]);
        ctx.beginPath(); ctx.moveTo(p[0], p[1] - 0.15 * p[2]); ctx.lineTo(q[0], q[1]); ctx.stroke();
      }
    }
  }
  // Engine front facing the camera.
  if (za <= tr.z0 + 0.01) {
    const z = tr.z0;
    const x = X(z);
    const a = P3(proj, get, x, 0.6, z); const b = P3(proj, get, x + 2.6, 0.6, z);
    const c = P3(proj, get, x + 2.6, 3.85, z); const d = P3(proj, get, x, 3.85, z);
    ctx.fillStyle = C(shade(engine, 0.1));
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(c[0], c[1]); ctx.lineTo(d[0], d[1]); ctx.closePath(); ctx.fill();
    const s = a[2];
    ctx.fillStyle = C(light(R.sky, 0.3), 0.85);
    ctx.fillRect(d[0] + 0.3 * s, d[1] + 0.35 * s, 2.0 * s, 0.7 * s);
    ctx.fillStyle = C(R.yellow);
    ctx.fillRect(a[0], a[1] - 1.3 * s, (b[0] - a[0]), 0.2 * s);
    ctx.fillStyle = C(light(R.yellow, 0.5));
    ctx.beginPath(); ctx.arc((a[0] + b[0]) / 2, d[1] + 0.2 * s, Math.max(1.5, 0.18 * s), 0, Math.PI * 2); ctx.fill();
  }
}

// A rope across the road between two bamboo poles: bunting, garlands, lanterns or mango leaves.
function drawOverhead(ctx, c, proj, get, R, T, t, lite, zN) {
  if (c.z < zN + 2) return;
  const z = c.z;
  const X = EDGE + 0.2;
  const top = 5.2;
  const pole = C(shade(R.woodL, T.night));
  for (const sx of [-1, 1]) {
    const a = P3(proj, get, sx * X, 0, z); const b = P3(proj, get, sx * X, top, z);
    ctx.strokeStyle = pole; ctx.lineWidth = Math.max(1.5, 0.12 * a[2]);
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
  }
  const N = 14;
  const pts = [];
  for (let i = 0; i <= N; i++) { const u = i / N; pts.push(P3(proj, get, -X + u * 2 * X, top - 0.1 - Math.sin(u * Math.PI) * 0.55, z)); }
  ctx.strokeStyle = C(shade(R.grey, 0.3)); ctx.lineWidth = Math.max(1, 0.03 * pts[0][2]);
  ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.stroke();
  const s = pts[0][2];
  const key = T.key;
  for (let i = 1; i < N; i++) {
    const [px, py] = pts[i];
    const sway = lite ? 0 : Math.sin(t / 500 + i) * 0.04 * s;
    if (key === 'diwali' || key === 'evening') {
      if (i % 3 === 0) {
        ctx.fillStyle = C(i % 2 ? R.saffron : R.red);
        ctx.beginPath(); ctx.moveTo(px + sway, py); ctx.lineTo(px + 0.22 * s + sway, py + 0.3 * s); ctx.lineTo(px + sway, py + 0.6 * s); ctx.lineTo(px - 0.22 * s + sway, py + 0.3 * s); ctx.closePath(); ctx.fill();
        ctx.fillStyle = C(light(R.yellow, 0.4)); ctx.beginPath(); ctx.arc(px + sway, py + 0.3 * s, Math.max(1, 0.08 * s), 0, Math.PI * 2); ctx.fill();
      } else { ctx.fillStyle = C(light(R.yellow, 0.4 + ((i + Math.floor(t / 300)) % 2) * 0.3)); ctx.beginPath(); ctx.arc(px, py + 0.04 * s, Math.max(1, 0.06 * s), 0, Math.PI * 2); ctx.fill(); }
    } else if (key === 'pongal') {
      ctx.fillStyle = C(i % 2 ? R.leaf : R.leafL);
      ctx.beginPath(); ctx.ellipse(px + sway, py + 0.22 * s, Math.max(1, 0.07 * s), Math.max(1, 0.22 * s), 0, 0, Math.PI * 2); ctx.fill();
    } else if (key === 'festival' && i % 2 === 0) {
      ctx.fillStyle = C(i % 4 ? R.marigold : R.saffron);
      for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.arc(px + sway * k * 0.5, py + (0.08 + k * 0.13) * s, Math.max(1, 0.07 * s), 0, Math.PI * 2); ctx.fill(); }
    } else {
      ctx.fillStyle = C(T.cols[i % T.cols.length]);
      ctx.beginPath(); ctx.moveTo(px - 0.14 * s, py); ctx.lineTo(px + 0.14 * s, py); ctx.lineTo(px + sway, py + 0.34 * s); ctx.closePath(); ctx.fill();
    }
  }
}

// ---- obstacles (full contrast; the renderer adds outline and contact shadow) -----------------------

function kindPaint(wM, hM, fn) {
  return {
    w: wM, h: hM,
    paint(g, w, h, P, theme) {
      const R = roles(P);
      const T = TH(P, theme);
      metres(g, w, h, wM, hM);
      fn(g, R, P, T);
      reset(g);
      if (T.tint) tintOver(g, w, h, C(T.tint), T.tintA * 0.45);
    },
  };
}

// A wobbly ground ellipse for the puddle (12 points).
function puddleRing(ctx, project, x, hw, d0, d1, wob, seed, colour) {
  ctx.fillStyle = colour; ctx.beginPath();
  const zc = (d0 + d1) / 2; const rz = (d1 - d0) / 2;
  for (let i = 0; i <= 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const k = 1 + ((((hashi(i % 12, seed) % 100) / 100) - 0.5) * wob);
    const p = project(x + Math.cos(a) * hw * k, 0, zc + Math.sin(a) * rz * k);
    if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]);
  }
  ctx.closePath(); ctx.fill();
}

const kinds = {
  // A handcart (thela) heaped with vegetables, handles towards the runner.
  cart: kindPaint(1.5, 1.35, (g, R, P, T) => {
    for (const sx of [-1, 1]) {
      const x = sx * 0.6;
      oval(g, x, 0.36, 0.1, 0.36); fill(g, R.black);
      oval(g, x, 0.36, 0.06, 0.29); fill(g, R.woodL);
      line(g, [x, 0.08, x, 0.64], 0.02, C(R.woodD));
      oval(g, x, 0.36, 0.035, 0.07); fill(g, R.steel);
    }
    rect(g, -0.68, 0.5, 1.36, 0.16, R.wood);
    rect(g, -0.68, 0.64, 1.36, 0.06, R.woodL);
    g.fillStyle = vgrad(g, R.wood, 0.66, 0.5, 0.25); g.fillRect(-0.68, 0.5, 1.36, 0.14);
    const cols = [R.red, R.green, R.yellow, R.saffron, R.violet];
    const heap = [[-0.5, 0.78], [-0.27, 0.8], [-0.04, 0.8], [0.19, 0.8], [0.42, 0.78], [-0.38, 0.95], [-0.14, 0.98], [0.1, 0.98], [0.33, 0.95], [-0.24, 1.12], [0.0, 1.15], [0.22, 1.12], [-0.1, 1.28], [0.12, 1.27]];
    heap.forEach(([x, y], i) => { circ(g, x, y, 0.12); g.fillStyle = vgrad(g, cols[(i * 3) % cols.length], y + 0.12, y - 0.12, 0.25); g.fill(); });
    for (const [x, y] of [[-0.14, 0.98], [0.22, 1.12]]) { oval(g, x + 0.02, y + 0.12, 0.03, 0.05, 0.4); fill(g, R.leaf); }
    line(g, [-0.5, 0.55, -0.62, 0.02], 0.05, C(R.woodD));
    line(g, [0.5, 0.55, 0.62, 0.02], 0.05, C(R.woodD));
    rect(g, -0.7, 0.0, 0.16, 0.05, R.black); rect(g, 0.54, 0.0, 0.16, 0.05, R.black);
  }),
  // A cow sleeping across the lane, legs folded, head down on the road.
  cow: kindPaint(1.95, 1.05, (g, R, P, T) => {
    const hide = zebu(R);
    oval(g, -0.45, 0.1, 0.24, 0.09); fill(g, shade(hide, 0.2));
    oval(g, 0.35, 0.1, 0.24, 0.09); fill(g, shade(hide, 0.2));
    oval(g, -0.08, 0.42, 0.7, 0.36); g.fillStyle = vgrad(g, hide, 0.78, 0.06, 0.2); g.fill();
    oval(g, 0.32, 0.76, 0.16, 0.13); fill(g, light(hide, 0.04));
    oval(g, -0.25, 0.42, 0.2, 0.14, 0.3); fill(g, shade(hide, 0.12));
    g.strokeStyle = C(shade(hide, 0.3)); g.lineWidth = 0.035;
    g.beginPath(); g.moveTo(-0.76, 0.45); g.quadraticCurveTo(-0.95, 0.2, -0.7, 0.08); g.stroke();
    oval(g, -0.68, 0.07, 0.05, 0.05); fill(g, R.black);
    line(g, [0.5, 0.55, 0.72, 0.28], 0.24, C(hide));
    oval(g, 0.8, 0.2, 0.16, 0.12, -0.5); fill(g, light(hide, 0.02));
    oval(g, 0.92, 0.12, 0.07, 0.06); fill(g, shade(hide, 0.4));
    g.strokeStyle = C(R.black); g.lineWidth = 0.02;
    g.beginPath(); g.arc(0.76, 0.25, 0.04, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
    oval(g, 0.66, 0.31, 0.08, 0.035, 0.6); fill(g, shade(hide, 0.15));
    line(g, [0.74, 0.32, 0.7, 0.46], 0.04, C(R.cream)); line(g, [0.84, 0.31, 0.88, 0.45], 0.04, C(R.cream));
    if (T.gala) for (let i = 0; i < 7; i++) { circ(g, 0.52 + i * 0.04, 0.44 - Math.sin((i / 6) * Math.PI) * 0.12, 0.035); fill(g, i % 2 ? R.marigold : R.saffron); }
    circ(g, 0.6, 0.38, 0.04); fill(g, R.gold);
  }),
  // A parked black roadster, side on across the lane, a sack on the carrier.
  // The canvas has room for the whole tyre and its stroke on every side (the wheels used to be
  // clipped at the sides and the bottom); the bike sits 4 cm up so the tyre bottom is whole.
  cycle: kindPaint(1.95, 1.28, (g, R) => {
    g.translate(0, 0.04);
    g.scale(0.9, 0.9); // fits its lane (about 1.6 m), wheels whole
    const r = 0.34; const bx = -0.52; const fx = 0.52;
    for (const cx of [bx, fx]) {
      circ(g, cx, r, r); g.lineWidth = 0.06; g.strokeStyle = C(R.black); g.stroke();
      circ(g, cx, r, r - 0.04); g.lineWidth = 0.015; g.strokeStyle = C(R.silver); g.stroke();
      g.lineWidth = 0.008;
      for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI; g.beginPath(); g.moveTo(cx - Math.cos(a) * (r - 0.04), r - Math.sin(a) * (r - 0.04)); g.lineTo(cx + Math.cos(a) * (r - 0.04), r + Math.sin(a) * (r - 0.04)); g.stroke(); }
      circ(g, cx, r, 0.03); fill(g, R.silver);
    }
    const fc = light(R.black, 0.05);
    line(g, [bx, r, 0, r, -0.12, r + 0.5, bx, r], 0.05, C(fc));
    line(g, [0, r, fx - 0.1, r + 0.52, -0.12, r + 0.5], 0.05, C(fc));
    line(g, [fx, r, fx - 0.12, r + 0.66, fx - 0.26, r + 0.72], 0.045, C(R.silver));
    line(g, [-0.12, r + 0.5, -0.15, r + 0.6], 0.04, C(fc));
    oval(g, -0.18, r + 0.63, 0.13, 0.045); fill(g, shade(R.wood, 0.35));
    line(g, [bx - 0.12, r + 0.47, -0.1, r + 0.47], 0.04, C(R.silver));
    rect(g, bx - 0.25, r + 0.49, 0.44, 0.28, R.straw);
    rect(g, bx - 0.25, r + 0.6, 0.44, 0.04, shade(R.straw, 0.35));
    circ(g, fx - 0.2, r + 0.68, 0.04); fill(g, R.silver);
    line(g, [0, r, 0.06, 0.0], 0.03, C(R.steel));
    circ(g, 0, r, 0.07); fill(g, R.steel);
    g.lineWidth = 0.02; g.strokeStyle = C(R.black); g.beginPath(); g.arc(bx, r, r + 0.04, Math.PI * 0.15, Math.PI * 0.85); g.stroke();
  }),
  // A bound straw bale: low, jump it.
  haybale: kindPaint(1.45, 0.7, (g, R) => {
    g.beginPath(); g.moveTo(-0.7, 0); g.lineTo(0.7, 0); g.lineTo(0.7, 0.5); g.quadraticCurveTo(0.7, 0.62, 0.55, 0.62); g.lineTo(-0.55, 0.62); g.quadraticCurveTo(-0.7, 0.62, -0.7, 0.5); g.closePath();
    g.fillStyle = vgrad(g, R.straw, 0.62, 0, 0.22); g.fill();
    const r = rng(17);
    g.strokeStyle = C(shade(R.straw, 0.3)); g.lineWidth = 0.014;
    for (let i = 0; i < 34; i++) { const x = (r() - 0.5) * 1.3; const y = 0.05 + r() * 0.5; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 0.1, y + 0.03); g.stroke(); }
    for (const x of [-0.35, 0.35]) rect(g, x - 0.03, 0, 0.06, 0.62, shade(R.wood, 0.1));
    g.strokeStyle = C(light(R.straw, 0.2)); g.lineWidth = 0.02;
    for (let i = 0; i < 9; i++) { const x = -0.6 + i * 0.15; g.beginPath(); g.moveTo(x, 0.6); g.lineTo(x + (r() - 0.5) * 0.15, 0.69); g.stroke(); }
  }),
  // Colours worked out once per theme; rings are plain fills (no gradient or closures per frame).
  puddle: {
    decal(ctx, P, project, x, z, depth, lw, f) {
      const R = roles(P);
      const T = TH(P, f && f.theme);
      const t = (f && f.t) || 0;
      const seed = Math.floor(z * 10);
      const pc = memo(T, 'puddle', () => [
        C(shade(R.earth, 0.15 + T.night)), C(shade(R.mud, 0.08 + T.night)),
        C(shade(mix(R.water, R.earth, 0.45), T.night * 0.6)), C(shade(mix(T.sky[1], R.water, 0.4), T.night * 0.5)),
        C(shade(light(T.sky[2], 0.1), T.night * 0.5)), C(R.white, 0.5), C(R.white, 0.45),
      ]);
      puddleRing(ctx, project, x, lw * 0.5, z - 0.2, z + depth + 0.2, 0.16, seed, pc[0]);
      puddleRing(ctx, project, x, lw * 0.45, z - 0.1, z + depth + 0.1, 0.14, seed, pc[1]);
      puddleRing(ctx, project, x, lw * 0.4, z, z + depth, 0.12, seed, pc[2]);
      puddleRing(ctx, project, x, lw * 0.36, z + depth * 0.15, z + depth, 0.12, seed, pc[3]);
      puddleRing(ctx, project, x, lw * 0.26, z + depth * 0.55, z + depth * 0.98, 0.1, seed, pc[4]);
      ctx.fillStyle = pc[5];
      const hp = project(x - lw * 0.12, 0, z + depth * 0.7);
      ctx.beginPath(); ctx.ellipse(hp[0], hp[1], Math.max(1, lw * 0.14 * hp[2]), Math.max(0.6, 0.05 * hp[2]), 0, 0, Math.PI * 2); ctx.fill();
      if (!(f && f.lite)) {
        ctx.strokeStyle = pc[6]; ctx.lineWidth = 1;
        for (let k = 0; k < 2; k++) {
          const p = ((t / 1100) + k * 0.5 + (seed % 7) / 7) % 1;
          const rp = project(x + (k ? 0.18 : -0.15) * lw, 0, z + depth * (k ? 0.35 : 0.55));
          ctx.beginPath(); ctx.ellipse(rp[0], rp[1], Math.max(1, (0.05 + p * 0.22) * rp[2]), Math.max(0.5, (0.02 + p * 0.07) * rp[2]), 0, 0, Math.PI * 2); ctx.stroke();
        }
      }
    },
  },
  // A low rope between two bamboo posts with a red rag: slide under (rope at 0.85-0.95 m).
  rope: kindPaint(1.7, 1.25, (g, R) => {
    for (const x of [-0.78, 0.78]) {
      line(g, [x, 0, x, 1.15], 0.07, C(R.woodL));
      for (let y = 0.25; y < 1.1; y += 0.3) rect(g, x - 0.04, y, 0.08, 0.025, shade(R.woodL, 0.3));
      oval(g, x, 0.02, 0.09, 0.03); fill(g, shade(R.earth, 0.2));
    }
    g.strokeStyle = C(R.straw); g.lineWidth = 0.045; g.lineCap = 'round';
    g.beginPath(); g.moveTo(-0.78, 0.97); g.quadraticCurveTo(0, 0.78, 0.78, 0.97); g.stroke();
    g.strokeStyle = C(shade(R.straw, 0.35)); g.lineWidth = 0.012; g.setLineDash([0.04, 0.04]);
    g.beginPath(); g.moveTo(-0.78, 0.97); g.quadraticCurveTo(0, 0.78, 0.78, 0.97); g.stroke(); g.setLineDash([]);
    poly(g, [[-0.08, 0.875], [0.1, 0.875], [0.13, 0.76], [0.02, 0.8], [-0.1, 0.75]]); fill(g, R.red);
    for (const u of [-0.45, 0.45]) { const y = 0.97 - (1 - (u / 0.78) ** 2) * 0.095; poly(g, [[u - 0.06, y], [u + 0.06, y], [u, y - 0.1]]); fill(g, u < 0 ? R.yellow : R.saffron); }
  }),
  // A clothesline full of washing across the lane: slide under (clothes end at ~0.78 m).
  laundry: kindPaint(1.8, 1.75, (g, R, P, T) => {
    for (const x of [-0.84, 0.84]) { line(g, [x, 0, x, 1.7], 0.06, C(R.woodL)); oval(g, x, 0.02, 0.09, 0.03); fill(g, shade(R.earth, 0.2)); }
    g.strokeStyle = C(R.grey); g.lineWidth = 0.02;
    g.beginPath(); g.moveTo(-0.84, 1.6); g.quadraticCurveTo(0, 1.5, 0.84, 1.6); g.stroke();
    const yAt = (x) => 1.6 - (1 - (x / 0.84) ** 2) * 0.05;
    const peg = (x) => rect(g, x - 0.015, yAt(x) - 0.04, 0.03, 0.08, R.woodD);
    // Shirt.
    { const x0 = -0.78; const x1 = -0.38; const y = yAt(-0.58); const c = R.sky;
      poly(g, [[x0, y], [x1, y], [x1 + 0.08, y - 0.16], [x1 - 0.02, y - 0.2], [x1 - 0.03, 0.8], [x0 + 0.03, 0.8], [x0 + 0.02, y - 0.2], [x0 - 0.08, y - 0.16]]);
      g.fillStyle = vgrad(g, c, y, 0.8); g.fill(); line(g, [-0.58, y, -0.58, 0.8], 0.01, C(shade(c, 0.3))); peg(x0 + 0.04); peg(x1 - 0.04); }
    // Saree folded over the line.
    { const x0 = -0.34; const x1 = 0.12; const y = yAt(-0.1); const c = T.key === 'holi' ? R.white : R.pink;
      rect(g, x0, 0.78, x1 - x0, y - 0.78, c); g.fillStyle = vgrad(g, c, y, 0.78); g.fillRect(x0, 0.78, x1 - x0, y - 0.78);
      rect(g, x0, 0.78, x1 - x0, 0.07, R.gold); rect(g, x0, 0.9, x1 - x0, 0.02, R.gold);
      if (T.key === 'holi') for (let k = 0; k < 5; k++) { circ(g, x0 + 0.06 + (k % 3) * 0.14, 1.0 + k * 0.1, 0.06); fill(g, C(T.cols[k], 0.8)); } peg(x0 + 0.03); peg(x1 - 0.03); }
    // Frock.
    { const y = yAt(0.32); const c = R.yellow;
      poly(g, [[0.22, y], [0.42, y], [0.46, y - 0.25], [0.56, 0.8], [0.08, 0.8], [0.18, y - 0.25]]); g.fillStyle = vgrad(g, c, y, 0.8); g.fill();
      rect(g, 0.1, 0.8, 0.45, 0.04, R.red); peg(0.24); peg(0.4); }
    // Gamchha.
    { const y = yAt(0.68); rect(g, 0.6, 0.82, 0.18, y - 0.82, R.red); for (let k = 0; k < 4; k++) rect(g, 0.6, 0.86 + k * 0.18, 0.18, 0.04, R.white); peg(0.69); }
  }),
};

// ---- sky, far layer, overlay ----------------------------------------------------------------------

function cloud(g, x, y, s, col) {
  g.fillStyle = col;
  for (const [dx, dy, r] of [[0, 0, 1], [0.9, 0.15, 0.8], [-0.9, 0.2, 0.75], [0.4, -0.45, 0.75], [-0.4, -0.35, 0.7]]) { g.beginPath(); g.arc(x + dx * s, y + dy * s, r * s, 0, Math.PI * 2); g.fill(); }
  g.fillRect(x - 1.6 * s, y + 0.2 * s, 3.2 * s, 0.6 * s);
}

function makeSky(P, w, h, theme = 'morning') {
  const c = canvasOf(w, Math.max(1, h));
  if (!c) return null;
  const g = c.getContext('2d');
  const T = TH(P, theme);
  const R = roles(P);
  const gr = g.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, C(T.sky[0])); gr.addColorStop(0.62, C(T.sky[1])); gr.addColorStop(1, C(T.sky[2]));
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  const r = rng(hashi(THEMES.indexOf(T.key) + 1, 3));
  const sun = (x, y, rad, col, glowA) => {
    const gg = g.createRadialGradient(x, y, rad * 0.5, x, y, rad * 4);
    gg.addColorStop(0, C(col, glowA)); gg.addColorStop(1, C(col, 0));
    g.fillStyle = gg; g.fillRect(x - rad * 4, y - rad * 4, rad * 8, rad * 8);
    g.fillStyle = C(col); g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
  };
  const k = T.key;
  if (k === 'diwali') {
    g.fillStyle = C(R.white, 0.8);
    for (let i = 0; i < 60; i++) { g.beginPath(); g.arc(r() * w, r() * h * 0.7, 0.6 + r() * 1.2, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = C(light(R.cream, 0.5)); g.beginPath(); g.arc(w * 0.78, h * 0.25, h * 0.06, 0, Math.PI * 2); g.fill();
    g.fillStyle = C(T.sky[0]); g.beginPath(); g.arc(w * 0.78 + h * 0.025, h * 0.25 - h * 0.012, h * 0.055, 0, Math.PI * 2); g.fill();
  } else if (k === 'evening') {
    sun(w * 0.3, h * 0.86, h * 0.09, light(mix(P.bad, P.brass, 0.4), 0.2), 0.5);
  } else if (k === 'monsoon') {
    for (let i = 0; i < 9; i++) cloud(g, r() * w, h * (0.15 + r() * 0.45), h * (0.08 + r() * 0.06), C(mix(P['ink-3'], P.edge, 0.2 + r() * 0.25), 0.85));
  } else {
    if (k === 'morning') sun(w * 0.74, h * 0.8, h * 0.065, light(mix(R.yellow, R.saffron, 0.25), 0.4), 0.55);
    else sun(w * 0.8, h * 0.22, h * 0.055, light(R.yellow, 0.4), 0.35);
    for (let i = 0; i < 5; i++) cloud(g, r() * w, h * (0.12 + r() * 0.4), h * (0.03 + r() * 0.03), C(R.white, k === 'morning' ? 0.55 : 0.8));
  }
  if (k === 'morning' || k === 'evening') {
    g.strokeStyle = C(shade(P.edge, 0), 0.55); g.lineWidth = 1.2;
    for (let i = 0; i < 7; i++) { const x = w * (0.4 + r() * 0.4); const y = h * (0.3 + r() * 0.3); const s = 3 + r() * 3; g.beginPath(); g.moveTo(x - s, y - s * 0.5); g.quadraticCurveTo(x - s * 0.4, y - s * 0.7, x, y); g.quadraticCurveTo(x + s * 0.4, y - s * 0.7, x + s, y - s * 0.5); g.stroke(); }
  }
  if (k === 'pongal' || k === 'festival') {
    for (let i = 0; i < 9; i++) {
      const x = r() * w; const y = h * (0.15 + r() * 0.5); const s = h * (0.012 + r() * 0.015);
      g.fillStyle = C(T.cols[i % T.cols.length]);
      g.beginPath(); g.moveTo(x, y - s); g.lineTo(x + s * 0.8, y); g.lineTo(x, y + s); g.lineTo(x - s * 0.8, y); g.closePath(); g.fill();
      g.strokeStyle = C(R.white, 0.4); g.lineWidth = 0.8; g.beginPath(); g.moveTo(x, y + s); g.quadraticCurveTo(x + s * 2, y + s * 5, x - s, h); g.stroke();
    }
  }
  return c;
}
const skyTop = (P, theme) => C(TH(P, theme).sky[0]);

function makeFar(P, w, h, theme = 'morning') {
  const c = canvasOf(w, Math.max(1, h));
  if (!c) return null;
  const g = c.getContext('2d');
  const T = TH(P, theme);
  const R = roles(P);
  const hz = T.haze;
  const n = T.night;
  const r = rng(91);
  // Distant blue hills on the skyline, always there (the mountains rise behind them in the hills).
  g.fillStyle = C(shade(light(mix(hz, mix(R.violet, R.blue, 0.5), 0.3), 0.08), n * 0.5));
  g.beginPath(); g.moveTo(0, h);
  for (let x = 0; x <= w; x += w / 40) g.lineTo(x, h * (0.4 - Math.max(0, Math.sin(x / w * 13 + 2)) * 0.07 - Math.sin(x / w * 31) * 0.015));
  g.lineTo(w, h); g.closePath(); g.fill();
  // Distant low hills.
  g.fillStyle = C(shade(mix(hz, R.leafD, 0.25), n * 0.6));
  g.beginPath(); g.moveTo(0, h);
  for (let x = 0; x <= w; x += w / 24) g.lineTo(x, h * (0.5 + Math.sin(x / w * 9 + 1) * 0.06 + Math.sin(x / w * 23) * 0.025));
  g.lineTo(w, h); g.closePath(); g.fill();
  // Tree line: mango domes and coconut palms.
  const tree = C(shade(mix(hz, R.leafD, 0.5), n * 0.7));
  g.fillStyle = tree;
  for (let i = 0; i < 46; i++) {
    const x = r() * w; const s = h * (0.07 + r() * 0.08);
    if (r() < 0.35) {
      g.fillRect(x - 1, h * 0.78 - s * 2.2, 2, s * 2.2);
      for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; g.beginPath(); g.ellipse(x + Math.cos(a) * s * 0.4, h * 0.78 - s * 2.2 + Math.sin(a) * s * 0.18, s * 0.5, s * 0.1, a, 0, Math.PI * 2); g.fill(); }
    } else { g.beginPath(); g.ellipse(x, h * 0.8 - s * 0.6, s * 1.1, s * 0.8, 0, 0, Math.PI * 2); g.fill(); }
  }
  g.fillRect(0, h * 0.78, w, h * 0.22);
  // Village clusters: walls and thatched roofs.
  const wall = C(shade(mix(hz, R.clay, 0.45), n * 0.7));
  const roof = C(shade(mix(hz, R.thatch, 0.5), n * 0.7));
  for (let i = 0; i < 5; i++) {
    const cx = (i + 0.2 + r() * 0.6) * (w / 5);
    for (let j = 0; j < 4; j++) {
      const x = cx + (j - 1.5) * h * 0.13 + r() * h * 0.04; const s = h * (0.06 + r() * 0.03);
      g.fillStyle = wall; g.fillRect(x - s, h * 0.86 - s, s * 2, s);
      g.fillStyle = roof; g.beginPath(); g.moveTo(x - s * 1.25, h * 0.86 - s); g.lineTo(x, h * 0.86 - s * 1.9); g.lineTo(x + s * 1.25, h * 0.86 - s); g.closePath(); g.fill();
      if (T.lamps) { g.fillStyle = C(light(R.yellow, 0.3)); g.fillRect(x - s * 0.2, h * 0.86 - s * 0.6, s * 0.35, s * 0.3); }
      if (!T.lamps && T.key !== 'monsoon' && j === 1) {
        g.fillStyle = C(R.white, 0.25);
        for (let k = 0; k < 4; k++) { g.beginPath(); g.arc(x + k * s * 0.3, h * 0.86 - s * (2.1 + k * 0.5), s * (0.2 + k * 0.08), 0, Math.PI * 2); g.fill(); }
      }
    }
  }
  // Fields at the foot of the layer.
  g.fillStyle = C(shade(mix(T.key === 'monsoon' ? P.ok : mix(P.brass, P.ok, 0.4), hz, 0.35), n));
  g.fillRect(0, h * 0.9, w, h * 0.1);
  g.fillStyle = C(shade(mix(P.brass, hz, 0.3), n));
  for (let i = 0; i < 6; i++) g.fillRect(r() * w, h * 0.92, w * (0.05 + r() * 0.08), h * 0.04);
  return c;
}

// Mountains behind the far layer: they rise as the run enters the hills and sink after.
function drawBack(ctx, P, W, H, hz, f) {
  if (!f || f.lite) return;
  const e = hillsAt(table((f.seed) | 0), f.camZ || 0);
  if (e <= 0.01) return;
  const mw = Math.round(W * 1.4); const mh = Math.round(H * 0.32);
  const img = mountains(P, TH(P, f.theme), mw, mh);
  if (!img) return;
  const x = -((f.camX || 0) * 0.02 * W) / 4 - (mw - W) / 2 + (f.pan || 0) * W * 0.2;
  ctx.drawImage(img, x, hz - H * 0.2 - H * 0.14 * e);
}
const farDrop = (f, H) => (f && f.camZ ? H * 0.09 * hillsAt(table(f.seed | 0), f.camZ) : 0);

// Time of day over a long run (the everyday theme only): morning, noon, golden evening, dusk, and
// back, about 1.4 km each with a 350 m blend. A soft wash over the sky, a faint one on the ground;
// obstacles and coins keep their contrast. Gradients are made once per size.
const DAY_LEN = 1400;
const dayCache = new WeakMap();
function dayGrads(ctx, P, H, hz) {
  let m = dayCache.get(P);
  const key = H + '|' + Math.round(hz / 6);
  if (m && m.key === key) return m;
  const R = roles(P);
  const sky = (top, bot) => { const g = ctx.createLinearGradient(0, 0, 0, hz); g.addColorStop(0, C(top)); g.addColorStop(1, C(bot)); return g; };
  m = {
    key,
    noon: sky(light(P.info, 0.35), light(R.white, 0.2)),
    gold: sky(mix(P.info, P.brass, 0.45), mix(P.brass, P.bad, 0.4)),
    dusk: sky(shade(mix(P.glow, P.info, 0.45), 0.25), mix(P.bad, P.brass, 0.45)),
  };
  dayCache.set(P, m);
  return m;
}
function dayLight(ctx, P, W, H, hz, f) {
  const q = ((f && f.camZ) || 0) / DAY_LEN;
  const k = Math.floor(q) % 6;
  const phase = [0, 1, 2, 3, 2, 1][k];
  const next = [1, 2, 3, 2, 1, 0][k];
  const u = Math.max(0, (q - Math.floor(q) - 0.75) / 0.25);
  const w = (p) => (p === phase ? 1 - u : 0) + (p === next ? u : 0);
  const g = dayGrads(ctx, P, H, hz);
  const a0 = ctx.globalAlpha;
  const paint = (grad, a, ground, ga) => {
    if (a <= 0.01) return;
    ctx.globalAlpha = a; ctx.fillStyle = grad; ctx.fillRect(0, 0, W, hz);
    if (ground) { ctx.globalAlpha = a * ga; ctx.fillStyle = ground; ctx.fillRect(0, hz, W, H - hz); }
  };
  paint(g.noon, w(1) * 0.22, null, 0);
  paint(g.gold, w(2) * 0.4, null, 0);
  paint(g.dusk, w(3) * 0.5, null, 0);
  ctx.globalAlpha = a0;
}

function overlay(ctx, P, W, H, hz, f) {
  if (f && f.lite) return;
  const T = TH(P, f && f.theme);
  const R = roles(P);
  const t = (f && f.t) || 0;
  switch (T.key) {
    case 'morning': fxMist(ctx, W, H, hz, light(mix(P.brass, P.ink, 0.55), 0.25), 0.3); dayLight(ctx, P, W, H, hz, f); break;
    case 'evening': fxGlow(ctx, W, H, hz, mix(P.brass, P.bad, 0.4), 0.16, P.edge, 0.25); break;
    case 'monsoon': fxMist(ctx, W, H, hz, light(P['ink-3'], 0.3), 0.3); fxRain(ctx, W, H, t, light(P.info, 0.55), 1); break;
    case 'diwali': fxGlow(ctx, W, H, hz, P.brass, 0.18, P.edge, 0.35); fxFireworks(ctx, W, hz, t, [R.yellow, R.pink, R.saffron, R.sky]); break;
    case 'holi': fxColourClouds(ctx, W, H, hz, t, [R.pink, R.yellow, R.green, R.violet, R.saffron]); break;
    case 'festival': fxPetals(ctx, W, H, t, [R.marigold, R.saffron, R.red]); break;
    case 'pongal': fxGlow(ctx, W, H, hz, P.brass, 0.08); break;
    default:
  }
}

function ambientFor(theme) {
  switch (theme) {
    case 'evening': return [{ sound: 'cowbell', gap: [7, 15] }, { sound: 'chatter', gap: [10, 20] }, { sound: 'birds', gap: [12, 24] }];
    case 'festival': return [{ sound: 'chatter', gap: [5, 11] }, { sound: 'birds', gap: [10, 20] }, { sound: 'cowbell', gap: [14, 26] }];
    case 'monsoon': return [{ sound: 'rain', gap: [3, 6] }, { sound: 'wind', gap: [9, 18] }];
    case 'diwali': return [{ sound: 'chatter', gap: [6, 12] }, { sound: 'cowbell', gap: [16, 30] }];
    case 'holi': return [{ sound: 'chatter', gap: [4, 9] }, { sound: 'birds', gap: [12, 22] }];
    case 'pongal': return [{ sound: 'cowbell', gap: [6, 12] }, { sound: 'chatter', gap: [8, 16] }, { sound: 'birds', gap: [9, 18] }];
    default: return [{ sound: 'birds', gap: [4, 9] }, { sound: 'cowbell', gap: [9, 18] }, { sound: 'stream', gap: [14, 28] }];
  }
}

const RIDE = { ride: 'cycle', glide: 'kite' };
const RIDE_RAIN = { ...RIDE, rain: true };

export default {
  id: 'galirunner',
  laneW: LW,
  kerb: KERB,
  sideW: SIDE,
  camBack: 4,
  horizon: 0.33,
  far: 70,
  curve: 0.0006,
  bendK: 0.5,
  themes: THEMES,
  makeSky,
  skyTop,
  makeFar,
  drawBack,
  farDrop,
  rideTricks: true,
  groundFill: (P, theme) => C(TH(P, theme).grass),
  roadA: (P, theme) => C(TH(P, theme).road),
  roadB: (P, theme) => C(shade(TH(P, theme).road, 0.06)),
  edgeA: (P, theme) => C(TH(P, theme).brick),
  edgeB: (P, theme) => C(shade(TH(P, theme).brick, 0.22)),
  laneMark: (P, theme) => C(TH(P, theme).rut, 0.4),
  sideFill: (P, theme) => C(TH(P, theme).verge),
  kinds,
  items: itemsFrom({ bonus: 'marigold', ...RIDE }),
  runnerSize: (pose) => figureSize(pose, RIDE),
  paintRunner: (g, w, h, P, pose, frame, tint, look, theme) => paintCharacter(g, w, h, P, pose, frame, tint, look, theme === 'monsoon' ? RIDE_RAIN : RIDE),
  scenery,
  drawScenery,
  overlay,
  ambientFor,
  trainAt,
};
