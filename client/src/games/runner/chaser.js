// The chaser (Gali Runner): the bagwaan (orchard keeper) whose mango you plucked at the start, with
// his lathi and his dog. Cartoon slapstick for a family rating: no pain or injury cues.
//
//   chaseGap(c, s, running, now, dt, reduce)  the chase in acts (on foot, panting, hopping onto his
//                                     dog, riding it) and his distance behind the runner
//   drawChase(g, P, o)                the tree (intro), the farmer and the dog in the 3D scene
//   drawCaught(g, P, o)               the caught scene in screen space (CAUGHT_MS, or a still frame)
//
// Drawn with a few paths per frame from the palette tokens (paint.roles); the runner in the caught
// scene is the game's own runner sprite turned upside down by the leg.
import { css, light, shade, mix } from './palette.js';
import { roles } from './paint.js';

export const CAUGHT_MS = 2000;
const NEAR_GAP = 0.6;   // m behind the runner when he closes in (side clip, slip)
const FAR_GAP = 16;     // m: well behind the camera (4 m back), out of view
// The chase in acts (visual only; the engine's chaser state, s.cn, is untouched):
// on foot -> panting, hands on knees -> hops onto his dog -> rides the dog from then on.
const FOOT_MS = 2600;
const PANT_MS = 1000;
const MOUNT_MS = 650;
const RIDE_D = 1.75;                 // the dog he rides, scaled up (a big village dog)
const SEAT = 0.42 * RIDE_D - 0.04;   // his hips on its back, m above the ground

// c: { gap, t0, mode, mu } kept by the board (t0: when the run started). s: the runner's sim.
// Sets c.mode ('foot' | 'pant' | 'mount' | 'ride') and c.mu (progress in that act, 0..1).
// reduce: no mount animation (straight from panting to riding). Returns the gap in metres.
export function chaseGap(c, s, running, now, dt, reduce) {
  if (c.gap === undefined) { c.gap = 0.4; c.mode = 'foot'; c.mu = 0; }
  if (!running) return c.gap;
  const e = c.t0 ? now - c.t0 : 0;
  const mountMs = reduce ? 0 : MOUNT_MS;
  if (e < FOOT_MS) {
    c.mode = 'foot'; c.mu = e / FOOT_MS;
    c.gap = s.cn > 0 ? Math.max(0.25, c.gap - dt / 900) : 0.3 + 0.4 * c.mu;
    return c.gap;
  }
  if (e < FOOT_MS + PANT_MS) {
    // He stops to catch his breath while you pull away.
    c.mode = 'pant'; c.mu = (e - FOOT_MS) / PANT_MS;
    c.gap = Math.max(c.gap, 0.7 + 0.35 * c.mu);
    return c.gap;
  }
  if (e < FOOT_MS + PANT_MS + mountMs) {
    c.mode = 'mount'; c.mu = (e - FOOT_MS - PANT_MS) / mountMs;
    return c.gap;
  }
  c.mode = 'ride'; c.mu = 1;
  const target = s.cn > 0 ? NEAR_GAP : FAR_GAP;
  const k = Math.min(1, dt / (target < c.gap ? 240 : 900));
  c.gap += (target - c.gap) * k;
  return c.gap;
}

const ln = (g, x0, y0, x1, y1) => { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
const disc = (g, x, y, r) => { g.beginPath(); g.arc(x, y, Math.max(0.01, r), 0, Math.PI * 2); g.fill(); };
const ell = (g, x, y, rx, ry, rot = 0) => { g.beginPath(); g.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), rot, 0, Math.PI * 2); g.fill(); };

// The farmer, feet at (x, y), s px per metre, facing dir (1 right, -1 left).
// o: { run: leg phase (rad) or null, lathi: angle (rad, 0 = up), shout, wag: finger phase or null,
//      hold: an arm out holding something, pant: bent over, hands on knees (pant phase in o.t),
//      sit: astride (hips at local y -0.5, feet hanging), flap: dhoti flapping in the wind (phase) }
export function drawFarmer(g, P, x, y, s, dir, o = {}) {
  const R = roles(P);
  const skin = css(shade(R.skin, 0.12));
  const edge = css(P.edge, 0.9);
  g.save();
  g.translate(x, y); g.scale(dir * s, s);
  g.lineCap = 'round'; g.lineJoin = 'round';
  const sw = o.run == null ? 0 : Math.sin(o.run);
  const fl = o.flap == null ? 0 : Math.sin(o.flap) * 0.06;
  // Legs (bare shins under the dhoti) and feet.
  g.strokeStyle = skin; g.lineWidth = 0.1;
  if (o.sit) {
    // Astride, jockey style: knees bent forward, shins tucked back along the dog's flank, heels
    // kicking (the far leg is the darker one).
    g.strokeStyle = css(shade(R.skin, 0.32));
    g.beginPath(); g.moveTo(0.04, -0.52); g.lineTo(0.27, -0.47); g.lineTo(0.1 - fl, -0.22); g.stroke();
    g.strokeStyle = skin;
    g.beginPath(); g.moveTo(0, -0.5); g.lineTo(0.24, -0.42); g.lineTo(0.06 + fl, -0.17); g.stroke();
    g.fillStyle = edge; ell(g, 0.03 + fl, -0.16, 0.07, 0.03, -0.4);
  } else {
    ln(g, -0.06, -0.5, -0.06 + sw * 0.28, 0); ln(g, 0.06, -0.5, 0.06 - sw * 0.28, 0);
    g.fillStyle = edge; ell(g, -0.01 + sw * 0.28, -0.02, 0.08, 0.035); ell(g, 0.11 - sw * 0.28, -0.02, 0.08, 0.035);
  }
  // Dhoti (its back edge flaps while riding).
  g.fillStyle = css(light(R.cream, 0.2));
  g.strokeStyle = edge; g.lineWidth = 0.02;
  g.beginPath(); g.moveTo(-0.2, -0.98); g.lineTo(0.2, -0.98);
  if (o.sit) { g.lineTo(0.3, -0.42); g.lineTo(-0.3 - fl * 2, -0.5 + fl); }
  else { g.lineTo(0.24 - sw * 0.05, -0.46); g.lineTo(-0.24 + sw * 0.05, -0.46); }
  g.closePath(); g.fill(); g.stroke();
  // Upper body: bent forward from the hips while panting.
  g.save();
  if (o.pant || o.sit) { g.translate(0, -0.95); g.rotate(o.pant ? 0.55 : 0.2); g.translate(0, 0.95); }
  // Kurta and a gamchha over the shoulder.
  g.fillStyle = css(mix(R.saffron, R.cream, 0.55));
  g.beginPath(); g.moveTo(-0.21, -1.42); g.lineTo(0.21, -1.42); g.lineTo(0.24, -0.9); g.lineTo(-0.24, -0.9); g.closePath(); g.fill(); g.stroke();
  g.strokeStyle = css(R.red); g.lineWidth = 0.06; ln(g, -0.17, -1.42, 0.14, -0.95);
  g.strokeStyle = skin; g.lineWidth = 0.08;
  if (o.pant) {
    // Both hands on the knees, the lathi leaning on the ground beside him.
    ln(g, 0.12, -1.36, 0.42, -0.98); ln(g, -0.1, -1.36, 0.3, -1.02);
  } else {
    // Back arm swings (or wags a finger, or holds); the front arm holds the lathi.
    if (o.wag != null) ln(g, 0.16, -1.36, 0.38, -1.62 + Math.sin(o.wag) * 0.06);
    else if (o.hold) ln(g, -0.12, -1.36, 0.55, -1.3);
    else if (o.sit) ln(g, -0.12, -1.36, 0.3, -1.0);
    else ln(g, -0.16, -1.36, -0.3 - sw * 0.15, -1.0);
    const la = o.lathi == null ? 0.5 : o.lathi;
    const hx = 0.26 + Math.sin(la) * 0.12; const hy = -1.3 - Math.cos(la) * 0.12;
    ln(g, 0.16, -1.36, hx, hy);
    g.strokeStyle = css(R.thatch); g.lineWidth = 0.05;
    ln(g, hx - Math.sin(la) * 0.35, hy + Math.cos(la) * 0.35, hx + Math.sin(la) * 1.05, hy - Math.cos(la) * 1.05);
    if (o.wag != null) { g.strokeStyle = skin; g.lineWidth = 0.035; ln(g, 0.38, -1.62 + Math.sin(o.wag) * 0.06, 0.4 + Math.sin(o.wag) * 0.05, -1.76); }
  }
  // Head, moustache, pagdi.
  g.fillStyle = skin; disc(g, 0.02, -1.56, 0.13);
  g.fillStyle = css(R.hair); ell(g, 0.08, -1.5, 0.07, 0.02, -0.1);
  g.fillStyle = edge; disc(g, 0.08, -1.6, 0.017);
  if (o.shout || o.pant) { g.fillStyle = css(shade(R.maroon, 0.3)); ell(g, 0.1, -1.47, 0.03, o.pant ? 0.02 + 0.02 * Math.abs(Math.sin((o.t || 0) / 120)) : 0.035); }
  g.fillStyle = css(R.red); ell(g, 0.0, -1.68, 0.16, 0.08); ell(g, -0.12, -1.64, 0.06, 0.05);
  if (o.pant) {
    // Huffs of breath in front of his mouth.
    const k = ((o.t || 0) / 480) % 1;
    g.strokeStyle = css(light(P.ink, 0.25), 0.7 * (1 - k)); g.lineWidth = 0.025;
    for (let i = 0; i < 2; i++) { const r = 0.06 + k * 0.1 + i * 0.05; g.beginPath(); g.arc(0.16, -1.47, r, -0.6, 0.6); g.stroke(); }
  }
  g.restore();
  if (o.pant) {
    g.strokeStyle = css(R.thatch); g.lineWidth = 0.05;
    ln(g, 0.5, 0, 0.62, -1.3);
  }
  g.restore();
}

// The dog, feet at (x, y), running phase ph.
export function drawDog(g, P, x, y, s, dir, ph, t = 0) {
  // ph: gallop phase (rad), or null standing (an excited tail wag and a little bounce).
  const R = roles(P);
  const fur = css(mix(R.straw, R.terracotta, 0.45));
  const furD = css(shade(mix(R.straw, R.terracotta, 0.45), 0.18));
  const run = ph != null;
  const q = run ? ph : 0;
  // Gallop: the body rises and pitches, front and back pairs reach and gather half a stride apart.
  const bob = run ? Math.abs(Math.sin(q)) * 0.07 : 0;
  const pitch = run ? Math.sin(q) * 0.12 : 0;
  g.save();
  g.translate(x, y); g.scale(dir * s, s);
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.translate(0, -bob);
  g.rotate(-pitch);
  const leg = (hx, a, w, col) => {
    // A leg from the hip at (hx, -0.28), swung by angle a, with a bent lower half.
    g.strokeStyle = col; g.lineWidth = w;
    const kx = hx + Math.sin(a) * 0.14; const ky = -0.28 + Math.cos(a) * 0.14;
    const fx = kx + Math.sin(a * 0.4) * 0.14; const fy = ky + 0.14;
    g.beginPath(); g.moveTo(hx, -0.28); g.lineTo(kx, ky); g.lineTo(fx, Math.min(bob, fy)); g.stroke();
  };
  const f = run ? Math.sin(q) : 0; const b = run ? Math.sin(q + Math.PI * 0.9) : 0;
  // Far legs first (darker), then the body, then the near legs.
  leg(0.17, f * 0.9 + 0.15, 0.05, furD); leg(-0.18, b * 0.9 - 0.1, 0.05, furD);
  g.fillStyle = fur; ell(g, 0, -0.34, 0.27, 0.11);
  leg(0.21, f * 0.9 - 0.1, 0.06, fur); leg(-0.14, b * 0.9 + 0.15, 0.06, fur);
  // Tail streams back and bounces; standing it wags.
  const tail = run ? Math.sin(q * 2) * 0.06 : Math.sin(t / 90) * 0.1;
  g.strokeStyle = fur; g.lineWidth = 0.05;
  g.beginPath(); g.moveTo(-0.25, -0.38); g.quadraticCurveTo(-0.36, -0.46 + tail, -0.44, -0.5 + tail * 1.5); g.stroke();
  // Head, a flopping ear, eye and nose; mouth open while running.
  g.fillStyle = fur; disc(g, 0.31, -0.47, 0.1); ell(g, 0.39, -0.44, 0.07, 0.045);
  const ear = run ? Math.sin(q + 1.2) * 0.35 : 0.1;
  g.fillStyle = furD; ell(g, 0.25, -0.56, 0.035, 0.075, 0.5 + ear);
  g.fillStyle = css(P.edge); disc(g, 0.33, -0.5, 0.016); disc(g, 0.45, -0.45, 0.02);
  // Tongue out: a happy dog, longer while it runs.
  g.fillStyle = css(R.pink); ell(g, 0.41, -0.385, run ? 0.035 : 0.025, run ? 0.022 : 0.016, 0.3);
  g.restore();
}

// The dog seen from behind, running into the screen (the chase): rump, hind legs pumping, the front
// legs peeking between them, tail up and wagging, ears flopping over the head. ph: gallop phase or
// null (standing, wagging).
export function drawDogBack(g, P, x, y, s, ph, t = 0) {
  const R = roles(P);
  const base = mix(R.straw, R.terracotta, 0.45);
  const fur = css(base); const furD = css(shade(base, 0.2)); const furL = css(light(base, 0.12));
  const run = ph != null;
  const q = run ? ph : 0;
  const bob = run ? Math.abs(Math.sin(q)) * 0.06 : 0;
  g.save();
  g.translate(x, y); g.scale(s, s);
  g.translate(0, -bob);
  g.lineCap = 'round'; g.lineJoin = 'round';
  // Head beyond the body (farther away), ears flopping with the stride.
  g.fillStyle = fur; disc(g, 0, -0.55, 0.095);
  const ear = run ? Math.sin(q + 1.2) * 0.4 : Math.sin(t / 160) * 0.15;
  g.fillStyle = furD;
  ell(g, -0.085, -0.6, 0.03, 0.07, 0.5 + ear); ell(g, 0.085, -0.6, 0.03, 0.07, -0.5 - ear);
  // Front legs between the hind legs, half a stride apart.
  const f = run ? Math.sin(q + Math.PI * 0.9) : 0;
  g.strokeStyle = furD; g.lineWidth = 0.045;
  ln(g, -0.04, -0.3, -0.04, -Math.max(0, f) * 0.09 + bob);
  ln(g, 0.04, -0.3, 0.04, -Math.max(0, -f) * 0.09 + bob);
  // Body from behind: a round rump.
  g.fillStyle = fur; ell(g, 0, -0.37, 0.13, 0.12);
  g.fillStyle = furL; ell(g, 0, -0.41, 0.08, 0.06);
  // Hind legs pumping: one lifts while the other pushes off.
  const h = run ? Math.sin(q) : 0;
  g.strokeStyle = fur; g.lineWidth = 0.06;
  const lL = Math.max(0, h) * 0.11; const lR = Math.max(0, -h) * 0.11;
  ln(g, -0.08, -0.32, -0.09, -lL + bob); ln(g, 0.08, -0.32, 0.09, -lR + bob);
  g.fillStyle = furD; ell(g, -0.09, -lL + bob, 0.035, 0.018); ell(g, 0.09, -lR + bob, 0.035, 0.018);
  // Tail up and wagging side to side.
  const w = run ? Math.sin(q * 2) * 0.07 : Math.sin(t / 80) * 0.11;
  g.strokeStyle = fur; g.lineWidth = 0.04;
  g.beginPath(); g.moveTo(0, -0.46); g.quadraticCurveTo(w * 0.5, -0.56, w, -0.64); g.stroke();
  g.restore();
}

// The farmer seen from behind, chasing into the screen. o: { run (leg phase) | null, lathi (swing
// phase), pant (bent over, hands on knees; o.t), sit (astride his dog), flap }
export function drawFarmerBack(g, P, x, y, s, o = {}) {
  const R = roles(P);
  const skin = css(shade(R.skin, 0.12));
  const edge = css(P.edge, 0.9);
  g.save();
  g.translate(x, y); g.scale(s, s);
  g.lineCap = 'round'; g.lineJoin = 'round';
  const sw = o.run == null ? 0 : Math.sin(o.run);
  const fl = o.flap == null ? 0 : Math.sin(o.flap) * 0.04;
  // Legs: running, the soles flick up in turn; astride, they hang either side of the dog.
  g.strokeStyle = skin; g.lineWidth = 0.1;
  if (o.sit) {
    g.beginPath(); g.moveTo(-0.08, -0.5); g.lineTo(-0.3, -0.42); g.lineTo(-0.27 - fl, -0.16); g.stroke();
    g.beginPath(); g.moveTo(0.08, -0.5); g.lineTo(0.3, -0.42); g.lineTo(0.27 + fl, -0.16); g.stroke();
    g.fillStyle = edge; ell(g, -0.27 - fl, -0.14, 0.05, 0.03); ell(g, 0.27 + fl, -0.14, 0.05, 0.03);
  } else {
    const lL = Math.max(0, sw) * 0.16; const lR = Math.max(0, -sw) * 0.16;
    ln(g, -0.07, -0.5, -0.08, -lL); ln(g, 0.07, -0.5, 0.08, -lR);
    g.fillStyle = edge; ell(g, -0.08, -lL, 0.06, 0.03); ell(g, 0.08, -lR, 0.06, 0.03);
  }
  // Bent forward (panting): from behind the back shortens and the head drops.
  const dy = o.pant ? 0.28 : o.sit ? 0.06 : 0;
  // Dhoti.
  g.fillStyle = css(light(R.cream, 0.2));
  g.strokeStyle = edge; g.lineWidth = 0.02;
  g.beginPath(); g.moveTo(-0.2, -0.98 + dy * 0.4); g.lineTo(0.2, -0.98 + dy * 0.4);
  if (o.sit) { g.lineTo(0.34 + fl, -0.46); g.lineTo(-0.34 - fl, -0.46); }
  else { g.lineTo(0.24, -0.46); g.lineTo(-0.24, -0.46); }
  g.closePath(); g.fill(); g.stroke();
  // Kurta back and the gamchha over one shoulder.
  g.fillStyle = css(mix(R.saffron, R.cream, 0.55));
  g.beginPath(); g.moveTo(-0.21, -1.42 + dy); g.lineTo(0.21, -1.42 + dy); g.lineTo(0.24, -0.9 + dy * 0.4); g.lineTo(-0.24, -0.9 + dy * 0.4); g.closePath(); g.fill(); g.stroke();
  g.strokeStyle = css(R.red); g.lineWidth = 0.06; ln(g, 0.17, -1.42 + dy, -0.12, -0.98 + dy * 0.4);
  // Arms.
  g.strokeStyle = skin; g.lineWidth = 0.08;
  if (o.pant) {
    ln(g, -0.18, -1.34 + dy, -0.16, -0.62); ln(g, 0.18, -1.34 + dy, 0.16, -0.62);
  } else {
    // Left arm swings; the right holds the lathi up, shaking it.
    ln(g, -0.18, -1.34 + dy, -0.3, -1.0 + dy + sw * 0.08);
    const la = o.lathi == null ? 0 : Math.sin(o.lathi) * 0.18;
    const hx = 0.3 + la * 0.3; const hy = -1.66 + dy;
    ln(g, 0.18, -1.34 + dy, hx, hy);
    g.strokeStyle = css(R.thatch); g.lineWidth = 0.05;
    ln(g, hx - 0.06 - la * 0.4, hy + 0.32, hx + 0.12 + la, hy - 0.85);
  }
  // Back of the head under the pagdi, with its tail.
  g.fillStyle = skin; disc(g, 0, -1.55 + dy, 0.12);
  g.fillStyle = css(R.red); ell(g, 0, -1.63 + dy, 0.16, 0.1);
  g.strokeStyle = css(R.red); g.lineWidth = 0.05; ln(g, 0.06, -1.6 + dy, 0.12 + fl, -1.38 + dy);
  if (o.pant) {
    const k = ((o.t || 0) / 480) % 1;
    g.strokeStyle = css(light(P.ink, 0.25), 0.7 * (1 - k)); g.lineWidth = 0.025;
    for (let i = 0; i < 2; i++) { const r = 0.06 + k * 0.1 + i * 0.05; g.beginPath(); g.arc(0, -1.62 + dy, r, Math.PI * 1.2, Math.PI * 1.8); g.stroke(); }
    // The lathi leaning on the ground beside him.
    g.strokeStyle = css(R.thatch); g.lineWidth = 0.05; ln(g, 0.42, 0, 0.5, -1.3);
  }
  g.restore();
}

// Dust kicked up under a dog running away from the camera: puffs spread out to both sides.
function dustBack(g, P, x, y, s, t) {
  const R = roles(P);
  for (let i = 0; i < 4; i++) {
    const k = ((t / 420) + i / 4) % 1;
    const side = i % 2 ? 1 : -1;
    g.fillStyle = css(light(R.straw, 0.35), 0.45 * (1 - k));
    disc(g, x + side * (0.1 + k * 0.35) * s, y - k * 0.12 * s, (0.06 + k * 0.14) * s);
  }
}

function drawTree(g, P, x, y, s) {
  const R = roles(P);
  g.fillStyle = css(R.thatch);
  g.beginPath(); g.moveTo(x - 0.16 * s, y); g.lineTo(x + 0.16 * s, y); g.lineTo(x + 0.09 * s, y - 1.6 * s); g.lineTo(x - 0.09 * s, y - 1.6 * s); g.closePath(); g.fill();
  const lf = [shade(R.green, 0.2), R.green, light(R.green, 0.12)];
  const blobs = [[-0.8, -2.1, 0.8], [0.7, -2.2, 0.8], [0, -2.7, 0.95], [-0.3, -1.9, 0.6], [0.4, -1.85, 0.6]];
  blobs.forEach(([bx, by, br], i) => { g.fillStyle = css(lf[i % 3]); disc(g, x + bx * s, y + by * s, br * s); });
  g.fillStyle = css(mix(R.yellow, R.saffron, 0.4));
  for (const [mx, my] of [[-0.7, -1.8], [0.5, -1.7], [0.1, -2.2], [-0.2, -1.6], [0.8, -2.1], [-0.9, -2.3]]) ell(g, x + mx * s, y + my * s, 0.07 * s, 0.1 * s);
}

// A speech bubble whose tail points left, down to (x, y).
function bubble(g, P, x, y, text, fs) {
  g.font = `700 ${fs}px sans-serif`;
  const w = g.measureText(text).width + fs * 1.2;
  const h = fs * 1.8;
  const bx = Math.max(4, Math.min(g.canvas.width - w - 4, x - fs * 0.6));
  g.fillStyle = css(light(P.ink, 0.1));
  g.strokeStyle = css(P.edge); g.lineWidth = Math.max(1, fs * 0.12);
  g.beginPath();
  if (g.roundRect) g.roundRect(bx, y - h, w, h, h / 2); else g.rect(bx, y - h, w, h);
  g.fill(); g.stroke();
  g.beginPath(); g.moveTo(x - fs * 0.3, y - 1); g.lineTo(x, y + fs * 0.5); g.lineTo(x + fs * 0.3, y - 1); g.closePath(); g.fill();
  g.fillStyle = css(P.edge); g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, bx + w / 2, y - h / 2);
  g.textBaseline = 'alphabetic';
}

// In the scene. o: { pg(x, y, z) -> [px, py, pxPerM], runnerX, runnerZ, camZ, gap, intro, t, shout,
// laneW, dpr }

// Which way a figure faces: the way it is moving across the screen this frame; when it is only
// running into the screen, toward the runner (st keeps the last screen x per figure).
function facing(st, key, x, towardX, dpr) {
  const px = st[key];
  st[key] = x;
  const vx = px === undefined ? 0 : x - px;
  if (Math.abs(vx) > 0.6 * dpr) st[key + 'd'] = Math.sign(vx);
  else if (Math.abs(towardX - x) > 4 * dpr) st[key + 'd'] = Math.sign(towardX - x);
  return st[key + 'd'] || 1;
}

export function drawChase(g, P, o) {
  const st = o.st || {};
  const side = -(o.laneW * 1.5 + 0.35);
  const [rx] = o.pg(o.runnerX, 0, o.runnerZ);
  if (o.intro) {
    const [tx, ty, ts] = o.pg(side - 0.9, 0, o.runnerZ + 3.2);
    if (ts > 0) drawTree(g, P, tx, ty, ts);
    const [fx, fy, fs] = o.pg(side + 0.35, 0, o.runnerZ + 1.9);
    if (fs > 0) drawFarmer(g, P, fx, fy, fs, facing(st, 'f', fx, rx, o.dpr), { lathi: 0.2 + Math.sin(o.t / 160) * 0.25, shout: true });
    const [dx, dy, ds] = o.pg(side + 1.0, 0, o.runnerZ + 1.6);
    if (ds > 0) drawDog(g, P, dx, dy - Math.abs(Math.sin(o.t / 140)) * 0.05 * ds, ds, facing(st, 'd', dx, rx, o.dpr), null, o.t);
    if (o.shout && fs > 0) bubble(g, P, fx + 0.35 * fs, fy - 1.05 * fs, o.shout, Math.max(12 * o.dpr, Math.min(16 * o.dpr, 0.16 * fs)));
    return;
  }
  const z = o.runnerZ - o.gap;
  if (z - o.camZ < 1.2) { st.f = undefined; st.d = undefined; return; } // behind the camera, out of view
  const mode = st.mode || 'foot';
  const t = o.t;
  // Beside the runner on the side with more road (never off the left edge in the left lane).
  const sg = o.runnerX < -0.01 ? 1 : -1;
  const fxW = o.runnerX + sg * 0.85;
  const [fx, fy, fs] = o.pg(fxW, 0, z);
  if (!(fs > 0)) return;
  if (mode === 'ride') {
    // Riding his dog: a big happy village dog at full gallop, lathi up, dhoti flapping, dust behind.
    // Both run into the screen after the runner, so both are seen from behind: they face the way
    // they go.
    const ph = t / 38;
    const D = RIDE_D;
    dustBack(g, P, fx, fy, fs * D * 0.6, t);
    drawDogBack(g, P, fx, fy, fs * D, ph, t);
    const bob = Math.abs(Math.sin(ph)) * 0.06 * D;
    // Hips on the dog's back, riding its bob, legs either side.
    drawFarmerBack(g, P, fx, fy - (SEAT - 0.5 + bob) * fs, fs, { sit: true, flap: t / 60, lathi: t / 110 });
    return;
  }
  const [dx, dy, ds] = o.pg(fxW - sg * 0.65, 0, z + 0.25);
  if (mode === 'foot') {
    const run = t / 70;
    if (ds > 0) drawDogBack(g, P, dx, dy, ds, run * 1.5, t);
    drawFarmerBack(g, P, fx, fy, fs, { run, lathi: t / 120 });
    return;
  }
  // Panting (the dog waits beside him, wagging), then the dog trots under him as he hops on.
  const u = mode === 'mount' ? st.mu || 0 : 0;
  const e = u * u * (3 - 2 * u);
  const dogX = dx + (fx - dx) * e;
  if (ds > 0) drawDogBack(g, P, dogX, dy + (fy - dy) * e, ds + (fs * RIDE_D - ds) * e, mode === 'mount' ? u * 6 : null, t);
  if (mode === 'pant') {
    drawFarmerBack(g, P, fx, fy, fs, { pant: true, t });
    return;
  }
  // Hips rise from standing height to the dog's back with a hop on the way.
  const hop = Math.sin(Math.PI * u) * 0.55;
  drawFarmerBack(g, P, fx, fy - (hop + (SEAT - 0.5) * e) * fs, fs, {
    sit: u > 0.6, run: u < 0.6 ? u * 9 : null, lathi: t / 110,
  });
}

// The caught scene in screen space over the frozen game. o: { W, H, t (ms since caught), still,
// runner (canvas: the runner sprite), runnerWm, runnerHm, dadi }
export function drawCaught(g, P, o) {
  const R = roles(P);
  const { W, H } = o;
  const tt = o.still ? 1150 : o.t;
  const p = Math.min(1, tt / CAUGHT_MS);
  // In the scene at the crash point, at the runner's own scale (the dangling runner is as tall as
  // the runner sprite): he stands in the next lane on the
  // side the board found clearer (o.side) and turns away from the crash, so the runner hangs on his
  // far side, clear of the obstacle.
  // His lane is blocked at the crash too: the scene steps a little toward the camera, in front of
  // those obstacles (they fade back during the scene), so his catch still has clear space.
  const zc = o.out ? o.runnerZ - 0.9 : o.runnerZ;
  const [rx, gy, S] = o.pg(o.runnerX, 0, zc);
  if (!(S > 0)) return;
  // The whole group (him, his lathi, the dangling runner, the dog) stays on screen with a 16 px
  // margin: the other side is taken when it fits better, and what is left over shifts it inward.
  const m = 16 * (o.dpr || 1);
  const span = (sd) => {
    const [x] = o.pg(o.runnerX + sd * o.laneW * 0.85, 0, zc);
    const far = o.rode ? Math.max(1.4 * S, o.pg(o.runnerX + sd * (o.laneW * 0.85 + 1.3), 0, zc + 0.7)[0] * sd - x * sd + 0.5 * S) : 1.4 * S;
    const a = sd > 0 ? x - 0.4 * S : x - far; const b = sd > 0 ? x + far : x + 0.4 * S;
    return { x, a, b, over: Math.max(0, m - a) + Math.max(0, b - (W - m)) };
  };
  let side = o.side || (o.runnerX > 0.01 ? -1 : 1);
  let sp = span(side);
  if (sp.over > 0) { const other = span(-side); if (other.over < sp.over) { side = -side; sp = other; } }
  const shift = sp.a < m ? m - sp.a : sp.b > W - m ? (W - m) - sp.b : 0;
  const dir = side;
  const fxW = o.runnerX + side * o.laneW * 0.85;
  const fx = sp.x;
  g.save();
  g.fillStyle = css(P.edge, Math.min(1, p * 4) * 0.3);
  g.fillRect(0, 0, W, H);
  g.translate(shift, 0);
  g.fillStyle = css(P.edge, 0.3); ell(g, (rx + fx) / 2, gy, Math.abs(fx - rx) * 0.5 + 0.5 * S, 0.12 * S);
  const rw = o.runnerWm * S; const rh = o.runnerHm * S;
  // He came riding his dog: it waits a step away, wagging, while he hops off.
  if (o.rode) {
    // The dog waits a step behind him and to the side (farther away, so smaller), wagging.
    const [kx, ky, ks] = o.pg(fxW + side * 1.3, 0, zc + 0.7);
    if (ks > 0) drawDog(g, P, kx, ky, ks * 1.3, -dir, null, tt);
  }
  const off = o.rode && !o.still ? Math.min(1, p / 0.1) : 1;
  const lift = o.rode ? ((1 - off) * (SEAT - 0.5) + Math.sin(Math.PI * off) * 0.25) * S : 0;
  if (o.dadi) {
    // Dadi: he only wags his finger and lathi at her (she stays where she is, drawn by the scene).
    drawFarmer(g, P, fx, gy - lift, S, -dir, { lathi: 0.5 + Math.sin(tt / 110) * 0.35, wag: tt / 90, shout: true, sit: off < 0.5 });
    g.restore();
    return;
  }
  // Grab (first 18%): the runner is lifted by the leg from where he stood and turned upside down,
  // hanging from the farmer's hand at chest height, flailing.
  const flip = Math.min(1, p / 0.18);
  const e = flip * flip * (3 - 2 * flip);
  const handX = fx + dir * 0.55 * S; const handY = gy - 1.3 * S;
  const hx = rx + (handX - rx) * e; const hy = gy + (handY - gy) * e; // the held foot
  const wob = o.still ? 0.12 : Math.sin(tt / 65) * 0.22;
  // Lathi whacks on the back: one every 420 ms after the grab.
  const beat = (tt - CAUGHT_MS * 0.18) / 420;
  const ph = beat > 0 ? beat - Math.floor(beat) : 0;
  const lathi = beat > 0 ? 0.3 + 1.3 * Math.max(0, Math.sin(ph * Math.PI)) : 0.3;
  drawFarmer(g, P, fx, gy - lift, S, dir, off < 0.5 ? { sit: true, lathi: -0.5, shout: true } : { lathi, shout: true, hold: true });
  if (o.runner) {
    g.save();
    g.translate(hx, hy);
    g.rotate(Math.PI * e + wob * flip);
    g.drawImage(o.runner, -rw / 2, -rh, rw, rh);
    g.restore();
  }
  if (beat > 0) {
    const hitX = hx; const hitY = hy + 0.55 * S;
    if (ph < 0.35) {
      // "Thwack" lines and a dust puff just after each hit.
      const a = 1 - ph / 0.35;
      g.strokeStyle = css(light(P.ink, 0.2), a); g.lineWidth = Math.max(2, 0.04 * S); g.lineCap = 'round';
      for (let i = 0; i < 5; i++) {
        const ang = -Math.PI / 2 + (i - 2) * 0.45;
        const r0 = 0.22 * S; const r1 = (0.34 + 0.12 * (1 - a)) * S;
        ln(g, hitX + Math.cos(ang) * r0, hitY + Math.sin(ang) * r0, hitX + Math.cos(ang) * r1, hitY + Math.sin(ang) * r1);
      }
      g.fillStyle = css(light(R.straw, 0.3), 0.5 * a);
      for (let i = 0; i < 4; i++) disc(g, hitX + (i - 1.5) * 0.12 * S * (1 + ph * 2), hitY + 0.05 * S - ph * 0.2 * S, (0.07 + ph * 0.12) * S);
    }
    // Coins tumbling out of his pockets, three per hit, coming to rest on the ground.
    const n = Math.min(5, Math.floor(beat) + 1);
    for (let k = 0; k < n; k++) {
      const age = (beat - k) * 0.42;
      for (let j = 0; j < 3; j++) {
        const vx = (j - 1) * 0.5 + (((k * 7 + j * 3) % 5) - 2) * 0.08;
        const y = Math.min(gy - 0.04 * S, hy + 0.5 * S + (-0.8 * age + 4.5 * age * age) * S);
        const x = hx + vx * Math.min(age, 0.6) * S;
        g.fillStyle = css(P['brass-deep']); disc(g, x, y, 0.06 * S);
        g.fillStyle = css(P.brass); disc(g, x - 0.01 * S, y - 0.01 * S, 0.045 * S);
      }
    }
  }
  g.restore();
}
