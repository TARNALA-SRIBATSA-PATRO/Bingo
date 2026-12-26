import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n/index.js';
import meta from './meta.js';
import { useGameSound } from '../../play/feel/sound';
import { useReal, Disc as KitDisc, Pit, Sheen, TexturePattern, knock } from '../../play/real';
import { haptic } from '../../utils/haptics';
import './Board.css';
import useViewQueue from '../../play/useViewQueue';

// Geometry fallback (the view also carries it as view.geo).
const GEO = {
  coinR: 0.0215, strikerR: 0.028, pocketR: 0.031,
  pockets: [[0.031, 0.031], [0.969, 0.031], [0.031, 0.969], [0.969, 0.969]],
  baseY: 0.862, baseMin: 0.2, baseMax: 0.8,
};
const FRAME = 0.075; // frame width around the playing surface, in board units
const VB = `${-FRAME} ${-FRAME} ${1 + 2 * FRAME} ${1 + 2 * FRAME}`;
const MAX_PULL = 0.26; // pull length for full power, board units
const MIN_POWER = 0.04;
const STRIKER = 19;
const TOAST_MS = 2400;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// Aim preview: where the striker goes in a straight line from (sx, sy) along (ux, uy), with one rail
// bounce, and the first coin it would touch. Coins: [{ x, y }] in the same frame. Board is 0..1.
function castAim(sx, sy, ux, uy, coins, geo) {
  const R = geo.strikerR, hitR = geo.strikerR + geo.coinR;
  const segs = [];
  let x = sx, y = sy, dx = ux, dy = uy;
  for (let leg = 0; leg < 2; leg++) {
    let best = Infinity, coin = null;
    for (const c of coins) {
      const fx = x - c.x, fy = y - c.y;
      const b = fx * dx + fy * dy;
      const cc = fx * fx + fy * fy - hitR * hitR;
      const disc = b * b - cc;
      if (disc < 0) continue;
      const t = -b - Math.sqrt(disc);
      if (t > 1e-4 && t < best) { best = t; coin = c; }
    }
    let wall = Infinity, wx = false;
    if (dx > 1e-6) { const t = (1 - R - x) / dx; if (t < wall) { wall = t; wx = true; } }
    if (dx < -1e-6) { const t = (R - x) / dx; if (t < wall) { wall = t; wx = true; } }
    if (dy > 1e-6) { const t = (1 - R - y) / dy; if (t < wall) { wall = t; wx = false; } }
    if (dy < -1e-6) { const t = (R - y) / dy; if (t < wall) { wall = t; wx = false; } }
    if (coin && best <= wall) {
      const px = x + dx * best, py = y + dy * best;
      segs.push([x, y, px, py]);
      const nx = coin.x - px, ny = coin.y - py, nl = Math.hypot(nx, ny) || 1;
      return { segs, ghost: { x: px, y: py }, coin: { x: coin.x, y: coin.y, dx: nx / nl, dy: ny / nl } };
    }
    if (!Number.isFinite(wall)) break;
    const px = x + dx * wall, py = y + dy * wall;
    segs.push([x, y, px, py]);
    x = px; y = py;
    if (wx) dx = -dx; else dy = -dy;
  }
  return { segs, ghost: null, coin: null };
}
const reducedMotion = () => {
  try {
    return document.documentElement.classList.contains('lite') || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch { return false; }
};
// Shooter frame <-> board frame (seat 1 sits at the top, so its frame is turned half way round).
const toBoard = (seat, u, v) => (seat === 1 ? [1 - u, 1 - v] : [u, v]);

// Expand sparse frames ([i, x, y, ...] with x = -1 meaning pocketed into pocket y) into full snapshots.
function expandFrames(shot) {
  const cur = shot.start.map((p) => (p ? { x: p[0], y: p[1], k: -1 } : null));
  const out = [cur.map((p) => (p ? { ...p } : null))];
  for (const f of shot.frames) {
    for (let q = 0; q < f.length; q += 3) {
      const i = f[q];
      if (f[q + 1] === -1) cur[i] = { ...(cur[i] || { x: 0.5, y: 0.5 }), k: f[q + 2] };
      else cur[i] = { x: f[q + 1] / 10000, y: f[q + 2] / 10000, k: -1 };
    }
    out.push(cur.map((p) => (p ? { ...p } : null)));
  }
  return out;
}

// Coin colours: ivory and ebony lacquer, red lacquer queen, a heavy brass striker.
const COIN = {
  light: 'color-mix(in srgb, var(--ink) 90%, var(--brass))',
  dark: 'color-mix(in srgb, var(--bg) 60%, #000)',
  queen: 'var(--bad)',
  striker: 'color-mix(in srgb, var(--brass) 82%, var(--ink))',
};
const RING = {
  light: 'color-mix(in srgb, var(--ink-3) 70%, var(--ink))',
  dark: 'color-mix(in srgb, var(--ink-3) 40%, var(--bg))',
  queen: 'color-mix(in srgb, var(--ink) 40%, var(--bad))',
  striker: 'color-mix(in srgb, var(--brass-deep) 70%, var(--brass))',
};
// A real piece: a thick disc with a bevelled rim, turned rings on top and a soft contact shadow. lift raises it
// off the board (the striker while it is being aimed) and widens the shadow left behind on the wood.
function Coin({ kind, x, y, r, sink = 0, faded = false, lift = 0 }) {
  const s = 1 - sink * 0.22;
  const striker = kind === 'striker';
  const rim = RING[kind];
  return (
    <g className={`cr-coin cr-${kind}${faded ? ' is-faded' : ''}`} transform={`translate(${x} ${y}) scale(${s})`} opacity={1 - sink * 0.85}>
      {lift ? <ellipse cx={r * 0.35} cy={r * 0.55} rx={r * 1.2} ry={r * 1.05} fill="url(#rl-contact)" opacity="0.75" /> : null}
      <g transform={lift ? `translate(${-lift * 0.3} ${-lift})` : undefined}>
        <KitDisc cx={0} cy={0} r={r} color={COIN[kind]} groove={false} depth={r * (striker ? 0.26 : 0.16)} />
        <circle r={r * 0.8} fill="none" style={{ stroke: rim }} strokeWidth={r * 0.06} opacity="0.8" />
        <circle r={r * 0.56} fill="none" style={{ stroke: rim }} strokeWidth={r * 0.05} opacity="0.7" />
        <circle r={r * 0.3} fill="none" style={{ stroke: rim }} strokeWidth={r * 0.05} opacity="0.6" />
        {striker ? <circle r={r * 0.12} style={{ fill: rim }} opacity="0.8" /> : null}
        {kind === 'queen' || kind === 'dark' || striker ? <ellipse cx={-r * 0.38} cy={-r * 0.42} rx={r * 0.3} ry={r * 0.17} transform={`rotate(-35 ${-r * 0.38} ${-r * 0.42})`} fill="url(#rl-spec)" opacity={kind === 'dark' ? 0.55 : 0.8} /> : null}
        {sink > 0 ? <circle r={r} fill="#000" opacity={sink * 0.6} /> : null}
      </g>
    </g>
  );
}

const BoardArt = memo(function BoardArt({ geo }) {
  const { baseY, baseMin, baseMax, strikerR, pockets, pocketR } = geo;
  const lines = [];
  // baselines on all four sides (seat frames rotated by 0, 90, 180, 270 degrees)
  for (let k = 0; k < 4; k++) {
    lines.push(
      <g key={k} transform={`rotate(${k * 90} 0.5 0.5)`} className="cr-baseline">
        <line x1={baseMin} y1={baseY - strikerR} x2={baseMax} y2={baseY - strikerR} />
        <line x1={baseMin} y1={baseY + strikerR} x2={baseMax} y2={baseY + strikerR} />
        <circle cx={baseMin} cy={baseY} r={strikerR} className="cr-base-end" />
        <circle cx={baseMax} cy={baseY} r={strikerR} className="cr-base-end" />
        {/* corner arrow towards the pocket */}
        <line x1={0.64} y1={0.64} x2={0.86} y2={0.86} transform="rotate(0)" className="cr-arrow" />
        <path d="M 0.83 0.86 L 0.86 0.86 L 0.86 0.83" className="cr-arrow" />
        <circle cx={0.64} cy={0.64} r={0.012} className="cr-arrow-dot" />
      </g>,
    );
  }
  const W = 1 + 2 * FRAME;
  return (
    <g>
      <defs>
        <TexturePattern id="cr-wl" name="grain" tile={0.3} base="color-mix(in srgb, var(--rl-c-wood-light) 50%, var(--rl-c-wood))" />
        <TexturePattern id="cr-wd" name="grain" tile={0.4} base="var(--rl-c-wood-dark)" />
        <radialGradient id="cr-hole" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#000" stopOpacity="0.85" /><stop offset="0.7" stopColor="#000" stopOpacity="0.7" /><stop offset="1" stopColor="#000" stopOpacity="0.35" />
        </radialGradient>
        <pattern id="cr-net" width="0.012" height="0.012" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <path d="M0 0 H0.012 M0 0 V0.012" className="cr-net-line" />
        </pattern>
      </defs>
      <rect x={-FRAME} y={-FRAME} width={W} height={W} rx={0.035} fill="url(#cr-wd)" />
      <Sheen x={-FRAME} y={-FRAME} width={W} height={W} rx={0.035} />
      <rect x={-FRAME + 0.004} y={-FRAME + 0.004} width={W - 0.008} height={W - 0.008} rx={0.032} fill="none" stroke="url(#rl-rim)" strokeWidth={0.012} />
      <rect x={-FRAME * 0.35} y={-FRAME * 0.35} width={1 + FRAME * 0.7} height={1 + FRAME * 0.7} rx={0.02} className="cr-frame-inner" />
      <rect x={0} y={0} width={1} height={1} fill="url(#cr-wl)" />
      <Sheen x={0} y={0} width={1} height={1} />
      <rect x={-0.006} y={-0.006} width={1.012} height={1.012} className="cr-inset" stroke="url(#rl-rim-in)" />
      <rect x={0.012} y={0.012} width={0.976} height={0.976} className="cr-surface-line" />
      {lines}
      <circle cx={0.5} cy={0.5} r={0.105} className="cr-centre" />
      <circle cx={0.5} cy={0.5} r={0.088} className="cr-centre cr-centre-2" />
      <circle cx={0.5} cy={0.5} r={0.026} className="cr-centre-dot" />
      {pockets.map(([px, py], i) => (
        <g key={i}>
          <circle cx={px} cy={py} r={pocketR + 0.008} className="cr-pocket-rim" />
          <Pit cx={px} cy={py} r={pocketR} fill="var(--edge)" />
          <circle cx={px} cy={py} r={pocketR} fill="url(#cr-hole)" />
          <circle cx={px} cy={py} r={pocketR} fill="url(#cr-net)" className="cr-net" />
          <circle cx={px} cy={py} r={pocketR + 0.008} fill="none" stroke="url(#rl-rim)" strokeWidth={0.006} />
        </g>
      ))}
    </g>
  );
});

export default function Board({ view: liveView, me, players = [], onMove, disabled: disabledProp = false }) {
  // Views are shown one after another: a quick bot reply waits until the last move has finished moving.
  const rootRef = useRef(null);
  const busyRef = useRef(false); // a shot replay is running (rAF, not a Web Animation)
  const [view, lagging] = useViewQueue(liveView, rootRef, busyRef);
  const disabled = disabledProp || lagging;
  useReal();
  const lang = useLang() === 'hi' ? 'hi' : 'en';
  const tx = useCallback((key, vars) => {
    let s = meta.text[key]?.[lang] ?? meta.text[key]?.en ?? key;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
    return s;
  }, [lang]);

  const geo = view?.geo || GEO;
  const ids = view?.players || players.map((p) => p.id);
  const mySeat = ids.indexOf(me);
  const viewSeat = mySeat === 1 ? 1 : 0; // spectators watch from seat 0
  const info = (id) => players.find((p) => p.id === id) || { id, name: id, color: 'var(--ink-3)' };
  const nameOf = (id) => (id === me ? tx('you') : info(id).name);
  const bottomId = ids[viewSeat];
  const topId = ids[1 - viewSeat];

  // ---- shot animation -------------------------------------------------------------------
  const shot = view?.lastShot || null;
  const seenShot = useRef(shot ? shot.n : 0);
  const [anim, setAnim] = useState(null); // { pos: [{x,y,k,sink}|null] }
  const [toast, setToast] = useState(null);
  const [puffs, setPuffs] = useState([]); // dust rising from a pocket when a piece drops in
  const animating = !!anim;
  const sound = useGameSound();

  useEffect(() => {
    if (!shot || shot.n === seenShot.current) return undefined;
    seenShot.current = shot.n;
    const msgs = [];
    if (shot.auto) msgs.push(tx('timedOut', { name: nameOf(shot.by) }));
    for (const e of shot.events || []) {
      if (e.type === 'foul') msgs.push(tx('foul'));
      else if (e.type === 'queen') msgs.push(tx('queenIn'));
      else if (e.type === 'covered') msgs.push(tx('covered', { name: nameOf(e.by) }));
      else if (e.type === 'returned' && e.i === 18 && e.why !== 'foul') msgs.push(tx('queenBack'));
      else if (e.type === 'returned' && e.why === 'last-before-queen') msgs.push(tx('pieceBack'));
    }
    const showToast = () => {
      if (shot.foul) { sound('foul'); if (shot.by === me) haptic('line'); }
      if (msgs.length) setToast({ text: msgs.join('. '), key: shot.n, bad: !!shot.foul });
    };
    if (!shot.auto) sound('strike');
    if (reducedMotion() || !shot.frames || !shot.start) { showToast(); return undefined; }
    const snaps = expandFrames(shot);
    // A pocket sound the first frame each piece drops in (pieces already down at the start excluded).
    const sunk = new Set();
    (snaps[0] || []).forEach((p, i) => { if (p && p.k >= 0) sunk.add(i); });
    // Hard rebounds off the rails nudge the whole board a little (compared frame to frame).
    const rail = new Map();
    for (let f = 1; f < snaps.length - 1; f++) {
      for (let i = 0; i < snaps[f].length; i++) {
        const p0 = snaps[f - 1][i], p1 = snaps[f][i], p2 = snaps[f + 1][i];
        if (!p0 || !p1 || !p2 || p1.k >= 0 || p2.k >= 0) continue;
        const vx0 = p1.x - p0.x, vx1 = p2.x - p1.x, vy0 = p1.y - p0.y, vy1 = p2.y - p1.y;
        if (vx0 * vx1 < 0 && Math.abs(vx0) > 0.005) rail.set(f, { dx: Math.sign(vx0) * Math.min(3, Math.abs(vx0) * 220), dy: 0 });
        else if (vy0 * vy1 < 0 && Math.abs(vy0) > 0.005) rail.set(f, { dx: 0, dy: Math.sign(vy0) * Math.min(3, Math.abs(vy0) * 220) });
      }
    }
    let lastKnock = -9;
    const fms = shot.frameMs || 16.7;
    const total = (snaps.length - 1) * fms;
    let raf = 0;
    busyRef.current = true;
    const t0 = performance.now();
    const tick = (nowT) => {
      const t = clamp(nowT - t0, 0, total + 220); // rAF time can be a little earlier than t0
      const fi = Math.min(snaps.length - 1, Math.floor(t / fms));
      const a = snaps[fi], b = snaps[Math.min(snaps.length - 1, fi + 1)];
      const hit = rail.get(fi);
      if (hit && fi - lastKnock > 6) { lastKnock = fi; knock(svgRef.current, { ...hit, duration: 170 }); }
      const u = clamp((t - fi * fms) / fms, 0, 1);
      const pos = a.map((p, i) => {
        if (!p) return null;
        if (p.k >= 0) {
          if (!sunk.has(i)) {
            sunk.add(i); sound('capture');
            if (shot.by === me && i !== STRIKER) haptic('mark');
            const pk0 = geo.pockets[p.k];
            const id = shot.n * 100 + i;
            setPuffs((l) => [...l, { id, x: pk0[0], y: pk0[1] }]);
            setTimeout(() => setPuffs((l) => l.filter((q) => q.id !== id)), 700);
          }
          // dropping into a pocket: slide to the pocket centre and sink
          const pk = geo.pockets[p.k];
          return { x: pk[0], y: pk[1], k: p.k, sink: 1 };
        }
        const q = b[i];
        if (q && q.k >= 0) {
          const pk = geo.pockets[q.k];
          return { x: p.x + (pk[0] - p.x) * u, y: p.y + (pk[1] - p.y) * u, k: -1, sink: u };
        }
        return q ? { x: p.x + (q.x - p.x) * u, y: p.y + (q.y - p.y) * u, k: -1, sink: 0 } : { ...p, sink: 0 };
      });
      setAnim({ pos });
      if (t < total + 220) raf = requestAnimationFrame(tick);
      else { busyRef.current = false; setAnim(null); showToast(); }
    };
    raf = requestAnimationFrame(tick);
    return () => { busyRef.current = false; cancelAnimationFrame(raf); setAnim(null); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shot?.n]);

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), TOAST_MS);
    return () => clearTimeout(t);
  }, [toast]);

  // ---- my shot: striker position and aim -----------------------------------------------------
  const myTurn = !!view && view.phase === 'play' && view.turn === me && mySeat >= 0;
  const [strikerT, setStrikerT] = useState(0.5);
  const [aim, setAim] = useState(null); // { angle, power, px, py } (shooter frame pointer)
  const [sent, setSent] = useState(false);
  const canShoot = myTurn && !disabled && !animating && !sent;
  const svgRef = useRef(null);
  const sliderRef = useRef(null);

  useEffect(() => { setSent(false); setAim(null); }, [view?.shotNo, view?.turn, view?.boardNo]);
  useEffect(() => {
    if (!sent) return undefined;
    const t = setTimeout(() => setSent(false), 4000); // the server answered with an error, or nothing
    return () => clearTimeout(t);
  }, [sent]);

  const pieces = view?.pieces || [];
  const fits = useCallback((t) => {
    if (mySeat < 0) return true;
    const [sx, sy] = toBoard(mySeat, geo.baseMin + (geo.baseMax - geo.baseMin) * t, geo.baseY);
    const min = geo.coinR + geo.strikerR;
    return pieces.every((p) => p.p || (p.x - sx) ** 2 + (p.y - sy) ** 2 >= min * min);
  }, [pieces, mySeat, geo]);
  const blocked = canShoot && !fits(strikerT);

  // Striker in the shooter frame of the viewer: u along the baseline, v = baseY.
  const strikerU = geo.baseMin + (geo.baseMax - geo.baseMin) * strikerT;

  const toLocal = (clientX, clientY) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const pt = svg.createSVGPoint();
    pt.x = clientX; pt.y = clientY;
    const m = svg.getScreenCTM();
    if (!m) return null;
    const p = pt.matrixTransform(m.inverse());
    return [p.x, p.y]; // the svg is drawn in the viewer's frame already
  };

  const aimFrom = (lx, ly) => {
    let dx = strikerU - lx, dy = geo.baseY - ly; // pull-back: shoot away from the pointer
    const len = Math.hypot(dx, dy);
    let angle = Math.atan2(-dy, dx) * 180 / Math.PI;
    if (angle < 0) angle = dx >= 0 ? 0 : 180; // cannot shoot backwards: clamp to the baseline
    if (len < 1e-6) return { angle: 90, power: 0, px: lx, py: ly };
    return { angle: Math.round(angle * 10) / 10, power: Math.round(clamp(len / MAX_PULL, 0, 1) * 100) / 100, px: lx, py: ly };
  };

  const onPointerDown = (e) => {
    if (!canShoot || blocked) return;
    const l = toLocal(e.clientX, e.clientY);
    if (!l) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setAim(aimFrom(l[0], l[1]));
  };
  const onPointerMove = (e) => {
    if (!aim) return;
    const l = toLocal(e.clientX, e.clientY);
    if (l) setAim(aimFrom(l[0], l[1]));
  };
  const onPointerUp = () => {
    if (!aim) return;
    const a = aim;
    setAim(null);
    if (!canShoot || blocked || a.power < MIN_POWER) return;
    setSent(true);
    haptic('mark');
    onMove?.({ type: 'shoot', x: Math.round(strikerT * 1000) / 1000, angle: a.angle, power: Math.max(0.02, a.power) });
  };

  // Slider: pointer drag and arrow keys.
  const sliderFrom = (clientX) => {
    const el = sliderRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setStrikerT(Math.round(clamp((clientX - r.left) / r.width, 0, 1) * 1000) / 1000);
  };
  const [sliding, setSliding] = useState(false);
  const onSliderDown = (e) => {
    if (!canShoot) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setSliding(true);
    sliderFrom(e.clientX);
  };
  const onSliderMove = (e) => { if (sliding) sliderFrom(e.clientX); };
  const onSliderUp = () => setSliding(false);
  const onSliderKey = (e) => {
    if (!canShoot) return;
    const step = e.shiftKey ? 0.1 : 0.02;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { setStrikerT((t) => clamp(Math.round((t - step) * 1000) / 1000, 0, 1)); e.preventDefault(); }
    else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { setStrikerT((t) => clamp(Math.round((t + step) * 1000) / 1000, 0, 1)); e.preventDefault(); }
    else if (e.key === 'Home') { setStrikerT(0); e.preventDefault(); }
    else if (e.key === 'End') { setStrikerT(1); e.preventDefault(); }
  };

  // ---- what to draw --------------------------------------------------------------------------
  // Positions in the viewer's frame.
  const vf = (x, y) => toBoard(viewSeat, x, y);
  const discs = [];
  if (anim) {
    anim.pos.forEach((p, i) => {
      if (!p || p.sink >= 1) return;
      const [x, y] = vf(p.x, p.y);
      discs.push({ i, x, y, sink: p.sink });
    });
  } else {
    pieces.forEach((p, i) => { if (!p.p) { const [x, y] = vf(p.x, p.y); discs.push({ i, x, y, sink: 0 }); } });
  }
  const kindOf = (i) => (i === STRIKER ? 'striker' : i === 18 ? 'queen' : i < 9 ? 'light' : 'dark');
  // Striker at rest: mine while I aim, else at the shooter's baseline centre (dimmed).
  let restStriker = null;
  if (!anim && view && view.phase === 'play' && view.turn) {
    if (myTurn) restStriker = { x: strikerU, y: geo.baseY, faded: false };
    else {
      const s = ids.indexOf(view.turn);
      const [bx, by] = toBoard(s, 0.5, geo.baseY);
      const [x, y] = vf(bx, by);
      restStriker = { x, y, faded: true };
    }
  }

  // Aim guide in the viewer's frame (which is the shooter's frame when it is my shot).
  let guide = null;
  if (aim && canShoot) {
    const rad = aim.angle * Math.PI / 180;
    const ux = Math.cos(rad), uy = -Math.sin(rad);
    const len = 0.08 + aim.power * 0.2;
    const coins = [];
    pieces.forEach((p, i) => { if (!p.p && i !== STRIKER) { const [x, y] = vf(p.x, p.y); coins.push({ x, y }); } });
    guide = {
      x2: strikerU + ux * len, y2: geo.baseY + uy * len,
      px: aim.px, py: aim.py,
      weak: aim.power < MIN_POWER,
      cast: aim.power >= MIN_POWER ? castAim(strikerU, geo.baseY, ux, uy, coins, geo) : null,
    };
  }

  // ---- status -----------------------------------------------------------------------------
  let status = '';
  let banner = null;
  if (view) {
    if (view.phase === 'over') {
      if (view.left) banner = tx('opponentLeft', { name: info(view.left).name });
      else banner = view.winner === me ? tx('youWin') : tx('theyWin', { name: info(view.winner).name });
    } else if (view.phase === 'between' && !animating) {
      banner = `${view.boardWinner === me ? tx('youWinBoard') : tx('theyWinBoard', { name: info(view.boardWinner).name })}. ${tx('nextBoard')}`;
    }
    if (animating) status = tx('rolling');
    else if (view.phase === 'play') {
      if (myTurn) status = blocked ? tx('blocked') : aim ? tx('hintAim') : tx('hintPlace');
      else if (view.turn) status = info(view.turn).isBot ? tx('thinking', { name: info(view.turn).name }) : tx('theirTurn', { name: nameOf(view.turn) });
    }
  }
  const q = view?.queen || { status: 'board' };
  const queenText = q.status === 'covered' ? tx('queenCovered', { name: nameOf(q.by) }) : q.status === 'pending' ? tx('queenPending') : tx('queenOn');

  const chip = (id) => {
    if (!id) return null;
    const p = info(id);
    const col = view?.colors?.[id] || 'w';
    const turn = view?.turn === id && view?.phase === 'play';
    const boards = view?.boardsToWin > 1 ? view.boards?.[id] || 0 : null;
    return (
      <div className={`cr-chip rl-mat rl-wood-dark rl-bevel rl-drop${turn ? ' is-turn' : ''}${view?.winner === id ? ' is-win' : ''}`} style={{ '--pc': p.color || 'var(--ink-3)' }}>
        <span className="cr-chip-dot" aria-hidden="true" />
        <span className="cr-chip-name rl-engrave">{nameOf(id)}</span>
        <svg className="cr-chip-piece" viewBox="-1 -1 2 2" aria-hidden="true" focusable="false">
          <g className={`cr-disc cr-${col === 'w' ? 'light' : 'dark'}`}>
            <circle r="0.92" className="cr-disc-body" /><circle r="0.6" className="cr-disc-ring" />
          </g>
        </svg>
        <span className="cr-chip-count" aria-label={`${col === 'w' ? tx('light') : tx('dark')}: ${tx('pocketedOf', { n: view?.pocketed?.[id] ?? 0 })}`}>
          {tx('pocketedOf', { n: view?.pocketed?.[id] ?? 0 })}
        </span>
        {boards !== null && (
          <span className="cr-chip-boards" aria-hidden="true">
            {Array.from({ length: view.boardsToWin }, (_, k) => <i key={k} className={k < boards ? 'on' : ''} />)}
          </span>
        )}
      </div>
    );
  };

  const thumbLeft = `${((geo.baseMin + FRAME + strikerT * (geo.baseMax - geo.baseMin)) / (1 + 2 * FRAME)) * 100}%`;
  const trackL = `${((geo.baseMin + FRAME) / (1 + 2 * FRAME)) * 100}%`;
  const trackW = `${((geo.baseMax - geo.baseMin) / (1 + 2 * FRAME)) * 100}%`;

  return (
    <div className="cr-board" ref={rootRef}>
      <div className="cr-stage">
        <div className="cr-col">
          <div className="cr-top">{chip(topId)}</div>
          <div className={`cr-svgwrap${aim ? ' is-aiming' : ''}`}>
            <svg
              ref={svgRef}
              className={`cr-svg${canShoot && !blocked ? ' can-aim' : ''}`}
              viewBox={VB}
              role="img"
              aria-label={tx('boardLabel')}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={() => setAim(null)}
            >
              <BoardArt geo={geo} />
              {puffs.map((q) => { const [px, py] = vf(q.x, q.y); return <circle key={q.id} cx={px} cy={py} r={geo.pocketR} className="cr-puff" />; })}
              {discs.map((d) => (
                <Coin key={d.i} kind={kindOf(d.i)} x={d.x} y={d.y} r={d.i === STRIKER ? geo.strikerR : geo.coinR} sink={d.sink} />
              ))}
              {guide && (
                <g className={`cr-guide${guide.weak ? ' is-weak' : ''}`} pointerEvents="none">
                  <line x1={strikerU + 0.004} y1={geo.baseY + 0.006} x2={guide.px + 0.004} y2={guide.py + 0.006} className="cr-guide-pull-shadow" />
                  <line x1={strikerU} y1={geo.baseY} x2={guide.px} y2={guide.py} className="cr-guide-pull" />
                  <circle cx={guide.px} cy={guide.py} r={0.009} className="cr-guide-grip" />
                  {guide.cast ? guide.cast.segs.map((sg, k) => (
                    <line key={`c${k}`} x1={sg[0]} y1={sg[1]} x2={sg[2]} y2={sg[3]} className="cr-guide-path" />
                  )) : null}
                  {guide.cast?.ghost ? <circle cx={guide.cast.ghost.x} cy={guide.cast.ghost.y} r={geo.strikerR} className="cr-guide-ghost" /> : null}
                  {guide.cast?.coin ? (
                    <line x1={guide.cast.coin.x} y1={guide.cast.coin.y} x2={guide.cast.coin.x + guide.cast.coin.dx * (0.06 + aim.power * 0.12)} y2={guide.cast.coin.y + guide.cast.coin.dy * (0.06 + aim.power * 0.12)} className="cr-guide-coin" />
                  ) : null}
                  <line x1={strikerU} y1={geo.baseY} x2={guide.x2} y2={guide.y2} className="cr-guide-line" />
                  <circle cx={guide.x2} cy={guide.y2} r={0.008} className="cr-guide-tip" />
                </g>
              )}
              {restStriker && (
                <g className={`cr-rest${blocked ? ' is-blocked' : ''}`}>
                  <Coin kind="striker" x={restStriker.x} y={restStriker.y} r={geo.strikerR} faded={restStriker.faded} lift={aim && canShoot ? 0.007 : 0} />
                  {myTurn && canShoot && !aim && <circle cx={restStriker.x} cy={restStriker.y} r={geo.strikerR + 0.012} className="cr-striker-halo" />}
                </g>
              )}
            </svg>
            {toast && <div key={toast.key} className={`cr-toast${toast.bad ? ' is-bad' : ''}`} role="status">{toast.text}</div>}
            {banner && <div className="cr-banner" role="status">{banner}</div>}
            {aim && canShoot && (
              <div className="cr-power" aria-hidden="true">
                <span>{tx('power')}</span>
                <b style={{ '--p': aim.power }} />
              </div>
            )}
          </div>
          <div
            ref={sliderRef}
            className={`cr-slider${canShoot ? '' : ' is-off'}${blocked ? ' is-blocked' : ''}`}
            style={{ '--tl': trackL, '--tw': trackW }}
            role="slider"
            tabIndex={canShoot ? 0 : -1}
            aria-label={tx('strikerSlider')}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(strikerT * 100)}
            aria-disabled={!canShoot}
            onPointerDown={onSliderDown}
            onPointerMove={onSliderMove}
            onPointerUp={onSliderUp}
            onPointerCancel={onSliderUp}
            onKeyDown={onSliderKey}
          >
            <span className="cr-slider-track rl-mat rl-metal rl-recess" />
            <span className="cr-slider-thumb rl-ball" style={{ left: thumbLeft }} />
          </div>
          <div className="cr-status" aria-live="polite">
            <span className="cr-status-text">{status}</span>
            <span className={`cr-queen is-${q.status}`}>
              <svg viewBox="-1 -1 2 2" aria-hidden="true" focusable="false"><g className="cr-disc cr-queen"><circle r="0.92" className="cr-disc-body" /><circle r="0.6" className="cr-disc-ring" /></g></svg>
              {tx('queen')}: {queenText}
            </span>
          </div>
          <div className="cr-bottom">{chip(bottomId)}</div>
        </div>
      </div>
    </div>
  );
}
