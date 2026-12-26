// Brick Breaker's canvas painter. The 360 x 540 field is fitted below the HUD without distortion;
// the background is drawn once per size on its own canvas and bricks, ball, paddle and capsules are
// pre-rendered sprites. Particles live in fixed arrays. Lite or reduced motion: flat and still.
import {
  W, H, BW, BH, GTOP, BR, PY, PH, COLS, ROWS, STEEL, HW, HW_WIDE, KINDS, ballSpeed, halfWidth, paddleDir,
} from '../../../../games/bricks/sim.js';
import { readPalette, pieceColours, light, shade, mix, css } from '../arcade/palette.js';

const TOP = 44;       // CSS px left for the HUD
const PAD = 6;
const PARTS = 120;
const CELLS = ROWS * COLS;
const TAU = Math.PI * 2;
const CAP_W = 30;
const CAP_H = 16;

function round(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

export function createPainter(canvas) {
  const ctx = canvas.getContext('2d');
  const P = readPalette(canvas);
  const colours = pieceColours(P);
  const metal = mix(P['ink-3'], P['surface-3'], 0.35);

  let w = 1; let h = 1; let dpr = 1; let lite = false; let flat = false;
  let s = 1; let ox = 0; let oy = 0;
  let bg = null;
  let bricks = [];       // bricks[colour][hp - 1]
  let steel = null;
  let ballImg = null;
  let paddles = null;    // [normal, wide]
  let caps = [];
  let level = 1;
  let shownHw = HW;

  const flash = new Float64Array(CELLS);
  const px = new Float32Array(PARTS); const py = new Float32Array(PARTS);
  const vx = new Float32Array(PARTS); const vy = new Float32Array(PARTS);
  const life = new Float32Array(PARTS); const col = new Uint8Array(PARTS);
  let next = 0;
  let glow = 0;          // ms left of the level-up glow

  const partColours = colours.map((c) => css(c.hi));
  const glowCss = css(P.brass);
  const trailCss = [css(P.ink, 0.22), css(P.ink, 0.13), css(P.ink, 0.07)];
  const aimCss = css(P.ink, 0.55);
  const boltCss = css(P.bad);
  const boltCore = css(light(P.bad, 0.7));
  const shadowCss = 'rgba(0,0,0,0.28)';
  const flashCss = 'rgba(255,255,255,0.55)';

  const sprite = (cw, ch, draw) => {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(cw * s * dpr));
    c.height = Math.max(1, Math.ceil(ch * s * dpr));
    const g = c.getContext('2d');
    g.scale(c.width / cw, c.height / ch);
    draw(g);
    return c;
  };
  const vgrad = (g, y0, y1, a, b) => {
    const gr = g.createLinearGradient(0, y0, 0, y1);
    gr.addColorStop(0, a);
    gr.addColorStop(1, b);
    return gr;
  };

  function brickSprite(base, hp) {
    return sprite(BW, BH, (g) => {
      const hi = light(base, 0.4); const lo = shade(base, 0.4);
      round(g, 1, 1, BW - 2, BH - 2, 3.5);
      g.fillStyle = flat ? css(base) : vgrad(g, 1, BH - 1, css(light(base, 0.22)), css(shade(base, 0.18)));
      g.fill();
      if (!flat) {
        g.fillStyle = css(hi, 0.85); g.fillRect(3.5, 2.2, BW - 7, 1.6);
        g.fillStyle = css(lo, 0.85); g.fillRect(3.5, BH - 3.6, BW - 7, 1.6);
      }
      g.strokeStyle = css(light(base, 0.65));
      g.lineWidth = 1.3;
      if (hp >= 2) { round(g, 4, 4.5, BW - 8, BH - 9, 2); g.stroke(); }
      if (hp >= 3) {
        g.fillStyle = css(light(base, 0.75));
        g.beginPath();
        g.moveTo(BW / 2, BH / 2 - 3); g.lineTo(BW / 2 + 5, BH / 2); g.lineTo(BW / 2, BH / 2 + 3); g.lineTo(BW / 2 - 5, BH / 2);
        g.closePath(); g.fill();
      }
    });
  }

  function steelSprite() {
    return sprite(BW, BH, (g) => {
      round(g, 0.6, 0.6, BW - 1.2, BH - 1.2, 2);
      if (flat) g.fillStyle = css(metal);
      else {
        const gr = g.createLinearGradient(0, 0, BW, BH);
        gr.addColorStop(0, css(light(metal, 0.45)));
        gr.addColorStop(0.45, css(metal));
        gr.addColorStop(0.55, css(light(metal, 0.25)));
        gr.addColorStop(1, css(shade(metal, 0.45)));
        g.fillStyle = gr;
      }
      g.fill();
      g.strokeStyle = css(shade(metal, 0.55)); g.lineWidth = 1; g.stroke();
      g.fillStyle = css(shade(metal, 0.5));
      for (const x of [5, BW - 5]) { g.beginPath(); g.arc(x, BH / 2, 1.8, 0, TAU); g.fill(); }
    });
  }

  function paddleSprite(hw) {
    const pw = hw * 2;
    return sprite(pw, PH + 4, (g) => {
      const wood = mix(P.brass, P.bad, 0.35);
      if (!flat) { g.fillStyle = shadowCss; round(g, 2, 4, pw - 4, PH, PH / 2); g.fill(); }
      round(g, 0, 0, pw, PH, PH / 2);
      g.fillStyle = flat ? css(wood) : vgrad(g, 0, PH, css(light(wood, 0.45)), css(shade(wood, 0.35)));
      g.fill();
      g.save(); g.clip();
      const cap = css(flat ? P.info : light(P.info, 0.15));
      g.fillStyle = cap; g.fillRect(0, 0, 11, PH); g.fillRect(pw - 11, 0, 11, PH);
      g.fillStyle = css(light(P.brass, 0.6));
      for (let x = 18; x < pw - 14; x += 9) { g.beginPath(); g.arc(x, PH / 2 + 0.5, 1.5, 0, TAU); g.fill(); }
      if (!flat) { g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(4, 1.2, pw - 8, 2); }
      g.restore();
    });
  }

  function capSprite(k) {
    const c = colours[[3, 4, 2, 0, 1, 5][k]].base;
    return sprite(CAP_W, CAP_H, (g) => {
      round(g, 0.5, 0.5, CAP_W - 1, CAP_H - 1, CAP_H / 2 - 0.5);
      g.fillStyle = flat ? css(shade(c, 0.2)) : vgrad(g, 0, CAP_H, css(light(c, 0.3)), css(shade(c, 0.45)));
      g.fill();
      g.strokeStyle = css(light(c, 0.7)); g.lineWidth = 1; g.stroke();
      g.strokeStyle = '#fff'; g.fillStyle = '#fff'; g.lineWidth = 1.8; g.lineCap = 'round'; g.lineJoin = 'round';
      const x = CAP_W / 2; const y = CAP_H / 2;
      const line = (...p) => { g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); };
      const kind = KINDS[k];
      if (kind === 'wide') { line(x - 7, y, x + 7, y); line(x - 4, y - 3, x - 7, y, x - 4, y + 3); line(x + 4, y - 3, x + 7, y, x + 4, y + 3); }
      else if (kind === 'multi') { for (const [a, b] of [[-5, 2], [0, -2.5], [5, 2]]) { g.beginPath(); g.arc(x + a, y + b, 2.2, 0, TAU); g.fill(); } }
      else if (kind === 'slow') line(x - 4, y - 4, x + 4, y - 4, x - 4, y + 4, x + 4, y + 4, x - 4, y - 4);
      else if (kind === 'catch') { line(x - 6, y - 4, x - 6, y + 2, x + 6, y + 2, x + 6, y - 4); g.beginPath(); g.arc(x, y - 1.5, 2.2, 0, TAU); g.fill(); }
      else if (kind === 'laser') { line(x - 4, y - 4, x - 4, y + 4); line(x + 4, y - 4, x + 4, y + 4); }
      else { g.beginPath(); g.moveTo(x, y + 4.5); g.bezierCurveTo(x - 8, y - 1, x - 3, y - 7, x, y - 2); g.bezierCurveTo(x + 3, y - 7, x + 8, y - 1, x, y + 4.5); g.fill(); }
    });
  }

  function background() {
    bg = document.createElement('canvas');
    bg.width = canvas.width; bg.height = canvas.height;
    const g = bg.getContext('2d');
    g.scale(dpr, dpr);
    g.fillStyle = flat ? css(P['bg-raised']) : vgrad(g, 0, h, css(P['surface-2']), css(P.bg));
    g.fillRect(0, 0, w, h);
    // Kites in the margins of wide screens.
    if (ox > 50) {
      const size = Math.min(26, ox / 3.5);
      [[ox * 0.45, h * 0.28, 0], [w - ox * 0.5, h * 0.5, 2], [ox * 0.55, h * 0.72, 4], [w - ox * 0.4, h * 0.18, 5]].forEach(([x, y, k]) => {
        g.fillStyle = css(colours[k].base, 0.45);
        g.beginPath(); g.moveTo(x, y - size); g.lineTo(x + size * 0.75, y); g.lineTo(x, y + size); g.lineTo(x - size * 0.75, y); g.closePath(); g.fill();
        g.strokeStyle = css(P.ink, 0.2); g.lineWidth = 1;
        g.beginPath(); g.moveTo(x, y - size); g.lineTo(x, y + size); g.quadraticCurveTo(x + size, y + size * 1.8, x - size * 0.2, y + size * 2.6); g.stroke();
      });
    }
    g.translate(ox, oy);
    g.scale(s, s);
    g.fillStyle = flat ? css(P.bg) : vgrad(g, 0, H, css(mix(P.bg, P.info, 0.1)), css(shade(P.bg, 0.2)));
    round(g, 0, 0, W, H, 8);
    g.fill();
    // A faint rangoli in the middle of the floor.
    const cx = W / 2; const cy = 370;
    [[16, 6, 2.2], [36, 12, 2.6], [60, 16, 3], [86, 24, 2.4]].forEach(([r, n, d], j) => {
      g.fillStyle = css(colours[(j * 2 + 1) % 6].base, 0.14);
      for (let i = 0; i < n; i++) { const a = (i / n) * TAU; g.beginPath(); g.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, d, 0, TAU); g.fill(); }
      g.strokeStyle = css(P.ink, 0.05); g.lineWidth = 1; g.beginPath(); g.arc(cx, cy, r + 8, 0, TAU); g.stroke();
    });
    g.strokeStyle = css(P['line-strong']); g.lineWidth = 2;
    round(g, 0, 0, W, H, 8);
    g.stroke();
  }

  function build() {
    bricks = colours.map((c) => [1, 2, 3].map((hp) => brickSprite(c.base, hp)));
    steel = steelSprite();
    ballImg = sprite(BR * 2 + 4, BR * 2 + 4, (g) => {
      const c = BR + 2;
      if (!flat) { g.fillStyle = shadowCss; g.beginPath(); g.arc(c + 1.2, c + 1.8, BR, 0, TAU); g.fill(); }
      if (flat) g.fillStyle = css(P.ink);
      else {
        const gr = g.createRadialGradient(c - 2, c - 2, 0.5, c, c, BR);
        gr.addColorStop(0, '#fff');
        gr.addColorStop(0.55, css(light(P.brass, 0.6)));
        gr.addColorStop(1, css(shade(P.brass, 0.15)));
        g.fillStyle = gr;
      }
      g.beginPath(); g.arc(c, c, BR, 0, TAU); g.fill();
    });
    paddles = [paddleSprite(HW), paddleSprite(HW_WIDE)];
    caps = KINDS.map((_, k) => capSprite(k));
    background();
  }

  function burst(i, n, now) {
    if (flat) return;
    const r = Math.floor(i / COLS);
    const x = (i % COLS) * BW + BW / 2; const y = GTOP + r * BH + BH / 2;
    for (let k = 0; k < n; k++) {
      const p = next;
      next = (next + 1) % PARTS;
      const a = (k * 2.399 + now * 0.01) % TAU;
      const sp = 0.05 + (k % 3) * 0.035;
      px[p] = x; py[p] = y; vx[p] = Math.cos(a) * sp; vy[p] = Math.sin(a) * sp - 0.05;
      life[p] = 480; col[p] = (r + level) % 6;
    }
  }

  return {
    resize(cw, ch, ratio, isLite) {
      w = cw; h = ch; dpr = Math.min(ratio, isLite ? 1.5 : 2.5); lite = isLite;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      s = Math.max(0.05, Math.min((w - 2 * PAD) / W, (h - TOP - PAD) / H));
      ox = (w - W * s) / 2;
      oy = TOP + Math.max(0, (h - TOP - PAD - H * s) / 2);
      build();
    },
    toBoard(x, y) { return { x: (x - ox) / s, y: (y - oy) / s }; },
    events(ev, now) {
      for (const e of ev) {
        if (e[0] === 'break') burst(e[1], 9, now);
        else if (e[0] === 'hit' || e[0] === 'steel') flash[e[1]] = now + 120;
        else if (e[0] === 'level') { glow = 900; flash.fill(0); }
      }
    },
    draw(frame) {
      const { sim, now, dt, reduce } = frame;
      const still = lite || reduce;
      if (still !== flat) { flat = still; build(); }
      level = sim.lv;
      const alpha = frame.alpha;
      const back = 1 - alpha;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(bg, 0, 0);
      ctx.setTransform(s * dpr, 0, 0, s * dpr, (ox + (frame.shakeX || 0)) * dpr, (oy + (frame.shakeY || 0)) * dpr);

      // Bricks.
      const g = sim.g;
      for (let i = 0; i < CELLS; i++) {
        const v = g[i];
        if (!v) continue;
        const c = i % COLS; const r = (i - c) / COLS;
        const x = c * BW; const y = GTOP + r * BH;
        ctx.drawImage(v === STEEL ? steel : bricks[(r + sim.lv) % 6][v - 1], x, y, BW, BH);
        if (flash[i] > now) { ctx.fillStyle = flashCss; ctx.fillRect(x + 1.5, y + 1.5, BW - 3, BH - 3); }
      }

      // Particles.
      if (!flat) {
        const step = Math.min(dt, 50);
        for (let p = 0; p < PARTS; p++) {
          if (life[p] <= 0) continue;
          life[p] -= step;
          vy[p] += 0.00045 * step;
          px[p] += vx[p] * step; py[p] += vy[p] * step;
          if (life[p] <= 0) continue;
          ctx.globalAlpha = Math.min(1, life[p] / 300);
          ctx.fillStyle = partColours[col[p]];
          ctx.fillRect(px[p] - 2, py[p] - 2, 4, 4);
        }
        ctx.globalAlpha = 1;
      }

      // Laser bolts.
      for (const b of sim.bl) {
        ctx.fillStyle = boltCss; ctx.fillRect(b.x - 2, b.y, 4, 14);
        ctx.fillStyle = boltCore; ctx.fillRect(b.x - 0.8, b.y, 1.6, 10);
      }

      // Capsules.
      for (const d of sim.dr) {
        const y = d.y - back * 2.2;
        ctx.drawImage(caps[d.k], d.x - CAP_W / 2, y - CAP_H / 2, CAP_W, CAP_H);
      }

      // Paddle (its width changes smoothly).
      const hw = halfWidth(sim);
      shownHw = flat ? hw : shownHw + (hw - shownHw) * Math.min(1, dt / 90);
      const x = sim.pp + (sim.px - sim.pp) * alpha;
      const img = paddles[shownHw > (HW + HW_WIDE) / 2 ? 1 : 0];
      ctx.drawImage(img, x - shownHw, PY, shownHw * 2, PH + 4);
      if (sim.las > 0) {
        ctx.fillStyle = boltCss;
        ctx.fillRect(x - shownHw + 4, PY - 6, 6, 7); ctx.fillRect(x + shownHw - 10, PY - 6, 6, 7);
      }
      if (sim.cat > 0) {
        ctx.fillStyle = partColours[2];
        ctx.fillRect(x - shownHw + 12, PY - 2, shownHw * 2 - 24, 2.5);
      }

      // Balls.
      const v = ballSpeed(sim);
      const size = BR * 2 + 4;
      for (const b of sim.b) {
        if (b.st) {
          const bx = Math.max(BR, Math.min(W - BR, x + b.o));
          const d = paddleDir(b.o / (hw + BR));
          ctx.fillStyle = aimCss;
          for (let k = 1; k <= 5; k++) { ctx.beginPath(); ctx.arc(bx + d.dx * k * 14, b.y + d.dy * k * 14, 2.4 - k * 0.3, 0, TAU); ctx.fill(); }
          ctx.drawImage(ballImg, bx - size / 2, b.y - size / 2, size, size);
          continue;
        }
        const bx = b.x - b.dx * v * back;
        let by = b.y - b.dy * v * back;
        if (b.dy < 0 && by > PY - BR && b.y > PY - 30) by = PY - BR;
        if (!flat) {
          for (let k = 0; k < 3; k++) {
            ctx.fillStyle = trailCss[k];
            ctx.beginPath(); ctx.arc(bx - b.dx * v * (k + 1) * 1.1, by - b.dy * v * (k + 1) * 1.1, BR - 1 - k, 0, TAU); ctx.fill();
          }
        }
        ctx.drawImage(ballImg, bx - size / 2, by - size / 2, size, size);
      }

      if (glow > 0) {
        glow -= dt;
        if (!flat && glow > 0) {
          ctx.globalAlpha = Math.min(0.8, glow / 900);
          ctx.strokeStyle = glowCss; ctx.lineWidth = 6;
          round(ctx, 3, 3, W - 6, H - 6, 8);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
      }
    },
    dispose() { bg = null; },
  };
}
