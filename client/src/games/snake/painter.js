// Snake Trail's canvas painter. The 17 x 21 garden is fitted below the HUD without distortion. The
// lawn, the hedge and the fruit are drawn once per size into offscreen canvases; each frame draws
// the snake as a shaded tube that glides between cells (it trails the rules by under one cell so
// the motion is smooth), the fruit and a few pooled rings. Lite or reduced motion: flat and still.
import { W, H, nextCell } from '../../../../games/snake/sim.js';
import { readPalette, light, shade, mix, css } from '../arcade/palette.js';

const TOP = 44;
const PAD = 6;
const TAU = Math.PI * 2;
const RINGS = 8;

export function createPainter(canvas) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const P = readPalette(canvas);
  const grassA = mix(shade(P.ok, 0.62), P.bg, 0.35);
  const grassB = mix(shade(P.ok, 0.55), P.bg, 0.3);
  const body = shade(P.ok, 0.08);
  const bodyLo = shade(P.ok, 0.45);
  const bodyHi = light(P.ok, 0.45);
  let cw = 1; let ch = 1; let dpr = 1; let lite = false;
  let cs = 10; let ox = 0; let oy = 0;
  let lawn = null; let fruit = null; let sweet = null;
  const rings = Array.from({ length: RINGS }, () => ({ x: 0, y: 0, t: -1e9, big: false }));
  let ringI = 0;
  let flat = false;
  const xs = new Float32Array(W * H + 2);
  const ys = new Float32Array(W * H + 2);
  const brk = new Uint8Array(W * H + 2);

  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };

  function build() {
    const bw = W * cs; const bh = H * cs;
    lawn = mk(cw * dpr, ch * dpr);
    const g = lawn.getContext('2d');
    g.scale(dpr, dpr);
    g.fillStyle = css(P['bg-raised']);
    g.fillRect(0, 0, cw, ch);
    // Hedge frame.
    const hp = Math.max(4, cs * 0.45);
    g.fillStyle = css(shade(P.ok, 0.7));
    g.beginPath(); g.roundRect(ox - hp, oy - hp, bw + hp * 2, bh + hp * 2, hp); g.fill();
    if (!flat) {
      for (let i = 0; i < (bw + bh) * 0.6; i++) {
        const t = (i * 0.618) % 1; const side = i % 4;
        const x = side < 2 ? ox - hp + t * (bw + hp * 2) : side === 2 ? ox - hp * 0.5 : ox + bw + hp * 0.5;
        const y = side === 0 ? oy - hp * 0.5 : side === 1 ? oy + bh + hp * 0.5 : oy - hp + t * (bh + hp * 2);
        g.fillStyle = css(i % 3 ? shade(P.ok, 0.5) : shade(P.ok, 0.3), 0.8);
        g.beginPath(); g.arc(x, y, hp * (0.3 + ((i * 7) % 5) * 0.06), 0, TAU); g.fill();
      }
    }
    // Lawn tiles.
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      g.fillStyle = css((x + y) % 2 ? grassA : grassB);
      g.fillRect(ox + x * cs, oy + y * cs, cs + 0.5, cs + 0.5);
    }
    if (!flat) {
      // Soft light from the top left and a few grass blades.
      const gr = g.createRadialGradient(ox + bw * 0.25, oy + bh * 0.15, 0, ox + bw * 0.25, oy + bh * 0.15, Math.max(bw, bh));
      gr.addColorStop(0, 'rgba(255,255,255,0.08)'); gr.addColorStop(1, 'rgba(0,0,0,0.18)');
      g.fillStyle = gr; g.fillRect(ox, oy, bw, bh);
      g.strokeStyle = css(light(grassA, 0.15), 0.35); g.lineWidth = 1;
      for (let i = 0; i < W * H * 0.8; i++) {
        const x = ox + ((i * 0.7548) % 1) * bw; const y = oy + ((i * 0.5698) % 1) * bh;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + 1.5, y - cs * 0.18); g.stroke();
      }
    }
    // Fruit: a mango with a leaf.
    const fs = Math.ceil(cs * 1.2);
    fruit = mk(fs * dpr, fs * dpr);
    const f = fruit.getContext('2d'); f.scale(dpr, dpr);
    const r = cs * 0.38; const cx = fs / 2; const cy = fs / 2 + cs * 0.05;
    if (!flat) { f.fillStyle = 'rgba(0,0,0,0.3)'; f.beginPath(); f.ellipse(cx + r * 0.2, cy + r * 0.85, r * 0.8, r * 0.3, 0, 0, TAU); f.fill(); }
    const mg = f.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r * 1.1);
    mg.addColorStop(0, css(light(P.brass, 0.5))); mg.addColorStop(0.6, css(P.brass)); mg.addColorStop(1, css(mix(P.brass, P.bad, 0.45)));
    f.fillStyle = flat ? css(P.brass) : mg;
    f.beginPath(); f.ellipse(cx, cy, r * 0.88, r, -0.4, 0, TAU); f.fill();
    f.fillStyle = css(P.ok);
    f.beginPath(); f.ellipse(cx + r * 0.35, cy - r * 0.95, r * 0.45, r * 0.18, -0.6, 0, TAU); f.fill();
    // Sweet: a round ladoo.
    sweet = mk(fs * dpr, fs * dpr);
    const s = sweet.getContext('2d'); s.scale(dpr, dpr);
    const lc = mix(P.brass, P.bad, 0.3);
    const lg = s.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.1, cx, cy, r * 1.1);
    lg.addColorStop(0, css(light(lc, 0.45))); lg.addColorStop(1, css(shade(lc, 0.35)));
    s.fillStyle = flat ? css(lc) : lg;
    s.beginPath(); s.arc(cx, cy, r, 0, TAU); s.fill();
    if (!flat) {
      s.fillStyle = css(light(lc, 0.6), 0.7);
      for (let i = 0; i < 9; i++) { s.beginPath(); s.arc(cx + Math.cos(i * 2.4) * r * 0.6, cy + Math.sin(i * 2.4) * r * 0.6, r * 0.09, 0, TAU); s.fill(); }
    }
  }

  const cellX = (c) => ox + ((c % W) + 0.5) * cs;
  const cellY = (c) => oy + (Math.floor(c / W) + 0.5) * cs;
  const adjacent = (a, b) => { const dx = Math.abs((a % W) - (b % W)); const dy = Math.abs(Math.floor(a / W) - Math.floor(b / W)); return dx + dy === 1; };

  return {
    resize(w, h, d, l) {
      cw = w; ch = h; dpr = d; lite = l;
      flat = lite;
      canvas.width = Math.round(w * d); canvas.height = Math.round(h * d);
      cs = Math.max(4, Math.min((w - PAD * 2 - 8) / W, (h - TOP - PAD * 2 - 8) / H));
      ox = Math.round((w - W * cs) / 2);
      oy = Math.round(TOP + PAD + 4 + (h - TOP - PAD * 2 - 8 - H * cs) / 2);
      build();
    },
    toBoard(x, y) { return { x: (x - ox) / cs, y: (y - oy) / cs }; },
    events(ev, now) {
      if (flat) return;
      for (const e of ev) {
        if (e[0] === 'eat' || e[0] === 'bonus') {
          const r = rings[ringI++ % RINGS];
          r.x = cellX(e[1]); r.y = cellY(e[1]); r.t = now; r.big = e[0] === 'bonus';
        }
      }
    },
    draw(fr) {
      const { sim, alpha, now } = fr;
      const still = fr.reduce || flat;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.drawImage(lawn, 0, 0, cw, ch);
      if (fr.shakeX || fr.shakeY) ctx.translate(fr.shakeX, fr.shakeY);
      const fs = cs * 1.2;
      // Fruit and sweet.
      if (sim.f >= 0) {
        const bob = still ? 0 : Math.sin(now / 260) * cs * 0.04;
        ctx.drawImage(fruit, cellX(sim.f) - fs / 2, cellY(sim.f) - fs / 2 + bob, fs, fs);
      }
      if (sim.bx >= 0) {
        const x = cellX(sim.bx); const y = cellY(sim.bx);
        ctx.drawImage(sweet, x - fs / 2, y - fs / 2, fs, fs);
        ctx.strokeStyle = css(P.brass); ctx.lineWidth = Math.max(2, cs * 0.08);
        ctx.beginPath(); ctx.arc(x, y, cs * 0.52, -Math.PI / 2, -Math.PI / 2 + TAU * (sim.bt / 360)); ctx.stroke();
      }
      // Snake points: each segment glides from its previous cell to its current one.
      const b = sim.b;
      const L = b.length;
      const prog = sim.al ? Math.min(1, Math.max(0, (sim.p - sim.mv + alpha) / sim.p)) : 1;
      const f = still && sim.al ? 1 : prog;
      let n = 0;
      for (let i = 0; i < L; i++) {
        const cur = b[i];
        const prev = i + 1 < L ? b[i + 1] : cur;
        let x = cellX(cur); let y = cellY(cur);
        brk[n] = 0;
        if (i + 1 < L && adjacent(cur, prev)) {
          x = cellX(prev) + (x - cellX(prev)) * f; y = cellY(prev) + (y - cellY(prev)) * f;
        } else if (i + 1 < L) brk[n] = 1;
        xs[n] = x; ys[n] = y; n++;
      }
      const path = () => {
        ctx.beginPath();
        ctx.moveTo(xs[0], ys[0]);
        for (let i = 1; i < n; i++) { if (brk[i - 1]) ctx.moveTo(xs[i], ys[i]); else ctx.lineTo(xs[i], ys[i]); }
      };
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      if (!flat) {
        ctx.save(); ctx.translate(cs * 0.08, cs * 0.14);
        ctx.strokeStyle = 'rgba(0,0,0,0.28)'; ctx.lineWidth = cs * 0.78; path(); ctx.stroke();
        ctx.restore();
      }
      ctx.strokeStyle = css(bodyLo); ctx.lineWidth = cs * 0.8; path(); ctx.stroke();
      ctx.strokeStyle = css(body); ctx.lineWidth = cs * 0.62; path(); ctx.stroke();
      if (!flat) {
        ctx.save(); ctx.translate(-cs * 0.08, -cs * 0.1);
        ctx.strokeStyle = css(bodyHi, 0.55); ctx.lineWidth = cs * 0.16; path(); ctx.stroke();
        ctx.restore();
        // Diamond scale marks along the back.
        ctx.fillStyle = css(bodyLo, 0.55);
        for (let i = 2; i < n; i += 2) { ctx.beginPath(); ctx.arc(xs[i], ys[i], cs * 0.09, 0, TAU); ctx.fill(); }
      }
      // Head with eyes looking where it is going.
      const hx = xs[0]; const hy = ys[0];
      const d = sim.q.length ? sim.q[0] : sim.d;
      const dx = [0, 1, 0, -1][sim.d]; const dy = [-1, 0, 1, 0][sim.d];
      ctx.fillStyle = css(body);
      ctx.beginPath(); ctx.arc(hx + dx * cs * 0.08, hy + dy * cs * 0.08, cs * 0.42, 0, TAU); ctx.fill();
      const ex = -dy; const ey = dx;
      const lx = [0, 1, 0, -1][d] * cs * 0.05; const ly = [-1, 0, 1, 0][d] * cs * 0.05;
      for (const sgn of [-1, 1]) {
        const x = hx + dx * cs * 0.18 + ex * sgn * cs * 0.18; const y = hy + dy * cs * 0.18 + ey * sgn * cs * 0.18;
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, cs * 0.12, 0, TAU); ctx.fill();
        ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(x + lx, y + ly, cs * 0.06, 0, TAU); ctx.fill();
      }
      if (!sim.al && sim.e === 'crash' && nextCell(sim, b[0], sim.d) < 0) {
        ctx.strokeStyle = css(P.bad); ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(hx, hy, cs * 0.55, 0, TAU); ctx.stroke();
      }
      // Rings where fruit was eaten.
      for (const r of rings) {
        const e = (now - r.t) / 420;
        if (e < 0 || e >= 1) continue;
        ctx.strokeStyle = css(r.big ? P.brass : light(P.ok, 0.4), 1 - e);
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(r.x, r.y, cs * (0.4 + e * (r.big ? 1.4 : 0.9)), 0, TAU); ctx.stroke();
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    },
  };
}
