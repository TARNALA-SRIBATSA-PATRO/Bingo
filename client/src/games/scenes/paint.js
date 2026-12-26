// Paints a scene from games/scenes/scene.js onto a canvas. All colours are mixes of the App.css
// tokens, resolved once per page.
import { KINDS, W, H } from '../../../../games/scenes/scene.js';

const mix = (a, pct, b) => `color-mix(in srgb, var(${a}) ${pct}%, var(${b}))`;
const RECIPES = {
  c0: 'var(--bad)', c1: mix('--bad', 45, '--brass'), c2: 'var(--brass)', c3: 'var(--ok)', c4: 'var(--info)',
  c5: mix('--info', 45, '--bad'), c6: mix('--brass', 20, '--ink'), c7: mix('--ok', 45, '--info'),
  white: 'var(--ink)', dark: 'var(--edge)', brown: mix('--brass-deep', 55, '--edge'), wood: mix('--brass-deep', 75, '--edge'),
  leaf: mix('--ok', 70, '--edge'), leafDark: mix('--ok', 45, '--edge'),
  skyDay: mix('--info', 70, '--ink'), skyLow: mix('--info', 20, '--ink'), skyDusk: mix('--brass', 45, '--ink'),
  night: mix('--info', 12, '--edge'), nightLow: mix('--info', 28, '--surface'),
  hill: mix('--ok', 40, '--info'), hill2: mix('--ok', 55, '--ink'), field: mix('--ok', 55, '--brass'),
  earth: mix('--brass-deep', 45, '--ink'), road: mix('--brass-deep', 25, '--ink'), water: mix('--info', 80, '--edge'),
  wallA: mix('--bad', 35, '--ink'), wallB: mix('--info', 30, '--ink'), wallC: mix('--brass', 50, '--ink'), wallD: mix('--ok', 30, '--ink'),
  floor: mix('--brass-deep', 30, '--edge'), floor2: mix('--bad', 28, '--edge'),
};

let pal = null;
export function palette() {
  if (pal) return pal;
  const probe = document.createElement('i');
  probe.style.display = 'none';
  document.body.appendChild(probe);
  const out = {};
  for (const [k, v] of Object.entries(RECIPES)) {
    probe.style.color = v;
    out[k] = getComputedStyle(probe).color;
  }
  probe.remove();
  pal = out;
  return pal;
}

function rand(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- small drawing helpers ----------------------------------------------------------------------
const disc = (g, x, y, r, fill) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = fill; g.fill(); };
const oval = (g, x, y, rx, ry, fill, rot = 0) => { g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, 7); g.fillStyle = fill; g.fill(); };
const rect = (g, x, y, w, h, fill) => { g.fillStyle = fill; g.fillRect(x, y, w, h); };
const poly = (g, pts, fill) => {
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  g.fillStyle = fill;
  g.fill();
};
const line = (g, pts, stroke, w) => {
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.strokeStyle = stroke;
  g.lineWidth = w;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.stroke();
};
const curve = (g, x0, y0, cx, cy, x1, y1, stroke, w) => {
  g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(cx, cy, x1, y1);
  g.strokeStyle = stroke; g.lineWidth = w; g.lineCap = 'round'; g.stroke();
};

// ---- objects, each drawn centred on (0, 0) inside its SIZE box ----------------------------------
const DRAW = {
  sun(g, c, p) {
    for (let i = 0; i < 12; i += 1) { const a = (i * Math.PI) / 6; line(g, [[Math.cos(a) * 40, Math.sin(a) * 40], [Math.cos(a) * 52, Math.sin(a) * 52]], c, 7); }
    disc(g, 0, 0, 33, c);
    disc(g, -9, -9, 10, 'color-mix(in srgb, white 30%, transparent)');
  },
  cloud(g, c) {
    for (const [x, y, r] of [[-48, 10, 26], [-15, -8, 34], [25, -2, 30], [55, 14, 23]]) disc(g, x, y, r, c);
    rect(g, -50, 10, 108, 27, c);
  },
  bird(g, c, p) {
    oval(g, 0, 4, 15, 9, c);
    disc(g, 13, -3, 7, c);
    poly(g, [[19, -4], [28, -1], [19, 2]], p.c2);
    poly(g, [[-4, 2], [-24, -16], [6, -2]], c);
    poly(g, [[-14, 6], [-29, 2], [-27, 14]], c);
    disc(g, 15, -5, 1.6, p.dark);
  },
  kite(g, c, p) {
    poly(g, [[0, -54], [34, -16], [0, 26], [-34, -16]], c);
    poly(g, [[0, -54], [34, -16], [0, -16]], p.white);
    poly(g, [[0, -16], [-34, -16], [0, 26]], p.dark);
    g.globalAlpha = 0.6; poly(g, [[0, -16], [-34, -16], [0, 26]], c); g.globalAlpha = 1;
    line(g, [[0, -54], [0, 26]], p.dark, 2.5);
    curve(g, 0, 26, -16, 40, 0, 54, c, 4);
  },
  tree(g, c, p) {
    rect(g, -12, 10, 24, 78, p.wood);
    line(g, [[0, 30], [-32, 0]], p.wood, 10);
    for (const [x, y, r] of [[-38, -14, 36], [36, -18, 38], [0, -46, 42], [-4, -2, 40]]) disc(g, x, y, r, c);
    for (const [x, y] of [[-40, -28], [-8, -60], [30, -34], [12, -6], [-22, 2]]) disc(g, x, y, 6, p.brown);
  },
  palm(g, c, p) {
    curve(g, 6, 92, -14, 20, 0, -40, p.wood, 17);
    for (let y = 70; y > -30; y -= 18) line(g, [[-9, y - 10], [6, y - 13]], p.brown, 3);
    for (const [ex, ey, cx, cy] of [[-58, -26, -34, -82], [58, -30, 30, -84], [-44, -76, -12, -84], [46, -72, 16, -86], [-4, -92, 10, -70]]) curve(g, 0, -42, cx, cy, ex, ey, c, 15);
    disc(g, -8, -34, 9, p.brown); disc(g, 8, -34, 9, p.brown);
  },
  hut(g, c, p) {
    rect(g, -55, -8, 110, 72, p.c6);
    poly(g, [[-75, 0], [0, -64], [75, 0]], c);
    for (let x = -52; x <= 52; x += 26) line(g, [[x, -3], [x * 0.3, -46]], p.brown, 3);
    rect(g, -17, 18, 34, 46, p.brown);
    rect(g, -44, 12, 20, 20, p.wood);
    rect(g, 24, 12, 20, 20, p.wood);
  },
  house(g, c, p) {
    rect(g, -78, -55, 156, 140, c);
    rect(g, -90, -68, 180, 17, p.brown);
    for (const x of [-52, 18]) {
      rect(g, x, -34, 34, 38, p.wood);
      line(g, [[x + 17, -34], [x + 17, 4]], p.c6, 3);
      line(g, [[x, -15], [x + 34, -15]], p.c6, 3);
    }
    rect(g, -20, 28, 40, 57, p.dark);
    disc(g, 0, 28, 20, p.dark);
    for (let x = -70; x <= 70; x += 20) disc(g, x, -45, 4, p.c2);
  },
  cow(g, c, p) {
    for (const x of [-38, -18, 14, 32]) rect(g, x, 8, 11, 37, c);
    oval(g, -6, 2, 48, 27, c);
    oval(g, -20, -4, 16, 13, p.brown);
    oval(g, 12, 10, 12, 9, p.brown);
    curve(g, -52, -4, -68, 8, -60, 32, c, 6);
    oval(g, 44, -18, 19, 21, c);
    oval(g, 50, -6, 12, 10, p.wallA);
    curve(g, 36, -36, 30, -44, 36, -45, p.wood, 6);
    curve(g, 52, -36, 62, -44, 56, -45, p.wood, 6);
    disc(g, 45, -23, 3, p.dark);
  },
  elephant(g, c, p) {
    for (const x of [-52, -24, 12, 38]) rect(g, x, 14, 20, 51, c);
    oval(g, -10, -4, 66, 46, c);
    disc(g, 46, -22, 34, c);
    curve(g, 66, -14, 88, 30, 68, 50, c, 17);
    oval(g, 30, -18, 20, 30, p.wallA);
    g.globalAlpha = 0.5; oval(g, 30, -18, 20, 30, c); g.globalAlpha = 1;
    curve(g, 62, 4, 74, 16, 82, 8, p.white, 6);
    disc(g, 56, -30, 4, p.dark);
    poly(g, [[-40, -46], [12, -48], [16, -8], [-44, -8]], p.c2);
    for (let x = -34; x <= 8; x += 14) disc(g, x, -12, 4, p.c0);
    curve(g, -74, -6, -86, 10, -80, 28, c, 5);
  },
  peacock(g, c, p) {
    for (let i = 0; i < 7; i += 1) {
      const a = Math.PI * (1.05 + i * 0.15);
      const x = -6 + Math.cos(a) * 45;
      const y = 14 + Math.sin(a) * 52;
      line(g, [[-6, 14], [x, y]], p.leaf, 9);
      disc(g, x, y, 11, p.c7); disc(g, x, y, 6, p.c2); disc(g, x, y, 3, p.dark);
    }
    oval(g, 2, 20, 20, 22, c);
    curve(g, 8, 8, 30, -8, 26, -30, c, 12);
    disc(g, 27, -30, 10, c);
    poly(g, [[35, -32], [50, -27], [35, -24]], p.c2);
    for (const x of [20, 28, 36]) { line(g, [[27, -40], [x, -48]], p.dark, 2); disc(g, x, -48, 2.5, c); }
    line(g, [[-2, 40], [-4, 48]], p.wood, 4); line(g, [[10, 40], [12, 48]], p.wood, 4);
    disc(g, 29, -32, 2, p.white);
  },
  pot(g, c, p) {
    oval(g, 0, 8, 29, 27, c);
    rect(g, -13, -27, 26, 14, c);
    oval(g, 0, -28, 19, 6, c);
    oval(g, 0, -29, 12, 3, p.dark);
    line(g, [[-27, 3], [-16, 10], [-5, 3], [6, 10], [17, 3], [27, 10]], p.white, 4);
    oval(g, -12, -2, 5, 10, 'color-mix(in srgb, white 30%, transparent)', 0.4);
  },
  basket(g, c, p) {
    for (const [x, y] of [[-26, -8], [0, -18], [26, -8], [-12, -2], [13, -2]]) disc(g, x, y, 17, c);
    for (const [x, y] of [[-30, -14], [-4, -24], [22, -14]]) disc(g, x, y, 4, p.white);
    poly(g, [[-48, 0], [48, 0], [34, 36], [-34, 36]], p.wood);
    for (let y = 9; y < 36; y += 10) line(g, [[-42, y], [42, y]], p.brown, 3);
  },
  diya(g, c, p) {
    oval(g, 0, -9, 9, 18, p.c2);
    oval(g, 0, -5, 4, 9, p.white);
    g.beginPath(); g.moveTo(-31, 5); g.quadraticCurveTo(0, 46, 31, 5); g.closePath(); g.fillStyle = c; g.fill();
    oval(g, 0, 5, 31, 7, p.brown);
    for (const x of [-14, 0, 14]) disc(g, x, 18, 3, p.white);
  },
  lantern(g, c, p) {
    line(g, [[0, -50], [0, -34]], p.dark, 3);
    rect(g, -15, -36, 30, 9, p.c2);
    oval(g, 0, -5, 28, 25, c);
    for (const x of [-12, 0, 12]) curve(g, x * 0.5, -29, x * 2.1, -5, x * 0.5, 19, p.c6, 2.5);
    rect(g, -15, 18, 30, 8, p.c2);
    for (const x of [-10, 0, 10]) line(g, [[x, 27], [x, 48]], c, 4);
  },
  firework(g, c, p) {
    for (let i = 0; i < 14; i += 1) {
      const a = (i * Math.PI) / 7;
      line(g, [[Math.cos(a) * 16, Math.sin(a) * 16], [Math.cos(a) * 48, Math.sin(a) * 48]], c, 6);
      disc(g, Math.cos(a) * 55, Math.sin(a) * 55, 4.5, c);
      disc(g, Math.cos(a + 0.22) * 30, Math.sin(a + 0.22) * 30, 3, p.white);
    }
    disc(g, 0, 0, 8, p.c2);
  },
  flower(g, c, p) {
    for (let i = 0; i < 7; i += 1) { const a = (i * Math.PI * 2) / 7; disc(g, Math.cos(a) * 17, Math.sin(a) * 17, 11, c); }
    disc(g, 0, 0, 11, p.c2);
    disc(g, 0, 0, 5, p.brown);
  },
  auto(g, c, p) {
    g.beginPath(); g.moveTo(-72, 30); g.lineTo(-72, -30); g.quadraticCurveTo(-70, -54, -40, -54); g.lineTo(20, -54);
    g.quadraticCurveTo(62, -40, 72, 8); g.lineTo(72, 30); g.closePath(); g.fillStyle = c; g.fill();
    rect(g, -58, -40, 46, 36, p.skyLow);
    poly(g, [[0, -40], [22, -40], [48, -6], [0, -6]], p.skyLow);
    rect(g, -72, -56, 94, 9, p.dark);
    rect(g, -72, 8, 144, 9, p.c2);
    for (const x of [-42, 44]) { disc(g, x, 34, 21, p.dark); disc(g, x, 34, 8, p.white); }
    disc(g, 66, 6, 6, p.c6);
  },
  stall(g, c, p) {
    for (const x of [-92, 84]) rect(g, x, -50, 8, 140, p.wood);
    rect(g, -96, 20, 192, 70, p.wood);
    rect(g, -104, 10, 208, 14, p.brown);
    for (let i = 0; i < 6; i += 1) {
      const x = -105 + i * 35;
      const f = i % 2 ? p.white : c;
      poly(g, [[x + 10 - i * 0.4, -95], [x + 45 - i * 4, -95], [x + 35, -45], [x, -45]], f);
      disc(g, x + 17.5, -45, 17.5, f);
    }
    for (let i = 0; i < 6; i += 1) disc(g, -70 + i * 28, -1, 12, [p.c0, p.c3, p.c2, p.c5, p.c1, p.c4][i]);
    for (const x of [-60, 0, 60]) rect(g, x - 18, 38, 36, 38, p.brown);
  },
  boat(g, c, p) {
    line(g, [[0, 20], [0, -44]], p.wood, 6);
    poly(g, [[4, -44], [50, 6], [4, 10]], c);
    poly(g, [[-4, -28], [-40, 8], [-4, 10]], p.white);
    poly(g, [[-64, 16], [64, 16], [42, 44], [-42, 44]], p.brown);
    line(g, [[-52, 27], [52, 27]], p.c2, 4);
  },
  fish(g, c, p) {
    oval(g, 6, 0, 24, 15, c);
    poly(g, [[-14, 0], [-31, -15], [-31, 15]], c);
    disc(g, 18, -4, 4, p.white); disc(g, 19, -4, 2, p.dark);
    curve(g, 6, -10, -2, 0, 6, 10, p.white, 2.5);
  },
  balloon(g, c, p) {
    oval(g, 0, -17, 33, 39, c);
    poly(g, [[0, 20], [-7, 29], [7, 29]], c);
    curve(g, 0, 28, 14, 40, -3, 55, p.dark, 2);
    oval(g, -13, -30, 7, 13, 'color-mix(in srgb, white 40%, transparent)', 0.5);
  },
  sweets(g, c, p) {
    rect(g, -44, -4, 88, 34, c);
    rect(g, -44, -4, 88, 8, p.brown);
    for (const [x, y] of [[-26, -10], [0, -10], [26, -10], [-13, -22], [13, -22]]) { disc(g, x, y, 13, p.c2); disc(g, x - 3, y - 4, 3, p.c6); }
    line(g, [[-44, 18], [44, 18]], p.white, 4);
  },
  petal(g, c, p) {
    g.beginPath(); g.moveTo(0, -42); g.quadraticCurveTo(36, 2, 0, 42); g.quadraticCurveTo(-36, 2, 0, -42); g.fillStyle = c; g.fill();
    g.strokeStyle = p.white; g.lineWidth = 3; g.stroke();
    line(g, [[0, -24], [0, 22]], p.white, 2.5);
    disc(g, 0, 28, 4, p.white);
  },
  paisley(g, c, p) {
    g.beginPath(); g.moveTo(4, -41);
    g.bezierCurveTo(10, -16, 32, -6, 29, 16); g.bezierCurveTo(26, 46, -28, 48, -29, 14);
    g.bezierCurveTo(-29, -14, 6, -14, 4, -41); g.fillStyle = c; g.fill();
    g.strokeStyle = p.c6; g.lineWidth = 3; g.stroke();
    disc(g, 0, 15, 13, p.c6); disc(g, 0, 15, 7, c);
  },
  mandala(g, c, p) {
    for (let i = 0; i < 12; i += 1) { const a = (i * Math.PI) / 6; oval(g, Math.cos(a) * 36, Math.sin(a) * 36, 19, 9, i % 2 ? c : p.c6, a); }
    disc(g, 0, 0, 31, c);
    for (let i = 0; i < 8; i += 1) { const a = (i * Math.PI) / 4; disc(g, Math.cos(a) * 21, Math.sin(a) * 21, 5, p.white); }
    disc(g, 0, 0, 11, p.c2);
  },
};

// ---- backgrounds ---------------------------------------------------------------------------------
function sky(g, a, b, h) {
  const grad = g.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, a);
  grad.addColorStop(1, b);
  rect(g, 0, 0, W, h, grad);
}

function speckle(g, r, colour, count, y0, y1, size) {
  g.globalAlpha = 0.55;
  for (let i = 0; i < count; i += 1) disc(g, r() * W, y0 + r() * (y1 - y0), 1 + r() * size, colour);
  g.globalAlpha = 1;
}

function ridge(g, r, y, amp, colour) {
  g.beginPath();
  g.moveTo(0, H);
  g.lineTo(0, y);
  let x = 0;
  while (x < W) {
    const nx = x + 130 + r() * 130;
    g.quadraticCurveTo((x + nx) / 2, y - amp * (0.3 + r()), nx, y + (r() - 0.5) * amp * 0.5);
    x = nx;
  }
  g.lineTo(x, H);
  g.fillStyle = colour;
  g.fill();
}

function bunting(g, p, y) {
  const colours = [p.c0, p.c2, p.c3, p.c4, p.c5, p.c1];
  curve(g, 0, y, W / 2, y + 46, W, y, p.dark, 3);
  for (let i = 0; i < 30; i += 1) {
    const t = (i + 0.5) / 30;
    const x = t * W;
    const yy = y + 4 * t * (1 - t) * 23;
    poly(g, [[x - 16, yy], [x + 16, yy], [x, yy + 32]], colours[i % colours.length]);
  }
}

const BACK = {
  village(g, p, r) {
    sky(g, p.skyDay, p.skyLow, 520);
    ridge(g, r, 350, 120, p.hill);
    ridge(g, r, 420, 70, p.hill2);
    rect(g, 0, 455, W, H - 455, p.field);
    speckle(g, r, p.leaf, 700, 462, 750, 4);
    for (let i = 0; i < 9; i += 1) line(g, [[r() * W, 460], [r() * W, 750]], p.earth, 2);
    rect(g, 0, 752, W, H - 752, p.water);
    for (let i = 0; i < 90; i += 1) { const x = r() * W; const y = 765 + r() * 125; line(g, [[x, y], [x + 20 + r() * 30, y]], p.skyLow, 3); }
  },
  market(g, p, r) {
    sky(g, p.skyDay, p.skyDusk, 260);
    const walls = [p.wallA, p.wallB, p.wallC, p.wallD];
    for (let x = 0, i = 0; x < W; i += 1) {
      const w = 130 + r() * 90;
      const top = 150 + r() * 90;
      rect(g, x, top, w, 520 - top, walls[i % 4]);
      rect(g, x, top, w, 12, p.wood);
      for (let wx = x + 20; wx < x + w - 45; wx += 58) for (let wy = top + 34; wy < 440; wy += 80) { rect(g, wx, wy, 30, 40, p.wood); disc(g, wx + 15, wy, 15, p.wood); }
      x += w;
    }
    rect(g, 0, 510, W, H - 510, p.road);
    for (let y = 530, k = 0; y < H; y += 44, k += 1) for (let x = (k % 2) * -40; x < W; x += 80) rect(g, x + 2, y + 2, 76, 40, 'color-mix(in srgb, black 7%, transparent)');
    speckle(g, r, p.earth, 500, 515, H, 4);
    bunting(g, p, 196);
  },
  diwali(g, p, r) {
    sky(g, p.night, p.nightLow, 600);
    speckle(g, r, p.white, 260, 0, 420, 2.4);
    for (let x = 0; x < W;) { const w = 70 + r() * 90; const top = 360 + r() * 100; rect(g, x, top, w - 4, 600 - top, p.dark); for (let i = 0; i < 6; i += 1) rect(g, x + 8 + r() * (w - 30), top + 10 + r() * (560 - top), 10, 13, p.c2); x += w; }
    bunting(g, p, 368);
    rect(g, 0, 578, W, H - 578, p.floor);
    for (let y = 578; y < H; y += 54) line(g, [[0, y], [W, y]], p.dark, 2);
    for (let x = -200; x < W + 200; x += 110) line(g, [[600 + (x - 600) * 0.7, 578], [x, H]], p.dark, 2);
    speckle(g, r, p.wood, 300, 585, H, 3);
  },
  kites(g, p, r) {
    sky(g, p.skyDay, p.skyDusk, 700);
    for (let i = 0; i < 22; i += 1) curve(g, r() * W, 80 + r() * 460, r() * W, 650, r() * W, 720, p.white, 1.5);
    ridge(g, r, 620, 40, p.wallB);
    for (let x = 0; x < W;) { const w = 80 + r() * 90; const top = 620 + r() * 80; rect(g, x, top, w - 3, H - top, [p.wallA, p.wallC, p.wallD][Math.floor(r() * 3)]); rect(g, x, top, w - 3, 9, p.wood); x += w; }
    rect(g, 0, 790, W, H - 790, p.road);
    speckle(g, r, p.brown, 260, 795, H, 3);
  },
  rangoli(g, p, r) {
    rect(g, 0, 0, W, H, p.floor);
    for (let y = 0; y < H; y += 100) for (let x = 0; x < W; x += 100) if (((x + y) / 100) % 2) rect(g, x, y, 100, 100, p.floor2);
    speckle(g, r, p.wood, 700, 0, H, 3);
    const rings = [[440, p.c5], [380, p.night], [300, p.leafDark], [200, p.brown], [110, p.c0]];
    for (const [radius, colour] of rings) oval(g, W / 2, H / 2, radius * 1.12, radius, colour);
    for (const [radius] of rings) {
      const count = Math.round(radius / 6);
      for (let i = 0; i < count; i += 1) { const a = (i / count) * Math.PI * 2; disc(g, W / 2 + Math.cos(a) * radius * 1.09, H / 2 + Math.sin(a) * (radius - 9), 5, i % 2 ? p.white : p.c2); }
    }
    for (const [x, y] of [[0, 0], [W, 0], [0, H], [W, H]]) for (let k = 4; k > 0; k -= 1) disc(g, x, y, k * 42, [p.c2, p.c7, p.c1, p.c6][k - 1]);
  },
};

// Paints the whole scene so that it fills `width` canvas pixels.
export function paintScene(g, scene, width) {
  const p = palette();
  g.save();
  g.scale(width / W, width / W);
  BACK[scene.theme](g, p, rand(scene.n));
  for (const it of scene.items) {
    const colour = p[`c${it[4]}`];
    g.save();
    g.translate(it[1], it[2]);
    if (it[5]) g.rotate((it[5] * Math.PI) / 180);
    g.scale(it[3] / 100, it[3] / 100);
    DRAW[KINDS[it[0]]](g, colour, p);
    g.restore();
  }
  g.restore();
}

export function sceneCanvas(scene, width) {
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(width));
  cv.height = Math.max(1, Math.round((width * H) / W));
  paintScene(cv.getContext('2d'), scene, cv.width);
  return cv;
}
