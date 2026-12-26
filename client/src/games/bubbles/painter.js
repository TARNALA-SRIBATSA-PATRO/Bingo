// Bubble Pop canvas painter: glass marbles hanging from a brass rail with a marigold garland, over a
// night-time festival backdrop of lantern glows. Static parts (backdrop, frame, launcher base, rail
// and garland, marble sprites) are drawn once per resize to offscreen canvases; the hanging marbles
// are drawn to their own layer only when the grid changes. Per frame: a few drawImage calls, the
// shot, the guide dots and pooled particles (no allocations in the frame loop).
//
// Lite mode or reduced motion: flat marbles, no particles, no trails and no shake.
import { readPalette, pieceColours, css, mix, light, shade } from '../arcade/palette.js';
import {
  R, COLS, ROWS, RH, FW, FH, SX, SY, LINE_Y, LOSE, AIM_MAX, trace, lowest, dropEvery, pushEvery,
} from '../../../../games/bubbles/sim.js';

const HUD = 44;
export const NEXT_X = SX - 3.7;
export const NEXT_Y = SY + 0.55;
const NEXT_SCALE = 0.72;
const GLIDE_MS = 200;
const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t));
const DASH = [5, 5];
const NODASH = [];

function layer(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
}

export function createPainter(canvas) {
  const ctx = canvas.getContext('2d');
  let W = 1; let H = 1; let DPR = 1; let LITE = false;
  let s = 10; let ox = 0; let oy = HUD;
  let P = null; let COL = null;
  let bg = null; let rail = null; let sprites = []; let shadow = null; let gridL = null;
  let sprPx = 0; let sprPad = 0;
  const str = {};
  // Grid layer cache.
  const lastG = new Int8Array(ROWS * COLS).fill(-1);
  let lastPar = -1; let lastCy = -1; let lastSkip = -2; let danger = false;
  // Animations.
  let yFrom = 0; let yT0 = -1e9;       // rows of offset gliding to 0 (rail drop, new row)
  let fadeT0 = -1e9;                   // a new level fades in
  let reloadT = -1e9; let swapT = -1e9; let recoilT = -1e9; let overT = -1e9;
  let settleI = -1; let settleDx = 0; let settleDy = 0; let settleT = -1e9;
  let reduceNow = false;
  // Pools: particles [x, y, vx, vy, life, max, col, size], falling marbles [x, y, vx, vy, col, t0],
  // pop rings [x, y, col, t0].
  const NP = 360; const PP = new Float32Array(NP * 8); let pN = 0;
  const NF = 160; const FP = new Float64Array(NF * 6); let fN = 0;
  const NR = 96; const RP = new Float64Array(NR * 4); let rN = 0;
  // Guide.
  const GP = new Float64Array(16); let gN = 0;
  const TOUT = [0, 0, 0, 0];
  const onBounce = (x, y) => { if (gN < 14) { GP[gN++] = x; GP[gN++] = y; } };

  const X = (u) => ox + u * s;
  const Y = (u) => oy + u * s;

  function buildSprites() {
    const r = R * s;
    sprPad = Math.ceil(r * 0.35) + 2;
    sprPx = 2 * r + 2 * sprPad;
    sprites = COL.map((c) => {
      const cv = layer(sprPx * DPR, sprPx * DPR);
      const g = cv.getContext('2d');
      g.scale(DPR, DPR);
      g.translate(sprPx / 2, sprPx / 2);
      if (LITE) {
        g.fillStyle = css(c.base);
        g.beginPath(); g.arc(0, 0, r - 0.5, 0, Math.PI * 2); g.fill();
        g.strokeStyle = css(c.lo, 0.7); g.lineWidth = 1; g.stroke();
        g.fillStyle = 'rgba(255,255,255,0.55)';
        g.beginPath(); g.arc(-r * 0.35, -r * 0.4, r * 0.18, 0, Math.PI * 2); g.fill();
        return cv;
      }
      // Body: lit from the upper left, deep at the rim.
      let gr = g.createRadialGradient(-r * 0.35, -r * 0.42, r * 0.08, 0, 0, r * 1.05);
      gr.addColorStop(0, css(light(c.base, 0.6)));
      gr.addColorStop(0.42, css(c.base));
      gr.addColorStop(0.85, css(shade(c.base, 0.35)));
      gr.addColorStop(1, css(shade(c.base, 0.55)));
      g.fillStyle = gr;
      g.beginPath(); g.arc(0, 0, r - 0.4, 0, Math.PI * 2); g.fill();
      // Light gathered at the bottom right, as in a lit glass ball.
      gr = g.createRadialGradient(r * 0.32, r * 0.45, 0, r * 0.32, r * 0.45, r * 0.62);
      gr.addColorStop(0, css(light(c.base, 0.5), 0.7));
      gr.addColorStop(1, css(light(c.base, 0.5), 0));
      g.fillStyle = gr;
      g.beginPath(); g.arc(0, 0, r - 0.4, 0, Math.PI * 2); g.fill();
      // The coloured twist inside the marble.
      g.save();
      g.beginPath(); g.arc(0, 0, r * 0.86, 0, Math.PI * 2); g.clip();
      g.strokeStyle = css(light(c.base, 0.35), 0.55);
      g.lineWidth = Math.max(1, r * 0.16);
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(-r * 0.55, r * 0.35);
      g.bezierCurveTo(-r * 0.1, -r * 0.25, r * 0.15, r * 0.5, r * 0.6, -r * 0.2);
      g.stroke();
      g.strokeStyle = css(shade(c.base, 0.3), 0.45);
      g.lineWidth = Math.max(1, r * 0.08);
      g.beginPath();
      g.moveTo(-r * 0.45, r * 0.5);
      g.bezierCurveTo(-r * 0.05, -r * 0.05, r * 0.2, r * 0.62, r * 0.62, 0);
      g.stroke();
      g.restore();
      // Rim and highlights.
      g.strokeStyle = css(shade(c.base, 0.65), 0.55);
      g.lineWidth = 1;
      g.beginPath(); g.arc(0, 0, r - 0.6, 0, Math.PI * 2); g.stroke();
      g.save();
      g.translate(-r * 0.38, -r * 0.45);
      g.rotate(-0.6);
      gr = g.createRadialGradient(0, 0, 0, 0, 0, r * 0.32);
      gr.addColorStop(0, 'rgba(255,255,255,0.95)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.scale(1, 0.6);
      g.beginPath(); g.arc(0, 0, r * 0.32, 0, Math.PI * 2); g.fill();
      g.restore();
      g.fillStyle = 'rgba(255,255,255,0.3)';
      g.beginPath(); g.arc(r * 0.45, r * 0.42, r * 0.08, 0, Math.PI * 2); g.fill();
      return cv;
    });
    shadow = layer(sprPx * DPR, sprPx * DPR);
    const g = shadow.getContext('2d');
    g.scale(DPR, DPR);
    g.translate(sprPx / 2, sprPx / 2);
    const gr = g.createRadialGradient(0, 0, r * 0.2, 0, 0, r * 1.15);
    gr.addColorStop(0, 'rgba(0,0,0,0.42)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.beginPath(); g.arc(0, 0, r * 1.15, 0, Math.PI * 2); g.fill();
  }

  function buildBackground() {
    bg = layer(W * DPR, H * DPR);
    const g = bg.getContext('2d');
    g.scale(DPR, DPR);
    let gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, css(shade(P.bg, 0.25)));
    gr.addColorStop(1, css(mix(P.bg, P.info, 0.1)));
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);
    // Distant lantern glows.
    if (!LITE) {
      let seed = 12345;
      const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
      for (let k = 0; k < 26; k++) {
        const x = rnd() * W; const y = rnd() * H; const rr = 10 + rnd() * 38;
        const c = rnd() < 0.5 ? P.brass : mix(P.bad, P.brass, 0.5);
        gr = g.createRadialGradient(x, y, 0, x, y, rr);
        gr.addColorStop(0, css(c, 0.16));
        gr.addColorStop(1, css(c, 0));
        g.fillStyle = gr;
        g.fillRect(x - rr, y - rr, rr * 2, rr * 2);
      }
    }
    // Frame: brass side posts and a wooden shelf for the launcher.
    const fx = X(0); const fy = Y(0); const fw = FW * s; const fh = FH * s;
    const post = Math.max(4, 0.38 * s);
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.fillRect(fx - post + 3, fy + 4, fw + post * 2, fh);
    gr = g.createLinearGradient(0, fy, 0, fy + fh);
    gr.addColorStop(0, css(shade(P.surface, 0.45)));
    gr.addColorStop(1, css(shade(mix(P.surface, P.info, 0.15), 0.3)));
    g.fillStyle = gr;
    g.fillRect(fx, fy, fw, fh);
    // A faint rangoli in the glass.
    if (!LITE) {
      const cx = X(FW / 2); const cy = Y(LINE_Y * 0.55);
      g.strokeStyle = css(P.line, 0.18);
      g.lineWidth = 1;
      for (let ring = 1; ring <= 3; ring++) {
        const rr = ring * 2.4 * s;
        const n = 8 * ring;
        for (let k = 0; k < n; k++) {
          const a = (k / n) * Math.PI * 2;
          g.beginPath();
          g.ellipse(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, 0.75 * s, 0.32 * s, a, 0, Math.PI * 2);
          g.stroke();
        }
      }
    }
    const brass = (x, y, w, h, horiz) => {
      const gg = horiz ? g.createLinearGradient(0, y, 0, y + h) : g.createLinearGradient(x, 0, x + w, 0);
      gg.addColorStop(0, css(P['brass-deep']));
      gg.addColorStop(0.45, css(light(P.brass, 0.35)));
      gg.addColorStop(1, css(shade(P['brass-deep'], 0.3)));
      g.fillStyle = gg;
      g.fillRect(x, y, w, h);
    };
    brass(fx - post, fy, post, fh, false);
    brass(fx + fw, fy, post, fh, false);
    // Shelf.
    const sy = Y(LINE_Y + 0.9);
    gr = g.createLinearGradient(0, sy, 0, fy + fh);
    gr.addColorStop(0, css(shade(P['brass-deep'], 0.45)));
    gr.addColorStop(1, css(shade(P['brass-deep'], 0.7)));
    g.fillStyle = gr;
    g.fillRect(fx, sy, fw, fy + fh - sy);
    g.fillStyle = css(light(P.brass, 0.2), 0.5);
    g.fillRect(fx, sy, fw, 1);
    brass(fx - post, fy + fh - post * 0.6, fw + post * 2, post * 0.6, true);
    // Launcher base: a brass diya-like bowl and the cup for the next marble.
    const lx = X(SX); const ly = Y(SY);
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.beginPath(); g.ellipse(lx + 2, ly + 1.15 * s, 1.9 * s, 0.45 * s, 0, 0, Math.PI * 2); g.fill();
    gr = g.createLinearGradient(lx - 1.7 * s, 0, lx + 1.7 * s, 0);
    gr.addColorStop(0, css(P['brass-deep']));
    gr.addColorStop(0.4, css(light(P.brass, 0.4)));
    gr.addColorStop(1, css(shade(P['brass-deep'], 0.25)));
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(lx - 1.75 * s, ly + 0.15 * s);
    g.quadraticCurveTo(lx, ly + 1.75 * s, lx + 1.75 * s, ly + 0.15 * s);
    g.closePath();
    g.fill();
    g.strokeStyle = css(light(P.brass, 0.5), 0.8);
    g.lineWidth = 1;
    g.beginPath(); g.moveTo(lx - 1.75 * s, ly + 0.15 * s); g.lineTo(lx + 1.75 * s, ly + 0.15 * s); g.stroke();
    const nx = X(NEXT_X); const ny = Y(NEXT_Y);
    g.fillStyle = css(shade(P['brass-deep'], 0.2));
    g.beginPath(); g.ellipse(nx, ny + 0.55 * s, 1.0 * s, 0.32 * s, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = css(light(P.brass, 0.3), 0.7);
    g.stroke();
  }

  // Rail with a marigold garland, field-wide.
  function buildRail() {
    const rw = FW * s; const rh = 1.25 * s;
    rail = layer(rw * DPR, rh * DPR);
    const g = rail.getContext('2d');
    g.scale(DPR, DPR);
    const bar = Math.max(4, 0.42 * s);
    const gr = g.createLinearGradient(0, 0, 0, bar);
    gr.addColorStop(0, css(light(P.brass, 0.45)));
    gr.addColorStop(0.5, css(P.brass));
    gr.addColorStop(1, css(shade(P['brass-deep'], 0.35)));
    g.fillStyle = gr;
    g.fillRect(0, 0, rw, bar);
    if (LITE) return;
    const marigold = mix(P.bad, P.brass, 0.6);
    const leaf = shade(P.ok, 0.2);
    for (let k = 0; k < 2 * COLS; k++) {
      const x = (k + 0.5) * s;
      const sag = Math.sin(((k % 4) / 4) * Math.PI) * 0.22 * s;
      const y = bar + 0.18 * s + sag;
      g.fillStyle = css(k % 4 === 3 ? leaf : shade(marigold, 0.15));
      g.beginPath(); g.arc(x, y, 0.27 * s, 0, Math.PI * 2); g.fill();
      g.fillStyle = css(light(marigold, 0.3), 0.9);
      g.beginPath(); g.arc(x - 0.06 * s, y - 0.06 * s, 0.15 * s, 0, Math.PI * 2); g.fill();
    }
  }

  function cellIndexXY(par, cy, i, out) {
    const r = Math.floor(i / COLS);
    out[0] = (((r + par) & 1) ? 2 : 1) + 2 * (i % COLS);
    out[1] = (cy + r) * RH + R;
    return out;
  }
  const XY = [0, 0];

  function renderGrid(sim, skip) {
    const g = gridL.getContext('2d');
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    g.clearRect(0, 0, FW * s, FH * s);
    const half = sprPx / 2;
    const sOff = LITE ? 0 : 0.18 * s;
    for (let pass = LITE ? 1 : 0; pass < 2; pass++) {
      for (let i = 0; i < sim.g.length; i++) {
        const c = sim.g[i];
        if (!c || i === skip) continue;
        cellIndexXY(sim.par, sim.cy, i, XY);
        const x = XY[0] * s; const y = XY[1] * s;
        if (pass === 0) g.drawImage(shadow, x - half + sOff * 0.5, y - half + sOff, sprPx, sprPx);
        else g.drawImage(sprites[(c - 1) % sprites.length], x - half, y - half, sprPx, sprPx);
      }
    }
    for (let i = 0; i < sim.g.length; i++) lastG[i] = sim.g[i];
    lastPar = sim.par; lastCy = sim.cy; lastSkip = skip;
    danger = lowest(sim) >= LOSE - 2;
  }

  function gridChanged(sim, skip) {
    if (sim.par !== lastPar || sim.cy !== lastCy || skip !== lastSkip) return true;
    for (let i = 0; i < sim.g.length; i++) if (lastG[i] !== sim.g[i]) return true;
    return false;
  }

  function sprite(c, x, y, scale, alpha) {
    const d = sprPx * scale;
    if (alpha < 1) ctx.globalAlpha = alpha;
    ctx.drawImage(sprites[(c - 1) % sprites.length], x - d / 2, y - d / 2, d, d);
    if (alpha < 1) ctx.globalAlpha = 1;
  }

  function addParticle(x, y, vx, vy, life, col, size) {
    if (pN >= NP) return;
    const o = pN * 8;
    PP[o] = x; PP[o + 1] = y; PP[o + 2] = vx; PP[o + 3] = vy; PP[o + 4] = life; PP[o + 5] = life; PP[o + 6] = col; PP[o + 7] = size;
    pN++;
  }

  function aimOf(sim, ui, demo) {
    if (!demo && ui && (ui.aiming || ui.kb)) return ui.aim;
    return sim.la || 0;
  }

  const painter = {
    resize(w, h, dpr, lite) {
      W = w; H = h; DPR = Math.min(dpr || 1, 2.5); LITE = Boolean(lite);
      canvas.width = Math.round(W * DPR);
      canvas.height = Math.round(H * DPR);
      P = readPalette(canvas);
      COL = pieceColours(P);
      const availH = Math.max(50, H - HUD - 8);
      s = Math.max(4, Math.min((W - 16) / (FW + 1), availH / FH));
      ox = (W - FW * s) / 2;
      oy = HUD + Math.max(0, (availH - FH * s) / 2);
      str.line = css(P.bad, 0.5);
      str.lineHot = css(P.bad, 0.95);
      str.lineSoft = css(P.ink, 0.25);
      str.guide = css(light(P.ink, 0.3), 0.85);
      str.ring = css(P.ink, 0.5);
      str.panel = css(shade(P['brass-deep'], 0.55));
      str.slat = css(shade(P['brass-deep'], 0.3), 0.6);
      str.dot = css(light(P.brass, 0.4));
      str.dotOff = css(shade(P['brass-deep'], 0.5));
      str.bar = css(P.info, 0.85);
      str.barBg = css(shade(P.surface, 0.5), 0.8);
      str.barrel = css(light(P.brass, 0.25));
      str.barrelEdge = css(shade(P['brass-deep'], 0.4));
      str.white = 'rgba(255,255,255,0.9)';
      str.cols = COL.map((c) => css(light(c.base, 0.25)));
      buildSprites();
      buildBackground();
      buildRail();
      gridL = layer(FW * s * DPR, FH * s * DPR);
      lastPar = -1;
    },

    toBoard(x, y) { return [(x - ox) / s, (y - oy) / s]; },

    // Aim angle (milliradians) towards a canvas point, or null when it is not above the launcher.
    aimAt(x, y) {
      const dx = (x - X(SX)) / s;
      const dy = (Y(SY) - y) / s;
      if (dy < 0.6) return null;
      const a = Math.round(Math.atan2(dx, dy) * 1000);
      return a < -AIM_MAX ? -AIM_MAX : a > AIM_MAX ? AIM_MAX : a;
    },

    // True when the point is on the next marble (or the loaded one): tap to swap.
    onSwap(x, y) {
      const u = (x - ox) / s; const v = (y - oy) / s;
      const dn = (u - NEXT_X) * (u - NEXT_X) + (v - NEXT_Y) * (v - NEXT_Y);
      const dl = (u - SX) * (u - SX) + (v - SY) * (v - SY);
      return dn < 1.6 * 1.6 || dl < 1.1 * 1.1;
    },

    events(ev, now) {
      const red = reduceNow;
      for (let k = 0; k < ev.length; k++) {
        const e = ev[k];
        switch (e[0]) {
          case 'shoot': reloadT = now; recoilT = now; break;
          case 'swap': swapT = now; break;
          case 'stick': {
            cellIndexXY(e[6], e[5], e[1], XY);
            settleI = e[1]; settleDx = e[3] - XY[0]; settleDy = e[4] - XY[1]; settleT = now;
            break;
          }
          case 'bounce':
            if (!red && !LITE) for (let j = 0; j < 4; j++) addParticle(e[1] < FW / 2 ? 0.1 : FW - 0.1, e[2], (e[1] < FW / 2 ? 1 : -1) * (0.004 + Math.random() * 0.006), (Math.random() - 0.5) * 0.008, 260, 0, 0.12);
            break;
          case 'pop': {
            const list = e[1];
            for (let j = 0; j < list.length; j += 2) {
              cellIndexXY(e[3], e[2], list[j], XY);
              if (rN < NR) { const o = rN * 4; RP[o] = XY[0]; RP[o + 1] = XY[1]; RP[o + 2] = list[j + 1]; RP[o + 3] = now + j * 14; rN++; }
              if (!red && !LITE) {
                for (let q = 0; q < 6; q++) {
                  const a = Math.random() * Math.PI * 2; const sp = 0.004 + Math.random() * 0.01;
                  addParticle(XY[0], XY[1], Math.cos(a) * sp, Math.sin(a) * sp - 0.004, 420 + Math.random() * 260, list[j + 1], 0.1 + Math.random() * 0.14);
                }
              }
            }
            break;
          }
          case 'drop': {
            const list = e[1];
            for (let j = 0; j < list.length && fN < NF; j += 2) {
              cellIndexXY(e[3], e[2], list[j], XY);
              const o = fN * 6;
              FP[o] = XY[0]; FP[o + 1] = XY[1]; FP[o + 2] = (Math.random() - 0.5) * 0.006; FP[o + 3] = -0.004 - Math.random() * 0.006; FP[o + 4] = list[j + 1]; FP[o + 5] = now;
              fN++;
            }
            break;
          }
          case 'ceil':
          case 'push': {
            if (red) break;
            const cur = yFrom * (1 - ease((now - yT0) / (GLIDE_MS + 40)));
            yFrom = cur - 1; yT0 = now;
            break;
          }
          case 'clear': fadeT0 = now; settleI = -1; break;
          case 'over': overT = now; break;
          default: break;
        }
      }
    },

    draw(f) {
      const { sim, now, dt, ui, demo, watching } = f;
      const reduce = f.reduce || f.lite;
      reduceNow = reduce;
      if (ui && ui.rot && !demo) {
        ui.aim = Math.max(-AIM_MAX, Math.min(AIM_MAX, ui.aim + ui.rot * dt * 1.15));
      }
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      ctx.drawImage(bg, 0, 0, W, H);
      const sx = reduce ? 0 : f.shakeX || 0; const sy = reduce ? 0 : f.shakeY || 0;
      ctx.save();
      ctx.translate(sx, sy);
      // Field clip.
      ctx.save();
      ctx.beginPath();
      ctx.rect(X(0), Y(0), FW * s, FH * s);
      ctx.clip();

      // Glide of the rows (rail drop, new row): rows offset, easing to 0.
      const yo = reduce ? 0 : yFrom * (1 - ease((now - yT0) / (GLIDE_MS + 40)));
      const yoPx = yo * RH * s;

      // Panel above the rail once it has dropped.
      const railY = Y(sim.cy * RH) + yoPx;
      if (railY > Y(0)) {
        ctx.fillStyle = str.panel;
        ctx.fillRect(X(0), Y(0), FW * s, railY - Y(0));
        ctx.fillStyle = str.slat;
        for (let c = 1; c < COLS; c++) ctx.fillRect(X(c * 2), Y(0), 1, railY - Y(0));
      }

      // Hanging marbles.
      const settling = settleI >= 0 && now - settleT < 140 && !reduce && sim.g[settleI];
      const skip = settling ? settleI : -1;
      if (gridChanged(sim, skip)) renderGrid(sim, skip);
      const fade = now - fadeT0 < 360 ? ease((now - fadeT0) / 360) : 1;
      if (fade < 1) ctx.globalAlpha = fade;
      ctx.drawImage(gridL, X(0), Y(0) + yoPx, FW * s, FH * s);
      ctx.globalAlpha = 1;
      if (settling) {
        const k = 1 - ease((now - settleT) / 140);
        cellIndexXY(sim.par, sim.cy, settleI, XY);
        sprite(sim.g[settleI], X(XY[0] + settleDx * k), Y(XY[1] + settleDy * k) + yoPx, 1, 1);
      } else if (settleI >= 0 && now - settleT >= 140) settleI = -1;

      // Rail and its shot counter.
      let jit = 0;
      if (!reduce && sim.al && ((sim.md === 0 && sim.ds === 1) || (sim.md === 1 && sim.pt < 100))) jit = Math.sin(now / 28) * 1.2;
      ctx.drawImage(rail, X(0) + jit, railY - 1, FW * s, 1.25 * s);
      if (sim.md === 0) {
        const n = dropEvery(sim.lv);
        const gap = 0.7 * s;
        const x0 = X(FW / 2) - ((n - 1) * gap) / 2;
        for (let k = 0; k < n; k++) {
          ctx.fillStyle = k < sim.ds ? str.dot : str.dotOff;
          ctx.beginPath(); ctx.arc(x0 + k * gap + jit, railY + 0.2 * s, 0.13 * s, 0, Math.PI * 2); ctx.fill();
        }
      } else {
        const p = 1 - sim.pt / pushEvery(sim.pu);
        const bw = FW * s * 0.5; const bx = X(FW / 2) - bw / 2;
        ctx.fillStyle = str.barBg; ctx.fillRect(bx, railY + 0.12 * s, bw, 3);
        ctx.fillStyle = str.bar; ctx.fillRect(bx, railY + 0.12 * s, bw * Math.max(0, Math.min(1, p)), 3);
      }

      // The line.
      const pulse = danger && !reduce ? 0.5 + 0.5 * Math.sin(now / 160) : 0;
      ctx.strokeStyle = danger || now - overT < 1200 ? str.lineHot : str.line;
      ctx.globalAlpha = danger ? 0.55 + 0.45 * pulse : 1;
      ctx.lineWidth = danger ? 2 : 1.5;
      ctx.setLineDash(DASH);
      ctx.beginPath(); ctx.moveTo(X(0), Y(LINE_Y)); ctx.lineTo(X(FW), Y(LINE_Y)); ctx.stroke();
      ctx.setLineDash(NODASH);
      ctx.globalAlpha = 1;

      // Aim guide: dotted path with one wall bounce, and a ring where the marble would stick.
      const aim = aimOf(sim, ui, demo);
      const showGuide = !demo && !watching && f.phase === 'run' && sim.al && ui && (ui.aiming || ui.kb);
      if (showGuide) {
        gN = 0;
        GP[gN++] = SX; GP[gN++] = SY;
        const cell = trace(sim, aim, TOUT, onBounce);
        const bounces = (gN - 2) / 2;
        let end = gN;
        if (bounces >= 2) end = 6;
        else { GP[gN++] = TOUT[0]; GP[gN++] = TOUT[1]; end = gN; }
        ctx.fillStyle = str.cols[(sim.cu - 1) % str.cols.length];
        let carry = 0; let total = 0;
        for (let k = 2; k < end; k += 2) {
          const ax = GP[k - 2]; const ay = GP[k - 1]; const bx = GP[k]; const by = GP[k + 1];
          const len = Math.sqrt((bx - ax) * (bx - ax) + (by - ay) * (by - ay));
          let d = carry;
          for (; d < len; d += 0.85) {
            const t = d / len;
            ctx.globalAlpha = Math.max(0.2, 1 - (total + d) / 34);
            ctx.beginPath(); ctx.arc(X(ax + (bx - ax) * t), Y(ay + (by - ay) * t), Math.max(1.5, 0.14 * s), 0, Math.PI * 2); ctx.fill();
          }
          carry = d - len;
          total += len;
        }
        ctx.globalAlpha = 1;
        if (bounces <= 1 && cell >= 0 && cell < ROWS * COLS) {
          cellIndexXY(sim.par, sim.cy, cell, XY);
          ctx.strokeStyle = str.ring;
          ctx.lineWidth = 1.5;
          ctx.setLineDash(DASH);
          ctx.beginPath(); ctx.arc(X(XY[0]), Y(XY[1]) + yoPx, R * s * 0.92, 0, Math.PI * 2); ctx.stroke();
          ctx.setLineDash(NODASH);
        }
      }

      // The shot in flight, with a short trail.
      if (sim.sh) {
        const sh = sim.sh;
        const a = f.alpha || 0;
        let px = sh[0] + sh[2] * a; const py = sh[1] + sh[3] * a;
        if (px < R) px = 2 * R - px; else if (px > FW - R) px = 2 * (FW - R) - px;
        if (!reduce) {
          for (let k = 3; k >= 1; k--) {
            let tx = px - sh[2] * k * 0.9;
            if (tx < R) tx = 2 * R - tx; else if (tx > FW - R) tx = 2 * (FW - R) - tx;
            sprite(sh[4], X(tx), Y(py - sh[3] * k * 0.9), 1 - k * 0.12, 0.28 - k * 0.07);
          }
        }
        sprite(sh[4], X(px), Y(py), 1, 1);
      }

      // Pop rings and shards.
      for (let k = 0; k < rN; k++) {
        const o = k * 4;
        const e = (now - RP[o + 3]) / 260;
        if (e >= 1) { rN--; RP[o] = RP[rN * 4]; RP[o + 1] = RP[rN * 4 + 1]; RP[o + 2] = RP[rN * 4 + 2]; RP[o + 3] = RP[rN * 4 + 3]; k--; continue; }
        if (e < 0) { sprite(RP[o + 2], X(RP[o]), Y(RP[o + 1]), 1, 1); continue; }
        if (reduce) continue;
        sprite(RP[o + 2], X(RP[o]), Y(RP[o + 1]), 1 + e * 0.5, 1 - e);
        ctx.strokeStyle = str.cols[(RP[o + 2] - 1) % str.cols.length];
        ctx.globalAlpha = 1 - e;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(X(RP[o]), Y(RP[o + 1]), R * s * (1 + e * 0.9), 0, Math.PI * 2); ctx.stroke();
        ctx.globalAlpha = 1;
      }
      for (let k = 0; k < pN; k++) {
        const o = k * 8;
        PP[o + 4] -= dt;
        if (PP[o + 4] <= 0) { pN--; for (let q = 0; q < 8; q++) PP[o + q] = PP[pN * 8 + q]; k--; continue; }
        PP[o] += PP[o + 2] * dt; PP[o + 1] += PP[o + 3] * dt; PP[o + 3] += 0.00002 * dt;
        const life = PP[o + 4] / PP[o + 5];
        ctx.globalAlpha = life;
        ctx.fillStyle = PP[o + 6] ? str.cols[(PP[o + 6] - 1) % str.cols.length] : str.white;
        ctx.beginPath(); ctx.arc(X(PP[o]), Y(PP[o + 1]), PP[o + 7] * s * (0.5 + life * 0.5), 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Falling marbles (gravity), fading below the line.
      for (let k = 0; k < fN; k++) {
        const o = k * 6;
        FP[o] += FP[o + 2] * dt; FP[o + 1] += FP[o + 3] * dt; FP[o + 3] += 0.00006 * dt;
        if (FP[o] < R) { FP[o] = R; FP[o + 2] = -FP[o + 2] * 0.5; } else if (FP[o] > FW - R) { FP[o] = FW - R; FP[o + 2] = -FP[o + 2] * 0.5; }
        const out = FP[o + 1] > FH + 1 || reduce;
        if (out) { fN--; for (let q = 0; q < 6; q++) FP[o + q] = FP[fN * 6 + q]; k--; continue; }
        const a = FP[o + 1] > LINE_Y ? Math.max(0, 1 - (FP[o + 1] - LINE_Y) / 3) : 1;
        sprite(FP[o + 4], X(FP[o]), Y(FP[o + 1]), 1, a);
      }
      ctx.restore(); // field clip

      // Launcher: barrel pointing along the aim, the loaded marble and the next one.
      const lx = X(SX); const ly = Y(SY);
      const ang = aim / 1000;
      const rc = reduce ? 0 : Math.max(0, 1 - (now - recoilT) / 160) * 0.35 * s;
      const dx = Math.sin(ang); const dy = -Math.cos(ang);
      const len = 2.3 * s - rc;
      const wdt = 0.42 * s;
      ctx.fillStyle = str.barrelEdge;
      ctx.beginPath();
      ctx.moveTo(lx - dy * wdt, ly + dx * wdt);
      ctx.lineTo(lx + dx * len - dy * wdt * 0.45, ly + dy * len + dx * wdt * 0.45);
      ctx.lineTo(lx + dx * len + dy * wdt * 0.45, ly + dy * len - dx * wdt * 0.45);
      ctx.lineTo(lx + dy * wdt, ly - dx * wdt);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = str.barrel;
      ctx.beginPath();
      ctx.moveTo(lx - dy * wdt * 0.6, ly + dx * wdt * 0.6);
      ctx.lineTo(lx + dx * (len - 1) - dy * wdt * 0.25, ly + dy * (len - 1) + dx * wdt * 0.25);
      ctx.lineTo(lx + dx * (len - 1) + dy * wdt * 0.25, ly + dy * (len - 1) - dx * wdt * 0.25);
      ctx.lineTo(lx + dy * wdt * 0.6, ly - dx * wdt * 0.6);
      ctx.closePath(); ctx.fill();

      if (sim.al || sim.sh) {
        const nx = X(NEXT_X); const ny = Y(NEXT_Y);
        const tr = reduce ? 1 : ease((now - reloadT) / GLIDE_MS);
        const ts = reduce ? 1 : ease((now - swapT) / GLIDE_MS);
        if (ts < 1) {
          // Swap: the two marbles trade places along a shallow arc.
          const lift = Math.sin(ts * Math.PI) * 0.9 * s;
          sprite(sim.cu, nx + (lx - nx) * ts, ny + (ly - ny) * ts - lift, NEXT_SCALE + (1 - NEXT_SCALE) * ts, 1);
          sprite(sim.nx, lx + (nx - lx) * ts, ly + (ny - ly) * ts + lift * 0.5, 1 - (1 - NEXT_SCALE) * ts, 1);
        } else {
          // Reload: the next marble glides into the launcher, a new one grows in its cup.
          sprite(sim.cu, nx + (lx - nx) * tr, ny + (ly - ny) * tr, NEXT_SCALE + (1 - NEXT_SCALE) * tr, 1);
          sprite(sim.nx, nx, ny, NEXT_SCALE * tr, 1);
        }
      }
      ctx.restore();
    },

    dispose() { bg = null; rail = null; gridL = null; sprites = []; },
  };
  return painter;
}
