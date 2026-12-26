import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n/index.js';
import meta from './meta.js';
import { useGameSound } from '../../play/feel/sound';
import { useReal, Sphere, Pit, Sheen, TexturePattern, knock } from '../../play/real';
import { simulate, placementOk, R, W, H, HEAD_X, POCKETS } from '../../../../games/pool/physics.js';
import './Board.css';

// Table art in table units: the cloth is [0, 2] x [0, 1]; the wooden rail is RAIL wide around it.
const RAIL = 0.09;
const TOAST_MS = 2600;
const JITTER_PX = 14; // a finger lifting off the glass moves a few pixels: ignore that on release
const MIN_POWER = 0.03;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const calmMotion = () => {
  try { return document.documentElement.classList.contains('lite') || window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
};
const degOf = (dx, dy) => { let a = Math.atan2(dy, dx) * 180 / Math.PI; if (a < 0) a += 360; return a; };

// Ball colours from the theme tokens: 1-7 solids, 8 black, 9-15 the same colours as stripes.
const HUES = [
  null,
  'var(--brass)', 'var(--info)', 'var(--bad)', 'color-mix(in srgb, var(--info) 50%, var(--bad))',
  'color-mix(in srgb, var(--brass) 55%, var(--bad))', 'var(--ok)', 'color-mix(in srgb, var(--bad) 55%, #000)',
];
const CUE_COLOR = 'color-mix(in srgb, var(--ink) 92%, var(--brass))';
const EIGHT_COLOR = 'color-mix(in srgb, var(--edge) 55%, #000)';
const hueOf = (n) => (n === 8 ? EIGHT_COLOR : HUES[n > 8 ? n - 8 : n]);

// The coloured band of a striped ball: the part of the circle between y - h and y + h.
function band(x, y, r) {
  const h = r * 0.52, a = Math.sqrt(r * r - h * h);
  return `M${x - a} ${y - h}L${x + a} ${y - h}A${r} ${r} 0 0 1 ${x + a} ${y + h}L${x - a} ${y + h}A${r} ${r} 0 0 1 ${x - a} ${y - h}Z`;
}

const Ball = memo(function Ball({ n, x, y, sink = 0 }) {
  const r = R * (1 - sink * 0.25);
  if (n === 0) return <Sphere cx={x} cy={y} r={r} color={CUE_COLOR} />;
  const stripe = n > 8;
  return (
    <g opacity={1 - sink * 0.8}>
      <Sphere cx={x} cy={y} r={r} color={stripe ? CUE_COLOR : hueOf(n)} spec={false} />
      {stripe ? <path d={band(x, y, r)} style={{ fill: hueOf(n) }} className="pl-stripe" /> : null}
      <circle cx={x} cy={y} r={r * 0.44} className="pl-num-bg" />
      <text x={x} y={y + r * 0.2} className="pl-num" fontSize={r * 0.6}>{n}</text>
      <circle cx={x} cy={y} r={r} fill="url(#rl-dome)" />
      <ellipse cx={x - r * 0.36} cy={y - r * 0.42} rx={r * 0.28} ry={r * 0.18} transform={`rotate(-35 ${x - r * 0.36} ${y - r * 0.42})`} fill="url(#rl-spec)" />
    </g>
  );
});

const TableArt = memo(function TableArt({ uid }) {
  const fw = W + 2 * RAIL, fh = H + 2 * RAIL;
  return (
    <g>
      <defs>
        <TexturePattern id={`${uid}-wood`} name="grain" tile={0.5} base="var(--rl-c-wood-dark)" />
        <TexturePattern id={`${uid}-felt`} name="fibre" tile={0.25} base="var(--rl-c-felt)" />
        <radialGradient id={`${uid}-light`} cx="0.5" cy="0.45" r="0.65">
          <stop offset="0" stopColor="#fff" stopOpacity="0.12" /><stop offset="1" stopColor="#000" stopOpacity="0.28" />
        </radialGradient>
      </defs>
      <rect x={-RAIL} y={-RAIL} width={fw} height={fh} rx={0.06} fill={`url(#${uid}-wood)`} />
      <Sheen x={-RAIL} y={-RAIL} width={fw} height={fh} rx={0.06} />
      <rect x={-RAIL + 0.005} y={-RAIL + 0.005} width={fw - 0.01} height={fh - 0.01} rx={0.055} fill="none" stroke="url(#rl-rim)" strokeWidth={0.01} />
      {/* cushions: a darker band of cloth just inside the rail */}
      <rect x={-0.03} y={-0.03} width={W + 0.06} height={H + 0.06} className="pl-cushion" />
      <rect x={0} y={0} width={W} height={H} fill={`url(#${uid}-felt)`} />
      <rect x={0} y={0} width={W} height={H} fill={`url(#${uid}-light)`} />
      <rect x={0} y={0} width={W} height={H} className="pl-cloth-edge" />
      {/* head string, foot spot and the rail sights */}
      <line x1={HEAD_X} y1={0} x2={HEAD_X} y2={H} className="pl-headstring" />
      <circle cx={1.5} cy={0.5} r={0.008} className="pl-spot" />
      {[0.25, 0.5, 0.75, 1.25, 1.5, 1.75].map((sx) => (
        <g key={sx}><circle cx={sx} cy={-RAIL / 2 - 0.012} r={0.007} className="pl-sight" /><circle cx={sx} cy={H + RAIL / 2 + 0.012} r={0.007} className="pl-sight" /></g>
      ))}
      {[0.25, 0.5, 0.75].map((sy) => (
        <g key={sy}><circle cx={-RAIL / 2 - 0.012} cy={sy} r={0.007} className="pl-sight" /><circle cx={W + RAIL / 2 + 0.012} cy={sy} r={0.007} className="pl-sight" /></g>
      ))}
      {POCKETS.map(([px, py, pr], k) => (
        <g key={k}>
          <circle cx={px} cy={py} r={pr + 0.012} className="pl-pocket-rim" />
          <Pit cx={px} cy={py} r={pr * 0.92} fill="color-mix(in srgb, var(--edge) 70%, #000)" />
        </g>
      ))}
    </g>
  );
});

// Expand sparse frames ([i, x, y, ...], x = -1 means the ball dropped into pocket y) into snapshots.
function expandFrames(start, frames) {
  const cur = start.map((p) => (p ? { x: p[0], y: p[1], k: -1 } : null));
  const out = [cur.map((p) => (p ? { ...p } : null))];
  for (const f of frames) {
    for (let q = 0; q < f.length; q += 3) {
      const i = f[q];
      if (f[q + 1] === -1) cur[i] = { ...(cur[i] || { x: 1, y: 0.5 }), k: f[q + 2] };
      else cur[i] = { x: f[q + 1] / 10000, y: f[q + 2] / 10000, k: -1 };
    }
    out.push(cur.map((p) => (p ? { ...p } : null)));
  }
  return out;
}

// First thing the cue ball meets along (ux, uy): a ball (ghost position) or a cushion.
function rayHit(balls, cx, cy, ux, uy) {
  let best = Infinity, hitN = -1;
  for (let n = 1; n < balls.length; n++) {
    const b = balls[n];
    if (!b || b.p) continue;
    const ox = b.x - cx, oy = b.y - cy;
    const t = ox * ux + oy * uy;
    if (t <= 0) continue;
    const d2 = ox * ox + oy * oy - t * t;
    const rr = 4 * R * R;
    if (d2 > rr) continue;
    const tt = t - Math.sqrt(rr - d2);
    if (tt < best) { best = tt; hitN = n; }
  }
  // cushions (ball centre stays R inside)
  const tw = [];
  if (ux > 0) tw.push((W - R - cx) / ux); if (ux < 0) tw.push((R - cx) / ux);
  if (uy > 0) tw.push((H - R - cy) / uy); if (uy < 0) tw.push((R - cy) / uy);
  const wall = Math.max(0, Math.min(...tw));
  if (wall < best) return { t: wall, n: -1 };
  return { t: best, n: hitN };
}

export default function Board({ view, me, players = [], onMove, disabled = false }) {
  useReal();
  const lang = useLang() === 'hi' ? 'hi' : 'en';
  const tx = useCallback((key, vars) => {
    let s = meta.text[key]?.[lang] ?? meta.text[key]?.en ?? key;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
    return s;
  }, [lang]);
  const uid = useMemo(() => `pl${Math.random().toString(36).slice(2, 8)}`, []);
  const sound = useGameSound();
  const ids = view?.players || players.map((p) => p.id);
  const info = (id) => players.find((p) => p.id === id) || { id, name: id, color: 'var(--ink-3)' };
  const nameOf = (id) => (id === me ? tx('you') : info(id).name);
  const mySeat = ids.indexOf(me);
  const oppId = ids[mySeat === 1 ? 0 : 1];
  const meId = ids[mySeat === 1 ? 1 : 0];

  // ---- layout: landscape table, or turned upright when the space is tall --------------------
  const stageRef = useRef(null);
  const [box, setBox] = useState({ w: 360, h: 300 });
  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;
    const measure = () => { const r = el.getBoundingClientRect(); if (r.width > 0 && r.height > 0) setBox({ w: r.width, h: r.height }); };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const fw = W + 2 * RAIL, fh = H + 2 * RAIL;
  const landscapeScale = Math.min(box.w / fw, box.h / fh);
  const portraitScale = Math.min(box.w / fh, box.h / fw);
  const portrait = portraitScale > landscapeScale * 1.08;
  const scale = portrait ? portraitScale : landscapeScale;
  const svgW = Math.floor((portrait ? fh : fw) * scale), svgH = Math.floor((portrait ? fw : fh) * scale);
  const viewBox = portrait ? `${-RAIL} ${-RAIL} ${fh} ${fw}` : `${-RAIL} ${-RAIL} ${fw} ${fh}`;
  // table (x, y) -> drawn (y, 2 - x) when upright, so the break end sits at the bottom
  const tableTransform = portrait ? 'matrix(0 -1 1 0 0 2)' : undefined;
  const pxPerUnit = scale;

  // ---- shot animation (replayed locally with the same physics the server ran) -------------
  const shot = view?.lastShot || null;
  const seen = useRef(shot ? shot.n : 0);
  const [anim, setAnim] = useState(null);
  const [toast, setToast] = useState(null);
  const svgRef = useRef(null);
  const tableRef = useRef(null);
  const animating = !!anim;
  useEffect(() => {
    if (!shot || shot.n === seen.current) return undefined;
    seen.current = shot.n;
    const msgs = [];
    let bad = false;
    for (const e of shot.events || []) {
      if (e.type === 'foul') { msgs.push(tx(`foul_${e.why}`)); bad = true; }
      else if (e.type === 'groups') msgs.push(tx('groupsSet', { name: nameOf(e.by), group: tx(e.group) }));
      else if (e.type === 'spot8') msgs.push(tx('spot8'));
      else if (e.type === 'eight-in') msgs.push(tx('eightWin', { name: nameOf(shot.by) }));
      else if (e.type === 'eight-lost') { msgs.push(tx(`lost_${e.why}`)); bad = true; }
    }
    const finish = () => {
      if (bad) sound('foul');
      if (msgs.length) setToast({ text: msgs.join('. '), key: shot.n, bad });
    };
    if (!shot.start || shot.timeout) { finish(); return undefined; }
    sound('strike');
    if (calmMotion()) { finish(); return undefined; }
    const balls = shot.start.map((p) => (p ? { x: p[0], y: p[1], p: false } : { p: true }));
    const sim = simulate(balls, shot.angle, shot.power, shot.spin || 0, { frames: true, breakShot: !!shot.breakShot });
    const snaps = expandFrames(shot.start, sim.frames);
    const fms = sim.frameMs;
    const total = (snaps.length - 1) * fms;
    const sunk = new Set();
    let raf = 0;
    let lastKnock = -99;
    const t0 = performance.now();
    const tick = (now) => {
      const t = clamp(now - t0, 0, total + 160);
      const fi = Math.min(snaps.length - 1, Math.floor(t / fms));
      const a = snaps[fi], b = snaps[Math.min(snaps.length - 1, fi + 1)];
      const u = clamp((t - fi * fms) / fms, 0, 1);
      const pos = a.map((p, i) => {
        if (!p) return null;
        if (p.k >= 0) {
          if (!sunk.has(i)) { sunk.add(i); sound('capture'); if (fi - lastKnock > 8) { lastKnock = fi; knock(svgRef.current, { dx: 0, dy: 1.5, duration: 160 }); } }
          return null;
        }
        const q = b[i];
        if (q && q.k >= 0) { const pk = POCKETS[q.k]; return { x: p.x + (pk[0] - p.x) * u, y: p.y + (pk[1] - p.y) * u, sink: u }; }
        return q ? { x: p.x + (q.x - p.x) * u, y: p.y + (q.y - p.y) * u, sink: 0 } : { x: p.x, y: p.y, sink: 0 };
      });
      setAnim(pos);
      if (t < total + 160) raf = requestAnimationFrame(tick);
      else { setAnim(null); finish(); }
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); setAnim(null); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shot?.n]);
  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), TOAST_MS);
    return () => clearTimeout(t);
  }, [toast]);

  // ---- my shot -----------------------------------------------------------------------------
  const myTurn = !!view && view.phase === 'play' && view.turn === me && mySeat >= 0;
  const [sent, setSent] = useState(false);
  const canShoot = myTurn && !disabled && !animating && !sent;
  const balls = useMemo(() => (view?.balls || []).map((b) => (b.p ? { p: true } : { x: b.x, y: b.y, p: false })), [view?.balls]);
  const [aimDeg, setAimDeg] = useState(0);
  const [cuePos, setCuePos] = useState(null); // ball in hand: where I put it
  const [spin, setSpin] = useState(0);
  const [power, setPower] = useState(0);
  const [call, setCall] = useState(null);
  const [mode, setMode] = useState(null); // 'aim' | 'place' while a finger is down on the table
  const dragRef = useRef(null);
  const powerRef = useRef(null);
  const onEight = !!view?.onEight?.[me];
  const inHand = canShoot && view?.ballInHand;
  const cue = inHand && cuePos ? { x: cuePos[0], y: cuePos[1] } : balls[0] && !balls[0].p ? balls[0] : { x: 0.42, y: 0.5 };
  const placeOk = !inHand || placementOk(balls, cue.x, cue.y, view?.kitchen);

  // a fresh turn: aim at the rack or the nearest legal ball, reset the controls
  useEffect(() => {
    setSent(false); setPower(0); setCall(null); setSpin(0); setMode(null); dragRef.current = null; powerRef.current = null;
    if (!view) return;
    let start = balls[0] && !balls[0].p ? [balls[0].x, balls[0].y] : [0.42, 0.5];
    if (view.ballInHand && view.turn === me) {
      start = view.kitchen ? [0.42, 0.5] : start;
      if (!placementOk(balls, start[0], start[1], view.kitchen)) {
        for (let k = 0; k < 200; k++) { const x = R + 0.02 + (k % 20) * 0.02, y = 0.1 + Math.floor(k / 20) * 0.08; if (placementOk(balls, x, y, view.kitchen)) { start = [x, y]; break; } }
      }
      setCuePos(start);
    } else setCuePos(null);
    setAimDeg(Math.round(degOf(1.5 - start[0], 0.5 - start[1]) * 100) / 100);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view?.shotNo, view?.turn, view?.frameNo]);
  useEffect(() => {
    if (!sent) return undefined;
    const t = setTimeout(() => setSent(false), 4000);
    return () => clearTimeout(t);
  }, [sent]);

  const toTable = (e) => {
    const g = tableRef.current;
    const svg = svgRef.current;
    if (!g || !svg) return null;
    const m = g.getScreenCTM();
    if (!m) return null;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    const p = pt.matrixTransform(m.inverse());
    return [p.x, p.y];
  };
  const pocketAt = (x, y) => {
    for (let k = 0; k < 6; k++) {
      const [px, py] = POCKETS[k];
      if (Math.hypot(x - px, y - py) < Math.max(0.085, 26 / pxPerUnit)) return k;
    }
    return -1;
  };
  const onTableDown = (e) => {
    if (!canShoot || e.button > 0) return;
    const p = toTable(e);
    if (!p) return;
    if (onEight) {
      const k = pocketAt(p[0], p[1]);
      if (k >= 0) { setCall(k); sound('tap'); return; }
    }
    e.preventDefault();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
    const grab = Math.max(R * 2.2, 22 / pxPerUnit);
    if (inHand && Math.hypot(p[0] - cue.x, p[1] - cue.y) < grab) {
      dragRef.current = { id: e.pointerId, kind: 'place', dx: cue.x - p[0], dy: cue.y - p[1], cx: e.clientX, cy: e.clientY };
      setMode('place');
      return;
    }
    dragRef.current = { id: e.pointerId, kind: 'aim', cx: e.clientX, cy: e.clientY, last: aimDeg };
    setMode('aim');
    if (Math.hypot(p[0] - cue.x, p[1] - cue.y) > R) setAimDeg(Math.round(degOf(p[0] - cue.x, p[1] - cue.y) * 100) / 100);
  };
  const onTableMove = (e) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    const p = toTable(e);
    if (!p) return;
    if (d.kind === 'place') {
      const x = clamp(p[0] + d.dx, R, view?.kitchen ? HEAD_X : W - R), y = clamp(p[1] + d.dy, R, H - R);
      setCuePos([Math.round(x * 10000) / 10000, Math.round(y * 10000) / 10000]);
    } else if (Math.hypot(p[0] - cue.x, p[1] - cue.y) > R) {
      const a = Math.round(degOf(p[0] - cue.x, p[1] - cue.y) * 100) / 100;
      setAimDeg(a);
      dragRef.current = { ...d, cx: e.clientX, cy: e.clientY, last: a };
    }
  };
  const onTableUp = (e) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    dragRef.current = null;
    setMode(null);
    // release jitter: keep the angle shown at the last move rather than the lift-off point
    if (d.kind === 'aim' && Math.hypot(e.clientX - d.cx, e.clientY - d.cy) < JITTER_PX) setAimDeg(d.last);
  };

  const shoot = (pw) => {
    if (!canShoot || pw < MIN_POWER || !placeOk) return;
    if (onEight && call === null) { setToast({ text: tx('callEight'), key: Date.now(), bad: true }); return; }
    const move = { type: 'shoot', angle: Math.round(aimDeg * 100) / 100, power: Math.round(clamp(pw, 0.02, 1) * 1000) / 1000, spin: Math.round(spin * 20) / 20 };
    if (view.ballInHand) move.cue = [cue.x, cue.y];
    if (onEight) move.call = call;
    setSent(true);
    setPower(0);
    onMove?.(move);
  };

  // power bar: drag the cue back (left), let go to shoot
  const barRef = useRef(null);
  const powerFrom = (clientX) => {
    const r = barRef.current?.getBoundingClientRect();
    const p0 = powerRef.current;
    if (!r || !p0) return 0;
    return clamp((p0.x0 - clientX) / (r.width * 0.85), 0, 1);
  };
  const onBarDown = (e) => {
    if (!canShoot || e.button > 0) return;
    e.preventDefault();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
    powerRef.current = { id: e.pointerId, x0: e.clientX, cx: e.clientX, last: 0 };
    setPower(0);
  };
  const onBarMove = (e) => {
    const p0 = powerRef.current;
    if (!p0 || p0.id !== e.pointerId) return;
    const pw = powerFrom(e.clientX);
    powerRef.current = { ...p0, cx: e.clientX, last: pw };
    setPower(pw);
  };
  const onBarUp = (e) => {
    const p0 = powerRef.current;
    if (!p0 || p0.id !== e.pointerId) return;
    powerRef.current = null;
    const pw = Math.abs(e.clientX - p0.cx) < JITTER_PX ? p0.last : powerFrom(e.clientX);
    if (pw >= MIN_POWER) shoot(pw); else setPower(0);
  };
  const onBarKey = (e) => {
    if (!canShoot) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { setPower((p) => clamp(p + 0.05, 0, 1)); e.preventDefault(); }
    else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { setPower((p) => clamp(p - 0.05, 0, 1)); e.preventDefault(); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); shoot(power); }
  };
  const onTableKey = (e) => {
    if (!canShoot) return;
    const step = e.shiftKey ? 0.1 : 1;
    if (e.key === 'ArrowLeft') { setAimDeg((a) => Math.round(((a - step + 360) % 360) * 100) / 100); e.preventDefault(); }
    else if (e.key === 'ArrowRight') { setAimDeg((a) => Math.round(((a + step) % 360) * 100) / 100); e.preventDefault(); }
    else if (onEight && /^[1-6]$/.test(e.key)) { setCall(Number(e.key) - 1); e.preventDefault(); }
  };
  // spin: a cue-ball face; tap high for follow, low for draw
  const spinRef = useRef(null);
  const spinFrom = (e) => {
    const r = spinRef.current?.getBoundingClientRect();
    if (!r) return;
    setSpin(Math.round(clamp(-((e.clientY - r.top) / r.height - 0.5) * 2.4, -1, 1) * 20) / 20);
  };
  const onSpinDown = (e) => {
    if (!canShoot) return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
    spinRef.current.dataset.on = '1';
    spinFrom(e);
  };
  const onSpinMove = (e) => { if (spinRef.current?.dataset.on === '1') spinFrom(e); };
  const onSpinUp = () => { if (spinRef.current) spinRef.current.dataset.on = ''; };
  const onSpinKey = (e) => {
    if (!canShoot) return;
    if (e.key === 'ArrowUp') { setSpin((s) => clamp(Math.round((s + 0.1) * 20) / 20, -1, 1)); e.preventDefault(); }
    else if (e.key === 'ArrowDown') { setSpin((s) => clamp(Math.round((s - 0.1) * 20) / 20, -1, 1)); e.preventDefault(); }
  };

  // ---- aim guide ----------------------------------------------------------------------------
  let guide = null;
  if (canShoot && view) {
    const ux = Math.cos(aimDeg * Math.PI / 180), uy = Math.sin(aimDeg * Math.PI / 180);
    const long = view.options?.guide !== 'short';
    const hit = rayHit(balls, cue.x, cue.y, ux, uy);
    const len = long ? hit.t : Math.min(hit.t, 0.3);
    guide = { x2: cue.x + ux * len, y2: cue.y + uy * len, ghost: null, obj: null };
    if (long && hit.n > 0) {
      const gx = cue.x + ux * hit.t, gy = cue.y + uy * hit.t;
      const b = balls[hit.n];
      let ox = b.x - gx, oy = b.y - gy;
      const ol = Math.hypot(ox, oy) || 1;
      ox /= ol; oy /= ol;
      const cut = ux * ox + uy * oy;
      guide.ghost = { x: gx, y: gy };
      guide.obj = { x1: b.x, y1: b.y, x2: b.x + ox * 0.32 * cut, y2: b.y + oy * 0.32 * cut };
      // cue ball goes off along the tangent
      const tx2 = ux - ox * cut, ty2 = uy - oy * cut;
      guide.tan = { x2: gx + tx2 * 0.18, y2: gy + ty2 * 0.18 };
    }
  }
  const pull = power * 0.22;
  const cueStick = canShoot && view ? (() => {
    const ux = Math.cos(aimDeg * Math.PI / 180), uy = Math.sin(aimDeg * Math.PI / 180);
    const a = R * 1.4 + pull, b = a + 0.9;
    return { x1: cue.x - ux * a, y1: cue.y - uy * a, x2: cue.x - ux * b, y2: cue.y - uy * b };
  })() : null;

  // ---- what to draw ---------------------------------------------------------------------------
  const drawn = [];
  if (anim) anim.forEach((p, n) => { if (p && n > 0) drawn.push({ n, ...p }); });
  else balls.forEach((b, n) => { if (!b.p && n > 0) drawn.push({ n, x: b.x, y: b.y, sink: 0 }); });
  const cueDraw = anim ? (anim[0] ? { ...anim[0] } : null) : (balls[0] && !balls[0].p ? { x: cue.x, y: cue.y, sink: 0 } : null);

  // ---- status -------------------------------------------------------------------------------
  let status = '';
  let banner = null;
  if (view) {
    if (view.phase === 'over') {
      if (view.leftBy) banner = tx('opponentLeft', { name: info(view.leftBy).name });
      else if (view.winner) banner = view.winner === me ? tx('youWin') : tx('theyWin', { name: info(view.winner).name });
    } else if (view.phase === 'between' && !animating) {
      banner = `${view.frameWinner === me ? tx('youWinFrame') : tx('theyWinFrame', { name: info(view.frameWinner).name })}. ${tx('nextFrame')}`;
    }
    if (animating) status = tx('rolling');
    else if (view.phase === 'play') {
      if (myTurn) {
        if (inHand && !placeOk) status = tx('badSpot');
        else if (onEight) status = call === null ? tx('callEight') : tx('called');
        else if (view.breakShot) status = tx('yourBreak');
        else if (view.ballInHand) status = tx('inHand');
        else status = tx('yourShot');
      } else if (view.turn) {
        status = info(view.turn).isBot ? tx('thinking', { name: info(view.turn).name }) : tx('theirShot', { name: nameOf(view.turn) });
        if (view.ballInHand && !view.breakShot) status = tx('ballInHandFor', { name: nameOf(view.turn) });
      }
    }
  }

  const chip = (id) => {
    if (!id) return null;
    const p = info(id);
    const g = view?.groups?.[id];
    const turn = view?.turn === id && view?.phase === 'play';
    const left = view?.left?.[id];
    const label = view?.onEight?.[id] ? tx('onEight') : g ? `${tx(g)} · ${tx('leftOf', { n: left })}` : tx('open');
    const mine = g ? (g === 'solid' ? [1, 2, 3, 4, 5, 6, 7] : [9, 10, 11, 12, 13, 14, 15]) : [];
    return (
      <div className={`pl-chip rl-mat rl-wood-dark rl-bevel rl-drop${turn ? ' is-turn' : ''}${view?.winner === id ? ' is-win' : ''}`} style={{ '--pc': p.color || 'var(--ink-3)' }}>
        <span className="pl-chip-dot" aria-hidden="true" />
        <span className="pl-chip-name rl-engrave">{nameOf(id)}</span>
        <span className="pl-chip-group">{label}</span>
        <svg className="pl-chip-balls" viewBox={`0 0 ${7 * 2.3 * R} ${2.3 * R}`} aria-hidden="true" focusable="false">
          {mine.map((n, i) => (balls[n] && !balls[n].p ? <Ball key={n} n={n} x={R * 1.15 + i * 2.3 * R} y={R * 1.15} /> : <circle key={n} cx={R * 1.15 + i * 2.3 * R} cy={R * 1.15} r={R * 0.4} className="pl-chip-hole" />))}
        </svg>
        {view?.winsNeeded > 1 && <span className="pl-chip-frames" aria-label={tx('framesWon', { n: view.wins?.[id] || 0 })}>{Array.from({ length: view.winsNeeded }, (_, k) => <i key={k} className={k < (view.wins?.[id] || 0) ? 'on' : ''} />)}</span>}
      </div>
    );
  };

  return (
    <div className="pl-board">
      <div className="pl-top">{chip(oppId)}</div>
      <div className="pl-stage" ref={stageRef}>
        <div className="pl-wrap" style={{ width: svgW, height: svgH }}>
          <svg
            ref={svgRef}
            className={`pl-svg${canShoot ? ' can-aim' : ''}`}
            width={svgW}
            height={svgH}
            viewBox={viewBox}
            role="img"
            aria-label={tx('tableLabel')}
            tabIndex={canShoot ? 0 : -1}
            onKeyDown={onTableKey}
            onPointerDown={onTableDown}
            onPointerMove={onTableMove}
            onPointerUp={onTableUp}
            onPointerCancel={() => { dragRef.current = null; setMode(null); }}
          >
            <g ref={tableRef} transform={tableTransform}>
              <TableArt uid={uid} />
              {view?.kitchen && myTurn && <rect x={0} y={0} width={HEAD_X} height={H} className="pl-kitchen" />}
              {onEight && canShoot && POCKETS.map(([px, py], k) => (
                <circle key={k} cx={px} cy={py} r={0.075} className={`pl-call${call === k ? ' is-on' : ''}`} aria-label={tx('pocketLabel', { n: k + 1 })} />
              ))}
              {guide && (
                <g className="pl-guide" pointerEvents="none">
                  <line x1={cue.x} y1={cue.y} x2={guide.x2} y2={guide.y2} className="pl-guide-line" />
                  {guide.ghost && <circle cx={guide.ghost.x} cy={guide.ghost.y} r={R} className="pl-ghost" />}
                  {guide.obj && <line x1={guide.obj.x1} y1={guide.obj.y1} x2={guide.obj.x2} y2={guide.obj.y2} className="pl-guide-obj" />}
                  {guide.tan && guide.ghost && <line x1={guide.ghost.x} y1={guide.ghost.y} x2={guide.tan.x2} y2={guide.tan.y2} className="pl-guide-tan" />}
                </g>
              )}
              {drawn.map((d) => <Ball key={d.n} n={d.n} x={d.x} y={d.y} sink={d.sink} />)}
              {cueDraw && (
                <g className={`pl-cue${inHand ? ' is-hand' : ''}${inHand && !placeOk ? ' is-bad' : ''}${mode === 'place' ? ' is-lifted' : ''}`}>
                  <Ball n={0} x={cueDraw.x} y={cueDraw.y} sink={cueDraw.sink || 0} />
                  {inHand && !anim && <circle cx={cueDraw.x} cy={cueDraw.y} r={R * 1.7} className="pl-hand-ring" />}
                </g>
              )}
              {cueStick && !anim && (
                <g className="pl-stick" pointerEvents="none">
                  <line x1={cueStick.x1 + 0.006} y1={cueStick.y1 + 0.01} x2={cueStick.x2 + 0.006} y2={cueStick.y2 + 0.01} className="pl-stick-shadow" />
                  <line x1={cueStick.x1} y1={cueStick.y1} x2={cueStick.x2} y2={cueStick.y2} className="pl-stick-body" />
                  <line x1={cueStick.x1} y1={cueStick.y1} x2={cueStick.x1 + (cueStick.x2 - cueStick.x1) * 0.04} y2={cueStick.y1 + (cueStick.y2 - cueStick.y1) * 0.04} className="pl-stick-tip" />
                </g>
              )}
            </g>
          </svg>
          {toast && <div key={toast.key} className={`pl-toast${toast.bad ? ' is-bad' : ''}`} role="status">{toast.text}</div>}
          {banner && <div className="pl-banner" role="status">{banner}</div>}
        </div>
      </div>
      <div className={`pl-controls${canShoot ? '' : ' is-off'}`}>
        <div
          ref={spinRef}
          className="pl-spin rl-ball"
          role="slider"
          tabIndex={canShoot ? 0 : -1}
          aria-label={tx('spinLabel')}
          aria-valuemin={-100}
          aria-valuemax={100}
          aria-valuenow={Math.round(spin * 100)}
          onPointerDown={onSpinDown}
          onPointerMove={onSpinMove}
          onPointerUp={onSpinUp}
          onPointerCancel={onSpinUp}
          onKeyDown={onSpinKey}
        >
          <span className="pl-spin-dot" style={{ top: `${50 - spin * 38}%` }} />
        </div>
        <div
          ref={barRef}
          className="pl-power rl-mat rl-wood-dark rl-recess"
          role="slider"
          tabIndex={canShoot ? 0 : -1}
          aria-label={tx('powerLabel')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(power * 100)}
          onPointerDown={onBarDown}
          onPointerMove={onBarMove}
          onPointerUp={onBarUp}
          onPointerCancel={() => { powerRef.current = null; setPower(0); }}
          onKeyDown={onBarKey}
        >
          <span className="pl-power-fill" style={{ '--p': power }} />
          <span className="pl-power-cue" style={{ transform: `translateX(${-power * 85}%)` }} />
          <span className="pl-power-text">{power > 0 ? `${tx('power')} ${Math.round(power * 100)}` : tx('pullHint')}</span>
        </div>
      </div>
      <div className="pl-status" aria-live="polite">{status}</div>
      <div className="pl-bottom">{chip(meId)}</div>
    </div>
  );
}
