// Gem Match painter (canvas 2D). Everything about the board comes from the simulation state (swap,
// clear and fall phases with their ticks), so a watched game animates the same way. Sprites for the
// pieces and the tray are drawn once per size on offscreen canvases; the frame loop only copies
// them. Colours come from the App.css tokens (palette.js).
import { readPalette, pieceColours, light, shade, mix, css } from '../arcade/palette.js';
import { N, CELLS, KINDS, ROW, COL, BOMB, specialOf } from '../../../../games/match3/sim.js';

const TAU = Math.PI * 2;
const MAX_PARTS = 180;
const MAX_POPS = 6;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeInOut = (p) => (p < 0.5 ? 2 * p * p : 1 - (2 - 2 * p) * (2 - 2 * p) / 2);

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

function poly(g, pts) {
  g.beginPath();
  for (let i = 0; i < pts.length; i += 2) {
    if (i) g.lineTo(pts[i], pts[i + 1]); else g.moveTo(pts[i], pts[i + 1]);
  }
  g.closePath();
}

// A cut stone: outline, a smaller flat table, and facets lit from the top left.
function gem(g, col, outer, s, lite) {
  const inner = outer.map((v) => v * 0.56);
  poly(g, outer);
  g.fillStyle = css(col.base);
  g.fill();
  if (!lite) {
    const n = outer.length / 2;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const mx = outer[i * 2] + outer[j * 2];
      const my = outer[i * 2 + 1] + outer[j * 2 + 1];
      const lit = -(mx + my) / (Math.hypot(mx, my) * 1.42 || 1);
      poly(g, [outer[i * 2], outer[i * 2 + 1], outer[j * 2], outer[j * 2 + 1], inner[j * 2], inner[j * 2 + 1], inner[i * 2], inner[i * 2 + 1]]);
      g.fillStyle = css(lit > 0 ? light(col.base, lit * 0.6) : shade(col.base, -lit * 0.5));
      g.fill();
    }
    poly(g, inner);
    const t = g.createLinearGradient(-s, -s, s, s);
    t.addColorStop(0, css(light(col.base, 0.45)));
    t.addColorStop(0.55, css(col.base));
    t.addColorStop(1, css(shade(col.base, 0.2)));
    g.fillStyle = t;
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.75)';
    g.beginPath();
    g.ellipse(-s * 0.3, -s * 0.34, s * 0.17, s * 0.09, -0.7, 0, TAU);
    g.fill();
  }
  poly(g, outer);
  g.strokeStyle = css(shade(col.base, 0.5));
  g.lineWidth = Math.max(1, s * 0.07);
  g.lineJoin = 'round';
  g.stroke();
}

function ball(g, base, r, lite) {
  if (lite) g.fillStyle = css(base);
  else {
    const f = g.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
    f.addColorStop(0, css(light(base, 0.65)));
    f.addColorStop(0.55, css(base));
    f.addColorStop(1, css(shade(base, 0.38)));
    g.fillStyle = f;
  }
  g.beginPath();
  g.arc(0, 0, r, 0, TAU);
  g.fill();
}

// Piece `kind` centred at 0,0 with half size s.
function drawPiece(g, kind, col, s, lite) {
  if (kind === 0) { // ruby: eight sides
    gem(g, col, [-0.42, -0.92, 0.42, -0.92, 0.92, -0.42, 0.92, 0.42, 0.42, 0.92, -0.42, 0.92, -0.92, 0.42, -0.92, -0.42].map((v) => v * s), s, lite);
  } else if (kind === 1) { // emerald: tall step cut
    gem(g, col, [-0.45, -0.96, 0.45, -0.96, 0.74, -0.68, 0.74, 0.68, 0.45, 0.96, -0.45, 0.96, -0.74, 0.68, -0.74, -0.68].map((v) => v * s), s, lite);
  } else if (kind === 2) { // sapphire: diamond
    gem(g, col, [0, -1, 1, 0, 0, 1, -1, 0].map((v) => v * s), s, lite);
  } else if (kind === 3) { // pearl
    ball(g, col.base, s * 0.82, lite);
    if (!lite) {
      g.fillStyle = 'rgba(255,255,255,0.9)';
      g.beginPath();
      g.ellipse(-s * 0.28, -s * 0.34, s * 0.2, s * 0.12, -0.7, 0, TAU);
      g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.4)';
      g.lineWidth = Math.max(1, s * 0.07);
      g.beginPath();
      g.arc(0, 0, s * 0.64, 0.35, 1.35);
      g.stroke();
    }
  } else if (kind === 4) { // ladoo: grainy round sweet with pistachio bits
    ball(g, col.base, s * 0.9, lite);
    for (let i = 0; i < (lite ? 10 : 46); i++) {
      const a = i * 2.39996;
      const r = Math.sqrt((i + 0.5) / (lite ? 10 : 46)) * s * 0.8;
      g.fillStyle = i % 3 ? css(light(col.base, 0.4), 0.75) : css(shade(col.base, 0.3), 0.65);
      g.beginPath();
      g.arc(Math.cos(a) * r, Math.sin(a) * r, s * 0.075, 0, TAU);
      g.fill();
    }
    g.fillStyle = css(mix(col.green, [0, 0, 0], 0.15));
    for (const [x, y, a] of [[-0.12, -0.55, 0.5], [0.24, -0.42, -0.6], [0.04, -0.3, 1.4]]) {
      g.beginPath();
      g.ellipse(x * s, y * s, s * 0.13, s * 0.055, a, 0, TAU);
      g.fill();
    }
  } else { // jalebi: a syrupy spiral
    g.lineCap = 'round';
    const spiral = (w, style, dy) => {
      g.strokeStyle = style;
      g.lineWidth = w;
      g.beginPath();
      for (let i = 0; i <= 90; i++) {
        const a = (i / 90) * TAU * 2.4;
        const r = s * (0.1 + 0.7 * (i / 90));
        const x = Math.cos(a) * r;
        const y = Math.sin(a) * r + dy;
        if (i) g.lineTo(x, y); else g.moveTo(x, y);
      }
      g.stroke();
    };
    spiral(s * 0.3, css(shade(col.base, 0.45)), s * 0.04);
    spiral(s * 0.23, css(col.base), 0);
    if (!lite) spiral(s * 0.07, css(light(col.base, 0.55), 0.9), -s * 0.04);
  }
}

function drawSpecial(g, sp, s) {
  if (sp === ROW || sp === COL) {
    g.save();
    if (sp === COL) g.rotate(Math.PI / 2);
    g.lineCap = 'round';
    for (const [w, style] of [[0.2, 'rgba(0,0,0,0.55)'], [0.1, 'rgb(255,255,255)']]) {
      g.strokeStyle = style;
      g.lineWidth = s * w;
      g.beginPath();
      for (const y of [-0.26, 0.26]) { g.moveTo(-s * 0.58, y * s); g.lineTo(s * 0.58, y * s); }
      // arrow heads pointing both ways
      g.moveTo(-s * 0.78, -s * 0.2); g.lineTo(-s * 1.0, 0); g.lineTo(-s * 0.78, s * 0.2);
      g.moveTo(s * 0.78, -s * 0.2); g.lineTo(s * 1.0, 0); g.lineTo(s * 0.78, s * 0.2);
      g.stroke();
    }
    g.restore();
  } else if (sp === BOMB) {
    for (const [w, style] of [[0.2, 'rgba(0,0,0,0.6)'], [0.09, 'rgb(255,255,255)']]) {
      g.strokeStyle = style;
      g.lineWidth = s * w;
      g.beginPath();
      g.arc(0, 0, s * 0.46, 0, TAU);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        g.moveTo(Math.cos(a) * s * 0.66, Math.sin(a) * s * 0.66);
        g.lineTo(Math.cos(a) * s * 0.95, Math.sin(a) * s * 0.95);
      }
      g.stroke();
    }
  }
}

export default function createPainter(canvas) {
  const ctx = canvas.getContext('2d');
  const P = readPalette(canvas);
  const colours = pieceColours(P);
  // Kind order: ruby, emerald, sapphire, pearl, ladoo, jalebi.
  const byKind = [colours[1], colours[2], colours[3], { base: light(colours[4].base, 0.55) }, { base: colours[0].base, green: colours[2].base }, colours[5]];
  const partStyle = byKind.map((c) => css(light(c.base, 0.2)));
  const goalInk = css(P.ink);
  const goalDim = css(P['ink-2']);
  const barBack = css(P['surface-3']);
  const barFill = css(P.brass);
  const barDone = css(P.ok);
  const ring = css(P.brass);
  const L = { w: 1, h: 1, dpr: 1, lite: false, x: 0, y: 0, cell: 1, size: 1, goalY: 0 };
  let bg = null;
  let sprites = [];
  const parts = Array.from({ length: MAX_PARTS }, () => ({ life: 0, x: 0, y: 0, vx: 0, vy: 0, k: 0, r: 0 }));
  let nextPart = 0;
  const pops = Array.from({ length: MAX_POPS }, () => ({ life: 0, x: 0, y: 0, text: '' }));
  let nextPop = 0;
  const beams = Array.from({ length: 6 }, () => ({ life: 0, cell: 0, sp: 0 }));
  let nextBeam = 0;
  let bad = null;          // refused swap wiggle
  let shuffleAt = -1e9;
  let cur = null;          // gliding cursor position
  let sparkle = true;

  function buildStatic() {
    const { w, h, dpr, x, y, size, cell } = L;
    bg = makeCanvas(w * dpr, h * dpr);
    const g = bg.getContext('2d');
    g.scale(dpr, dpr);
    const back = g.createLinearGradient(0, 0, 0, h);
    back.addColorStop(0, css(mix(P['bg-raised'], P.glow, 0.12)));
    back.addColorStop(1, css(P.bg));
    g.fillStyle = L.lite ? css(P['bg-raised']) : back;
    g.fillRect(0, 0, w, h);
    const m = Math.max(4, cell * 0.14);
    g.save();
    if (!L.lite) { g.shadowColor = 'rgba(0,0,0,0.45)'; g.shadowBlur = 18; g.shadowOffsetY = 6; }
    g.fillStyle = css(mix(P.surface, P['brass-deep'], 0.3));
    g.beginPath();
    g.roundRect(x - m, y - m, size + 2 * m, size + 2 * m, m * 2);
    g.fill();
    g.restore();
    g.fillStyle = css(P.surface);
    g.fillRect(x, y, size, size);
    for (let c = 0; c < CELLS; c++) {
      const cx = x + (c % N) * cell;
      const cy = y + Math.floor(c / N) * cell;
      g.fillStyle = css(((c % N) + Math.floor(c / N)) % 2 ? P['surface-2'] : mix(P.surface, P.bg, 0.25));
      g.beginPath();
      g.roundRect(cx + 1, cy + 1, cell - 2, cell - 2, cell * 0.14);
      g.fill();
    }
    // Marigold studs on the corners of the tray.
    for (const [px, py] of [[x, y], [x + size, y], [x, y + size], [x + size, y + size]]) {
      g.save();
      g.translate(px, py);
      g.fillStyle = css(P.brass);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        g.beginPath();
        g.arc(Math.cos(a) * m * 0.7, Math.sin(a) * m * 0.7, m * 0.45, 0, TAU);
        g.fill();
      }
      ball(g, P['brass-deep'], m * 0.55, L.lite);
      g.restore();
    }
    const px = Math.ceil(cell * dpr);
    sprites = [];
    for (let v = 0; v < 4 * 8; v++) {
      const k = v & 7;
      const sp = v >> 3;
      if (k >= KINDS) { sprites.push(null); continue; }
      const c = makeCanvas(px, px);
      const s = c.getContext('2d');
      s.translate(px / 2, px / 2);
      const half = px * 0.38;
      if (!L.lite) {
        const sh = s.createRadialGradient(0, half * 0.85, 0, 0, half * 0.85, half);
        sh.addColorStop(0, 'rgba(0,0,0,0.4)');
        sh.addColorStop(1, 'rgba(0,0,0,0)');
        s.fillStyle = sh;
        s.fillRect(-px / 2, -px / 2, px, px);
      }
      drawPiece(s, k, byKind[k], half, L.lite);
      drawSpecial(s, sp, half);
      sprites.push(c);
    }
  }

  function resize(w, h, dpr, lite) {
    const d = Math.min(2, dpr || 1);
    canvas.width = Math.round(w * d);
    canvas.height = Math.round(h * d);
    // The HUD sits in the side margins when they are wide enough, otherwise above the board.
    const goalH = 34;
    let size = Math.min(w - 20, h - 24 - goalH);
    let top = 10;
    if ((w - size) / 2 < 150) {
      top = w < 380 ? 56 : 60;
      size = Math.min(w - 16, h - top - goalH - 10);
    }
    size = Math.max(64, Math.floor(size / N) * N);
    L.w = w; L.h = h; L.dpr = d; L.lite = lite;
    L.size = size;
    L.cell = size / N;
    L.x = Math.round((w - size) / 2);
    L.y = Math.round(top + Math.max(0, h - top - goalH - size) / 2);
    L.goalY = L.y + size + goalH / 2 + 6;
    cur = null;
    buildStatic();
  }

  const cx = (c) => L.x + ((c % N) + 0.5) * L.cell;
  const cy = (c) => L.y + (Math.floor(c / N) + 0.5) * L.cell;

  function blit(v, x, y, scale) {
    const img = sprites[v];
    if (!img) return;
    const s = L.cell * scale;
    ctx.drawImage(img, x - s / 2, y - s / 2, s, s);
  }

  function burst(c, k) {
    for (let i = 0; i < 5; i++) {
      const p = parts[nextPart];
      nextPart = (nextPart + 1) % MAX_PARTS;
      const a = (i / 5) * TAU + Math.random();
      const sp = L.cell * (1.5 + Math.random() * 2.5);
      p.life = 1; p.x = cx(c); p.y = cy(c); p.k = k;
      p.vx = Math.cos(a) * sp; p.vy = Math.sin(a) * sp - L.cell;
      p.r = L.cell * (0.05 + Math.random() * 0.06);
    }
  }

  function events(ev, now) {
    for (const e of ev) {
      if (e[0] === 'bad') bad = { a: e[1], b: e[2], at: now };
      else if (e[0] === 'shuffle') shuffleAt = now;
      else if (e[0] === 'clear') {
        let sx = 0;
        let sy = 0;
        for (const [c, k] of e[1]) { sx += cx(c); sy += cy(c); if (sparkle) burst(c, k); }
        const p = pops[nextPop];
        nextPop = (nextPop + 1) % MAX_POPS;
        p.life = 1; p.x = sx / e[1].length; p.y = sy / e[1].length;
        p.text = e[2] > 1 ? `+${e[3]} x${Math.min(8, e[2])}` : `+${e[3]}`;
      } else if (e[0] === 'fire') {
        const b = beams[nextBeam];
        nextBeam = (nextBeam + 1) % beams.length;
        b.life = 1; b.cell = e[1]; b.sp = e[2];
      }
    }
  }

  function drawBoard(sim, alpha, now, reduce, ui, live) {
    const { x, y, size, cell } = L;
    const done = sim.wf ? clamp01((sim.wf - sim.w + alpha) / sim.wf) : 0; // share of this phase
    const ticks = sim.wf - sim.w + alpha;
    const sh = (now - shuffleAt) / 420;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, size, size);
    ctx.clip();
    for (let c = 0; c < CELLS; c++) {
      const v = sim.g[c];
      let px = cx(c);
      let py = cy(c);
      let scale = 1;
      let a = 1;
      if (sim.ph === 1 && (c === sim.sa || c === sim.sb)) {
        // The tiles have already changed places in the state: slide them there.
        const from = c === sim.sa ? sim.sb : sim.sa;
        const p = easeInOut(done);
        px = cx(from) + (px - cx(from)) * p;
        py = cy(from) + (py - cy(from)) * p;
      } else if (sim.ph === 2 && sim.cl.includes(c)) {
        scale = done < 0.3 ? 1 + done * 0.6 : Math.max(0, 1.18 * (1 - (done - 0.3) / 0.7));
        a = 1 - Math.max(0, done - 0.5) * 1.6;
      } else if (sim.ph === 3 && sim.dr[c]) {
        const d = sim.dr[c];
        const p = clamp01(ticks / (8 + 3 * d));
        py -= d * cell * (1 - p * p);
        if (!reduce && !L.lite && p >= 1) {
          const b = clamp01((ticks - (8 + 3 * d)) / 6);
          py -= Math.sin(b * Math.PI) * cell * 0.06;
        }
      }
      if (live && bad && (c === bad.a || c === bad.b)) {
        const p = (now - bad.at) / 280;
        if (p < 1) {
          const other = c === bad.a ? bad.b : bad.a;
          const k = Math.sin(p * Math.PI) * 0.35;
          px += (cx(other) - cx(c)) * k;
          py += (cy(other) - cy(c)) * k;
        }
      }
      if (sh >= 0 && sh < 1 && !reduce) scale *= 0.3 + 0.7 * easeInOut(sh);
      if (v >= 0 && scale > 0.02) {
        if (specialOf(v) && !L.lite && !reduce) scale *= 1 + 0.04 * Math.sin(now / 180 + c);
        if (live && ui.sel === c && sim.ph === 0) scale *= 1.1;
        if (a < 1) ctx.globalAlpha = Math.max(0, a);
        blit(v, px, py, scale);
        if (a < 1) ctx.globalAlpha = 1;
      }
      // A special made by this clear appears where its line was.
      if (sim.ph === 2 && done > 0.5) {
        for (let i = 0; i < sim.mk.length; i++) if (sim.mk[i][0] === c) blit(sim.mk[i][1], cx(c), cy(c), (done - 0.5) * 2);
      }
    }
    ctx.restore();
  }

  function outline(px, py, inset, width, style) {
    const s = L.cell - inset * 2;
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.roundRect(px - s / 2, py - s / 2, s, s, L.cell * 0.18);
    ctx.stroke();
  }

  function drawEffects(dt) {
    const { x, y, size, cell } = L;
    const sec = Math.min(0.05, dt / 1000);
    for (let i = 0; i < beams.length; i++) {
      const b = beams[i];
      if (b.life <= 0) continue;
      b.life -= sec * 3.2;
      if (b.life <= 0 || !sparkle) continue;
      ctx.fillStyle = 'rgb(255,255,255)';
      ctx.globalAlpha = b.life * 0.55;
      const t = cell * 0.7 * b.life;
      if (b.sp === ROW) ctx.fillRect(x, cy(b.cell) - t / 2, size, t);
      else if (b.sp === COL) ctx.fillRect(cx(b.cell) - t / 2, y, t, size);
      else {
        ctx.strokeStyle = 'rgb(255,255,255)';
        ctx.lineWidth = cell * 0.25 * b.life;
        ctx.beginPath();
        ctx.arc(cx(b.cell), cy(b.cell), cell * (0.4 + 1.4 * (1 - b.life)), 0, TAU);
        ctx.stroke();
      }
    }
    for (let i = 0; i < MAX_PARTS; i++) {
      const p = parts[i];
      if (p.life <= 0) continue;
      p.life -= sec * 2.2;
      if (p.life <= 0) continue;
      p.vy += cell * 12 * sec;
      p.x += p.vx * sec;
      p.y += p.vy * sec;
      ctx.globalAlpha = p.life;
      ctx.fillStyle = partStyle[p.k];
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, TAU);
      ctx.fill();
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${Math.round(Math.max(13, cell * 0.42))}px system-ui, sans-serif`;
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,0.65)';
    ctx.fillStyle = 'rgb(255,255,255)';
    for (let i = 0; i < MAX_POPS; i++) {
      const p = pops[i];
      if (p.life <= 0) continue;
      p.life -= sec * 1.3;
      if (p.life <= 0) continue;
      const py = p.y - (sparkle ? (1 - p.life) * cell * 0.8 : 0);
      ctx.globalAlpha = Math.min(1, p.life * 2);
      ctx.strokeText(p.text, p.x, py);
      ctx.fillText(p.text, p.x, py);
    }
    ctx.globalAlpha = 1;
  }

  // Under the board: level goals as a progress bar, with the piece to collect.
  function drawGoal(sim) {
    if (sim.md || L.goalY + 14 > L.h) return;
    const { x, size, goalY } = L;
    const withGem = sim.gk >= 0;
    const right = withGem ? 78 : 0;
    const bw = size - right;
    ctx.fillStyle = barBack;
    ctx.beginPath();
    ctx.roundRect(x, goalY - 5, bw, 10, 5);
    ctx.fill();
    const f = clamp01(sim.tg ? sim.ls / sim.tg : 0);
    if (f > 0) {
      ctx.fillStyle = f >= 1 ? barDone : barFill;
      ctx.beginPath();
      ctx.roundRect(x, goalY - 5, Math.max(10, bw * f), 10, 5);
      ctx.fill();
    }
    if (withGem && sprites[sim.gk]) {
      ctx.drawImage(sprites[sim.gk], x + size - 68, goalY - 17, 34, 34);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = '800 16px system-ui, sans-serif';
      ctx.fillStyle = sim.gn > 0 ? goalInk : goalDim;
      if (sim.gn > 0) ctx.fillText(sim.gn, x + size - 28, goalY + 1);
      else {
        ctx.strokeStyle = barDone;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(x + size - 26, goalY);
        ctx.lineTo(x + size - 20, goalY + 6);
        ctx.lineTo(x + size - 10, goalY - 6);
        ctx.stroke();
      }
    }
  }

  function draw({ sim, alpha, now, dt, lite, reduce, ui, demo, watching, shakeX, shakeY }) {
    if (!bg || !sim || !sim.g) return;
    sparkle = !lite && !reduce;
    const d = L.dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(bg, 0, 0);
    ctx.setTransform(d, 0, 0, d, (shakeX || 0) * d, (shakeY || 0) * d);
    const live = !watching;
    drawBoard(sim, alpha, now, reduce, ui, live);
    if (live && !demo) {
      if (ui.sel >= 0) outline(cx(ui.sel), cy(ui.sel), 2, 3, ring);
      if (ui.keys) {
        const tx = cx(ui.cur);
        const ty = cy(ui.cur);
        if (!cur) cur = { x: tx, y: ty, fx: tx, fy: ty, to: ui.cur, at: now - 1000 };
        if (cur.to !== ui.cur) { cur.fx = cur.x; cur.fy = cur.y; cur.to = ui.cur; cur.at = now; }
        const p = easeInOut(clamp01((now - cur.at) / 180));
        cur.x = cur.fx + (tx - cur.fx) * p;
        cur.y = cur.fy + (ty - cur.fy) * p;
        outline(cur.x, cur.y, 0, 4, 'rgba(0,0,0,0.6)');
        outline(cur.x, cur.y, 0, 2, 'rgb(255,255,255)');
      }
    }
    drawEffects(dt);
    drawGoal(sim);
  }

  // Board cell under a canvas point (same layout as the drawing), or -1.
  function cellAt(px, py) {
    const c = Math.floor((px - L.x) / L.cell);
    const r = Math.floor((py - L.y) / L.cell);
    return c >= 0 && r >= 0 && c < N && r < N ? r * N + c : -1;
  }

  return { resize, draw, events, cellAt, cellSize: () => L.cell };
}

