// Realism kit: the texture generators, shared by the worker (texWorker.js) and the main-thread
// fallback in textures.js. Pure apart from drawing: draw(name, makeCanvas) returns a canvas holding
// one seamless neutral tile (white = catches light, black = dips, transparent = untouched), so it
// lies over any token colour.

export const TEXTURE_NAMES = ['grain', 'fibre', 'paper', 'brush', 'stone', 'water', 'speck'];
export const TEXTURE_SIZE = { grain: 256, fibre: 128, paper: 128, brush: 128, stone: 128, water: 128, speck: 96 };

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Periodic value noise: px x py lattice cells wrap around the tile, so the tile repeats seamlessly.
function lattice(px, py, rand) {
  const g = new Float32Array(px * py);
  for (let i = 0; i < g.length; i++) g[i] = rand();
  return (u, v) => {
    const x = u * px, y = v * py;
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const fx = x - x0, fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const xa = x0 % px, xb = (xa + 1) % px;
    const ya = y0 % py, yb = (ya + 1) % py;
    const a = g[ya * px + xa], b = g[ya * px + xb], c = g[yb * px + xa], d = g[yb * px + xb];
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
}

function fbm(seed, px, py, octaves) {
  const layers = [];
  const rand = rng(seed);
  for (let o = 0; o < octaves; o++) layers.push(lattice(px << o, py << o, rand));
  const norm = layers.reduce((s, _, i) => s + 0.5 ** (i + 1), 0);
  return (u, v) => {
    let sum = 0, amp = 0.5;
    for (let i = 0; i < layers.length; i++) { sum += layers[i](u, v) * amp; amp *= 0.5; }
    return sum / norm;
  };
}

// fn(u, v) in [-1, 1]: positive lightens (white), negative darkens (black); alpha = |v| * strength.
function paint(makeCanvas, w, h, fn, strength) {
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(w, h);
  const d = img.data;
  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      let val = fn(x / w, v);
      val = val > 1 ? 1 : val < -1 ? -1 : val;
      const i = (y * w + x) * 4;
      const on = val > 0 ? 255 : 0;
      d[i] = on; d[i + 1] = on; d[i + 2] = on;
      d[i + 3] = (Math.abs(val) * strength * 255) | 0;
    }
  }
  ctx.putImageData(img, 0, 0);
  return { canvas: c, ctx };
}

const TAU = Math.PI * 2;

const GEN = {
  // Wood: long fibres along x, broad growth bands and thin dark late-wood lines, all bent by a
  // slow wave so the figure looks sawn, not printed.
  grain(mk) {
    const S = TEXTURE_SIZE.grain;
    const bend = fbm(11, 2, 2, 3);
    const streak = fbm(12, 2, 64, 2);
    const wob = fbm(13, 4, 16, 2);
    return paint(mk, S, S, (u, v) => {
      const b = bend(u, v);
      const band = Math.sin((v * 5 + b * 1.4) * TAU);
      const line = Math.pow(Math.abs(Math.sin((v * 34 + b * 3 + wob(u, v) * 0.5) * Math.PI)), 26);
      return (streak(u, v) - 0.5) * 1.0 + band * 0.16 - line * 0.6;
    }, 0.4).canvas;
  },
  // Felt: an even, fine nap with a few stray fibres. No blotches: felt is uniform cloth.
  fibre(mk) {
    const S = TEXTURE_SIZE.fibre;
    const n = fbm(21, 64, 64, 1);
    const m = fbm(22, 16, 16, 1);
    const { canvas, ctx } = paint(mk, S, S, (u, v) => (n(u, v) - 0.5) * 1.4 + (m(u, v) - 0.5) * 0.35, 0.17);
    const r = rng(23);
    ctx.lineWidth = 0.5;
    for (let i = 0; i < 140; i++) {
      const x = r() * S, y = r() * S, a = r() * TAU, l = 2 + r() * 4;
      ctx.strokeStyle = r() > 0.5 ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.1)';
      for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
        ctx.beginPath();
        ctx.moveTo(x + ox, y + oy);
        ctx.quadraticCurveTo(x + ox + Math.cos(a + 0.6) * l * 0.5, y + oy + Math.sin(a + 0.6) * l * 0.5, x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l);
        ctx.stroke();
      }
    }
    return canvas;
  },
  // Paper / card stock: soft mottling and a faint tooth.
  paper(mk) {
    const S = TEXTURE_SIZE.paper;
    const m = fbm(31, 4, 4, 3);
    const tooth = fbm(32, 64, 64, 1);
    return paint(mk, S, S, (u, v) => (m(u, v) - 0.5) * 0.9 + (tooth(u, v) - 0.5) * 0.8, 0.16).canvas;
  },
  // Brushed metal: very long horizontal strokes.
  brush(mk) {
    const S = TEXTURE_SIZE.brush;
    const n = fbm(41, 1, 128, 1);
    const fine = fbm(42, 4, 128, 1);
    return paint(mk, S, S, (u, v) => (n(u, v) - 0.5) * 1.6 + (fine(u, v) - 0.5) * 0.8, 0.26).canvas;
  },
  // Stone: layered blotches with thin veins.
  stone(mk) {
    const S = TEXTURE_SIZE.stone;
    const n = fbm(51, 3, 3, 4);
    const w = fbm(52, 2, 2, 2);
    const grit = fbm(53, 48, 48, 1);
    return paint(mk, S, S, (u, v) => {
      const vein = 1 - Math.min(1, Math.abs(Math.sin((u * 2 + v * 3 + w(u, v) * 2.2) * Math.PI)) * 14);
      return (n(u, v) - 0.5) * 1.4 + (grit(u, v) - 0.5) * 0.5 + Math.max(0, vein) * 0.8;
    }, 0.3).canvas;
  },
  // Water: bright caustic ridges only.
  water(mk) {
    const S = TEXTURE_SIZE.water;
    const a = fbm(61, 3, 3, 3);
    const b = fbm(62, 4, 4, 2);
    return paint(mk, S, S, (u, v) => {
      const r1 = 1 - Math.abs(a(u, v) - 0.5) * 9;
      const r2 = 1 - Math.abs(b(u, v) - 0.5) * 9;
      return Math.max(0, r1) * 0.7 + Math.max(0, r2) * 0.5 - 0.06;
    }, 0.4).canvas;
  },
  // Speckle: sparse grit for plastic and painted surfaces.
  speck(mk) {
    const S = TEXTURE_SIZE.speck;
    const n = fbm(71, 48, 48, 1);
    return paint(mk, S, S, (u, v) => {
      const x = n(u, v);
      return x > 0.82 ? 0.9 : x < 0.16 ? -0.8 : 0;
    }, 0.14).canvas;
  },
};

export function draw(name, makeCanvas) {
  return GEN[name](makeCanvas);
}
