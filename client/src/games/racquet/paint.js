// Canvas painter for the racquet boards. Colours come only from the app's CSS tokens, resolved by
// `col(expr)`; pure white and black are used for light and shadow. One key light, top left.

const TAU = Math.PI * 2;

function poly(ctx, pts) {
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
}

function shadowEllipse(ctx, x, y, rx, ry, a) {
  ctx.save();
  ctx.globalAlpha = a;
  ctx.fillStyle = '#000';
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
}

// Court surface and lines.
function drawBadmintonCourt(ctx, g, col, flip) {
  const P = (x, mine, d) => g.pt(x, mine, d, 0, flip);
  const o = 1.18;
  // Floor: wood around the court.
  ctx.fillStyle = col('var(--rl-c-wood-dark, var(--surface-2))');
  ctx.fillRect(0, 0, g.w, g.h);
  const grad = ctx.createLinearGradient(0, 0, g.w, g.h);
  grad.addColorStop(0, 'rgba(255,255,255,0.07)');
  grad.addColorStop(1, 'rgba(0,0,0,0.18)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, g.w, g.h);
  // Mat with a margin past the lines.
  const m = 1.32;
  poly(ctx, [P(-m, false, 1.12), P(m, false, 1.12), P(m, true, 1.12), P(-m, true, 1.12)]);
  ctx.fillStyle = col('color-mix(in srgb, var(--ok) 42%, var(--edge))');
  ctx.fill();
  poly(ctx, [P(-m, false, 1.12), P(m, false, 1.12), P(m, true, 1.12), P(-m, true, 1.12)]);
  const lg = ctx.createLinearGradient(0, g.sy(0), 0, g.sy(1));
  lg.addColorStop(0, 'rgba(0,0,0,0.12)');
  lg.addColorStop(1, 'rgba(255,255,255,0.05)');
  ctx.fillStyle = lg;
  ctx.fill();
  ctx.strokeStyle = col('var(--ink)');
  const line = (a, b) => { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); };
  ctx.lineWidth = Math.max(1, g.L * 0.004);
  ctx.globalAlpha = 0.92;
  for (const side of [false, true]) {
    line(P(-o, side, 1), P(o, side, 1));            // back line
    line(P(-o, side, 0.887), P(o, side, 0.887));    // doubles long service line
    line(P(-o, side, 0.3), P(o, side, 0.3));        // short service line
    line(P(0, side, 0.3), P(0, side, 1));           // centre line
  }
  for (const x of [-o, -1, 1, o]) line(P(x, false, 1), P(x, true, 1));
  ctx.globalAlpha = 1;
}

function drawTable(ctx, g, col, flip) {
  const P = (x, mine, d, z = 0) => g.pt(x, mine, d, z, flip);
  ctx.fillStyle = col('var(--surface)');
  ctx.fillRect(0, 0, g.w, g.h);
  const fg = ctx.createRadialGradient(g.cx * 0.7, g.h * 0.3, 10, g.cx, g.h * 0.5, Math.max(g.w, g.h));
  fg.addColorStop(0, 'rgba(255,255,255,0.06)');
  fg.addColorStop(1, 'rgba(0,0,0,0.35)');
  ctx.fillStyle = fg;
  ctx.fillRect(0, 0, g.w, g.h);
  // Floor shadow, legs, then the table top with its thickness.
  const th = 0.05;
  // Shadow of the top on the floor, down and right of the key light.
  ctx.save();
  ctx.globalAlpha = 0.3;
  ctx.fillStyle = '#000';
  poly(ctx, [P(-1, false, 1), P(1, false, 1), P(1, true, 1), P(-1, true, 1)].map((q) => ({ x: q.x + g.L * 0.04, y: q.y + g.L * 0.1 * q.k })));
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = col('var(--rl-c-metal, var(--ink-3))');
  for (const [x, d, mine] of [[-0.85, 0.85, false], [0.85, 0.85, false], [-0.85, 0.85, true], [0.85, 0.85, true]]) {
    const a = P(x, mine, d, -th);
    ctx.fillRect(a.x - 2, a.y, 4, g.L * 0.14 * a.k);
  }
  const top = [P(-1, false, 1), P(1, false, 1), P(1, true, 1), P(-1, true, 1)];
  const edge = [P(-1, true, 1), P(1, true, 1), P(1, true, 1, -th * 2), P(-1, true, 1, -th * 2)];
  poly(ctx, edge);
  ctx.fillStyle = col('color-mix(in srgb, var(--info) 30%, var(--edge))');
  ctx.fill();
  poly(ctx, top);
  ctx.fillStyle = col('color-mix(in srgb, var(--info) 46%, var(--edge))');
  ctx.fill();
  poly(ctx, top);
  const lg = ctx.createLinearGradient(g.cx - g.halfW, g.sy(0), g.cx + g.halfW, g.sy(1));
  lg.addColorStop(0, 'rgba(255,255,255,0.16)');
  lg.addColorStop(0.5, 'rgba(255,255,255,0.02)');
  lg.addColorStop(1, 'rgba(0,0,0,0.12)');
  ctx.fillStyle = lg;
  ctx.fill();
  ctx.strokeStyle = col('var(--ink)');
  ctx.lineWidth = Math.max(1.5, g.L * 0.006);
  poly(ctx, top);
  ctx.stroke();
  ctx.lineWidth = Math.max(1, g.L * 0.003);
  ctx.beginPath();
  const a = P(0, false, 1), b = P(0, true, 1);
  ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
  ctx.stroke();
}

function drawNet(ctx, g, col, flip, kind, calm) {
  const h = kind === 'badminton' ? 0.23 : 0.11;
  const over = kind === 'badminton' ? 1.25 : 1.12;
  const L = g.pt(-over, true, 0, 0, flip), R = g.pt(over, true, 0, 0, flip);
  const Lt = g.pt(-over, true, 0, h, flip), Rt = g.pt(over, true, 0, h, flip);
  // Shadow of the net on the floor, cast down and right from the key light.
  if (!calm) {
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = '#000';
    const sh = g.L * 0.035;
    poly(ctx, [L, R, { x: R.x + sh, y: R.y + sh * 0.8 }, { x: L.x + sh, y: L.y + sh * 0.8 }]);
    ctx.fill();
    ctx.restore();
  }
  // Mesh.
  ctx.save();
  poly(ctx, [Lt, Rt, R, L]);
  ctx.clip();
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(0, 0, g.w, g.h);
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1;
  const step = Math.max(4, g.L * 0.012);
  ctx.beginPath();
  for (let x = L.x; x <= R.x; x += step) { ctx.moveTo(x, Lt.y - 2); ctx.lineTo(x, L.y + 2); }
  for (let y = Lt.y; y <= L.y; y += step) { ctx.moveTo(L.x, y); ctx.lineTo(R.x, y); }
  ctx.stroke();
  ctx.restore();
  // Tape and posts.
  ctx.strokeStyle = col('var(--ink)');
  ctx.lineWidth = Math.max(2, g.L * 0.008);
  ctx.beginPath(); ctx.moveTo(Lt.x, Lt.y); ctx.lineTo(Rt.x, Rt.y); ctx.stroke();
  ctx.strokeStyle = col('var(--rl-c-metal, var(--ink-3))');
  ctx.lineWidth = Math.max(3, g.L * 0.01);
  for (const [a, b] of [[L, Lt], [R, Rt]]) { ctx.beginPath(); ctx.moveTo(a.x, a.y + 2); ctx.lineTo(b.x, b.y - 2); ctx.stroke(); }
}

// A player, drawn original: legs, shirt in the seat colour, head, arm and racquet or bat.
function drawPlayer(ctx, g, col, flip, kind, cfg, pl, near, now, calm) {
  const depth = cfg.playerDepth(pl.pos.y);
  const x = Math.max(-1.45, Math.min(1.45, pl.pos.x));
  const foot = g.pt(x, near, depth, 0, flip);
  const H = g.L * cfg.playerH * foot.k * (kind === 'badminton' ? 1 : 0.62);
  const u = H / 10;
  const fx = foot.x, fy = foot.y;
  shadowEllipse(ctx, fx + u * 0.8, fy, u * 2.4, u * 0.7, 0.35);
  // Swing: 0 -> 1 over 260 ms after their stroke.
  const sw = calm ? 1 : Math.min(1, Math.max(0, (now - pl.swingAt) / 260));
  const swinging = now - pl.swingAt < 600;
  const hand = near ? 1 : -1; // racquet hand on screen right for the near player, left for the far one
  const shirt = col(pl.color);
  const dark = col('var(--edge)');
  const skin = col('color-mix(in srgb, var(--brass) 45%, var(--bad))');
  ctx.lineCap = 'round';
  // Legs.
  ctx.strokeStyle = dark;
  ctx.lineWidth = u * 1.1;
  ctx.beginPath();
  ctx.moveTo(fx - u * 0.9, fy); ctx.lineTo(fx - u * 0.4, fy - u * 4);
  ctx.moveTo(fx + u * 0.9, fy); ctx.lineTo(fx + u * 0.4, fy - u * 4);
  ctx.stroke();
  // Torso.
  ctx.fillStyle = shirt;
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(fx - u * 1.5, fy - u * 7.6, u * 3, u * 4, u) : ctx.rect(fx - u * 1.5, fy - u * 7.6, u * 3, u * 4);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(fx - u * 1.3, fy - u * 7.4, u * 1, u * 3.4);
  // Arm and racquet.
  const sx = fx + hand * u * 1.4, sy = fy - u * 7;
  const a0 = near ? -2.4 : 2.4, a1 = near ? -0.6 : 0.6; // back-swing -> follow-through
  const ang = swinging ? a0 + (a1 - a0) * sw : (near ? -1.2 : 1.2);
  const reach = u * 3.2;
  const hx = sx + Math.cos(ang) * reach * hand * (near ? -1 : 1) * 0.6 + hand * u * 0.8;
  const hy = sy + Math.sin(ang) * reach * 0.6 - u * 0.5;
  ctx.strokeStyle = skin;
  ctx.lineWidth = u * 0.8;
  ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(hx, hy); ctx.stroke();
  if (kind === 'badminton') {
    const len = u * 5;
    const ex = hx + hand * u * 1.2, ey = hy - len;
    ctx.strokeStyle = col('var(--rl-c-metal, var(--ink-3))');
    ctx.lineWidth = u * 0.35;
    ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(ex, ey + u * 1.3); ctx.stroke();
    ctx.lineWidth = u * 0.4;
    ctx.beginPath(); ctx.ellipse(ex, ey, u * 1.1, u * 1.5, 0.2 * hand, 0, TAU); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    for (let i = -2; i <= 2; i++) { ctx.moveTo(ex + i * u * 0.4, ey - u * 1.3); ctx.lineTo(ex + i * u * 0.4, ey + u * 1.3); }
    for (let i = -3; i <= 3; i++) { ctx.moveTo(ex - u, ey + i * u * 0.4); ctx.lineTo(ex + u, ey + i * u * 0.4); }
    ctx.stroke();
  } else {
    ctx.fillStyle = col('var(--bad)');
    ctx.beginPath(); ctx.arc(hx + hand * u * 0.6, hy - u * 1.2, u * 1.25, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath(); ctx.arc(hx + hand * u * 0.3, hy - u * 1.6, u * 0.5, 0, TAU); ctx.fill();
  }
  // Head (the near player shows the back of the head).
  ctx.fillStyle = near ? dark : skin;
  ctx.beginPath(); ctx.arc(fx, fy - u * 8.6, u * 1.15, 0, TAU); ctx.fill();
  if (!near) {
    ctx.fillStyle = dark;
    ctx.beginPath(); ctx.arc(fx, fy - u * 9, u * 1.15, Math.PI, TAU); ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.beginPath(); ctx.arc(fx - u * 0.4, fy - u * 9, u * 0.35, 0, TAU); ctx.fill();
}

function drawShuttle(ctx, g, col, kind, f, flip, calm, trail) {
  const P = (s) => g.pt(s.x, s.onRecvMine, s.depth, s.z, flip);
  const p = P(f);
  const ground = g.pt(f.x, f.onRecvMine, f.depth, kind === 'tabletennis' && f.z < 0 ? f.z : 0, flip);
  shadowEllipse(ctx, ground.x + 2, ground.y + 1, g.L * 0.012 * p.k, g.L * 0.005 * p.k, f.z > 0 ? 0.35 : 0.5);
  if (!calm) {
    trail.forEach((s, i) => {
      const q = P(s);
      ctx.globalAlpha = (i / trail.length) * 0.22;
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(q.x, q.y, g.L * 0.007 * q.k, 0, TAU); ctx.fill();
    });
    ctx.globalAlpha = 1;
  }
  const r = g.L * (kind === 'badminton' ? 0.01 : 0.009) * p.k;
  if (kind === 'badminton') {
    // Cork and feather skirt, skirt trailing the direction of travel.
    const prev = trail.length > 1 ? P(trail[trail.length - 2]) : { x: p.x, y: p.y + 1 };
    let dx = p.x - prev.x, dy = p.y - prev.y;
    const m = Math.hypot(dx, dy) || 1;
    dx /= m; dy /= m;
    const bx = p.x - dx * r * 2.6, by = p.y - dy * r * 2.6;
    ctx.fillStyle = '#fff';
    ctx.globalAlpha = 0.92;
    ctx.beginPath();
    ctx.moveTo(p.x - dy * r * 0.7, p.y + dx * r * 0.7);
    ctx.lineTo(bx - dy * r * 1.6, by + dx * r * 1.6);
    ctx.lineTo(bx + dy * r * 1.6, by - dx * r * 1.6);
    ctx.lineTo(p.x + dy * r * 0.7, p.y - dx * r * 0.7);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = col('var(--brass)');
    ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.8, 0, TAU); ctx.fill();
  } else {
    ctx.fillStyle = col('var(--brass)');
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath(); ctx.arc(p.x - r * 0.35, p.y - r * 0.35, r * 0.35, 0, TAU); ctx.fill();
  }
}

// The floor, court and table never move, so they are painted once per size (and theme) and then
// copied each frame: the gradients are the costly part on a slow phone.
const backdrops = new WeakMap();
function drawBackdrop(ctx, g, dpr, col, kind, flip) {
  const paint = (c) => { if (kind === 'badminton') drawBadmintonCourt(c, g, col, flip); else drawTable(c, g, col, flip); };
  if (typeof document === 'undefined') { paint(ctx); return; }
  const key = [kind, g.w, g.h, dpr, flip, col('var(--ink)'), col('var(--surface)')].join('|');
  let hit = backdrops.get(ctx.canvas);
  if (!hit || hit.key !== key) {
    const el = document.createElement('canvas');
    el.width = ctx.canvas.width; el.height = ctx.canvas.height;
    const c = el.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    paint(c);
    hit = { key, el };
    backdrops.set(ctx.canvas, hit);
  }
  ctx.drawImage(hit.el, 0, 0, g.w, g.h);
}

export function paintScene(ctx, o) {
  const { geo: g, dpr, col, kind, flip, calm, view, now, cfg } = o;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, g.w, g.h);
  drawBackdrop(ctx, g, dpr, col, kind, flip);
  const b = view.ball;
  // Mark where the shuttle or ball will land (it can be read during the flight).
  if (b && view.phase === 'rally' && b.fault !== 'net') {
    const mineSide = b.recv === o.mine;
    const lp = g.pt(b.to.x, mineSide, b.to.y, 0, flip);
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.strokeStyle = col(b.fault ? 'var(--bad)' : 'var(--ink)');
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.ellipse(lp.x, lp.y, g.L * 0.02 * lp.k, g.L * 0.008 * lp.k, 0, 0, TAU); ctx.stroke();
    ctx.restore();
  }
  const f = o.shuttle ? { ...o.shuttle, onRecvMine: (o.shuttle.onRecv ? b.recv : b.by) === o.mine } : null;
  const trail = (o.trail || []).map((s) => ({ ...s, onRecvMine: (s.onRecv ? b?.recv : b?.by) === o.mine }));
  const farBall = f && !f.onRecvMine;
  drawPlayer(ctx, g, col, flip, kind, cfg, o.them, false, now, calm);
  if (farBall) drawShuttle(ctx, g, col, kind, f, flip, calm, trail);
  drawNet(ctx, g, col, flip, kind, calm);
  drawPlayer(ctx, g, col, flip, kind, cfg, o.me, true, now, calm);
  if (f && !farBall) drawShuttle(ctx, g, col, kind, f, flip, calm, trail);
  // Timing ring at the contact point: closes on the arrival; green inside the hit window.
  if (o.ring) {
    const { s, ball, within } = o.ring;
    const c = kind === 'tabletennis'
      ? { x: ball.to.x + (ball.side || 0) * 0.12, d: ball.to.y + 0.35, z: 0.3 }
      : { x: ball.to.x, d: ball.to.y, z: 0.28 };
    const p = g.pt(c.x, true, c.d, c.z, flip);
    const base = g.L * 0.035 * p.k;
    const rr = base * (1 + 2.2 * Math.max(0, 1 - s));
    ctx.save();
    ctx.lineWidth = within ? 4 : 2.5;
    ctx.strokeStyle = col(within ? 'var(--ok)' : 'var(--brass)');
    ctx.globalAlpha = 0.95;
    ctx.beginPath(); ctx.arc(p.x, p.y, rr, 0, TAU); ctx.stroke();
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = col('var(--ink)');
    ctx.beginPath(); ctx.arc(p.x, p.y, base, 0, TAU); ctx.stroke();
    ctx.restore();
  }
}
