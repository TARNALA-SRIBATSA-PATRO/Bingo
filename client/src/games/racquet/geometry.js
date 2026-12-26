// Court projection and flight paths for the racquet boards (pure, no DOM; see games/racquet).
// Court units: x absolute -1..1 between the singles side lines; depth 0 at the net, 1 at the back
// line, on one side. z is height in half-court lengths. The viewer's own side is at the bottom.

export const COURT = {
  badminton: { aspect: 0.39, outer: 1.18, net: 0.23, padTop: 0.17, padBottom: 0.13, playerH: 0.24, playerDepth: (d) => d },
  tabletennis: { aspect: 0.56, outer: 1, net: 0.11, padTop: 0.2, padBottom: 0.27, playerH: 0.42, playerDepth: (d) => 1.1 + 0.2 * Math.min(1, Math.max(0, d)) },
};

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const ease = (s) => 1 - (1 - s) * (1 - s);

// Fits the court in a stage of w x h CSS px. Returns the projection.
export function layout(kind, w, h) {
  const c = COURT[kind];
  const usableH = h * (1 - c.padTop - c.padBottom);
  const L = Math.max(60, Math.min(usableH, (w * 0.8) / (c.aspect * c.outer)));
  const top = h * c.padTop + (usableH - L) / 2;
  const cx = w / 2;
  const halfW = (L * c.aspect) / 2;
  // v: 0 far back line, 0.5 net, 1 near back line (may go past either end).
  const k = (v) => 0.7 + 0.3 * v;
  const sy = (v) => top + L * v * (0.8 + 0.2 * v);
  return {
    kind, w, h, L, top, cx, halfW, k, sy,
    // A point: x absolute, mine = on the viewer's side, depth, height z. flip mirrors x for the
    // second seat (their right is -x).
    pt(x, mine, depth, z = 0, flip = false) {
      const v = mine ? 0.5 + 0.5 * depth : 0.5 - 0.5 * depth;
      const kk = k(v);
      const mx = flip ? -x : x;
      return { x: cx + mx * halfW * kk, y: sy(v) - z * L * 0.5 * kk, k: kk, v, gy: sy(v) };
    },
  };
}

const APEX = {
  serveLow: 0.12, serveHigh: 0.95, clear: 0.95, lift: 0.85, drop: 0.32, net: 0.1, drive: 0.1, smash: 0,
  serveShort: 0.14, serveLong: 0.2, push: 0.14, chop: 0.26, loop: 0.3,
};

// Where the shuttle or ball is at time fraction s (0..1+) of its flight. Returns
// { x, onRecv, depth, z, bounced } with x absolute.
export function flightAt(kind, ball, s) {
  const fromD = kind === 'tabletennis' ? ball.from.y + 0.35 : ball.from.y;
  const apex = APEX[ball.shot] ?? 0.2;
  const net = ball.fault === 'net';
  if (kind === 'badminton') {
    const z0 = ball.shot === 'smash' ? 0.95 : ball.serve ? 0.18 : 0.32;
    const toD = net ? 0 : ball.to.y;
    const toX = net ? (ball.from.x + ball.to.x) / 2 : ball.to.x;
    const t = clamp(s, 0, 1);
    // Feather drag: fast off the racquet, then a steep fall near the end.
    const e = ball.shot === 'smash' || ball.shot === 'drive' ? t : 1 - Math.pow(1 - t, 1.7);
    const along = -fromD + (toD + fromD) * e;
    let z = z0 + (0.28 - z0) * t + apex * Math.sin(Math.PI * Math.pow(t, 0.8));
    if (net) z = z0 + (0.14 - z0) * t + apex * 0.5 * Math.sin(Math.PI * t);
    // After the flight (nobody hit it): it drops to the floor.
    if (s > 1) z = Math.max(0, (net ? 0.14 : 0.28) * (1 - (s - 1) * 4));
    return { x: ball.from.x + (toX - ball.from.x) * e, onRecv: along >= 0, depth: Math.abs(along), z, bounced: false };
  }
  // Table tennis: flight to the bounce at 64% of the time, then up to the contact point.
  const SB = 0.64;
  if (net) {
    const t = clamp(s, 0, 1);
    const along = -fromD * (1 - t);
    return { x: ball.from.x + (ball.to.x - ball.from.x) * t * 0.5, onRecv: false, depth: Math.abs(along), z: Math.max(0, 0.2 * (1 - t) + 0.05 * Math.sin(Math.PI * t)), bounced: false };
  }
  if (s <= SB) {
    const t = s / SB;
    const along = -fromD + (ball.to.y + fromD) * t;
    // Topspin dips early, backspin floats.
    const skew = ball.spin === 'top' ? 0.85 : ball.spin === 'back' ? 1.15 : 1;
    const tt = Math.pow(t, skew);
    const z = 0.22 * (1 - t) + apex * 4 * tt * (1 - tt);
    return { x: ball.from.x + (ball.to.x - ball.from.x) * t, onRecv: along >= 0, depth: Math.abs(along), z: Math.max(0, z), bounced: false };
  }
  const t = (s - SB) / (1 - SB);
  const along = ball.to.y + 0.35 * t;
  const drift = (ball.side || 0) * 0.12 * t;
  let z = 0.3 * Math.sin((Math.PI / 2) * Math.min(1, t)) + (t > 1 ? -0.6 * (t - 1) : 0);
  return { x: ball.to.x + drift, onRecv: true, depth: along, z: Math.max(-0.5, z), bounced: true };
}

// The contact point the receiver plays the ball at.
export function contactOf(kind, ball) {
  if (kind === 'tabletennis') return { x: ball.to.x + (ball.side || 0) * 0.12, depth: ball.to.y + 0.35, z: 0.3 };
  return { x: ball.to.x, depth: ball.to.y, z: 0.28 };
}
