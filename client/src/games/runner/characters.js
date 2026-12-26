// Playable characters for the runner games, painted from behind (the camera follows the runner).
// One skeleton (hips, knees, feet, shoulders, elbows, hands, head) per pose and frame, dressed by a
// character + outfit spec: hair, headwear, top, bottom and a prop that reads from behind (school
// bag, plaits, walking stick, milk cans, kite and spool, a porter's basket). Every colour is a
// token mix (palette.js / paint.js roles). Painters run once per sprite (renderer cache).
import { mix, light, shade, css } from './palette.js';
import { line, circ as disc, oval as ell, oval, poly, lerp, lerp2, vgrad, metres, roles, withOutline, tintOver } from './paint.js';

export const CHARACTERS = [
  { id: 'runner', name: { en: 'Munna', hi: 'मुन्ना' }, desc: { en: 'School kid with a bag', hi: 'बस्ते वाला स्कूली बच्चा' }, games: ['galirunner', 'pahadidash'] },
  { id: 'schoolgirl', name: { en: 'Pinki', hi: 'पिंकी' }, desc: { en: 'Two plaits and ribbons', hi: 'दो चोटियाँ, लाल रिबन' }, games: ['galirunner', 'pahadidash'] },
  { id: 'farmerboy', name: { en: 'Ramu', hi: 'रामू' }, desc: { en: 'Farm boy with a gamchha', hi: 'गमछे वाला खेतिहर लड़का' }, games: ['galirunner', 'pahadidash'] },
  { id: 'dadi', name: { en: 'Dadi', hi: 'दादी' }, desc: { en: 'Grandma with her stick', hi: 'लाठी वाली दादी' }, games: ['galirunner', 'pahadidash'] },
  { id: 'milkman', name: { en: 'Doodhwala', hi: 'दूधवाला' }, desc: { en: 'Milkman with two cans', hi: 'दो डिब्बों वाला दूधवाला' }, games: ['galirunner', 'pahadidash'] },
  { id: 'kitekid', name: { en: 'Patangbaaz', hi: 'पतंगबाज़' }, desc: { en: 'Kite on the back, spool in hand', hi: 'पीठ पर पतंग, हाथ में चरखी' }, games: ['galirunner', 'pahadidash'] },
  { id: 'porter', name: { en: 'Pahadi Bhaiya', hi: 'पहाड़ी भैया' }, desc: { en: 'Mountain porter with a basket', hi: 'टोकरी वाला पहाड़ी कुली' }, games: ['pahadidash'] },
];

export const OUTFITS = [
  { id: 'everyday', name: { en: 'Everyday', hi: 'रोज़ के कपड़े' } },
  { id: 'kurta', name: { en: 'Kurta', hi: 'कुर्ता' } },
  { id: 'turban', name: { en: 'Safa', hi: 'साफ़ा' } },
  { id: 'uniform', name: { en: 'Uniform', hi: 'वर्दी' } },
  { id: 'festive', name: { en: 'Festive', hi: 'त्योहारी' } },
];

export const DEFAULT_LOOK = { char: 'runner', outfit: 'everyday' };

// Sprite size in metres for a pose (0 run, 1 jump, 2 slide, 3 ride, 4 glide, 5 slip, 6 ride with
// one leg out for a hard lean; the renderer tilts it).
export function figureSize(pose, opts = {}) {
  if (pose === 2) return { w: 1.0, h: 0.8 };
  if (pose === 6) return { w: 1.4, h: 1.75 };
  if (pose === 3) return opts.ride === 'pony' ? { w: 1.1, h: 1.9 } : { w: 0.95, h: 1.75 };
  if (pose === 4) return opts.glide === 'wing' ? { w: 2.0, h: 2.7 } : { w: 1.7, h: 2.75 };
  if (pose === 5) return { w: 1.1, h: 1.3 };
  if (pose === 1) return { w: 0.9, h: 1.3 };
  return { w: 0.8, h: 1.3 };
}

const DIMS = {
  kid: { hipY: 0.54, shY: 0.84, headY: 0.985, hr: 0.112, shW: 0.15, hipW: 0.105, legX: 0.058, legW: 0.082, armW: 0.062 },
  adult: { hipY: 0.6, shY: 0.95, headY: 1.085, hr: 0.098, shW: 0.17, hipW: 0.12, legX: 0.065, legW: 0.088, armW: 0.068 },
  old: { hipY: 0.56, shY: 0.86, headY: 0.965, hr: 0.096, shW: 0.155, hipW: 0.125, legX: 0.065, legW: 0.08, armW: 0.062, stoop: true },
};

// Character defaults (everyday clothes).
const BASE = {
  runner: (R) => ({ build: 'kid', hair: 'short', hairC: R.hair, top: mix(R.red, R.yellow, 0.2), topStyle: 'shirt', sleeves: 'short', bottom: R.navy, bottomStyle: 'shorts', prop: 'bag', propC: shade(R.green, 0.25), boy: true }),
  schoolgirl: (R) => ({ build: 'kid', hair: 'plaits', hairC: R.hair, ribbon: R.red, top: R.pink, topStyle: 'shirt', sleeves: 'short', bottom: R.pink, bottomStyle: 'skirt', prop: 'bag', propC: R.blue }),
  farmerboy: (R) => ({ build: 'kid', hair: 'short', hairC: R.hair, head: 'wrap', headC: R.red, top: R.white, topStyle: 'vest', sleeves: 'none', bottom: R.cream, bottomStyle: 'dhoti', prop: 'gamcha', propC: R.red, boy: true }),
  dadi: (R) => ({ build: 'old', hair: 'bun', hairC: R.grey, top: R.cream, topStyle: 'saree', sleeves: 'short', bottom: R.cream, bottomStyle: 'saree', border: R.red, prop: 'stick', propC: R.wood }),
  milkman: (R) => ({ build: 'adult', hair: 'short', hairC: R.hair, head: 'wrap', headC: R.white, top: R.khaki, topStyle: 'shirt', sleeves: 'short', bottom: R.white, bottomStyle: 'dhoti', prop: 'can', propC: R.silver, boy: true }),
  kitekid: (R) => ({ build: 'kid', hair: 'short', hairC: R.hair, head: 'cap', headC: R.blue, top: R.yellow, topStyle: 'shirt', sleeves: 'short', bottom: R.green, bottomStyle: 'shorts', prop: 'kite', propC: R.pink, boy: true }),
  porter: (R) => ({ build: 'adult', hair: 'short', hairC: R.hair, head: 'topi', headC: R.cream, top: R.maroon, topStyle: 'shirt', sleeves: 'long', bottom: shade(R.navy, 0.2), bottomStyle: 'pants', prop: 'basket', propC: R.straw, boy: true }),
};

function spec(P, look) {
  const R = roles(P);
  const id = look && BASE[look.char] ? look.char : 'runner';
  const outfit = (look && look.outfit) || 'everyday';
  const F = { skin: R.skin, foot: R.woodL, ...BASE[id](R), id };
  const kid = F.build === 'kid';
  if (outfit === 'kurta') {
    F.topStyle = 'kurta'; F.sleeves = 'long';
    F.top = F.boy ? R.saffron : id === 'dadi' ? R.teal : R.teal;
    F.bottom = R.white; F.bottomStyle = F.boy ? 'pants' : 'salwar';
    F.border = light(F.top, 0.35);
  } else if (outfit === 'turban') {
    F.head = 'turban'; F.headC = id === 'schoolgirl' || id === 'dadi' ? R.pink : R.saffron;
  } else if (outfit === 'uniform') {
    if (kid) {
      F.top = R.white; F.topStyle = 'shirt'; F.sleeves = 'short';
      F.bottom = R.navy; F.bottomStyle = F.boy ? 'shorts' : 'skirt';
    } else if (id === 'dadi') {
      F.top = R.white; F.bottom = R.white; F.border = R.blue;
    } else {
      F.top = R.khaki; F.topStyle = 'shirt'; F.bottom = shade(R.khaki, 0.15); F.bottomStyle = 'pants';
    }
  } else if (outfit === 'festive') {
    F.garland = true;
    if (id === 'dadi') { F.top = R.maroon; F.bottom = R.maroon; F.border = R.gold; }
    else if (!F.boy) { F.top = R.maroon; F.topStyle = 'shirt'; F.bottom = R.pink; F.bottomStyle = 'lehenga'; F.border = R.gold; }
    else { F.top = R.plum; F.topStyle = 'kurta'; F.sleeves = 'long'; F.bottom = R.cream; F.bottomStyle = 'pants'; F.border = R.gold; }
  }
  return { F, R, D: DIMS[F.build] };
}

// ---- skeleton ----------------------------------------------------------------------------------

// Builds the joints upright, then tilts them about a pivot.
function build(D, o) {
  const hipY = o.hipY;
  const shY = hipY + (D.shY - D.hipY) * (o.torsoK || 1);
  const headY = shY + (D.headY - D.shY) * (o.neckK || 1);
  const J = {
    hip: [0, hipY], sh: [0, shY], head: [o.headX || 0, headY], hr: D.hr,
    torso: { tl: [-D.shW, shY], tr: [D.shW, shY], bl: [-D.hipW, hipY], br: [D.hipW, hipY] },
    waist: { l: [-D.hipW - 0.005, hipY + 0.04], r: [D.hipW + 0.005, hipY + 0.04] },
    kurta: { l: [-D.hipW - 0.035, hipY - 0.24], r: [D.hipW + 0.035, hipY - 0.24] },
    skirt: { l: [-D.hipW - 0.075, hipY - 0.27], r: [D.hipW + 0.075, hipY - 0.27] },
    saree: { l: [-D.hipW - 0.05, Math.max(0.03, hipY - D.hipY + 0.04)], r: [D.hipW + 0.05, Math.max(0.03, hipY - D.hipY + 0.04)] },
    legs: o.legs.map((L, i) => ({ h: [(i ? 1 : -1) * D.legX, hipY], k: L.k, f: L.f, sole: !!L.sole })),
    arms: o.arms.map((A, i) => ({ s: [(i ? 1 : -1) * (D.shW - 0.015), shY - 0.02], e: A.e, h: A.h })),
  };
  const a = o.tilt || 0;
  if (a) {
    const [px, py] = o.pivot || [0, hipY];
    const ca = Math.cos(a); const sa = Math.sin(a);
    const R = (p) => { const x = p[0] - px; const y = p[1] - py; p[0] = px + x * ca - y * sa; p[1] = py + x * sa + y * ca; };
    R(J.hip); R(J.sh); R(J.head);
    for (const k of ['tl', 'tr', 'bl', 'br']) R(J.torso[k]);
    for (const grp of [J.waist, J.kurta, J.skirt, J.saree]) { R(grp.l); R(grp.r); }
    for (const L of J.legs) { R(L.h); R(L.k); R(L.f); }
    for (const A of J.arms) { R(A.s); R(A.e); R(A.h); }
  }
  J.tilt = a;
  return J;
}

const sg = (i) => (i ? 1 : -1);

function runJ(D, F, fr) {
  const f = fr & 3;
  const liftL = [0.95, 0.35, 0, 0][f];
  const liftR = [0, 0, 0.95, 0.35][f];
  const swing = [1, 0.35, -1, -0.35][f];
  const bob = [0.03, 0.005, 0.03, 0.005][f];
  const hipY = D.hipY + bob;
  const shY = D.shY + bob;
  const s = D.hipY / 0.54;
  const legs = [liftL, liftR].map((t, i) => {
    const fy = t * 0.24 * s;
    const fx = sg(i) * (D.legX - 0.004 - t * 0.016);
    return { k: [sg(i) * (D.legX + 0.012 + t * 0.03), lerp(hipY, fy, 0.5) + t * 0.03], f: [fx, fy], sole: t > 0.4 };
  });
  const arms = [0, 1].map((i) => {
    const a = i ? -swing : swing;
    const u = (a + 1) / 2;
    if (F.prop === 'can') return { e: [sg(i) * (D.shW + 0.045), shY - 0.17], h: [sg(i) * (D.shW + 0.065), shY - 0.33 + a * 0.015] };
    if (F.prop === 'stick' && i === 1) return { e: [D.shW + 0.05, shY - 0.15], h: [D.shW + 0.08, shY - 0.29] };
    const eB = [sg(i) * (D.shW + 0.06), shY - 0.13]; const hB = [sg(i) * (D.shW + 0.075), shY - 0.3];
    const eF = [sg(i) * (D.shW + 0.025), shY - 0.15]; const hF = [sg(i) * (D.shW - 0.05), shY - 0.2];
    return { e: lerp2(eB, eF, u), h: lerp2(hB, hF, u) };
  });
  return build(D, { hipY, legs, arms, tilt: [0.03, 0.01, -0.03, -0.01][f], pivot: [0, 0] });
}

function jumpJ(D, F) {
  const hipY = D.hipY + 0.05;
  const shY = D.shY + 0.05;
  const legs = [0, 1].map((i) => ({ k: [sg(i) * 0.11, hipY - 0.1 + i * 0.02], f: [sg(i) * 0.07, hipY - 0.24 + i * 0.03], sole: true }));
  const arms = [0, 1].map((i) => (F.prop === 'can'
    ? { e: [sg(i) * (D.shW + 0.1), shY - 0.08], h: [sg(i) * (D.shW + 0.15), shY - 0.2] }
    : { e: [sg(i) * (D.shW + 0.09), shY + 0.06], h: [sg(i) * (D.shW + 0.12), shY + 0.2] }));
  return build(D, { hipY, legs, arms });
}

function slideJ(D) {
  const hipY = 0.15;
  const torsoK = 0.8;
  const shY = hipY + (D.shY - D.hipY) * torsoK;
  const legs = [0, 1].map((i) => ({ k: [sg(i) * 0.14, 0.21], f: [sg(i) * 0.19, 0.29], sole: true }));
  const arms = [
    { e: [-D.shW - 0.11, shY - 0.12], h: [-D.shW - 0.22, 0.05] },
    { e: [D.shW + 0.11, shY + 0.03], h: [D.shW + 0.22, shY + 0.13] },
  ];
  return build(D, { hipY, legs, arms, torsoK, neckK: 0.9 });
}

// Slip on a puddle: 0 foot skids out, 1 both feet fly up, 2 flat on the back with arms flailing,
// 3 sitting up, dazed.
function slipJ(D, fr) {
  const f = fr & 3;
  if (f === 0) {
    const hipY = D.hipY - 0.04; const shY = hipY + D.shY - D.hipY;
    return build(D, {
      hipY, tilt: -0.2, pivot: [0, hipY],
      legs: [{ k: [-0.08, hipY * 0.5], f: [-0.07, 0] }, { k: [0.2, hipY * 0.62], f: [0.36, hipY * 0.42], sole: true }],
      arms: [{ e: [-D.shW - 0.1, shY + 0.02], h: [-D.shW - 0.16, shY + 0.17] }, { e: [D.shW + 0.11, shY - 0.04], h: [D.shW + 0.22, shY + 0.04] }],
    });
  }
  if (f === 1) {
    const hipY = D.hipY - 0.1; const shY = hipY + (D.shY - D.hipY) * 0.9;
    return build(D, {
      hipY, torsoK: 0.9, tilt: 0.14, pivot: [0, hipY],
      legs: [{ k: [-0.14, hipY + 0.02], f: [-0.2, hipY + 0.13], sole: true }, { k: [0.15, hipY + 0.06], f: [0.22, hipY + 0.22], sole: true }],
      arms: [{ e: [-D.shW - 0.12, shY + 0.08], h: [-D.shW - 0.18, shY + 0.25] }, { e: [D.shW + 0.08, shY + 0.12], h: [D.shW + 0.06, shY + 0.29] }],
    });
  }
  if (f === 2) {
    const hipY = 0.24; const torsoK = 0.72; const shY = hipY + (D.shY - D.hipY) * torsoK;
    return build(D, {
      hipY, torsoK, neckK: 0.85, tilt: -0.08, pivot: [0, hipY],
      legs: [{ k: [-0.2, hipY + 0.15], f: [-0.3, shY + 0.06], sole: true }, { k: [0.19, hipY + 0.17], f: [0.29, shY + 0.1], sole: true }],
      arms: [{ e: [-D.shW - 0.15, shY - 0.02], h: [-D.shW - 0.28, shY + 0.1] }, { e: [D.shW + 0.15, shY + 0.02], h: [D.shW + 0.27, shY - 0.08] }],
    });
  }
  const hipY = 0.13; const torsoK = 0.85; const shY = hipY + (D.shY - D.hipY) * torsoK;
  const headY = shY + (D.headY - D.shY) * 0.95;
  return build(D, {
    hipY, torsoK, neckK: 0.95, tilt: 0.06, pivot: [0, hipY], headX: 0.01,
    legs: [{ k: [-0.15, 0.19], f: [-0.22, 0.24], sole: true }, { k: [0.15, 0.2], f: [0.21, 0.26], sole: true }],
    arms: [{ e: [-D.shW - 0.1, shY - 0.15], h: [-D.shW - 0.16, 0.04] }, { e: [D.shW + 0.08, shY + 0.02], h: [0.07, headY + D.hr * 0.6] }],
  });
}

// Seated on a saddle with feet on pedals (cycle) or in stirrups (pony).
function seatJ(D, seatY, fr, mode) {
  const lean = mode === 'cycle' ? 0.9 : 0.95;
  const hipY = seatY;
  const shY = hipY + (D.shY - D.hipY) * lean;
  let legs;
  let arms;
  if (mode === 'cycle') {
    const th = ((fr & 3) / 4) * Math.PI * 2;
    const yl = 0.32 + 0.15 * Math.cos(th);
    const yr = 0.32 - 0.15 * Math.cos(th);
    legs = [{ k: [-0.16, lerp(hipY, yl, 0.45) + 0.04], f: [-0.14, yl] }, { k: [0.16, lerp(hipY, yr, 0.45) + 0.04], f: [0.14, yr] }];
    arms = [0, 1].map((i) => ({ e: [sg(i) * (D.shW + 0.07), shY - 0.08], h: [sg(i) * 0.27, 1.06] }));
  } else {
    legs = [0, 1].map((i) => ({ k: [sg(i) * 0.3, hipY - 0.12], f: [sg(i) * 0.36, hipY - 0.42] }));
    arms = [0, 1].map((i) => ({ e: [sg(i) * (D.shW + 0.06), shY - 0.17], h: [sg(i) * 0.1, shY - 0.27] }));
  }
  return build(D, { hipY, torsoK: lean, legs, arms });
}

// Hanging under a kite or a wing: arms up holding a bar, legs dangling and swinging.
function hangJ(D, fr, barY) {
  const sw = [0.03, 0.01, -0.03, -0.01][fr & 3];
  const shY = barY - 0.3 * (D.shY / 0.84);
  const hipY = shY - (D.shY - D.hipY);
  const legs = [0, 1].map((i) => ({ k: [sg(i) * 0.08 + sw, hipY - 0.24], f: [sg(i) * 0.07 + sw * 2, Math.max(0.02, hipY - 0.46)], sole: i === 0 && (fr & 1) === 0 }));
  const arms = [0, 1].map((i) => ({ e: [sg(i) * (D.shW + 0.05), shY + 0.14], h: [sg(i) * 0.15, barY] }));
  return build(D, { hipY, legs, arms, tilt: sw, pivot: [0, barY] });
}

// ---- dressing ----------------------------------------------------------------------------------

const C = (c, a) => css(c, a);

function fillP(g, pts, fill) { poly(g, pts); g.fillStyle = fill; g.fill(); }

function drawLegs(g, F, R, D, J) {
  const long = F.bottomStyle === 'pants' || F.bottomStyle === 'salwar';
  const legC = long ? F.bottom : F.skin;
  for (const L of J.legs) {
    const wid = D.legW * (F.bottomStyle === 'salwar' ? 1.3 : 1);
    line(g, [L.h[0], L.h[1], L.k[0], L.k[1], L.f[0], L.f[1]], wid, C(legC));
    if (long) line(g, [...lerp2(L.k, L.f, 0.82), L.f[0], L.f[1]], wid * 0.75, C(F.skin));
    if (F.bottomStyle === 'dhoti') {
      const m = lerp2(L.k, L.f, 0.45);
      line(g, [L.h[0], L.h[1], L.k[0], L.k[1], m[0], m[1]], D.legW * 1.75, C(F.bottom));
      line(g, [L.h[0] * 0.6, L.h[1] - 0.02, m[0], m[1] + 0.02], D.legW * 0.18, C(shade(F.bottom, 0.18)));
    }
    if (F.bottomStyle === 'shorts') line(g, [L.h[0], L.h[1], ...lerp2(L.h, L.k, 0.55)], D.legW * 1.45, C(F.bottom));
    if (L.sole) {
      g.fillStyle = C(F.foot); ell(g, L.f[0], L.f[1], D.legW * 0.72, D.legW * 1.1); g.fill();
      g.fillStyle = C(shade(F.foot, 0.35)); ell(g, L.f[0], L.f[1] - D.legW * 0.1, D.legW * 0.42, D.legW * 0.6); g.fill();
      line(g, [L.f[0] - D.legW * 0.5, L.f[1] + D.legW * 0.55, L.f[0] + D.legW * 0.5, L.f[1] + D.legW * 0.55], D.legW * 0.22, C(R.red));
    } else {
      g.fillStyle = C(shade(F.foot, 0.45)); ell(g, L.f[0], L.f[1] + 0.012, D.legW * 0.62, 0.026); g.fill();
    }
  }
  // Waist garments.
  const { l, r } = J.waist;
  if (F.bottomStyle === 'shorts' || F.bottomStyle === 'pants' || F.bottomStyle === 'salwar') {
    const a = lerp2(J.legs[0].h, J.legs[0].k, 0.25); const b = lerp2(J.legs[1].h, J.legs[1].k, 0.25);
    fillP(g, [l, r, [b[0] + D.legW * 0.7, b[1]], [a[0] - D.legW * 0.7, a[1]]], C(F.bottom));
  } else if (F.bottomStyle === 'dhoti') {
    const a = lerp2(J.legs[0].h, J.legs[0].k, 0.4); const b = lerp2(J.legs[1].h, J.legs[1].k, 0.4);
    fillP(g, [l, r, [b[0] + D.legW * 0.85, b[1]], [a[0] - D.legW * 0.85, a[1]]], C(F.bottom));
  } else if (F.bottomStyle === 'skirt' || F.bottomStyle === 'lehenga' || F.bottomStyle === 'saree') {
    const hem = F.bottomStyle === 'skirt' ? J.skirt : J.saree;
    fillP(g, [l, r, hem.r, hem.l], vgrad(g, F.bottom, l[1], hem.l[1], 0.12));
    for (let k = 1; k < 4; k++) line(g, [...lerp2(l, r, k / 4), ...lerp2(hem.l, hem.r, k / 4)], 0.008, C(shade(F.bottom, 0.15)));
    if (F.border) fillP(g, [lerp2(l, hem.l, 0.86), lerp2(r, hem.r, 0.86), hem.r, hem.l], C(F.border));
  }
}

function drawTorso(g, F, R, D, J) {
  if (F.coat) { drawCoat(g, F, R, D, J); return; }
  const { tl, tr, bl, br } = J.torso;
  const top = F.topStyle === 'vest' ? F.top : F.top;
  if (F.topStyle === 'kurta') {
    fillP(g, [bl, br, J.kurta.r, J.kurta.l], vgrad(g, top, bl[1], J.kurta.l[1], 0.1));
    line(g, [...lerp2(bl, br, 0.5), ...lerp2(J.kurta.l, J.kurta.r, 0.5)], 0.008, C(shade(top, 0.25)));
    if (F.border) fillP(g, [lerp2(bl, J.kurta.l, 0.82), lerp2(br, J.kurta.r, 0.82), J.kurta.r, J.kurta.l], C(F.border));
  }
  if (F.topStyle === 'vest') {
    // Bare shoulders and a vest.
    g.fillStyle = C(F.skin); disc(g, tl[0] + 0.02, tl[1] - 0.02, D.armW * 0.75); g.fill(); disc(g, tr[0] - 0.02, tr[1] - 0.02, D.armW * 0.75); g.fill();
    const a = lerp2(tl, tr, 0.22); const b = lerp2(tl, tr, 0.78);
    fillP(g, [a, b, [br[0] + 0.01, br[1]], [bl[0] - 0.01, bl[1]]], vgrad(g, top, tl[1], bl[1], 0.12));
    fillP(g, [lerp2(tl, bl, 0.18), a, lerp2(a, bl, 0.25)], C(top));
    fillP(g, [lerp2(tr, br, 0.18), b, lerp2(b, br, 0.25)], C(top));
    return;
  }
  fillP(g, [tl, tr, br, bl], vgrad(g, top, tl[1], bl[1], 0.14));
  g.fillStyle = C(top); disc(g, tl[0] + 0.015, tl[1] - 0.015, D.armW * 0.85); g.fill(); disc(g, tr[0] - 0.015, tr[1] - 0.015, D.armW * 0.85); g.fill();
  // Shoulder blades crease and collar.
  line(g, [...lerp2(tl, bl, 0.25), ...lerp2(lerp2(tl, tr, 0.5), lerp2(bl, br, 0.5), 0.5)], 0.007, C(shade(top, 0.2)));
  const n0 = lerp2(tl, tr, 0.38); const n1 = lerp2(tl, tr, 0.62);
  fillP(g, [n0, n1, lerp2(n1, lerp2(bl, br, 0.6), 0.1), lerp2(n0, lerp2(bl, br, 0.4), 0.1)], C(shade(top, 0.22)));
  if (D.stoop) { g.fillStyle = C(light(top, 0.08)); ell(g, (tl[0] + tr[0]) / 2, tl[1] - 0.03, D.shW * 0.8, 0.07); g.fill(); }
  if (F.topStyle === 'saree') {
    // The pallu over the left shoulder, hanging down the back.
    const p = [[tl[0] + 0.01, tl[1] + 0.005], [tl[0] + 0.13, tl[1] + 0.005], [br[0] + 0.02, br[1] - 0.1], [br[0] - 0.13, br[1] - 0.16]];
    fillP(g, p, vgrad(g, light(F.bottom, 0.06), tl[1], br[1] - 0.16, 0.1));
    if (F.border) {
      line(g, [p[0][0], p[0][1], p[3][0], p[3][1]], 0.025, C(F.border));
      line(g, [p[1][0], p[1][1], p[2][0], p[2][1]], 0.012, C(F.border));
    }
  }
}

function drawArms(g, F, R, D, J, held) {
  for (let i = 0; i < 2; i++) {
    const A = J.arms[i];
    const sleeve = F.sleeves;
    if (held && held[i]) held[i]();
    if (F.coat) {
      // Raincoat sleeve to the wrist, the outfit's own colour at the cuff, then the hand.
      const cuff = lerp2(A.e, A.h, 0.72);
      line(g, [A.s[0], A.s[1], A.e[0], A.e[1], cuff[0], cuff[1]], D.armW * 1.25, C(F.coat));
      line(g, [A.s[0] - 0.008, A.s[1] - 0.005, ...lerp2(A.s, A.e, 0.7)], D.armW * 0.3, C(light(F.coat, 0.45), 0.8));
      line(g, [...lerp2(A.e, A.h, 0.66), ...lerp2(A.e, A.h, 0.86)], D.armW * 1.05, C(F.top === F.skin ? F.bottom : F.top));
      line(g, [...lerp2(A.e, A.h, 0.86), A.h[0], A.h[1]], D.armW * 0.7, C(F.skin));
      g.fillStyle = C(F.skin); disc(g, A.h[0], A.h[1], D.armW * 0.62); g.fill();
      continue;
    }
    line(g, [A.s[0], A.s[1], A.e[0], A.e[1]], D.armW, C(sleeve === 'none' ? F.skin : sleeve === 'long' ? F.top : F.skin));
    if (sleeve === 'short') line(g, [A.s[0], A.s[1], ...lerp2(A.s, A.e, 0.55)], D.armW * 1.3, C(shade(F.top, 0.06)));
    if (sleeve === 'long') {
      line(g, [A.e[0], A.e[1], ...lerp2(A.e, A.h, 0.8)], D.armW * 0.95, C(shade(F.top, 0.06)));
      line(g, [...lerp2(A.e, A.h, 0.8), A.h[0], A.h[1]], D.armW * 0.7, C(F.skin));
    } else {
      line(g, [A.e[0], A.e[1], A.h[0], A.h[1]], D.armW * 0.88, C(F.skin));
    }
    g.fillStyle = C(F.skin); disc(g, A.h[0], A.h[1], D.armW * 0.62); g.fill();
  }
}

function drawBackProp(g, F, R, D, J, pose) {
  const { tl, tr, bl, br } = J.torso;
  const mid = (u, v) => lerp2(lerp2(tl, tr, u), lerp2(bl, br, u), v);
  if (F.prop === 'bag') {
    const c = F.propC;
    const a = mid(0.2, 0.08); const b = mid(0.8, 0.08); const cc = mid(0.82, 0.78); const d = mid(0.18, 0.78);
    line(g, [tl[0] + 0.03, tl[1], a[0], a[1]], 0.022, C(shade(c, 0.3)));
    line(g, [tr[0] - 0.03, tr[1], b[0], b[1]], 0.022, C(shade(c, 0.3)));
    fillP(g, [a, b, cc, d], vgrad(g, c, a[1], d[1], 0.2));
    fillP(g, [a, b, mid(0.8, 0.3), mid(0.2, 0.3)], C(shade(c, 0.2)));
    fillP(g, [mid(0.3, 0.5), mid(0.7, 0.5), mid(0.7, 0.7), mid(0.3, 0.7)], C(light(c, 0.12)));
    g.fillStyle = C(R.gold); const k = mid(0.5, 0.3); disc(g, k[0], k[1], 0.012); g.fill();
  } else if (F.prop === 'gamcha') {
    const p = [[tl[0] - 0.01, tl[1] + 0.01], [tl[0] + 0.09, tl[1] + 0.012], [tl[0] + 0.11, tl[1] - 0.26], [tl[0] + 0.01, tl[1] - 0.27]];
    fillP(g, p, C(F.propC));
    for (let k = 1; k < 4; k++) line(g, [...lerp2(p[0], p[3], k / 4), ...lerp2(p[1], p[2], k / 4)], 0.008, C(R.white, 0.8));
    line(g, [...lerp2(p[0], p[1], 0.5), ...lerp2(p[3], p[2], 0.5)], 0.008, C(R.white, 0.8));
  } else if (F.prop === 'kite' && pose !== 4) {
    const c = mid(0.5, 0.38);
    const hw = 0.13; const hh = 0.16;
    fillP(g, [[c[0], c[1] + hh], [c[0] + hw, c[1]], [c[0], c[1] - hh]], C(F.propC));
    fillP(g, [[c[0], c[1] + hh], [c[0] - hw, c[1]], [c[0], c[1] - hh]], C(light(F.propC, 0.3)));
    line(g, [c[0], c[1] + hh, c[0], c[1] - hh], 0.01, C(R.woodD));
    line(g, [c[0] - hw, c[1], c[0] + hw, c[1]], 0.01, C(R.woodD));
    line(g, [c[0], c[1] - hh, c[0] - 0.05, c[1] - hh - 0.06, c[0] + 0.02, c[1] - hh - 0.12, c[0] - 0.03, c[1] - hh - 0.18], 0.012, C(R.yellow));
  } else if (F.prop === 'basket') {
    const top = J.sh[1] + 0.13;
    const bot = J.hip[1] + 0.01;
    const cx = J.sh[0];
    // Load of firewood sticking out, then the woven cone and its head strap.
    for (let k = 0; k < 5; k++) line(g, [cx - 0.12 + k * 0.06, top - 0.04, cx - 0.14 + k * 0.07, top + 0.08 + (k % 2) * 0.03], 0.022, C(R.woodL));
    line(g, [cx - 0.17, top - 0.02, J.head[0] - D.hr * 0.95, J.head[1] - D.hr * 0.1, J.head[0] + D.hr * 0.95, J.head[1] - D.hr * 0.1, cx + 0.17, top - 0.02], 0.02, C(shade(R.wood, 0.2)));
    const pts = [[cx - 0.2, top], [cx + 0.2, top], [cx + 0.1, bot], [cx - 0.1, bot]];
    fillP(g, pts, vgrad(g, F.propC, top, bot, 0.15));
    g.save(); poly(g, pts); g.clip();
    for (let k = -4; k <= 4; k++) {
      line(g, [cx + k * 0.07, top + 0.02, cx + k * 0.05 + 0.12, bot - 0.02], 0.007, C(shade(F.propC, 0.3)));
      line(g, [cx + k * 0.07, top + 0.02, cx + k * 0.07 - 0.12, bot - 0.02], 0.007, C(shade(F.propC, 0.3)));
    }
    g.restore();
    fillP(g, [[cx - 0.21, top + 0.02], [cx + 0.21, top + 0.02], [cx + 0.2, top - 0.03], [cx - 0.2, top - 0.03]], C(shade(F.propC, 0.35)));
  }
}

function drawHead(g, F, R, D, J) {
  drawHeadBase(g, F, R, D, J);
  if (F.coat) drawHood(g, F, R, D, J);
}

function drawHeadBase(g, F, R, D, J) {
  const [hx, hy] = J.head;
  const r = J.hr;
  const { tl, tr } = J.torso;
  const nb = lerp2(tl, tr, 0.5);
  line(g, [nb[0], nb[1], hx, hy - r * 0.5], r * 0.85, C(shade(F.skin, 0.08)));
  if (F.garland) {
    for (let k = 0; k <= 8; k++) {
      const u = k / 8;
      const p = lerp2(lerp2(tl, tr, 0.12), lerp2(tl, tr, 0.88), u);
      g.fillStyle = C(k % 2 ? R.marigold : R.yellow);
      disc(g, p[0], p[1] + 0.015 + Math.sin(u * Math.PI) * 0.035, 0.024); g.fill();
    }
  }
  g.fillStyle = C(F.skin);
  disc(g, hx - r * 0.96, hy - r * 0.08, r * 0.27); g.fill();
  disc(g, hx + r * 0.96, hy - r * 0.08, r * 0.27); g.fill();
  if (F.hair === 'plaits') {
    for (const s of [-1, 1]) {
      const a = [hx + s * r * 0.55, hy - r * 0.5];
      const b = [hx + s * r * 0.85, hy - r * 1.6];
      const c2 = [hx + s * r * 0.8, hy - r * 2.5];
      line(g, [a[0], a[1], b[0], b[1], c2[0], c2[1]], r * 0.36, C(F.hairC));
      for (let k = 1; k < 5; k++) { const p = k < 3 ? lerp2(a, b, k / 3) : lerp2(b, c2, (k - 2) / 3); line(g, [p[0] - r * 0.15, p[1] + r * 0.06, p[0] + r * 0.15, p[1] - r * 0.06], r * 0.05, C(light(F.hairC, 0.15))); }
      g.fillStyle = C(F.ribbon || R.red);
      fillP(g, [c2, [c2[0] - r * 0.4, c2[1] + r * 0.22], [c2[0] - r * 0.4, c2[1] - r * 0.22]], C(F.ribbon || R.red));
      fillP(g, [c2, [c2[0] + r * 0.4, c2[1] + r * 0.22], [c2[0] + r * 0.4, c2[1] - r * 0.22]], C(F.ribbon || R.red));
      g.fillStyle = C(shade(F.ribbon || R.red, 0.2)); disc(g, c2[0], c2[1], r * 0.12); g.fill();
    }
  }
  g.fillStyle = vgrad(g, F.hairC, hy + r, hy - r, 0.12);
  disc(g, hx, hy, r); g.fill();
  g.fillStyle = C(light(F.hairC, 0.2)); ell(g, hx - r * 0.35, hy + r * 0.45, r * 0.38, r * 0.16, 0.5); g.fill();
  if (F.hair === 'plaits') line(g, [hx, hy + r * 0.95, hx, hy - r * 0.7], r * 0.06, C(shade(F.hairC, 0.5)));
  if (F.hair === 'bun') {
    g.fillStyle = C(shade(F.hairC, 0.06)); disc(g, hx, hy - r * 0.42, r * 0.48); g.fill();
    line(g, [hx - r * 0.4, hy - r * 0.32, hx + r * 0.4, hy - r * 0.52], r * 0.09, C(R.gold));
    if (F.topStyle === 'saree') line(g, [hx - r * 0.5, hy - r * 0.9, hx + r * 0.5, hy - r * 0.9], r * 0.12, C(F.bottom));
  }
  const hd = F.head;
  if (hd === 'cap') {
    g.fillStyle = vgrad(g, F.headC, hy + r * 1.1, hy, 0.15);
    g.beginPath(); g.arc(hx, hy + r * 0.05, r * 1.05, 0, Math.PI); g.closePath(); g.fill();
    g.fillStyle = C(shade(F.headC, 0.3)); ell(g, hx, hy - r * 0.05, r * 0.7, r * 0.26); g.fill();
    g.fillStyle = C(light(F.headC, 0.3)); disc(g, hx, hy + r * 1.05, r * 0.15); g.fill();
  } else if (hd === 'turban') {
    const c = F.headC;
    line(g, [hx + r * 0.2, hy - r * 0.1, hx + r * 0.45, hy - r * 1.4, hx + r * 0.35, hy - r * 2.3], r * 0.42, C(shade(c, 0.12)));
    g.fillStyle = vgrad(g, c, hy + r * 1.35, hy - r * 0.6, 0.16);
    ell(g, hx, hy + r * 0.32, r * 1.28, r * 0.98); g.fill();
    for (let k = 0; k < 4; k++) {
      g.strokeStyle = C(shade(c, 0.28)); g.lineWidth = r * 0.07;
      g.beginPath(); g.ellipse(hx, hy + r * (0.95 - k * 0.38), r * (0.95 + k * 0.1), r * 0.32, 0, Math.PI * 1.05, Math.PI * 1.95, true); g.stroke();
    }
    g.fillStyle = C(light(c, 0.25)); disc(g, hx + r * 0.1, hy + r * 1.15, r * 0.22); g.fill();
  } else if (hd === 'topi') {
    const c = F.headC;
    fillP(g, [[hx - r * 1.0, hy + r * 0.2], [hx + r * 1.0, hy + r * 0.2], [hx + r * 0.92, hy + r * 1.05], [hx - r * 0.92, hy + r * 1.1]], vgrad(g, c, hy + r * 1.1, hy + r * 0.2, 0.12));
    const band = [R.red, R.green, R.blue, R.gold];
    for (let k = 0; k < 6; k++) {
      g.fillStyle = C(band[k % band.length]);
      g.fillRect(hx - r * 0.95 + k * r * 0.32, hy + r * 0.25, r * 0.26, r * 0.32);
    }
    g.fillStyle = C(light(c, 0.15)); ell(g, hx, hy + r * 1.07, r * 0.93, r * 0.12); g.fill();
  } else if (hd === 'wrap') {
    const c = F.headC;
    g.fillStyle = vgrad(g, c, hy + r * 1.1, hy, 0.14);
    g.beginPath(); g.arc(hx, hy + r * 0.02, r * 1.07, 0, Math.PI); g.closePath(); g.fill();
    for (let k = 0; k < 3; k++) {
      g.strokeStyle = C(shade(c, 0.22)); g.lineWidth = r * 0.07;
      g.beginPath(); g.ellipse(hx, hy + r * (0.25 + k * 0.28), r * (1.0 - k * 0.12), r * 0.22, 0, Math.PI * 1.05, Math.PI * 1.95, true); g.stroke();
    }
    line(g, [hx - r * 1.0, hy + r * 0.08, hx + r * 1.0, hy + r * 0.08], r * 0.1, C(c === R.white ? R.blue : R.white, 0.85));
    g.fillStyle = C(shade(c, 0.15)); disc(g, hx + r * 0.25, hy + r * 0.1, r * 0.24); g.fill();
    line(g, [hx + r * 0.25, hy + r * 0.05, hx + r * 0.5, hy - r * 0.75], r * 0.22, C(shade(c, 0.08)));
    line(g, [hx + r * 0.2, hy + r * 0.05, hx + r * 0.05, hy - r * 0.65], r * 0.2, C(shade(c, 0.2)));
  }
}

// ---- monsoon raincoat ------------------------------------------------------------------------------
// A hooded plastic raincoat over any outfit: to mid-thigh, a sheen down one side, beads of rain and a
// few drips off the hem. The outfit shows at the cuffs and below the hem.
const rainCol = (F, R) => {
  const t = F.top; const y = R.yellow;
  const near = Math.abs(t[0] - y[0]) + Math.abs(t[1] - y[1]) + Math.abs(t[2] - y[2]) < 140;
  return near ? mix(R.blue, R.sky, 0.25) : light(R.yellow, 0.08);
};
function drawCoat(g, F, R, D, J) {
  const { tl, tr, bl, br } = J.torso;
  const c = F.coat;
  const ax = (bl[0] + br[0]) / 2 - (tl[0] + tr[0]) / 2; const ay = (bl[1] + br[1]) / 2 - (tl[1] + tr[1]) / 2;
  const al = Math.hypot(ax, ay) || 1;
  const dx = ax / al; const dy = ay / al;
  const ux0 = tr[0] - tl[0]; const uy0 = tr[1] - tl[1];
  const ul = Math.hypot(ux0, uy0) || 1;
  const ux = ux0 / ul; const uy = uy0 / ul;
  const L = 0.22 * (D.hipY / 0.56);
  const sL = [tl[0] - ux * 0.02, tl[1] - uy * 0.02];
  const sR = [tr[0] + ux * 0.02, tr[1] + uy * 0.02];
  const hL = [bl[0] - ux * 0.05 + dx * L, bl[1] - uy * 0.05 + dy * L];
  const hR = [br[0] + ux * 0.05 + dx * L, br[1] + uy * 0.05 + dy * L];
  // The outfit peeks out under the hem.
  const t0 = lerp2(hL, hR, 0.08); const t1 = lerp2(hL, hR, 0.92);
  fillP(g, [t0, t1, [t1[0] + dx * 0.035, t1[1] + dy * 0.035], [t0[0] + dx * 0.035, t0[1] + dy * 0.035]], C(F.topStyle === 'vest' ? F.bottom : F.top));
  fillP(g, [sL, sR, hR, hL], vgrad(g, c, Math.max(sL[1], sR[1]), Math.min(hL[1], hR[1]), 0.16));
  g.fillStyle = C(c); disc(g, tl[0] + 0.01, tl[1] - 0.01, D.armW * 1.0); g.fill(); disc(g, tr[0] - 0.01, tr[1] - 0.01, D.armW * 1.0); g.fill();
  // Seam, sheen, hem.
  line(g, [...lerp2(sL, sR, 0.5), ...lerp2(hL, hR, 0.5)], 0.008, C(shade(c, 0.22)));
  fillP(g, [lerp2(sL, sR, 0.14), lerp2(sL, sR, 0.26), lerp2(hL, hR, 0.2), lerp2(hL, hR, 0.1)], C(light(c, 0.55), 0.55));
  line(g, [hL[0], hL[1], hR[0], hR[1]], 0.018, C(shade(c, 0.25)));
  // Rain beads and drips.
  g.fillStyle = C(light(R.sky, 0.6), 0.85);
  const beads = [[0.3, 0.2], [0.7, 0.35], [0.45, 0.6], [0.82, 0.75], [0.2, 0.8], [0.6, 0.15]];
  for (const [u, v] of beads) { const p = lerp2(lerp2(sL, sR, u), lerp2(hL, hR, u), v); ell(g, p[0], p[1], 0.011, 0.016); g.fill(); }
  for (const u of [0.25, 0.7]) { const p = lerp2(hL, hR, u); ell(g, p[0], p[1] - 0.03 - u * 0.04, 0.009, 0.015); g.fill(); }
}
function drawHood(g, F, R, D, J) {
  const [hx, hy] = J.head;
  const r = J.hr;
  const c = F.coat;
  g.fillStyle = vgrad(g, c, hy + r * 1.25, hy - r * 1.0, 0.18);
  g.beginPath(); g.ellipse(hx, hy + r * 0.12, r * 1.18, r * 1.16, 0, 0, Math.PI * 2); g.fill();
  fillP(g, [[hx - r * 1.1, hy - r * 0.1], [hx + r * 1.1, hy - r * 0.1], [hx + r * 0.85, hy - r * 1.15], [hx - r * 0.85, hy - r * 1.15]], C(c));
  line(g, [hx, hy + r * 1.25, hx, hy - r * 0.9], r * 0.06, C(shade(c, 0.2)));
  g.fillStyle = C(light(c, 0.55), 0.6); ell(g, hx - r * 0.45, hy + r * 0.55, r * 0.22, r * 0.45, 0.4); g.fill();
  g.fillStyle = C(light(R.sky, 0.6), 0.85); ell(g, hx + r * 0.4, hy + r * 0.2, r * 0.1, r * 0.14); g.fill();
}

function heldProps(g, F, R, D, J, pose) {
  const held = [null, null];
  if (F.prop === 'can' && pose !== 3) {
    for (let i = 0; i < 2; i++) {
      held[i] = () => {
        const h = J.arms[i].h;
        canAt(g, R, h[0], h[1] - 0.02, 0.07, 0.24);
      };
    }
  }
  if (F.prop === 'stick' && pose !== 3 && pose !== 4) {
    held[1] = () => {
      const h = J.arms[1].h;
      line(g, [h[0], h[1] + 0.06, h[0] + 0.05, Math.max(0, h[1] - 0.6)], 0.024, C(R.wood));
      g.strokeStyle = C(R.wood); g.lineWidth = 0.024;
      g.beginPath(); g.arc(h[0] - 0.035, h[1] + 0.06, 0.035, 0, Math.PI); g.stroke();
    };
  }
  if (F.prop === 'kite' && pose !== 4 && pose !== 3) {
    held[0] = () => {
      const h = J.arms[0].h;
      g.fillStyle = C(R.woodL); g.fillRect(h[0] - 0.05, h[1] - 0.04, 0.1, 0.08);
      g.fillStyle = C(R.pink); g.fillRect(h[0] - 0.035, h[1] - 0.03, 0.07, 0.06);
      line(g, [h[0] - 0.06, h[1] - 0.045, h[0] + 0.06, h[1] - 0.045], 0.015, C(R.woodD));
      line(g, [h[0] - 0.06, h[1] + 0.045, h[0] + 0.06, h[1] + 0.045], 0.015, C(R.woodD));
    };
  }
  return held;
}

function canAt(g, R, x, yTop, r, hgt) {
  const c = R.silver;
  g.fillStyle = vgrad(g, c, yTop, yTop - hgt, 0.2);
  g.beginPath(); g.moveTo(x - r * 0.45, yTop); g.lineTo(x + r * 0.45, yTop); g.lineTo(x + r, yTop - hgt * 0.25);
  g.lineTo(x + r, yTop - hgt); g.lineTo(x - r, yTop - hgt); g.lineTo(x - r, yTop - hgt * 0.25); g.closePath(); g.fill();
  g.fillStyle = C(shade(c, 0.25)); g.fillRect(x - r, yTop - hgt * 0.55, r * 2, hgt * 0.06);
  g.fillStyle = C(light(c, 0.3)); g.fillRect(x - r * 0.6, yTop - hgt * 0.95, r * 0.3, hgt * 0.65);
  g.fillStyle = C(shade(c, 0.15)); ell(g, x, yTop + 0.005, r * 0.55, r * 0.2); g.fill();
}

function splash(g, R, x, y, size, fr) {
  const c = light(R.water, 0.35);
  g.fillStyle = C(c, 0.9);
  const n = 7;
  for (let k = 0; k < n; k++) {
    const a = Math.PI * (0.1 + 0.8 * (k / (n - 1)));
    const d = size * (0.7 + ((k * 37 + fr * 11) % 10) / 25);
    disc(g, x + Math.cos(a) * d, y + Math.sin(a) * d * 0.8, size * (0.09 - (k % 3) * 0.015)); g.fill();
  }
  g.fillStyle = C(R.water, 0.7); ell(g, x, y, size * 0.9, size * 0.18); g.fill();
}

function dressAll(g, F, R, D, J, pose) {
  drawLegs(g, F, R, D, J);
  drawTorso(g, F, R, D, J);
  drawArms(g, F, R, D, J, heldProps(g, F, R, D, J, pose));
  if (F.prop !== 'basket') drawBackProp(g, F, R, D, J, pose);
  drawHead(g, F, R, D, J);
  if (F.prop === 'basket') drawBackProp(g, F, R, D, J, pose);
}

// ---- vehicles ----------------------------------------------------------------------------------

function cycleBack(g, R, fr) {
  const frame = R.black;
  // Handlebar with grips and a bell (in front of the rider, drawn first).
  line(g, [-0.3, 1.08, -0.18, 1.04, 0.18, 1.04, 0.3, 1.08], 0.028, C(R.silver));
  line(g, [0, 1.04, 0, 0.92], 0.03, C(frame));
  g.fillStyle = C(R.black); disc(g, -0.29, 1.075, 0.025); g.fill(); disc(g, 0.29, 1.075, 0.025); g.fill();
  g.fillStyle = vgrad(g, R.silver, 1.13, 1.06, 0.3);
  g.beginPath(); g.arc(0.19, 1.07, 0.045, 0, Math.PI); g.closePath(); g.fill();
  g.fillStyle = C(R.gold); disc(g, 0.19, 1.12, 0.012); g.fill();
}

function cycleFront(g, R, fr) {
  const th = ((fr & 3) / 4) * Math.PI * 2;
  // Cranks and pedals.
  for (const s of [-1, 1]) {
    const py = 0.32 + s * -0.15 * Math.cos(th);
    line(g, [s * 0.05, 0.32, s * 0.12, py], 0.022, C(R.silver));
    g.fillStyle = C(R.black); g.fillRect(s * 0.14 - 0.05, py - 0.015, 0.1, 0.03);
  }
  // Rear wheel, mudguard, carrier with a cloth bundle, reflector.
  const cy = 0.34;
  g.strokeStyle = C(R.black); g.lineWidth = 0.05;
  g.beginPath(); g.ellipse(0, cy, 0.075, 0.32, 0, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = C(R.silver); g.lineWidth = 0.006;
  for (let k = 0; k < 6; k++) {
    const a = th / 2 + (k / 6) * Math.PI;
    g.beginPath(); g.moveTo(Math.cos(a) * 0.06, cy + Math.sin(a) * 0.3); g.lineTo(-Math.cos(a) * 0.06, cy - Math.sin(a) * 0.3); g.stroke();
  }
  g.fillStyle = C(R.silver); disc(g, 0, cy, 0.025); g.fill();
  g.strokeStyle = C(shade(R.black, 0)); g.lineWidth = 0.035;
  g.beginPath(); g.ellipse(0, cy, 0.1, 0.37, 0, 0.15, Math.PI - 0.15); g.stroke();
  line(g, [-0.1, 0.8, -0.04, cy], 0.016, C(R.silver));
  line(g, [0.1, 0.8, 0.04, cy], 0.016, C(R.silver));
  g.fillStyle = C(R.silver); g.fillRect(-0.13, 0.79, 0.26, 0.035);
  g.fillStyle = C(R.red); ell(g, 0, 0.6, 0.035, 0.05); g.fill();
  g.fillStyle = C(light(R.red, 0.4)); disc(g, -0.008, 0.615, 0.01); g.fill();
}

function ponyBack(g, R, fr) {
  const c = shade(R.wood, -0.0);
  const mane = R.woodD;
  // Ears and the top of the mane in front of the rider.
  for (const s of [-1, 1]) fillP(g, [[s * 0.12, 1.36], [s * 0.17, 1.52], [s * 0.2, 1.36]], C(light(c, 0.1)));
  g.fillStyle = C(mane); ell(g, 0, 1.3, 0.17, 0.08); g.fill();
}

function ponyFront(g, R, fr) {
  const c = light(R.wood, 0.12);
  const f = fr & 3;
  const bob = [0.025, 0, 0.025, 0][f];
  // Saddle blanket hanging down both flanks.
  fillP(g, [[-0.36, 1.2 + bob], [0.36, 1.2 + bob], [0.35, 0.86 + bob], [-0.35, 0.86 + bob]], C(R.red));
  fillP(g, [[-0.35, 0.92 + bob], [0.35, 0.92 + bob], [0.35, 0.86 + bob], [-0.35, 0.86 + bob]], C(R.gold));
  for (let k = 0; k < 11; k++) line(g, [-0.33 + k * 0.066, 0.86 + bob, -0.33 + k * 0.066, 0.82 + bob], 0.014, C(R.gold));
  // Hind legs, trotting (thick, short).
  for (const s of [-1, 1]) {
    const lift = (s < 0 ? [1, 0.3, 0, 0] : [0, 0, 1, 0.3])[f];
    const hy = lift * 0.13;
    line(g, [s * 0.15, 0.75 + bob, s * (0.16 + lift * 0.02), 0.42 + lift * 0.07, s * 0.13, hy + 0.06], 0.12, C(shade(c, 0.08)));
    g.fillStyle = C(light(R.cream, 0.1)); oval(g, s * 0.13, hy + 0.08, 0.06, 0.035); g.fill();
    g.fillStyle = C(R.black); oval(g, s * 0.13, hy + 0.03, 0.065, 0.035); g.fill();
  }
  // Rump: two rounded haunches.
  g.fillStyle = vgrad(g, c, 1.22 + bob, 0.62 + bob, 0.2);
  oval(g, -0.15, 0.93 + bob, 0.2, 0.29); g.fill();
  oval(g, 0.15, 0.93 + bob, 0.2, 0.29); g.fill();
  line(g, [0, 1.2 + bob, 0, 0.7 + bob], 0.01, C(shade(c, 0.3)));
  // Tail swishing.
  const sw = [0.06, 0.0, -0.06, 0.0][f];
  g.fillStyle = C(R.woodD);
  poly(g, [[-0.04, 1.16 + bob], [0.04, 1.16 + bob], [sw + 0.08, 0.55 + bob], [sw, 0.48 + bob], [sw - 0.07, 0.56 + bob]]); g.fill();
  line(g, [0, 1.08 + bob, sw * 0.8, 0.58 + bob], 0.012, C(light(R.woodD, 0.2)));
}

function stirrups(g, R, J) {
  for (const L of J.legs) {
    g.strokeStyle = C(R.silver); g.lineWidth = 0.014;
    g.beginPath(); g.arc(L.f[0], L.f[1] + 0.01, 0.04, Math.PI, Math.PI * 2); g.stroke();
  }
}

function kiteAbove(g, R, fr, J) {
  const cx = 0; const cy = 2.05; const hw = 0.74; const top = 2.7; const bot = 1.42;
  const sway = [0.02, 0, -0.02, 0][fr & 3];
  const t = [cx + sway, top]; const l = [cx - hw, cy + 0.12]; const r = [cx + hw, cy + 0.12]; const b = [cx - sway, bot];
  // Strings to the bar.
  for (const A of J.arms) line(g, [cx, cy + 0.1, A.h[0], A.h[1]], 0.008, C(R.white, 0.85));
  line(g, [b[0], b[1], 0, J.arms[0].h[1]], 0.008, C(R.white, 0.85));
  const c1 = R.pink; const c2 = R.yellow;
  fillP(g, [t, l, b], C(shade(c1, 0.12)));
  fillP(g, [t, r, b], C(shade(c2, 0.12)));
  fillP(g, [[cx, cy - 0.15], [cx - 0.22, bot + 0.2], b, [cx + 0.22, bot + 0.2]], C(shade(R.green, 0.1)));
  // Spine and bow (seen from the back).
  line(g, [t[0], t[1], b[0], b[1]], 0.03, C(R.woodD));
  g.strokeStyle = C(R.woodD); g.lineWidth = 0.025;
  g.beginPath(); g.moveTo(l[0], l[1]); g.quadraticCurveTo(cx, cy + 0.42, r[0], r[1]); g.stroke();
  // Tail.
  const w = [0.06, 0.02, -0.06, -0.02][fr & 3];
  fillP(g, [b, [b[0] - 0.1, b[1] - 0.12], [b[0] + 0.1, b[1] - 0.12]], C(R.pink));
  line(g, [b[0], b[1] - 0.1, b[0] + 0.18 + w, b[1] - 0.22, b[0] + 0.3 - w, b[1] - 0.36, b[0] + 0.45 + w, b[1] - 0.46], 0.025, C(R.yellow));
  // Bar between the hands.
  line(g, [J.arms[0].h[0] - 0.05, J.arms[0].h[1], J.arms[1].h[0] + 0.05, J.arms[1].h[1]], 0.03, C(R.woodL));
  return w;
}

function wingAbove(g, R, fr, J) {
  const sway = [0.02, 0, -0.02, 0][fr & 3];
  const y0 = 2.1;
  for (let k = 0; k <= 6; k++) {
    const x = -0.92 + (k / 6) * 1.84;
    line(g, [x, y0 + 0.12 + Math.cos((k / 6 - 0.5) * Math.PI) * 0.3 - 0.06, k < 3.5 ? J.arms[0].h[0] : J.arms[1].h[0], J.arms[0].h[1]], 0.006, C(R.white, 0.75));
  }
  const top = (u) => y0 + 0.2 + Math.cos((u - 0.5) * Math.PI) * 0.42 + sway * (u - 0.5);
  const bot = (u) => y0 + Math.cos((u - 0.5) * Math.PI) * 0.3;
  g.beginPath();
  for (let k = 0; k <= 16; k++) { const u = k / 16; const x = -0.97 + u * 1.94; if (k) g.lineTo(x, top(u)); else g.moveTo(x, top(u)); }
  for (let k = 16; k >= 0; k--) { const u = k / 16; g.lineTo(-0.97 + u * 1.94, bot(u)); }
  g.closePath();
  g.fillStyle = vgrad(g, R.teal, y0 + 0.65, y0, 0.15); g.fill();
  for (let k = 1; k < 8; k++) {
    const u = k / 8; const x = -0.97 + u * 1.94;
    line(g, [x, top(u), x, bot(u)], 0.012, C(shade(R.teal, 0.3)));
  }
  g.beginPath();
  for (let k = 0; k <= 16; k++) { const u = k / 16; const x = -0.97 + u * 1.94; const y = lerp(top(u), bot(u), 0.45); if (k) g.lineTo(x, y); else g.moveTo(x, y); }
  g.strokeStyle = C(R.gold); g.lineWidth = 0.05; g.stroke();
  line(g, [J.arms[0].h[0] - 0.05, J.arms[0].h[1], J.arms[1].h[0] + 0.05, J.arms[1].h[1]], 0.03, C(R.woodL));
}

// ---- entry point -------------------------------------------------------------------------------

// paintCharacter(g, w, h, P, pose, frame, tint, look, { ride: 'cycle' | 'pony', glide: 'kite' | 'wing' })
export function paintCharacter(g, w, h, P, pose, frame, tint, look, opts = {}) {
  const { F, R, D } = spec(P, look);
  if (opts.rain) F.coat = rainCol(F, R);
  const ride = opts.ride === 'pony' ? 'pony' : 'cycle';
  const glide = opts.glide === 'wing' ? 'wing' : 'kite';
  const size = figureSize(pose, { ride, glide });
  const fr = (frame | 0) & 3;
  const px = Math.max(1, Math.round(h / 120));
  withOutline(g, w, h, css(R.outline, 0.85), px, (q) => {
    metres(q, w, h, size.w, size.h);
    if (pose === 3 || pose === 6) {
      if (ride === 'pony') {
        ponyBack(q, R, fr);
        const bob = [0.02, 0, 0.02, 0][fr];
        const J = seatJ(D, 1.15 + bob, fr, 'pony');
        drawTorso(q, F, R, D, J);
        drawArms(q, F, R, D, J, null);
        drawBackProp(q, F, R, D, J, pose);
        drawHead(q, F, R, D, J);
        drawLegs(q, F, R, D, J);
        stirrups(q, R, J);
        ponyFront(q, R, fr);
        if (F.prop === 'can') { canAt(q, R, -0.36, 0.95, 0.06, 0.2); canAt(q, R, 0.36, 0.95, 0.06, 0.2); }
      } else {
        cycleBack(q, R, fr);
        const J = seatJ(D, 0.93, fr, 'cycle');
        if (pose === 6) {
          // Leaning hard: the left leg out to the side, foot ready to skim the ground once tilted.
          const L = J.legs[0];
          L.k[0] = -0.3; L.k[1] = 1.06; L.f[0] = -0.5; L.f[1] = 0.98; L.sole = true;
        }
        drawLegs(q, F, R, D, J);
        drawTorso(q, F, R, D, J);
        drawArms(q, F, R, D, J, null);
        if (F.prop !== 'basket') drawBackProp(q, F, R, D, J, pose);
        drawHead(q, F, R, D, J);
        if (F.prop === 'basket') drawBackProp(q, F, R, D, J, pose);
        cycleFront(q, R, fr);
        if (F.prop === 'can') canAt(q, R, 0, 1.02, 0.08, 0.2);
        else { fillP(q, [[-0.11, 0.83], [0.11, 0.83], [0.1, 0.92], [-0.1, 0.92]], C(R.red)); line(q, [-0.11, 0.875, 0.11, 0.875], 0.012, C(R.gold)); }
      }
    } else if (pose === 4) {
      const J = hangJ(D, fr, glide === 'wing' ? 1.3 : 1.25);
      if (glide === 'wing') wingAbove(q, R, fr, J); else kiteAbove(q, R, fr, J);
      dressAll(q, F, R, D, J, pose);
    } else if (pose === 5) {
      const J = slipJ(D, fr);
      const lowFoot = J.legs.reduce((m, L) => (L.f[1] < m.f[1] ? L : m), J.legs[0]);
      dressAll(q, F, R, D, J, pose);
      if (fr < 3) splash(q, R, fr === 0 ? lowFoot.f[0] + 0.12 : 0, fr === 0 ? 0.03 : 0.04, fr === 2 ? 0.42 : 0.3, fr);
      else { q.fillStyle = C(R.water, 0.6); ell(q, 0, 0.03, 0.36, 0.05); q.fill(); }
    } else if (pose === 2) {
      const J = slideJ(D);
      q.fillStyle = C(light(R.clay, 0.2), 0.55);
      for (let k = 0; k < 4; k++) { ell(q, -0.3 + k * 0.2, 0.05 + (k % 2) * 0.02, 0.11, 0.05); q.fill(); }
      dressAll(q, F, R, D, J, pose);
    } else if (pose === 1) {
      dressAll(q, F, R, D, jumpJ(D, F), pose);
    } else {
      dressAll(q, F, R, D, runJ(D, F, fr), pose);
    }
  });
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (tint) tintOver(g, w, h, tint, 0.6);
}

// A static bust for menus (character picker): the character from behind, standing.
export function paintCharacterCard(g, w, h, P, look) {
  paintCharacter(g, w, h, P, 0, 1, null, look, {});
}
