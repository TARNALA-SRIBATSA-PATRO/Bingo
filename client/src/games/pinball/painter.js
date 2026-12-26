// Pinball painter: draws the monsoon carnival table on one canvas (see the kit contract in
// client/src/games/arcade/ArcadeBoard.jsx). Everything that never moves is drawn once per resize
// into offscreen layers: the playfield art (rain clouds, bunting, painted kites, a puddle by the
// drain), the fixtures (rails, slingshots, lamps, saucer, plunger lane) and the overlay (the clear
// ramp and the apron). Each frame adds the giant wheel, lit lamps, kite targets, umbrella bumpers,
// flippers, the plunger and the balls from pre-rendered sprites, interpolated between ticks.
// Lite or reduced motion: no rain, no turning wheel, no light chases or bumper pulses.
import { readPalette, mix, light, shade, css, pieceColours } from '../arcade/palette.js';
import {
  ARCH, SEGS, BUMPERS, POSTS, FLIPPERS, FL_LEN, FL_RB, FL_RT, SLINGS, SAUCER, LANES, LANE_Y, LANE_GUIDES,
  TARGETS, TARGET_X, TARGET_H, RAMP_PATH, RAMP_MOUTH, PLUNGER_Y, LANE_X, R, TW, laneReady,
} from '../../../../games/pinball/sim.js';

const FULL_MS = 900;
// Plunger pull 0..1 right now (time held for keys, drag distance for touch).
export function plungerPull(ui, now, scale) {
  const pl = ui && ui.pl;
  if (!pl) return 0;
  if (pl.drag > 0) return Math.min(1, pl.drag / (70 * (scale || 1)));
  return Math.min(1, (now - pl.t0) / FULL_MS);
}

const TOP = 44;
const VH = 800;
const WHEEL = { x: 182, y: 300, r: 112 };
const MULT_LAMPS = [[137, 528], [167, 534], [197, 534], [227, 528]];
const LOCK_LAMPS = [[276, 462], [304, 462]];
const LOCK_ARROW = [290, 486];
const SAVE_LAMP = [182, 618];
const RAMP_LAMP = [292, 262];
const MAXB = 8;
const RAIN = 70;

function mk(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(Math.max(1, w), Math.max(1, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, w);
  c.height = Math.max(1, h);
  return c;
}

export function createPainter(canvas) {
  const ctx = canvas.getContext('2d');
  let W = 1; let H = 1; let dpr = 1; let lite = false;
  let s = 1; let ox = 0; let oy = TOP;
  let C = null;       // colours (css strings and rgb arrays)
  let bgL = null; let fixL = null; let overL = null;
  let ballS = null; let ballFlat = null; let shadowS = null; let flipS = null; let flipShadowS = null;
  let wheelS = null; const umbS = []; const glow = {};
  // Interpolation snapshots.
  const px = new Float64Array(MAXB); const py = new Float64Array(MAXB);
  const cx = new Float64Array(MAXB); const cy = new Float64Array(MAXB);
  const pm = new Int8Array(MAXB); const cm = new Int8Array(MAXB);
  const pa = [0.52, 0.52]; const ca = [0.52, 0.52];
  let lastSim = null; let lastT = -1; let lastN = -1;
  // Effects.
  const bumpT = [-1e9, -1e9, -1e9];
  const slingT = [-1e9, -1e9];
  let partyT = -1e9; let wheelA = 0; let wheelV = 0;
  const rx = new Float32Array(RAIN); const ry = new Float32Array(RAIN); const rl = new Float32Array(RAIN);
  for (let i = 0; i < RAIN; i++) { rx[i] = Math.random() * 440 - 20; ry[i] = Math.random() * VH; rl[i] = 10 + Math.random() * 14; }

  // ---- colours and sprites ------------------------------------------------------------------
  function colours() {
    const P = readPalette(canvas);
    const pc = pieceColours(P);
    const sky = mix(P.info, P.bg, 0.55);
    const wet = mix(mix(P.ok, P.info, 0.45), P.bg, 0.62);
    const wood = mix(P.brass, P.bg, 0.62);
    const rail = mix(P['brass-deep'], P['ink-3'], 0.35);
    const metal = mix(P['ink-2'], P['surface-3'], 0.35);
    return {
      P, pc, sky, wet, wood, rail, metal,
      bg: css(P.bg), woodC: css(wood), woodHi: css(light(wood, 0.18)), woodLo: css(shade(wood, 0.35)),
      skyC: css(sky), wetC: css(wet), cloud: css(light(P.info, 0.55), 0.16), cloud2: css(light(P.ink, 0.2), 0.1),
      railC: css(rail), railHi: css(light(rail, 0.45)), railLo: css(shade(rail, 0.5)),
      metalC: css(metal), metalHi: css(light(metal, 0.6)), metalLo: css(shade(metal, 0.45)),
      rubber: css(light(P.ink, 0.15)), rubberLo: css(shade(P.ink, 0.35)),
      hole: css(shade(P.bg, 0.6)), holeRim: css(metal),
      lampOff: css(shade(mix(P['surface-2'], P.bg, 0.5), 0.2)), lampRim: css(shade(P.bg, 0.4)),
      lane: css(shade(sky, 0.25)), ramp: css(light(P.info, 0.55), 0.22), rampEdge: css(light(P.info, 0.75), 0.75),
      rampLo: css(shade(P.info, 0.4), 0.35), shadow: 'rgba(0,0,0,0.32)', rain: css(light(P.info, 0.7), 0.28),
      tilt: css(P.bad, 0.16), kite: [P.bad, P.brass, P.ok], stripeA: P.bad, stripeB: P.brass,
      puddle: css(light(sky, 0.25), 0.35), bunting: [P.bad, P.brass, P.ok, P.info],
      lamp: { lane: P.brass, lock: P.bad, save: P.ok, ramp: P.info, mult: pc[4].base, target: P.bad, bulb: light(P.brass, 0.2) },
      gondola: css(light(P.brass, 0.1), 0.4), arrow: css(P.brass),
      apron: css(shade(wood, 0.1)), apronHi: css(light(wood, 0.25)),
    };
  }

  function spriteBall(px2, flat) {
    const c = mk(px2, px2);
    const g = c.getContext('2d');
    const r = px2 / 2;
    if (flat) {
      g.fillStyle = C.metalC; g.beginPath(); g.arc(r, r, r - 1, 0, Math.PI * 2); g.fill();
      g.fillStyle = C.metalHi; g.beginPath(); g.arc(r * 0.7, r * 0.65, r * 0.3, 0, Math.PI * 2); g.fill();
      return c;
    }
    const gr = g.createRadialGradient(r * 0.62, r * 0.55, r * 0.05, r, r, r);
    gr.addColorStop(0, 'rgb(255,255,255)');
    gr.addColorStop(0.25, css(light(C.metal, 0.55)));
    gr.addColorStop(0.7, css(C.metal));
    gr.addColorStop(1, css(shade(C.metal, 0.6)));
    g.fillStyle = gr; g.beginPath(); g.arc(r, r, r - 0.5, 0, Math.PI * 2); g.fill();
    // Reflection of the blue table and the rain sky.
    g.fillStyle = css(light(C.P.info, 0.3), 0.35);
    g.beginPath(); g.ellipse(r * 1.05, r * 1.45, r * 0.55, r * 0.22, -0.3, 0, Math.PI * 2); g.fill();
    return c;
  }

  function spriteShadow(px2) {
    const c = mk(px2, px2);
    const g = c.getContext('2d');
    const r = px2 / 2;
    const gr = g.createRadialGradient(r, r, 0, r, r, r);
    gr.addColorStop(0, 'rgba(0,0,0,0.45)');
    gr.addColorStop(0.6, 'rgba(0,0,0,0.25)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, px2, px2);
    return c;
  }

  function spriteGlow(rgb) {
    const n = 64;
    const c = mk(n, n);
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
    gr.addColorStop(0, css(light(rgb, 0.7)));
    gr.addColorStop(0.3, css(rgb, 0.85));
    gr.addColorStop(1, css(rgb, 0));
    g.fillStyle = gr; g.fillRect(0, 0, n, n);
    return c;
  }

  // Flipper sprite: pointing right from the pivot, in table units scaled by k px per unit.
  const FX0 = -FL_RB - 2; const FY0 = -FL_RB - 2;
  const FWU = FL_LEN + FL_RB + FL_RT + 4; const FHU = 2 * FL_RB + 4;
  function capsule(g) {
    // Tapered capsule outline from (0,0) radius RB to (L,0) radius RT.
    const k = (FL_RB - FL_RT) / FL_LEN;
    const ang = Math.asin(k);
    g.beginPath();
    g.arc(0, 0, FL_RB, Math.PI / 2 + ang, Math.PI * 1.5 - ang);
    g.arc(FL_LEN, 0, FL_RT, -Math.PI / 2 - ang, Math.PI / 2 + ang);
    g.closePath();
  }
  function spriteFlipper(k, dark) {
    const c = mk(Math.ceil(FWU * k), Math.ceil(FHU * k));
    const g = c.getContext('2d');
    g.setTransform(k, 0, 0, k, -FX0 * k, -FY0 * k);
    if (dark) { g.fillStyle = 'rgba(0,0,0,0.4)'; capsule(g); g.fill(); return c; }
    capsule(g);
    if (lite) g.fillStyle = css(light(C.P.ink, 0.1));
    else {
      const gr = g.createLinearGradient(0, -FL_RB, 0, FL_RB);
      gr.addColorStop(0, css(light(C.P.ink, 0.55)));
      gr.addColorStop(0.5, css(light(C.P.ink, 0.15)));
      gr.addColorStop(1, css(shade(C.P.ink, 0.25)));
      g.fillStyle = gr;
    }
    g.fill();
    g.lineWidth = 2.2; g.strokeStyle = css(C.P.bad); capsule(g); g.stroke();
    g.lineWidth = 0.8; g.strokeStyle = css(light(C.P.bad, 0.4)); g.stroke();
    // Pivot bolt.
    g.fillStyle = C.metalLo; g.beginPath(); g.arc(0, 0, 4, 0, Math.PI * 2); g.fill();
    g.fillStyle = C.metalHi; g.beginPath(); g.arc(-0.8, -0.8, 1.8, 0, Math.PI * 2); g.fill();
    return c;
  }

  // Umbrella (seen from above) for a pop bumper.
  function spriteUmbrella(k, col) {
    const ru = 26;
    const n = Math.ceil(2 * ru * k);
    const c = mk(n, n);
    const g = c.getContext('2d');
    g.setTransform(k, 0, 0, k, ru * k, ru * k);
    const panels = 8;
    for (let i = 0; i < panels; i++) {
      const a0 = (i / panels) * Math.PI * 2;
      const a1 = ((i + 1) / panels) * Math.PI * 2;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(Math.cos(a0) * 22, Math.sin(a0) * 22);
      // Scalloped edge between two ribs.
      const am = (a0 + a1) / 2;
      g.quadraticCurveTo(Math.cos(am) * 19, Math.sin(am) * 19, Math.cos(a1) * 22, Math.sin(a1) * 22);
      g.closePath();
      if (lite) g.fillStyle = css(i % 2 ? col.base : col.hi);
      else {
        const gr = g.createLinearGradient(0, 0, Math.cos(am) * 22, Math.sin(am) * 22);
        gr.addColorStop(0, css(light(i % 2 ? col.base : col.hi, 0.25)));
        gr.addColorStop(1, css(shade(i % 2 ? col.base : col.hi, 0.25)));
        g.fillStyle = gr;
      }
      g.fill();
    }
    g.strokeStyle = css(shade(col.base, 0.55), 0.6);
    g.lineWidth = 0.8;
    for (let i = 0; i < panels; i++) {
      const a = (i / panels) * Math.PI * 2;
      g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * 22, Math.sin(a) * 22); g.stroke();
    }
    if (!lite) {
      const hl = g.createRadialGradient(-7, -8, 1, -4, -4, 20);
      hl.addColorStop(0, 'rgba(255,255,255,0.45)');
      hl.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = hl; g.beginPath(); g.arc(0, 0, 22, 0, Math.PI * 2); g.fill();
    }
    g.fillStyle = C.metalHi; g.beginPath(); g.arc(0, 0, 3.2, 0, Math.PI * 2); g.fill();
    g.fillStyle = C.metalLo; g.beginPath(); g.arc(0.6, 0.6, 1.4, 0, Math.PI * 2); g.fill();
    return c;
  }

  // The giant wheel's rim, spokes and hub (gondolas are drawn each frame so they hang straight).
  function spriteWheel(k) {
    const rr = WHEEL.r + 4;
    const n = Math.ceil(2 * rr * k);
    const c = mk(n, n);
    const g = c.getContext('2d');
    g.setTransform(k, 0, 0, k, rr * k, rr * k);
    const col = css(light(C.P.info, 0.35), 0.5);
    const col2 = css(light(C.P.brass, 0.2), 0.45);
    g.strokeStyle = col; g.lineWidth = 3;
    g.beginPath(); g.arc(0, 0, WHEEL.r, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 1.5;
    g.beginPath(); g.arc(0, 0, WHEEL.r - 10, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = col2; g.lineWidth = 1.1;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      g.beginPath(); g.moveTo(Math.cos(a) * 8, Math.sin(a) * 8); g.lineTo(Math.cos(a) * WHEEL.r, Math.sin(a) * WHEEL.r); g.stroke();
    }
    g.fillStyle = col2;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      g.beginPath(); g.arc(Math.cos(a) * WHEEL.r, Math.sin(a) * WHEEL.r, 2, 0, Math.PI * 2); g.fill();
    }
    g.fillStyle = col; g.beginPath(); g.arc(0, 0, 9, 0, Math.PI * 2); g.fill();
    return c;
  }

  // ---- static layers ----------------------------------------------------------------------------
  function tablePath(g) {
    g.beginPath();
    g.moveTo(ARCH[0][0], ARCH[0][1]);
    for (let i = 1; i < ARCH.length; i++) g.lineTo(ARCH[i][0], ARCH[i][1]);
    g.lineTo(4, VH);
    g.lineTo(396, VH);
    g.closePath();
  }

  function drawBg(g) {
    // Cabinet around the table (the whole canvas).
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cab = g.createLinearGradient(0, 0, W, H);
    cab.addColorStop(0, css(shade(C.wood, 0.2)));
    cab.addColorStop(1, css(shade(C.wood, 0.55)));
    g.fillStyle = cab; g.fillRect(0, 0, W, H);
    g.setTransform(dpr * s, 0, 0, dpr * s, dpr * ox, dpr * oy);
    // Side rails of the cabinet.
    g.fillStyle = C.woodLo; g.fillRect(-10, -6, TW + 20, VH + 10);
    g.fillStyle = C.woodC; g.fillRect(-6, -3, TW + 12, VH + 4);
    // Playfield.
    g.save();
    tablePath(g);
    g.clip();
    const pf = g.createLinearGradient(0, 0, 0, VH);
    pf.addColorStop(0, css(shade(C.sky, 0.2)));
    pf.addColorStop(0.45, C.skyC);
    pf.addColorStop(1, C.wetC);
    g.fillStyle = pf; g.fillRect(0, 0, TW, VH);
    // Rain clouds under the arch.
    const clouds = [[80, 70, 34], [118, 56, 40], [160, 66, 30], [236, 52, 42], [282, 66, 34], [320, 82, 26], [44, 98, 24]];
    for (const [x, y, r] of clouds) {
      g.fillStyle = C.cloud; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      g.fillStyle = C.cloud2; g.beginPath(); g.arc(x - r * 0.3, y - r * 0.3, r * 0.6, 0, Math.PI * 2); g.fill();
    }
    // Painted rain streaks.
    g.strokeStyle = C.cloud; g.lineWidth = 1;
    for (let i = 0; i < 46; i++) {
      const x = (i * 83) % 380 + 10; const y = 110 + ((i * 137) % 520);
      g.beginPath(); g.moveTo(x, y); g.lineTo(x - 4, y + 14); g.stroke();
    }
    // Giant wheel stand.
    g.strokeStyle = css(light(C.P.info, 0.3), 0.35); g.lineWidth = 4;
    g.beginPath(); g.moveTo(WHEEL.x, WHEEL.y); g.lineTo(WHEEL.x - 70, WHEEL.y + 190); g.moveTo(WHEEL.x, WHEEL.y); g.lineTo(WHEEL.x + 70, WHEEL.y + 190); g.stroke();
    // Painted kites with tails.
    const kite = (x, y, sz, col, rot) => {
      g.save(); g.translate(x, y); g.rotate(rot);
      g.fillStyle = css(col, 0.55);
      g.beginPath(); g.moveTo(0, -sz); g.lineTo(sz * 0.7, 0); g.lineTo(0, sz * 1.1); g.lineTo(-sz * 0.7, 0); g.closePath(); g.fill();
      g.strokeStyle = css(light(col, 0.5), 0.5); g.lineWidth = 0.8;
      g.beginPath(); g.moveTo(0, -sz); g.lineTo(0, sz * 1.1); g.moveTo(-sz * 0.7, 0); g.lineTo(sz * 0.7, 0); g.stroke();
      g.strokeStyle = css(light(C.P.ink, 0.2), 0.3);
      g.beginPath(); g.moveTo(0, sz * 1.1);
      g.bezierCurveTo(8, sz * 1.1 + 14, -8, sz * 1.1 + 26, 4, sz * 1.1 + 40); g.stroke();
      g.restore();
    };
    kite(332, 360, 16, C.P.bad, 0.25);
    kite(70, 450, 13, C.P.brass, -0.2);
    kite(250, 420, 10, C.P.ok, 0.1);
    // Puddle by the drain with ripples.
    g.fillStyle = C.puddle;
    g.beginPath(); g.ellipse(182, 742, 80, 22, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = css(light(C.P.info, 0.6), 0.3); g.lineWidth = 1;
    for (const [rx2, ry2] of [[30, 7], [50, 12]]) { g.beginPath(); g.ellipse(170, 744, rx2, ry2, 0, 0, Math.PI * 2); g.stroke(); }
    // Bunting under the arch.
    for (let i = 3; i < ARCH.length - 3; i++) {
      const [x0, y0] = ARCH[i]; const [x1, y1] = ARCH[i + 1];
      const mx2 = (x0 + x1) / 2; const my = (y0 + y1) / 2;
      const nx = 200 - mx2; const ny = 200 - my; const nl = Math.sqrt(nx * nx + ny * ny) || 1;
      g.fillStyle = css(C.bunting[i % 4], 0.7);
      g.beginPath(); g.moveTo(x0 + (nx / nl) * 9, y0 + (ny / nl) * 9); g.lineTo(x1 + (nx / nl) * 9, y1 + (ny / nl) * 9); g.lineTo(mx2 + (nx / nl) * 20, my + (ny / nl) * 20); g.closePath(); g.fill();
    }
    // Shooter lane floor.
    g.fillStyle = C.lane; g.fillRect(360, 200, 36, VH - 200);
    g.restore();
  }

  function rail(g, pts, wd) {
    g.lineCap = 'round'; g.lineJoin = 'round';
    const path = () => { g.beginPath(); g.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]); };
    g.save(); g.translate(1.5, 2.5); path(); g.strokeStyle = C.shadow; g.lineWidth = wd + 2; g.stroke(); g.restore();
    path(); g.strokeStyle = C.railLo; g.lineWidth = wd + 1.5; g.stroke();
    path(); g.strokeStyle = C.railC; g.lineWidth = wd; g.stroke();
    g.save(); g.translate(-0.6, -0.8); path(); g.strokeStyle = C.railHi; g.lineWidth = Math.max(1, wd * 0.3); g.stroke(); g.restore();
  }

  function lampSocket(g, x, y, r) {
    g.fillStyle = C.lampRim; g.beginPath(); g.arc(x, y, r + 1.5, 0, Math.PI * 2); g.fill();
    g.fillStyle = C.lampOff; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.12)'; g.beginPath(); g.arc(x - r * 0.3, y - r * 0.35, r * 0.4, 0, Math.PI * 2); g.fill();
  }

  function drawFixtures(g) {
    g.setTransform(dpr * s, 0, 0, dpr * s, 0, 0);
    // Lamp sockets.
    for (const l of LANES) lampSocket(g, l.x, LANE_Y, 7);
    for (const [x, y] of MULT_LAMPS) lampSocket(g, x, y, 6);
    for (const [x, y] of LOCK_LAMPS) lampSocket(g, x, y, 5.5);
    lampSocket(g, LOCK_ARROW[0], LOCK_ARROW[1], 6);
    lampSocket(g, SAVE_LAMP[0], SAVE_LAMP[1], 7);
    lampSocket(g, RAMP_LAMP[0], RAMP_LAMP[1], 6);
    for (const tg of TARGETS) lampSocket(g, 36, tg.y + TARGET_H / 2, 4);
    // Saucer.
    const sg = g.createRadialGradient(SAUCER.x, SAUCER.y, 2, SAUCER.x, SAUCER.y, SAUCER.r + 4);
    sg.addColorStop(0, C.hole); sg.addColorStop(0.7, C.hole); sg.addColorStop(1, C.metalC);
    g.fillStyle = sg; g.beginPath(); g.arc(SAUCER.x, SAUCER.y, SAUCER.r + 4, 0, Math.PI * 2); g.fill();
    g.strokeStyle = C.metalHi; g.lineWidth = 1; g.beginPath(); g.arc(SAUCER.x, SAUCER.y, SAUCER.r + 4, Math.PI, Math.PI * 1.6); g.stroke();
    // Drop target slot.
    g.fillStyle = C.hole; g.fillRect(TARGET_X - 6, TARGETS[0].y - 2, 10, TARGETS[2].y + TARGET_H - TARGETS[0].y + 2);
    // Bumper bases.
    for (const b of BUMPERS) {
      g.fillStyle = C.shadow; g.beginPath(); g.arc(b.x + 2, b.y + 3, b.r + 3, 0, Math.PI * 2); g.fill();
      g.fillStyle = C.metalLo; g.beginPath(); g.arc(b.x, b.y, b.r + 2, 0, Math.PI * 2); g.fill();
      g.fillStyle = C.metalC; g.beginPath(); g.arc(b.x, b.y, b.r, 0, Math.PI * 2); g.fill();
    }
    // Slingshots: striped carnival canvas with a rubber band on the kicking face.
    SLINGS.forEach((t) => {
      g.save();
      g.beginPath(); g.moveTo(t[0][0], t[0][1]); g.lineTo(t[1][0], t[1][1]); g.lineTo(t[2][0], t[2][1]); g.closePath();
      g.fillStyle = C.shadow; g.save(); g.translate(2, 3); g.fill(); g.restore();
      g.clip();
      // Diagonal tent stripes (mirrored for the right slingshot).
      const mir = t[0][0] > 200;
      const X = (x) => (mir ? 364 - x : x);
      for (let i = 0; i < 14; i++) {
        const x0 = i * 8 - 10;
        g.fillStyle = css(shade(i % 2 ? C.stripeA : C.stripeB, 0.15));
        g.beginPath(); g.moveTo(X(x0), 500); g.lineTo(X(x0 + 8), 500); g.lineTo(X(x0 + 38), 640); g.lineTo(X(x0 + 30), 640); g.closePath();
        g.fill();
      }
      g.restore();
      rail(g, [t[0][0], t[0][1], t[1][0], t[1][1], t[2][0], t[2][1]], 3);
      g.lineCap = 'round';
      g.strokeStyle = C.rubberLo; g.lineWidth = 5; g.beginPath(); g.moveTo(t[0][0], t[0][1]); g.lineTo(t[2][0], t[2][1]); g.stroke();
      g.strokeStyle = C.rubber; g.lineWidth = 3.4; g.stroke();
    });
    // Rails.
    const archPts = [];
    for (const p of ARCH) archPts.push(p[0], p[1]);
    rail(g, archPts, 6);
    for (const sgm of SEGS) {
      if (sgm[4] !== 0) continue;
      const x1 = sgm[0]; const y1 = sgm[1]; const x2 = sgm[2]; const y2 = sgm[3];
      // Arch pieces are drawn as one; slings above.
      if ((y1 < 200 || y2 < 200) && !(x1 === x2 && (LANE_GUIDES.includes(x1) || x1 === RAMP_MOUTH.x0 || x1 === RAMP_MOUTH.x1)) && y1 !== RAMP_MOUTH.top) continue;
      if (SLINGS.some((t) => t.some((p) => p[0] === x1 && p[1] === y1) && t.some((p) => p[0] === x2 && p[1] === y2))) continue;
      const guide = LANE_GUIDES.includes(x1) && x1 === x2 && y1 < 140;
      rail(g, [x1, y1, x2, y2], guide ? 4 : 5);
    }
    // Rubber posts.
    for (const p of POSTS) {
      g.fillStyle = C.rubberLo; g.beginPath(); g.arc(p.x, p.y, p.r + 1, 0, Math.PI * 2); g.fill();
      g.fillStyle = C.rubber; g.beginPath(); g.arc(p.x - 0.5, p.y - 0.5, p.r, 0, Math.PI * 2); g.fill();
    }
    // Lane gate wire.
    g.strokeStyle = C.metalHi; g.lineWidth = 1.6; g.beginPath(); g.moveTo(360, 236); g.lineTo(396, 215); g.stroke();
    // Plunger housing.
    g.fillStyle = C.metalLo; g.fillRect(366, PLUNGER_Y + 30, 24, 14);
    g.fillStyle = C.metalC; g.fillRect(368, PLUNGER_Y + 32, 20, 10);
  }

  function drawOver(g) {
    g.setTransform(dpr * s, 0, 0, dpr * s, 0, 0);
    // The clear ramp from the mouth over the top to the left inlane.
    const path = () => { g.beginPath(); g.moveTo(RAMP_PATH[0][0], RAMP_PATH[0][1] + 30); for (const p of RAMP_PATH) g.lineTo(p[0], p[1]); };
    g.lineCap = 'round'; g.lineJoin = 'round';
    g.save(); g.translate(4, 6); path(); g.strokeStyle = 'rgba(0,0,0,0.18)'; g.lineWidth = 26; g.stroke(); g.restore();
    path(); g.strokeStyle = C.ramp; g.lineWidth = 26; g.stroke();
    // Wire rails along the ramp edges.
    g.save(); g.translate(-11, -2); path(); g.strokeStyle = C.rampEdge; g.lineWidth = 1.6; g.stroke(); g.restore();
    g.save(); g.translate(11, 2); path(); g.strokeStyle = C.rampEdge; g.lineWidth = 1.6; g.stroke(); g.restore();
    path(); g.strokeStyle = C.rampLo; g.lineWidth = 1; g.setLineDash([2, 10]); g.stroke(); g.setLineDash([]);
    // Apron over the drain.
    g.fillStyle = C.shadow; g.fillRect(0, 770, TW, 6);
    g.fillStyle = C.apron; g.fillRect(0, 774, TW, VH - 774);
    g.fillStyle = C.apronHi; g.fillRect(0, 774, TW, 1.5);
  }

  function build() {
    C = colours();
    const tw = Math.ceil(TW * s * dpr); const th = Math.ceil(VH * s * dpr);
    bgL = mk(Math.ceil(W * dpr), Math.ceil(H * dpr));
    drawBg(bgL.getContext('2d'));
    fixL = mk(tw, th); drawFixtures(fixL.getContext('2d'));
    overL = mk(tw, th); drawOver(overL.getContext('2d'));
    const k = s * dpr;
    const bp = Math.max(4, Math.ceil(2 * R * k) + 2);
    ballS = spriteBall(bp, lite); ballFlat = spriteBall(bp, true);
    shadowS = spriteShadow(Math.ceil(2.6 * R * k));
    flipS = spriteFlipper(k * 1.5, false); flipShadowS = spriteFlipper(k * 1.5, true);
    wheelS = spriteWheel(k);
    umbS.length = 0;
    BUMPERS.forEach((b, i) => umbS.push(spriteUmbrella(k * 1.3, C.pc[[1, 3, 2][i]])));
    for (const [name, rgb] of Object.entries(C.lamp)) glow[name] = spriteGlow(rgb);
    glow.white = spriteGlow([255, 255, 255]);
  }

  // ---- per frame ----------------------------------------------------------------------------------
  function snapshot(sim) {
    const n = Math.min(MAXB, sim.b.length);
    const jump = sim !== lastSim || sim.t < lastT || sim.t - lastT > 10 || n !== lastN;
    for (let i = 0; i < n; i++) {
      const b = sim.b[i];
      if (jump || cm[i] !== b.m) { px[i] = b.x; py[i] = b.y; } else { px[i] = cx[i]; py[i] = cy[i]; }
      pm[i] = cm[i];
      cx[i] = b.x; cy[i] = b.y; cm[i] = b.m;
    }
    for (let i = 0; i < 2; i++) { pa[i] = jump ? sim.fl[i].a : ca[i]; ca[i] = sim.fl[i].a; }
    lastSim = sim; lastT = sim.t; lastN = n;
  }

  function lamp(name, x, y, r, a) {
    if (a <= 0) return;
    ctx.globalAlpha = a > 1 ? 1 : a;
    ctx.drawImage(glow[name], x - r * 2.2, y - r * 2.2, r * 4.4, r * 4.4);
    ctx.globalAlpha = 1;
  }

  function draw(f) {
    if (!C) return;
    const sim = f.sim;
    const now = f.now;
    const still = f.reduce || lite;
    const dts = Math.min(0.05, (f.dt || 16) / 1000);
    if (sim.t !== lastT || sim !== lastSim) snapshot(sim);
    const al = f.alpha;
    const sx = f.shakeX || 0; const sy = f.shakeY || 0;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (sx || sy) { ctx.fillStyle = C.woodLo; ctx.fillRect(0, 0, canvas.width, canvas.height); }
    ctx.drawImage(bgL, sx * dpr, sy * dpr);
    ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * (ox + sx), dpr * (oy + sy));

    // Giant wheel.
    if (!still) { wheelV *= Math.max(0, 1 - dts * 0.8); wheelA += dts * (0.12 + wheelV); }
    ctx.save();
    ctx.translate(WHEEL.x, WHEEL.y);
    ctx.save(); ctx.rotate(wheelA);
    const wr = WHEEL.r + 4;
    ctx.drawImage(wheelS, -wr, -wr, wr * 2, wr * 2);
    ctx.restore();
    ctx.fillStyle = C.gondola;
    for (let i = 0; i < 12; i++) {
      const a = wheelA + (i / 12) * Math.PI * 2;
      const gx = Math.cos(a) * WHEEL.r; const gy = Math.sin(a) * WHEEL.r;
      ctx.fillRect(gx - 5, gy, 10, 8);
    }
    ctx.restore();

    // Fixtures layer (drawn in table units).
    ctx.drawImage(fixL, 0, 0, fixL.width, fixL.height, 0, 0, TW, VH);

    // Lamps.
    const blink = still ? 1 : (Math.floor(now / 260) % 2 ? 1 : 0.35);
    const party = !still && now - partyT < 1600;
    for (let i = 0; i < 3; i++) lamp('lane', LANES[i].x, LANE_Y, 7, sim.ln[i] ? 1 : party && (Math.floor(now / 90) + i) % 3 === 0 ? 0.7 : 0);
    for (let i = 0; i < 4; i++) lamp('mult', MULT_LAMPS[i][0], MULT_LAMPS[i][1], 6, sim.mx >= i + 2 ? 1 : 0);
    for (let i = 0; i < 2; i++) lamp('lock', LOCK_LAMPS[i][0], LOCK_LAMPS[i][1], 5.5, sim.lk > i ? 1 : 0);
    lamp('lock', LOCK_ARROW[0], LOCK_ARROW[1], 6, sim.ll ? blink : 0);
    lamp('save', SAVE_LAMP[0], SAVE_LAMP[1], 7, sim.sv > 0 ? (sim.sv < 120 ? blink : 1) : 0);
    lamp('ramp', RAMP_LAMP[0], RAMP_LAMP[1], 6, sim.mb ? (sim.jl ? blink : 0.4) : 0.25);
    for (let i = 0; i < 3; i++) lamp('target', 36, TARGETS[i].y + TARGET_H / 2, 4, sim.dt[i] ? 0 : 0.9);

    // Arch bulbs: a slow chase, fast after a big award.
    const step = party ? 70 : 420;
    const head = still ? -1 : Math.floor(now / step);
    for (let i = 2; i < ARCH.length - 2; i += 2) {
      const x = ARCH[i][0]; const y = ARCH[i][1];
      const on = still ? 0.55 : ((head + i / 2) % 4 === 0 ? 1 : 0.25);
      lamp('bulb', x + (200 - x) * 0.035, y + (200 - y) * 0.035, 2.6, on);
    }

    // Kite drop targets.
    for (let i = 0; i < 3; i++) {
      if (!sim.dt[i]) continue;
      const y = TARGETS[i].y;
      const col = C.kite[i];
      ctx.fillStyle = C.shadow; ctx.fillRect(TARGET_X - 3, y + 2, 9, TARGET_H - 2);
      ctx.fillStyle = css(shade(col, 0.3)); ctx.fillRect(TARGET_X - 5, y, 9, TARGET_H - 2);
      ctx.fillStyle = css(col); ctx.fillRect(TARGET_X - 4, y + 1, 6, TARGET_H - 4);
      ctx.fillStyle = css(light(col, 0.55));
      ctx.beginPath(); ctx.moveTo(TARGET_X - 1, y + 4); ctx.lineTo(TARGET_X + 1.5, y + 11); ctx.lineTo(TARGET_X - 1, y + 18); ctx.lineTo(TARGET_X - 3.5, y + 11); ctx.closePath(); ctx.fill();
    }

    // Umbrella bumpers.
    for (let i = 0; i < 3; i++) {
      const b = BUMPERS[i];
      const e = (now - bumpT[i]) / 220;
      const hit = e >= 0 && e < 1;
      const sc = hit && !still ? 1 - 0.1 * (1 - e) : 1;
      const ru = 26 * sc;
      ctx.drawImage(umbS[i], b.x - ru, b.y - ru, ru * 2, ru * 2);
      if (hit) lamp('white', b.x, b.y, 12, 0.55 * (1 - e));
    }
    // Sling flashes.
    for (let k = 0; k < 2; k++) {
      const e = (now - slingT[k]) / 200;
      if (e < 0 || e >= 1) continue;
      const t = SLINGS[k];
      ctx.globalAlpha = 1 - e;
      ctx.strokeStyle = 'rgb(255,255,255)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(t[0][0], t[0][1]); ctx.lineTo(t[2][0], t[2][1]); ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Flippers.
    for (let i = 0; i < 2; i++) {
      const fp = FLIPPERS[i];
      const a = pa[i] + (ca[i] - pa[i]) * al;
      ctx.save(); ctx.translate(fp.x + 2, fp.y + 3); ctx.scale(fp.sx, 1); ctx.rotate(a);
      ctx.drawImage(flipShadowS, FX0, FY0, FWU, FHU);
      ctx.restore();
      ctx.save(); ctx.translate(fp.x, fp.y); ctx.scale(fp.sx, 1); ctx.rotate(a);
      ctx.drawImage(flipS, FX0, FY0, FWU, FHU);
      ctx.restore();
    }

    // Plunger and a ball resting on it.
    let ready = false;
    for (let i = 0; i < sim.b.length; i++) if (laneReady(sim.b[i])) ready = true;
    const pull = f.watching || f.demo ? 0 : plungerPull(f.ui || {}, now, s) * 26;
    const tipY = PLUNGER_Y + pull;
    ctx.fillStyle = C.metalLo; ctx.fillRect(LANE_X - 2.5, tipY, 5, PLUNGER_Y + 32 - tipY);
    // Spring coils.
    ctx.strokeStyle = C.metalHi; ctx.lineWidth = 1.2; ctx.beginPath();
    const coils = 7;
    for (let i = 0; i <= coils; i++) {
      const y = tipY + 4 + ((PLUNGER_Y + 30 - tipY - 4) * i) / coils;
      ctx.moveTo(LANE_X - 6, y); ctx.lineTo(LANE_X + 6, y + 2);
    }
    ctx.stroke();
    ctx.fillStyle = C.railC; ctx.fillRect(LANE_X - 9, tipY - 1, 18, 5);
    ctx.fillStyle = C.railHi; ctx.fillRect(LANE_X - 9, tipY - 1, 18, 1.2);
    if (ready && !pull && !f.watching && !f.demo && !still) {
      // A soft pulsing arrow under the lane says "pull".
      const ph = (now % 1200) / 1200;
      ctx.globalAlpha = 0.25 + 0.35 * (1 - ph);
      ctx.fillStyle = C.arrow;
      ctx.beginPath(); ctx.moveTo(LANE_X - 7, 752 + ph * 6); ctx.lineTo(LANE_X + 7, 752 + ph * 6); ctx.lineTo(LANE_X, 760 + ph * 6); ctx.closePath(); ctx.fill();
      ctx.globalAlpha = 1;
    }

    // Balls on the table (shadow first), then the clear ramp, then balls riding the ramp.
    const n = Math.min(MAXB, sim.b.length);
    const sh = 1.3 * R;
    for (let pass = 0; pass < 2; pass++) {
      if (pass === 1) ctx.drawImage(overL, 0, 0, overL.width, overL.height, 0, 0, TW, VH);
      for (let i = 0; i < n; i++) {
        const m = cm[i];
        if ((m === 1) !== (pass === 1)) continue;
        let x = px[i] + (cx[i] - px[i]) * al;
        let y = py[i] + (cy[i] - py[i]) * al;
        if (m === 0 && ready && pull && x > 360 && y > 690) y += pull;
        const lift = m === 1 ? 7 : 3;
        const rr = m === 1 ? R * 1.12 : m === 2 ? R * 0.88 : R;
        ctx.drawImage(shadowS, x - sh + lift * 0.6, y - sh + lift, sh * 2, sh * 2);
        ctx.drawImage(still ? ballFlat : ballS, x - rr, y - rr, rr * 2, rr * 2);
        if (m === 2) { ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.arc(x, y, rr, 0, Math.PI * 2); ctx.fill(); }
      }
    }

    // Rain.
    if (!still) {
      ctx.strokeStyle = C.rain; ctx.lineWidth = 1; ctx.beginPath();
      for (let i = 0; i < RAIN; i++) {
        ry[i] += dts * (520 + rl[i] * 12);
        rx[i] -= dts * 60;
        if (ry[i] > VH) { ry[i] -= VH + 30; rx[i] = (rx[i] + 173) % 440 - 20; }
        if (rx[i] < -20) rx[i] += 440;
        ctx.moveTo(rx[i], ry[i]); ctx.lineTo(rx[i] - rl[i] * 0.12, ry[i] + rl[i]);
      }
      ctx.stroke();
    }
    // Tilt.
    if (sim.tl) {
      ctx.globalAlpha = still ? 1 : 0.6 + 0.4 * (Math.floor(now / 300) % 2);
      ctx.fillStyle = C.tilt; ctx.fillRect(0, 0, TW, VH);
      ctx.globalAlpha = 1;
    }
  }

  return {
    resize(w, h, d, l) {
      W = w; H = h; dpr = Math.min(3, d || 1); lite = Boolean(l);
      canvas.width = Math.max(1, Math.round(W * dpr));
      canvas.height = Math.max(1, Math.round(H * dpr));
      s = Math.max(0.1, Math.min((W - 8) / TW, (H - TOP - 6) / VH));
      ox = (W - TW * s) / 2;
      oy = TOP + Math.max(0, (H - TOP - 6 - VH * s) / 2);
      build();
      lastSim = null;
    },
    draw,
    events(ev, now) {
      for (const e of ev) {
        const k = e[0];
        if (k === 'bump') bumpT[e[1]] = now;
        else if (k === 'sling') slingT[e[1]] = now;
        else if (k === 'ramp') wheelV = Math.min(3, wheelV + 0.8);
        else if (k === 'wheel' || k === 'jackpot' || k === 'multiball' || k === 'lanes' || k === 'bank') { partyT = now; wheelV = Math.min(3, wheelV + 1.5); }
      }
    },
    // Which control a point (canvas CSS px) is on: the plunger, or the left / right flipper half.
    zone(x, y) {
      const tx = (x - ox) / s;
      const ty = (y - oy) / s;
      if (tx > 348 && ty > 560) return 'P';
      return tx < 182 ? 'L' : 'R';
    },
    toBoard(x, y) { return [(x - ox) / s, (y - oy) / s]; },
    scale: () => s,
  };
}
