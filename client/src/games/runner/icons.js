// Icons for the runner games: pickups, power-ups and menu buttons, painted on canvas from the
// palette tokens so the HUD, menus and the in-game pickups are the same drawing. Each icon is the
// real object with its own silhouette and main colour, outlined dark so it reads on any
// background and in greyscale. Painters work in a 100 x 100 box (y down), centred in w x h.
import { mix, light, shade, css } from './palette.js';
import { poly, roles } from './paint.js';

export const ICONS = ['coin', 'marigold', 'apricot', 'magnet', 'double', 'shield', 'cycle', 'pony', 'kite', 'wing',
  'chappal', 'revive', 'potli', 'letter', 'tasks', 'shop', 'leaderboard', 'characters', 'festival', 'coins', 'multiplier',
  'diamond'];

const C = (c, a) => css(c, a);
let OL = 4;
let OUT = '#000';

// Path helpers in the 100-unit box.
const circle = (g, x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); };
const oval = (g, x, y, rx, ry, rot = 0) => { g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); };
const rrect = (g, x, y, w, h, r) => {
  const q = Math.min(r, w / 2, h / 2);
  g.beginPath(); g.moveTo(x + q, y); g.arcTo(x + w, y, x + w, y + h, q); g.arcTo(x + w, y + h, x, y + h, q);
  g.arcTo(x, y + h, x, y, q); g.arcTo(x, y, x + w, y, q); g.closePath();
};
// Fill the current path, then outline it.
const fo = (g, fill, ol = true) => {
  g.fillStyle = fill; g.fill();
  if (ol) { g.lineWidth = OL; g.strokeStyle = OUT; g.lineJoin = 'round'; g.stroke(); }
};
const stroke = (g, pts, wid, col, cap = 'round') => {
  g.lineCap = cap; g.lineJoin = 'round'; g.lineWidth = wid; g.strokeStyle = col;
  g.beginPath(); g.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]); g.stroke();
};
// A stroke with a dark casing (outlined line).
const cased = (g, pts, wid, col) => { stroke(g, pts, wid + OL * 2, OUT); stroke(g, pts, wid, col); };
const vg = (g, c, y0, y1, k = 0.2) => { const gr = g.createLinearGradient(0, y0, 0, y1); gr.addColorStop(0, C(light(c, k))); gr.addColorStop(1, C(shade(c, k * 1.2))); return gr; };
const shine = (g, x, y, rx, ry, rot = -0.6, a = 0.55) => { oval(g, x, y, rx, ry, rot); g.fillStyle = `rgba(255,255,255,${a})`; g.fill(); };
const glyph = (g, text, x, y, size, fill) => {
  g.font = `900 ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineJoin = 'round'; g.lineWidth = OL * 1.6; g.strokeStyle = OUT; g.strokeText(text, x, y);
  g.fillStyle = fill; g.fillText(text, x, y);
};

function coinShape(g, R, x, y, r, c, deep) {
  circle(g, x, y, r); fo(g, C(deep));
  circle(g, x, y, r * 0.82); g.fillStyle = vg(g, c, y - r, y + r, 0.22); g.fill();
  g.lineWidth = r * 0.09; g.strokeStyle = C(shade(deep, 0.1)); circle(g, x, y, r * 0.55); g.stroke();
  shine(g, x - r * 0.3, y - r * 0.35, r * 0.24, r * 0.12);
}

const P_ = {
  // A cut gem: crown facets over a pointed pavilion, cool blue from the info token.
  diamond(g, R, P) {
    const base = P.info;
    const facet = (pts, c) => { g.beginPath(); g.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]); g.closePath(); g.fillStyle = C(c); g.fill(); };
    g.lineJoin = 'round';
    g.beginPath(); g.moveTo(22, 36); g.lineTo(36, 18); g.lineTo(64, 18); g.lineTo(78, 36); g.lineTo(50, 86); g.closePath();
    g.lineWidth = OL * 1.6; g.strokeStyle = OUT; g.stroke();
    facet([22, 36, 36, 18, 44, 36], light(base, 0.35));
    facet([36, 18, 64, 18, 56, 36, 44, 36], light(base, 0.6));
    facet([64, 18, 78, 36, 56, 36], light(base, 0.25));
    facet([22, 36, 44, 36, 50, 86], base);
    facet([44, 36, 56, 36, 50, 86], light(base, 0.2));
    facet([56, 36, 78, 36, 50, 86], shade(base, 0.25));
    shine(g, 44, 25, 6, 3);
  },
  coin(g, R, P) {
    coinShape(g, R, 50, 50, 40, P.brass, P['brass-deep']);
    // A small embossed lotus mark.
    g.fillStyle = C(shade(P['brass-deep'], 0.15));
    for (const a of [-0.6, 0, 0.6]) { oval(g, 50 + Math.sin(a) * 9, 52 - Math.cos(a) * 6, 4, 9, a); g.fill(); }
  },
  marigold(g, R) {
    const c = R.marigold;
    for (let ring = 0; ring < 3; ring++) {
      const rad = 42 * (1 - ring * 0.27);
      const col = ring === 0 ? shade(c, 0.1) : ring === 1 ? c : light(c, 0.18);
      const n = 12 - ring * 2;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + ring * 0.3;
        circle(g, 50 + Math.cos(a) * rad * 0.66, 50 + Math.sin(a) * rad * 0.66, rad * 0.38);
        fo(g, C(col), ring === 0);
      }
    }
    circle(g, 50, 50, 8); fo(g, C(shade(R.gold, 0.35)), false);
  },
  apricot(g, R, P) {
    const c = mix(P.brass, P.bad, 0.38);
    g.beginPath(); g.moveTo(50, 26); g.bezierCurveTo(85, 16, 94, 60, 72, 82); g.bezierCurveTo(62, 92, 38, 92, 28, 82);
    g.bezierCurveTo(6, 60, 15, 16, 50, 26); g.closePath(); fo(g, vg(g, c, 20, 90, 0.25));
    oval(g, 64, 62, 14, 16); g.fillStyle = C(R.red, 0.35); g.fill();
    stroke(g, [50, 30, 47, 60], 3, C(shade(c, 0.35)));
    stroke(g, [50, 28, 52, 12], 5, C(R.woodD));
    g.beginPath(); g.moveTo(52, 18); g.quadraticCurveTo(70, 2, 84, 14); g.quadraticCurveTo(70, 26, 52, 18); fo(g, C(R.leafL));
    shine(g, 36, 44, 9, 5);
  },
  magnet(g, R) {
    // Horseshoe opening upwards; silver tip on the left, blue tip on the right.
    g.beginPath(); g.arc(50, 52, 34, Math.PI, 0, true); g.lineTo(84, 22); g.lineTo(62, 22); g.lineTo(62, 52);
    g.arc(50, 52, 12, 0, Math.PI, false); g.lineTo(38, 22); g.lineTo(16, 22); g.closePath(); fo(g, vg(g, R.red, 20, 90, 0.18));
    rrect(g, 16, 12, 22, 16, 2); fo(g, C(R.silver));
    rrect(g, 62, 12, 22, 16, 2); fo(g, C(R.blue));
    shine(g, 26, 62, 4, 10, 0.4, 0.4);
    for (const [x, d] of [[27, -1], [73, 1]]) stroke(g, [x + d * 4, 7, x + d * 9, 1], 3.5, C(R.yellow));
  },
  double(g, R, P) {
    coinShape(g, R, 40, 40, 30, light(P.ok, 0.05), shade(P.ok, 0.35));
    coinShape(g, R, 58, 58, 32, P.ok, shade(P.ok, 0.4));
    glyph(g, 'x2', 58, 60, 34, C(R.white));
  },
  shield(g, R) {
    const c = R.steel;
    circle(g, 50, 50, 42); fo(g, C(shade(c, 0.35)));
    circle(g, 50, 50, 35); g.fillStyle = vg(g, c, 14, 86, 0.25); g.fill();
    g.lineWidth = 3; g.strokeStyle = C(shade(c, 0.4)); circle(g, 50, 50, 24); g.stroke();
    for (const [x, y] of [[50, 27], [73, 50], [50, 73], [27, 50]]) { circle(g, x, y, 6); fo(g, vg(g, R.gold, y - 6, y + 6, 0.3)); }
    circle(g, 50, 50, 9); fo(g, vg(g, R.gold, 41, 59, 0.3));
    shine(g, 34, 30, 10, 5);
  },
  cycle(g, R) {
    const fr = R.red;
    for (const x of [24, 76]) {
      circle(g, x, 64, 20); g.lineWidth = 7 + OL; g.strokeStyle = OUT; g.stroke();
      g.lineWidth = 7; g.strokeStyle = C(R.black); g.stroke();
      g.lineWidth = 1.5; g.strokeStyle = C(R.silver);
      for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI; g.beginPath(); g.moveTo(x - Math.cos(a) * 16, 64 - Math.sin(a) * 16); g.lineTo(x + Math.cos(a) * 16, 64 + Math.sin(a) * 16); g.stroke(); }
      circle(g, x, 64, 3); fo(g, C(R.silver), false);
    }
    cased(g, [24, 64, 44, 64, 34, 36, 70, 36, 44, 64], 5, C(fr));
    cased(g, [70, 36, 76, 64], 5, C(fr));
    cased(g, [34, 36, 32, 28], 4, C(fr));
    cased(g, [68, 36, 66, 22, 74, 20], 4, C(R.silver));
    oval(g, 31, 27, 8, 3.5); fo(g, C(R.black));
    circle(g, 44, 64, 5); fo(g, C(R.silver));
  },
  pony(g, R) {
    const c = light(R.wood, 0.15);
    // Head and neck in profile, facing left.
    g.beginPath();
    g.moveTo(70, 92); g.lineTo(84, 50); g.quadraticCurveTo(80, 22, 58, 16); g.lineTo(54, 6); g.lineTo(46, 16);
    g.quadraticCurveTo(28, 22, 14, 52); g.quadraticCurveTo(10, 64, 20, 66); g.quadraticCurveTo(32, 66, 40, 56);
    g.quadraticCurveTo(46, 72, 44, 92); g.closePath(); fo(g, vg(g, c, 10, 92, 0.18));
    // Mane.
    g.beginPath(); g.moveTo(58, 14); g.quadraticCurveTo(90, 26, 90, 60); g.lineTo(84, 88); g.lineTo(80, 50); g.quadraticCurveTo(78, 28, 60, 20); g.closePath(); fo(g, C(R.woodD));
    // Blaze, eye, nostril, bridle.
    g.beginPath(); g.moveTo(46, 22); g.lineTo(26, 54); g.lineTo(32, 56); g.lineTo(50, 26); g.closePath(); g.fillStyle = C(R.white); g.fill();
    circle(g, 46, 32, 4); g.fillStyle = C(R.black); g.fill();
    circle(g, 19, 58, 2.5); g.fillStyle = C(R.black); g.fill();
    stroke(g, [16, 50, 40, 48, 56, 22], 3.5, C(R.red));
    stroke(g, [40, 48, 62, 62], 3, C(R.red));
  },
  kite(g, R) {
    const c = R.pink;
    // Tail first.
    g.lineCap = 'round';
    cased(g, [50, 88, 58, 92, 52, 97, 64, 99], 3, C(R.yellow));
    const T = [50, 6]; const L = [12, 44]; const Rt = [88, 44]; const B = [50, 88];
    poly(g, [T, L, B, Rt]); fo(g, C(c));
    poly(g, [T, Rt, B]); g.fillStyle = C(light(c, 0.28)); g.fill();
    poly(g, [[50, 62], [38, 76], B, [62, 76]]); g.fillStyle = C(R.yellow); g.fill();
    poly(g, [T, L, B, Rt]); g.lineWidth = OL; g.strokeStyle = OUT; g.stroke();
    stroke(g, [50, 8, 50, 86], 3, C(R.woodD));
    g.lineWidth = 3; g.strokeStyle = C(R.woodD); g.beginPath(); g.moveTo(14, 44); g.quadraticCurveTo(50, 22, 86, 44); g.stroke();
    poly(g, [B, [42, 96], [58, 96]]); fo(g, C(R.yellow));
  },
  wing(g, R) {
    const c = R.teal;
    g.beginPath(); g.moveTo(6, 46); g.quadraticCurveTo(50, -6, 94, 46); g.quadraticCurveTo(50, 22, 6, 46); g.closePath(); fo(g, vg(g, c, 10, 46, 0.2));
    g.lineWidth = 2.5; g.strokeStyle = C(shade(c, 0.35));
    for (const x of [22, 36, 50, 64, 78]) { g.beginPath(); g.moveTo(x, 34 - (x === 50 ? 14 : Math.abs(50 - x) < 20 ? 10 : 2)); g.lineTo(x, 34 + Math.abs(50 - x) * 0.18 - 4); g.stroke(); }
    g.lineWidth = 1.8; g.strokeStyle = C(R.white, 0.9);
    for (const x of [10, 30, 50, 70, 90]) { g.beginPath(); g.moveTo(x, 42 - (x === 50 ? 12 : 4)); g.lineTo(50, 78); g.stroke(); }
    // Small rider.
    circle(g, 50, 80, 7); fo(g, C(R.hair));
    rrect(g, 43, 85, 14, 12, 4); fo(g, C(R.red));
  },
  chappal(g, R) {
    // A chappal seen from the side-front, riding on a big coil spring.
    const spring = R.silver;
    for (let k = 0; k < 5; k++) {
      const y = 82 - k * 8;
      oval(g, 50, y, 22, 5); g.lineWidth = 4 + OL; g.strokeStyle = OUT; g.stroke();
      g.lineWidth = 4; g.strokeStyle = C(k % 2 ? shade(spring, 0.15) : spring); g.stroke();
    }
    const sole = light(shade(R.goldD, 0.25), 0.2);
    g.beginPath(); g.moveTo(8, 40); g.quadraticCurveTo(10, 24, 34, 26); g.lineTo(80, 28); g.quadraticCurveTo(96, 30, 94, 40);
    g.lineTo(92, 48); g.lineTo(10, 48); g.closePath(); fo(g, vg(g, sole, 24, 48, 0.2));
    g.fillStyle = C(shade(sole, 0.35)); g.fillRect(10, 42, 82, 6);
    // V strap and toe post.
    g.beginPath(); g.moveTo(26, 30); g.quadraticCurveTo(46, 4, 64, 30); g.lineTo(56, 30); g.quadraticCurveTo(46, 16, 34, 30); g.closePath(); fo(g, C(R.green));
    circle(g, 46, 16, 5); fo(g, C(light(R.green, 0.2)));
  },
  revive(g, R) {
    // A clay diya with its flame.
    const glow = g.createRadialGradient(50, 34, 4, 50, 34, 34);
    glow.addColorStop(0, C(R.yellow, 0.6)); glow.addColorStop(1, C(R.yellow, 0));
    g.fillStyle = glow; g.fillRect(10, 0, 80, 70);
    g.beginPath(); g.moveTo(50, 6); g.quadraticCurveTo(66, 30, 58, 44); g.quadraticCurveTo(50, 52, 42, 44); g.quadraticCurveTo(34, 30, 50, 6); g.closePath(); fo(g, C(R.saffron));
    g.beginPath(); g.moveTo(50, 22); g.quadraticCurveTo(58, 36, 54, 42); g.quadraticCurveTo(50, 46, 46, 42); g.quadraticCurveTo(42, 36, 50, 22); g.closePath(); g.fillStyle = C(light(R.yellow, 0.5)); g.fill();
    const c = R.terracotta;
    g.beginPath(); g.moveTo(6, 56); g.quadraticCurveTo(10, 50, 40, 52); g.lineTo(86, 46); g.lineTo(96, 50); g.lineTo(84, 58);
    g.quadraticCurveTo(80, 86, 50, 88); g.quadraticCurveTo(14, 86, 6, 56); g.closePath(); fo(g, vg(g, c, 46, 88, 0.22));
    oval(g, 44, 55, 30, 5); g.fillStyle = C(shade(c, 0.4)); g.fill();
    g.lineWidth = 2.5; g.strokeStyle = C(light(c, 0.3));
    for (let k = 0; k < 5; k++) { g.beginPath(); g.arc(22 + k * 13, 72, 4, 0, Math.PI); g.stroke(); }
  },
  potli(g, R) {
    const c = R.plum;
    g.beginPath(); g.moveTo(38, 34); g.quadraticCurveTo(6, 52, 14, 78); g.quadraticCurveTo(22, 96, 50, 96); g.quadraticCurveTo(78, 96, 86, 78);
    g.quadraticCurveTo(94, 52, 62, 34); g.closePath(); fo(g, vg(g, c, 30, 96, 0.22));
    // Gathered frill above the tie.
    g.beginPath(); g.moveTo(38, 34); g.lineTo(26, 12); g.lineTo(38, 20); g.lineTo(44, 8); g.lineTo(50, 18); g.lineTo(58, 8); g.lineTo(62, 20); g.lineTo(74, 12); g.lineTo(62, 34); g.closePath(); fo(g, C(light(c, 0.12)));
    cased(g, [34, 34, 66, 34], 5, C(R.gold));
    cased(g, [60, 35, 70, 52], 3, C(R.gold));
    circle(g, 71, 55, 5); fo(g, C(R.gold));
    g.fillStyle = C(R.gold);
    for (const [x, y] of [[30, 62], [50, 58], [70, 66], [40, 80], [60, 82]]) { circle(g, x, y, 3.2); g.fill(); }
    shine(g, 30, 52, 6, 10, 0.3, 0.3);
  },
  letter(g, R, P, opts) {
    // A letter tile on a little flag.
    cased(g, [14, 96, 14, 6], 5, C(R.woodL));
    g.beginPath(); g.moveTo(16, 8); g.lineTo(92, 12); g.lineTo(84, 44); g.lineTo(92, 78); g.lineTo(16, 74); g.closePath(); fo(g, C(R.blue));
    rrect(g, 28, 16, 50, 50, 9); fo(g, vg(g, R.cream, 16, 66, 0.12));
    rrect(g, 31, 19, 44, 44, 7); g.lineWidth = 2; g.strokeStyle = C(shade(R.cream, 0.25)); g.stroke();
    if (opts && opts.letter) {
      g.font = `900 34px system-ui, -apple-system, "Segoe UI", "Noto Sans Devanagari", sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = C(R.navy);
      g.fillText(String(opts.letter).slice(0, 2), 53, 43);
    }
  },
  tasks(g, R) {
    rrect(g, 14, 10, 72, 86, 8); fo(g, vg(g, R.wood, 10, 96, 0.2));
    rrect(g, 22, 20, 56, 70, 3); fo(g, C(R.white), false);
    rrect(g, 36, 4, 28, 14, 4); fo(g, C(R.silver));
    for (let k = 0; k < 3; k++) {
      const y = 34 + k * 19;
      rrect(g, 27, y - 6, 12, 12, 2); g.lineWidth = 2.5; g.strokeStyle = C(shade(R.white, 0.5)); g.stroke();
      if (k < 2) stroke(g, [28, y, 32, y + 5, 41, y - 7], 4.5, C(R.green));
      stroke(g, [46, y, 70, y], 4, C(shade(R.white, 0.35)));
    }
  },
  shop(g, R) {
    // Posts, counter with goods, scalloped striped awning.
    cased(g, [18, 40, 18, 92], 5, C(R.woodL));
    cased(g, [82, 40, 82, 92], 5, C(R.woodL));
    rrect(g, 10, 62, 80, 30, 3); fo(g, vg(g, R.wood, 62, 92, 0.2));
    for (const [x, col] of [[28, R.red], [42, R.green], [56, R.yellow], [70, R.saffron]]) { circle(g, x, 58, 7); fo(g, C(col)); }
    g.beginPath(); g.moveTo(14, 12); g.lineTo(86, 12); g.lineTo(96, 38);
    for (let k = 6; k >= 0; k--) { const x = 4 + (k / 6) * 92; g.arc(x + 92 / 12, 38, 92 / 12, 0, Math.PI, false); }
    g.closePath(); g.save(); g.clip();
    for (let k = 0; k < 7; k++) { g.fillStyle = C(k % 2 ? R.white : R.red); g.fillRect(4 + k * (92 / 6) - 6, 0, 92 / 6, 60); }
    g.restore();
    g.beginPath(); g.moveTo(14, 12); g.lineTo(86, 12); g.lineTo(96, 38);
    for (let k = 6; k >= 0; k--) { const x = 4 + (k / 6) * 92; g.arc(x + 92 / 12, 38, 92 / 12, 0, Math.PI, false); }
    g.closePath(); g.lineWidth = OL; g.strokeStyle = OUT; g.stroke();
  },
  leaderboard(g, R) {
    const blocks = [[6, 50, R.silver], [36, 30, R.gold], [66, 62, R.terracotta]];
    for (const [x, top, col] of blocks) { rrect(g, x, top, 30, 94 - top, 3); fo(g, vg(g, col, top, 94, 0.2)); }
    for (const [x, top, , n] of blocks.map((b, i) => [...b, [2, 1, 3][i]])) {
      g.fillStyle = C(R.white, 0.85);
      for (let k = 0; k < n; k++) { circle(g, x + 15 + (k - (n - 1) / 2) * 7, top + 12, 2.6); g.fill(); }
    }
    // A star over the winner.
    const sp = []; for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k / 10) * Math.PI * 2; const r = k % 2 ? 6 : 14; sp.push([51 + Math.cos(a) * r, 15 + Math.sin(a) * r]); }
    poly(g, sp); fo(g, C(light(R.gold, 0.15)));
  },
  characters(g, R) {
    // Two busts, one behind the other.
    circle(g, 68, 34, 14); fo(g, C(R.skin));
    g.beginPath(); g.arc(68, 30, 15, Math.PI, 0); g.closePath(); fo(g, C(R.hair));
    g.beginPath(); g.moveTo(46, 90); g.quadraticCurveTo(48, 54, 68, 54); g.quadraticCurveTo(90, 54, 92, 90); g.closePath(); fo(g, C(R.saffron));
    circle(g, 38, 42, 17); fo(g, C(light(R.skin, 0.08)));
    g.beginPath(); g.ellipse(38, 34, 19, 14, 0, Math.PI, 0); g.closePath(); fo(g, C(R.teal));
    stroke(g, [22, 36, 54, 36], 4, C(shade(R.teal, 0.3)));
    g.beginPath(); g.moveTo(8, 96); g.quadraticCurveTo(10, 62, 38, 62); g.quadraticCurveTo(66, 62, 68, 96); g.closePath(); fo(g, C(R.green));
    stroke(g, [38, 64, 38, 92], 3, C(shade(R.green, 0.35)));
  },
  festival(g, R) {
    // Bunting across the top and a hanging star lantern.
    stroke(g, [2, 10, 50, 20, 98, 10], 2.5, C(R.woodD));
    const cols = [R.red, R.yellow, R.green, R.blue, R.saffron, R.pink];
    for (let k = 0; k < 6; k++) {
      const x = 6 + k * 16; const y = 12 + Math.sin(((k + 0.5) / 6) * Math.PI) * 7;
      if (k === 2 || k === 3) continue;
      poly(g, [[x, y], [x + 12, y + 1], [x + 6, y + 15]]); fo(g, C(cols[k]));
    }
    stroke(g, [50, 20, 50, 30], 2.5, C(R.woodD));
    const glow = g.createRadialGradient(50, 58, 4, 50, 58, 34);
    glow.addColorStop(0, C(R.yellow, 0.5)); glow.addColorStop(1, C(R.yellow, 0));
    g.fillStyle = glow; g.fillRect(12, 22, 76, 74);
    const sp = []; for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k / 10) * Math.PI * 2; const r = k % 2 ? 14 : 28; sp.push([50 + Math.cos(a) * r, 58 + Math.sin(a) * r]); }
    poly(g, sp); fo(g, vg(g, R.saffron, 30, 86, 0.25));
    circle(g, 50, 58, 9); g.fillStyle = C(light(R.yellow, 0.4)); g.fill();
    for (const x of [44, 50, 56]) stroke(g, [x, 84, x, 98], 2.5, C(R.red));
  },
  coins(g, R, P) {
    const c = P.brass; const d = P['brass-deep'];
    for (let k = 0; k < 4; k++) {
      const y = 82 - k * 13; const x = 40 + (k % 2) * 3;
      g.beginPath(); g.ellipse(x, y, 28, 9, 0, 0, Math.PI); g.lineTo(x - 28, y - 9); g.ellipse(x, y - 9, 28, 9, 0, Math.PI, 0, true); g.closePath();
      fo(g, C(d));
      oval(g, x, y - 9, 28, 9); fo(g, vg(g, c, y - 18, y, 0.2));
      oval(g, x, y - 9, 17, 5); g.lineWidth = 2; g.strokeStyle = C(shade(d, 0.1)); g.stroke();
    }
    coinShape(g, R, 78, 62, 18, c, d);
  },
  multiplier(g, R) {
    const c = R.violet;
    poly(g, [[50, 4], [90, 46], [66, 46], [66, 94], [34, 94], [34, 46], [10, 46]]); fo(g, vg(g, c, 4, 94, 0.2));
    poly(g, [[50, 14], [72, 38], [50, 30]]); g.fillStyle = C(light(c, 0.35), 0.8); g.fill();
    circle(g, 74, 76, 19); fo(g, C(R.white));
    stroke(g, [66, 68, 82, 84], 6, C(shade(c, 0.35)));
    stroke(g, [82, 68, 66, 84], 6, C(shade(c, 0.35)));
  },
};

// paintIcon(g, name, w, h, P, opts): draws the icon centred in a w x h box.
export function paintIcon(g, name, w, h, P, opts = {}) {
  const fn = P_[name];
  if (!fn) return;
  const R = roles(P);
  const s = Math.min(w, h);
  g.save();
  g.translate((w - s) / 2, (h - s) / 2);
  g.scale(s / 100, s / 100);
  OL = Math.max(3.2, 120 / s);
  OUT = css(shade(P.edge, 0), 0.95);
  fn(g, R, P, opts);
  g.restore();
}

// Where the renderer prints the letter on the LETTER pickup (fractions of the sprite).
export const LETTER_GLYPH = { x: 0.53, y: 0.43, size: 0.34 };

const LABEL_EN = { coin: 'coin', marigold: 'marigold', apricot: 'apricot', magnet: 'magnet', double: 'double coins', shield: 'shield', cycle: 'cycle ride', pony: 'pony ride', kite: 'kite glide', wing: 'wing glide', chappal: 'spring chappal', revive: 'revive', potli: 'potli', letter: 'letter', tasks: 'tasks', shop: 'shop', leaderboard: 'leaderboard', characters: 'characters', festival: 'festival', coins: 'coins', multiplier: 'multiplier', diamond: 'diamond' };

// A labelled grid of every icon at each size, for checking them on a real screen.
export function drawContactSheet(ctx, P, { sizes = [24, 32, 48], bg = 'dark', grey = false } = {}) {
  const pad = 14;
  const colW = Math.max(110, sizes.reduce((a, b) => a + b + 8, 0) + pad);
  const rowH = Math.max(...sizes) + 30;
  const cols = Math.max(1, Math.floor(ctx.canvas.width / colW));
  ctx.save();
  ctx.fillStyle = css(bg === 'light' ? light(P.ink, 0.5) : P.bg);
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ICONS.forEach((name, i) => {
    const x0 = (i % cols) * colW + pad;
    const y0 = Math.floor(i / cols) * rowH + pad;
    let x = x0;
    for (const s of sizes) {
      ctx.save(); ctx.translate(x, y0 + (Math.max(...sizes) - s));
      paintIcon(ctx, name, s, s, P, { letter: name === 'letter' ? 'क' : undefined });
      ctx.restore();
      x += s + 8;
    }
    ctx.fillStyle = css(bg === 'light' ? P.edge : P.ink);
    ctx.font = '12px system-ui, sans-serif';
    ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillText(LABEL_EN[name] || name, x0, y0 + Math.max(...sizes) + 4);
  });
  ctx.restore();
  const size = { width: cols * colW + pad, height: Math.ceil(ICONS.length / cols) * rowH + pad };
  if (grey) {
    // Luminance only: checks that every icon still reads without its colour.
    const w = Math.min(ctx.canvas.width, size.width);
    const h = Math.min(ctx.canvas.height, size.height);
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const y = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
      d[i] = y; d[i + 1] = y; d[i + 2] = y;
    }
    ctx.putImageData(img, 0, 0);
  }
  return size;
}

// Pickup items for an art module, indexed by ITEM (COIN 0, BONUS 1, MAGNET 2, DOUBLE 3, SHIELD 4,
// RIDE 5, KITE 6, CHAPPAL 7, LETTER 8).
export function itemsFrom({ bonus, ride, glide }) {
  const mk = (name, size) => ({ w: size, h: size, paint: (g, w, h, P) => paintIcon(g, name, w, h, P) });
  const out = [
    mk('coin', 0.5), mk(bonus, 0.7), mk('magnet', 0.75), mk('double', 0.75), mk('shield', 0.78),
    mk(ride, 0.8), mk(glide, 0.8), mk('chappal', 0.75), mk('letter', 0.78), mk('diamond', 0.7),
  ];
  out[8].glyph = LETTER_GLYPH;
  return out;
}
