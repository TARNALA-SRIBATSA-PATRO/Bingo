import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n/index.js';
import {
  GOAL_HALF, GOAL_H, BALL_R, SPOT_Z, KEEPER_Z, NET_DEPTH, POST_R, AIM_X, AIM_Y_MIN, AIM_Y_MAX,
  ZONES, KEEPER_START, ARMS_HALF, keeperAt, solveAim, flight,
} from '../../../../games/penalty/physics.js';
import meta from './meta.js';
import { useGameSound, useViewSound } from '../../play/feel/sound';
import { useReal } from '../../play/real';
import './Board.css';

// Camera: behind the spot, a little above eye height, looking at the goal.
const CAMZ = SPOT_Z + 5;
const CAMY = 1.6;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const r2 = (v) => Math.round(v * 100) / 100 + 0;
const fmt = (s, vars) => String(s || '').replace(/\{(\w+)\}/g, (m, k) => (vars[k] == null ? m : String(vars[k])));
const calmMotion = () =>
  typeof window !== 'undefined' &&
  (document.documentElement.classList.contains('lite') || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
const pts = (list) => list.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');

// Perspective for a field of w x h CSS px: world metres -> px, and back onto the goal plane.
function sceneOf(w, h) {
  const f = Math.max(120, Math.min(1.79 * w, 2.05 * h));
  const ballY = h * 0.89;
  const h0 = ballY - (f * (CAMY - BALL_R)) / (CAMZ - SPOT_Z);
  const P = (x, y, z) => {
    const d = Math.max(0.4, CAMZ - z);
    return [w / 2 + (f * x) / d, h0 + (f * (CAMY - y)) / d, f / d];
  };
  const onGoal = (sx, sy) => ({ x: ((sx - w / 2) * CAMZ) / f, y: CAMY - ((sy - h0) * CAMZ) / f });
  return { w, h, f, h0, P, onGoal };
}

// Mowing stripes, pitch markings, boards, stands and lights; redrawn only when the size changes.
function Stadium({ sc }) {
  const { P, w, h } = sc;
  const quad = (x0, x1, z0, z1, y = 0) => pts([P(x0, y, z0), P(x1, y, z0), P(x1, y, z1), P(x0, y, z1)]);
  const bands = [];
  for (let z = -6, i = 0; z < CAMZ - 0.5; z += 2.5, i++) bands.push(<polygon key={z} className={i % 2 ? 'pen-grass-b' : 'pen-grass-a'} points={quad(-60, 60, z, Math.min(CAMZ - 0.5, z + 2.5))} />);
  const line = (a, b, k) => { const p = P(...a), q = P(...b); return <line key={k} className="pen-line" x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]} style={{ strokeWidth: Math.max(1, 0.12 * Math.min(p[2], q[2])) }} />; };
  const six = GOAL_HALF + 5.5, area = GOAL_HALF + 16.5;
  const spot = P(0, 0, SPOT_Z);
  const standTop = P(0, 14, -9)[1];
  const standBot = P(0, 0, -9)[1];
  const tiers = [];
  for (let y = 1.4; y < 14; y += 1.4) { const yy = P(0, y, -9)[1]; tiers.push(<line key={y} className="pen-tier" x1="0" x2={w} y1={yy} y2={yy} />); }
  const board = [P(-40, 0.9, -5), P(40, 0, -5)];
  const panels = [];
  for (let x = -40, i = 0; x < 40; x += 6, i++) {
    const a = P(x, 0.9, -5), b = P(x + 6, 0, -5);
    panels.push(<rect key={x} className={`pen-board pen-board-${i % 3}`} x={a[0]} y={a[1]} width={Math.max(0, b[0] - a[0] - 1)} height={Math.max(0, b[1] - a[1])} />);
  }
  const lamp = (cx, k) => (
    <g key={k} className="pen-lamp">
      <circle cx={cx} cy={Math.max(14, standTop - 6)} r={Math.max(60, w * 0.22)} fill="url(#pen-glow)" />
      <rect className="pen-lamp-rack" x={cx - 18} y={Math.max(4, standTop - 14)} width="36" height="14" rx="2" />
      {[0, 1, 2, 3].map((i) => <circle key={i} className="pen-lamp-bulb" cx={cx - 12 + i * 8} cy={Math.max(11, standTop - 7)} r="2.6" />)}
    </g>
  );
  return (
    <g aria-hidden="true">
      <rect className="pen-sky" x="0" y="0" width={w} height={h} />
      {lamp(w * 0.12, 'l')}{lamp(w * 0.88, 'r')}
      <rect className="pen-stand" x="0" y={standTop} width={w} height={Math.max(0, standBot - standTop)} />
      <rect x="0" y={standTop} width={w} height={Math.max(0, standBot - standTop)} fill="url(#rl-pat-speck)" opacity="0.55" />
      {tiers}
      <rect className="pen-crowd-shade" x="0" y={standTop} width={w} height={Math.max(0, standBot - standTop)} />
      <polygon className="pen-grass-a" points={quad(-60, 60, -9, -6)} />
      {bands}
      <rect x="0" y={P(0, 0, -9)[1]} width={w} height={Math.max(0, h - P(0, 0, -9)[1])} fill="url(#pen-pool)" />
      <rect x="0" y={P(0, 0, -9)[1]} width={w} height={Math.max(0, h - P(0, 0, -9)[1])} fill="url(#rl-pat-fibre)" opacity="0.35" />
      <rect className="pen-boards-back" x={board[0][0]} y={board[0][1]} width={board[1][0] - board[0][0]} height={Math.max(0, board[1][1] - board[0][1])} />
      {panels}
      {line([-40, 0, 0], [40, 0, 0], 'g')}
      {line([-six, 0, 0], [-six, 0, 5.5], 's1')}{line([six, 0, 0], [six, 0, 5.5], 's2')}{line([-six, 0, 5.5], [six, 0, 5.5], 's3')}
      {line([-area, 0, 0], [-area, 0, CAMZ - 0.6], 'a1')}{line([area, 0, 0], [area, 0, CAMZ - 0.6], 'a2')}
      <ellipse className="pen-spot" cx={spot[0]} cy={spot[1]} rx={0.2 * spot[2]} ry={0.06 * spot[2]} />
    </g>
  );
}

// Net: roof, sides and back as a mesh of cords, behind the mouth of the goal.
function Net({ sc, hitKey }) {
  const { P } = sc;
  const BACK_Y = 2.05, Z1 = -NET_DEPTH;
  const cords = [];
  const L = (a, b, k) => { const p = P(...a), q = P(...b); cords.push(<line key={k} x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]} />); };
  for (let x = -GOAL_HALF, i = 0; x <= GOAL_HALF + 1e-6; x += GOAL_HALF / 12, i++) { L([x, 0, Z1], [x, BACK_Y, Z1], `bv${i}`); L([x, BACK_Y, Z1], [x, GOAL_H, 0], `rv${i}`); }
  for (let y = 0.2, i = 0; y < BACK_Y; y += 0.2, i++) L([-GOAL_HALF, y, Z1], [GOAL_HALF, y, Z1], `bh${i}`);
  for (let t = 0.2, i = 0; t < 1; t += 0.2, i++) {
    const z = Z1 * t, y = GOAL_H + (BACK_Y - GOAL_H) * t;
    L([-GOAL_HALF, y, z], [GOAL_HALF, y, z], `rh${i}`);
    for (const s of [-1, 1]) L([s * GOAL_HALF, 0, z], [s * GOAL_HALF, y, z], `sv${s}${i}`);
  }
  for (const s of [-1, 1]) for (let y = 0.25, i = 0; y < GOAL_H; y += 0.25, i++) L([s * GOAL_HALF, Math.min(y, BACK_Y), Z1], [s * GOAL_HALF, y, 0], `sh${s}${i}`);
  const back = pts([P(-GOAL_HALF, 0, Z1), P(GOAL_HALF, 0, Z1), P(GOAL_HALF, BACK_Y, Z1), P(-GOAL_HALF, BACK_Y, Z1)]);
  return (
    <g aria-hidden="true">
      <polygon className="pen-net-shade" points={back} />
      <g key={hitKey || 'n'} className={`pen-net${hitKey ? ' pen-net-hit' : ''}`}>{cords}</g>
    </g>
  );
}

function Frame({ sc }) {
  const { P } = sc;
  const a = P(-GOAL_HALF, 0, 0), b = P(-GOAL_HALF, GOAL_H, 0), c = P(GOAL_HALF, GOAL_H, 0), d = P(GOAL_HALF, 0, 0);
  const wd = Math.max(2.5, 2 * POST_R * a[2]);
  const path = `M${a[0]},${a[1]} L${b[0]},${b[1]} L${c[0]},${c[1]} L${d[0]},${d[1]}`;
  return (
    <g aria-hidden="true">
      <path className="pen-post-shadow" d={`M${a[0] + wd * 0.6},${a[1]} l${wd * 3},${wd * 0.7} M${d[0] + wd * 0.6},${d[1]} l${wd * 3},${wd * 0.7}`} style={{ strokeWidth: wd }} />
      <path className="pen-post" d={path} style={{ strokeWidth: wd }} />
      <path className="pen-post-lit" d={path} style={{ strokeWidth: Math.max(0.8, wd * 0.3) }} transform={`translate(${-wd * 0.22} ${-wd * 0.22})`} />
    </g>
  );
}

// Keeper seen from the front, in metres around the body centre, then turned by the dive.
function Keeper({ sc, pose, color }) {
  const [x, y, s] = sc.P(pose.x, pose.y, KEEPER_Z);
  const g = sc.P(pose.x, 0, KEEPER_Z);
  const e = pose.e || 0, side = pose.side || 0;
  const span = ARMS_HALF * (1 - side * e * 0.8);
  const at = pose.arms ?? 0.35;
  const lift = side ? 0.55 * e : 0;
  const hand = (k) => [k * span, -(at + lift)];
  const sh = (k) => [k * 0.22, -0.5];
  const [hl, hr] = [hand(-1), hand(1)];
  const limb = (a, b) => `M${a[0]},${a[1]} L${b[0]},${b[1]}`;
  const lowCentre = pose.zone === 4;
  const footSpread = lowCentre ? 0.42 : 0.26;
  const shadowW = (0.55 + Math.abs(Math.sin((pose.rot * Math.PI) / 180)) * 0.6) * g[2];
  return (
    <g className="pen-keeper" aria-hidden="true">
      <ellipse className="pen-shadow" cx={g[0] + 0.15 * g[2]} cy={g[1]} rx={shadowW} ry={Math.max(2, 0.1 * g[2])} opacity={clamp(1 - (pose.y - 1) * 0.5, 0.3, 1)} />
      <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${(s).toFixed(2)}) rotate(${pose.rot.toFixed(1)})`}>
        {/* legs and boots */}
        <path className="pen-shorts-line" d={`${limb([-0.1, 0.12], [-footSpread, 0.86])} ${limb([0.1, 0.12], [footSpread, 0.86])}`} />
        <path className="pen-boot" d={`M${-footSpread - 0.08},0.86 h0.16 v0.07 h-0.16z M${footSpread - 0.08},0.86 h0.16 v0.07 h-0.16z`} />
        <path className="pen-sock" d={`${limb([-footSpread * 0.8, 0.5], [-footSpread, 0.84])} ${limb([footSpread * 0.8, 0.5], [footSpread, 0.84])}`} />
        <rect className="pen-shorts" x="-0.2" y="0.02" width="0.4" height="0.2" rx="0.04" />
        {/* shirt */}
        <path className="pen-shirt" style={{ fill: color }} d="M-0.24,-0.52 Q0,-0.58 0.24,-0.52 L0.2,0.06 L-0.2,0.06 Z" />
        <path d="M-0.24,-0.52 Q0,-0.58 0.24,-0.52 L0.2,0.06 L-0.2,0.06 Z" fill="url(#rl-sheen)" />
        <path className="pen-shirt-band" d="M-0.22,-0.2 L0.22,-0.2" />
        {/* arms, gloves */}
        <path className="pen-sleeve" style={{ stroke: color }} d={`${limb(sh(-1), [(sh(-1)[0] + hl[0]) / 2, (sh(-1)[1] + hl[1]) / 2])} ${limb(sh(1), [(sh(1)[0] + hr[0]) / 2, (sh(1)[1] + hr[1]) / 2])}`} />
        <path className="pen-arm" d={`${limb([(sh(-1)[0] + hl[0]) / 2, (sh(-1)[1] + hl[1]) / 2], hl)} ${limb([(sh(1)[0] + hr[0]) / 2, (sh(1)[1] + hr[1]) / 2], hr)}`} />
        <circle className="pen-glove" cx={hl[0]} cy={hl[1]} r="0.085" />
        <circle className="pen-glove" cx={hr[0]} cy={hr[1]} r="0.085" />
        {/* head */}
        <rect className="pen-skin" x="-0.045" y="-0.62" width="0.09" height="0.1" />
        <circle className="pen-skin" cx="0" cy="-0.72" r="0.11" />
        <path className="pen-hair" d="M-0.11,-0.73 Q-0.1,-0.85 0,-0.84 Q0.1,-0.85 0.11,-0.73 Q0.05,-0.79 -0.11,-0.73 Z" />
        <circle cx="0" cy="-0.72" r="0.11" fill="url(#rl-dome)" />
      </g>
    </g>
  );
}

function Ball({ sc, pos, spin }) {
  const [x, y, s] = sc.P(pos[0], pos[1], pos[2]);
  const g = sc.P(pos[0], 0, pos[2]);
  const r = Math.max(2.5, BALL_R * s);
  const hgt = pos[1] - BALL_R;
  return (
    <g className="pen-ball" aria-hidden="true">
      <ellipse className="pen-shadow" cx={g[0] + r * 0.35} cy={g[1]} rx={r * 1.15} ry={r * 0.38} opacity={clamp(0.9 - hgt * 0.35, 0.15, 0.9)} />
      <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}>
        <circle r={r} className="pen-ball-body" />
        <g transform={`rotate(${spin.toFixed(0)}) scale(${(r / 10).toFixed(3)})`}>
          <path className="pen-ball-seam" d="M-9,-3 Q-3,-1 0,-8 M0,-8 Q4,-2 9,-3 M-6,7 Q0,3 6,7 M-9,-3 Q-6,3 -6,7 M9,-3 Q6,3 6,7" />
          <path className="pen-ball-patch" d="M-3,-1 L3,-1 L4,4 L0,6.5 L-4,4 Z" />
        </g>
        <circle r={r} fill="url(#rl-dome)" />
        <ellipse cx={-r * 0.35} cy={-r * 0.4} rx={r * 0.3} ry={r * 0.2} fill="url(#rl-spec)" />
      </g>
    </g>
  );
}

// Interpolated pose at frame position fi of a kick.
function frameAt(k, fi) {
  const n = k.ball.length - 1;
  const i = clamp(Math.floor(fi), 0, n), j = Math.min(n, i + 1), u = clamp(fi - i, 0, 1);
  const a = k.ball[i], b = k.ball[j];
  const ka = k.keeperPath[i], kb = k.keeperPath[j];
  const base = keeperAt(k.zone, (fi * k.frameMs) / 1000);
  return {
    ball: [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u],
    keeper: { ...base, x: ka[0] + (kb[0] - ka[0]) * u, y: ka[1] + (kb[1] - ka[1]) * u, rot: ka[2] + (kb[2] - ka[2]) * u, zone: k.zone },
  };
}

const REST_BALL = [0, BALL_R, SPOT_Z];

export default function Board({ view, me, players = [], onMove, disabled = false }) {
  useReal();
  const lang = useLang();
  const txt = meta.text[lang] || meta.text.en;
  const fieldRef = useRef(null);
  const [box, setBox] = useState({ w: 360, h: 320 });
  const sound = useGameSound();

  useLayoutEffect(() => {
    const el = fieldRef.current;
    if (!el) return undefined;
    const measure = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) setBox({ w: Math.round(r.width), h: Math.round(r.height) });
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const sc = useMemo(() => sceneOf(box.w, box.h), [box.w, box.h]);

  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  const colorOf = useCallback((id) => byId[id]?.color || 'var(--info)', [byId]);
  const nameOf = (id) => (id === me ? txt.you : byId[id]?.name || '?');

  // ---- sounds that follow the table: a strike, the other side committing, a new kick ----
  useViewSound(view, (p, n, s) => {
    if (n.lastKick && n.lastKick.n !== p.lastKick?.n) s('strike');
    else if (n.phase === 'choose' && p.phase === 'choose' && (n.chosen.kick !== p.chosen.kick || n.chosen.dive !== p.chosen.dive)) s('pick');
    else if (n.phase === 'choose' && p.phase !== 'choose' && (n.kicker === me || n.keeper === me)) s('turn');
  });

  // ---- kick animation ----
  const lk = view?.lastKick || null;
  const seen = useRef(null);
  const [anim, setAnim] = useState(null); // { n, fi }
  const [done, setDone] = useState(null); // n of the kick whose result is showing
  useEffect(() => {
    if (!lk) { if (seen.current === null) seen.current = 0; return undefined; }
    if (seen.current === null) { seen.current = lk.n; setDone(lk.n); return undefined; } // already played before we arrived
    if (seen.current === lk.n) return undefined;
    seen.current = lk.n;
    const outcomeSound = () => sound(lk.outcome === 'goal' ? 'goal' : lk.outcome === 'saved' ? 'thunk' : lk.outcome === 'post' ? 'strike' : 'miss');
    if (calmMotion() || !lk.ball?.length) { outcomeSound(); setAnim(null); setDone(lk.n); return undefined; }
    const total = (lk.ball.length - 1) * lk.frameMs;
    const t0 = performance.now();
    let raf = 0;
    let crossed = false;
    const tick = (now) => {
      const t = clamp(now - t0, 0, total);
      const fi = t / lk.frameMs;
      if (!crossed && fi >= lk.crossFrame) { crossed = true; outcomeSound(); setDone(lk.n); }
      setAnim({ n: lk.n, fi });
      if (t < total) raf = requestAnimationFrame(tick);
      else { setAnim(null); setDone(lk.n); }
    };
    setDone(null);
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); setAnim(null); setDone(lk.n); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lk?.n]);

  // ---- clock ----
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!view || view.phase !== 'choose' || !view.deadline) return undefined;
    const id = setInterval(() => setNow(Date.now()), 250);
    setNow(Date.now());
    return () => clearInterval(id);
  }, [view?.phase, view?.deadline]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- my choice ----
  const choosing = !!view && view.phase === 'choose' && !disabled;
  const canKick = choosing && view.kicker === me && !view.chosen?.kick;
  const canDive = choosing && view.keeper === me && !view.chosen?.dive;
  const [sent, setSent] = useState(null); // { key, zone? } until the view confirms or a new kick starts
  const kickKey = view ? `${view.kickNo}:${view.phase}` : '';
  useEffect(() => { setSent(null); }, [kickKey]);
  const [aim, setAim] = useState({ x: 1.8, y: 1.2, curve: 0, power: 0.6, touched: false });
  const dragRef = useRef(null);
  const [drag, setDrag] = useState(null);
  useEffect(() => { if (!canKick) { dragRef.current = null; setDrag(null); } }, [canKick]);

  const goalTopPx = sc.P(0, GOAL_H, 0)[1];
  const ballPx = sc.P(...REST_BALL);
  const reach = Math.max(80, ballPx[1] - goalTopPx);

  const local = (e) => {
    const r = fieldRef.current.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, t: e.timeStamp || performance.now() };
  };
  // Swipe reading: the end point is the aim, the bow of the path the curl, its speed the power.
  const readSwipe = (d, end) => {
    const s = d.path[0];
    const dx = end.x - s.x, dy = end.y - s.y;
    const len = Math.hypot(dx, dy);
    const g = sc.onGoal(end.x, end.y);
    let bulge = 0;
    if (len > 1) {
      const nx = -dy / len, ny = dx / len;
      for (const p of d.path) { const b = (p.x - s.x) * nx + (p.y - s.y) * ny; if (Math.abs(b) > Math.abs(bulge)) bulge = b; }
    }
    let curve = clamp(-bulge / Math.max(30, 0.22 * len), -1, 1);
    if (Math.abs(curve) < 0.12) curve = 0;
    const moving = d.path.find((p) => Math.hypot(p.x - s.x, p.y - s.y) > 6) || s;
    const dur = Math.max(40, end.t - moving.t);
    const rate = len / dur; // px per ms
    const r1 = reach / 140, r0 = reach / 1100;
    const power = clamp((rate - r0) / (r1 - r0), 0, 1);
    return { x: clamp(g.x, -AIM_X, AIM_X), y: clamp(g.y, AIM_Y_MIN, AIM_Y_MAX), curve: r2(curve), power: r2(power), len };
  };
  const send = (a) => {
    if (!canKick || sent) return;
    // Aim so that the curled ball, not a straight one, crosses where the finger let go.
    let ax = a.x, ay = a.y;
    if (a.curve) {
      const base = solveAim(a.x, a.y, a.power);
      const fl = flight(base.dir, base.lift, a.power, a.curve);
      ax = clamp(a.x - (fl.x - a.x), -AIM_X, AIM_X);
      ay = clamp(a.y - (fl.y - a.y), AIM_Y_MIN, AIM_Y_MAX);
    }
    setSent({ key: kickKey });
    onMove?.({ type: 'kick', x: r2(ax), y: r2(ay), curve: r2(a.curve), power: r2(a.power) });
  };
  const onDown = (e) => {
    if (!canKick || sent || e.button > 0) return;
    e.preventDefault();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
    const p = local(e);
    dragRef.current = { id: e.pointerId, path: [p], cur: p };
    setDrag(dragRef.current);
  };
  const onMoveP = (e) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    const p = local(e);
    const path = d.path.length > 160 ? [...d.path.filter((_, i) => i % 2 === 0), p] : [...d.path, p];
    dragRef.current = { ...d, path, cur: p };
    setDrag(dragRef.current);
    const a = readSwipe(dragRef.current, p);
    if (a.len > 12) setAim({ x: a.x, y: a.y, curve: a.curve, power: a.power, touched: true });
  };
  const onUp = (e) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    dragRef.current = null;
    setDrag(null);
    // A finger wobbles as it leaves the glass: near the last move, use the last move.
    const p = local(e);
    const end = Math.hypot(p.x - d.cur.x, p.y - d.cur.y) < 16 ? d.cur : p;
    const a = readSwipe(d, end);
    if (a.len < 30 || end.y > d.path[0].y - 20) return; // a tap or a pull back: not a kick
    setAim({ ...a, touched: true });
    send(a);
  };
  const onCancel = () => { dragRef.current = null; setDrag(null); };
  const onKey = (e) => {
    if (!canKick || sent) return;
    let { x, y, curve, power } = aim;
    const k = e.key;
    if (k === 'ArrowLeft') x -= 0.1; else if (k === 'ArrowRight') x += 0.1;
    else if (k === 'ArrowUp') y += 0.1; else if (k === 'ArrowDown') y -= 0.1;
    else if (k === 'q' || k === 'Q') curve -= 0.1; else if (k === 'e' || k === 'E') curve += 0.1;
    else if (k === 'w' || k === 'W') power += 0.05; else if (k === 's' || k === 'S') power -= 0.05;
    else if (k === 'Enter' || k === ' ') { e.preventDefault(); send(aim); return; }
    else return;
    e.preventDefault();
    setAim({ x: r2(clamp(x, -AIM_X, AIM_X)), y: r2(clamp(y, AIM_Y_MIN, AIM_Y_MAX)), curve: r2(clamp(curve, -1, 1)), power: r2(clamp(power, 0, 1)), touched: true });
  };
  const dive = (zone) => {
    if (!canDive || sent) return;
    setSent({ key: kickKey, zone });
    onMove?.({ type: 'dive', zone });
  };

  const stadium = useMemo(() => <Stadium sc={sc} />, [sc]);
  if (!view) return null;

  // ---- what is on the pitch now ----
  const showKick = lk && (view.phase === 'result' || view.phase === 'over');
  let ballPos = REST_BALL;
  let pose = { ...keeperAt(4, 0), x: KEEPER_START.x, y: KEEPER_START.y, rot: 0, zone: -1 };
  let spin = 0;
  if (showKick) {
    const fi = anim && anim.n === lk.n ? anim.fi : lk.ball.length - 1;
    const fr = frameAt(lk, fi);
    ballPos = fr.ball; pose = fr.keeper; spin = fi * (12 + 30 * lk.power) * (lk.curve >= 0 ? 1 : -1);
  }
  const keeperId = showKick ? lk.keeper : view.keeper;
  const kickerId = showKick ? lk.by : view.kicker;
  const resultShown = showKick && done === lk.n;
  const struck = showKick && anim && anim.n === lk.n && anim.fi < 8;
  const ballBehind = ballPos[2] < 0;

  // ---- keeper zone buttons over the goal ----
  const gl = sc.P(-GOAL_HALF, 0, 0)[0], gr = sc.P(GOAL_HALF, 0, 0)[0];
  const gt = sc.P(0, GOAL_H, 0)[1], gb = sc.P(0, 0, 0)[1];
  const mid = (gt + gb) / 2;
  const rowTop = Math.min(gt, mid - 48), rowBot = Math.max(gb, mid + 48);
  const colW = (gr - gl) / 3;
  const myZone = sent?.zone ?? view.mine?.dive?.zone;

  // ---- aim marker (mine only) ----
  const myAim = view.mine?.kick || (canKick && (aim.touched || drag) ? aim : null);
  const aimPx = myAim && view.phase === 'choose' ? sc.P(myAim.x, myAim.y, 0) : null;

  // ---- status ----
  const secsLeft = view.phase === 'choose' && view.deadline ? Math.max(0, Math.ceil((view.deadline - now) / 1000)) : null;
  const frac = secsLeft != null && view.kickMs ? clamp((view.deadline - now) / view.kickMs, 0, 1) : 0;
  let status;
  if (view.phase === 'over') {
    status = view.draw ? txt.draw : fmt(txt.wins, { name: nameOf(view.winners?.[0]) });
  } else if (view.phase === 'result') {
    if (!resultShown) status = fmt(txt.watching, { kicker: nameOf(kickerId), keeper: nameOf(keeperId) });
    else if (lk.outcome === 'goal') status = fmt(txt.scoredBy, { name: nameOf(lk.by) });
    else if (lk.outcome === 'saved') status = fmt(txt.savedBy, { name: nameOf(lk.keeper) });
    else status = fmt(txt.missedBy, { name: nameOf(lk.by) });
  } else if (view.kicker === me) status = view.chosen.kick || sent ? txt.chosenKick : txt.yourKick;
  else if (view.keeper === me) status = view.chosen.dive || sent ? txt.chosenDive : txt.yourDive;
  else status = !view.chosen.kick ? fmt(txt.waitKick, { name: nameOf(view.kicker) }) : fmt(txt.waitDive, { name: nameOf(view.keeper) });

  const n = view.phase === 'choose' ? view.kickNo : view.kicks.length;
  const pairNo = Math.ceil(n / 2);
  const kickLine = view.sudden || pairNo > view.perSide
    ? fmt(txt.suddenKick, { n: Math.max(1, pairNo - view.perSide) })
    : fmt(txt.kickOf, { n: Math.max(1, pairNo), total: view.perSide });

  const outcomeWord = resultShown ? txt[lk.outcome] : null;
  const showGoalFx = resultShown && lk.outcome === 'goal';

  return (
    <div className={`pen${canKick ? ' pen-can-kick' : ''}${canDive ? ' pen-can-dive' : ''}`}>
      <div className="pen-hud">
        {view.players.map((id) => {
          const mine = view.kicks.filter((k) => k.by === id);
          const slots = Math.max(view.perSide, mine.length + (view.phase !== 'over' && view.sudden ? 1 : 0));
          const out = view.left?.includes(id);
          const role = view.phase === 'over' ? null : kickerId === id ? txt.kicking : txt.inGoal;
          return (
            <div key={id} className={`pen-side${kickerId === id && view.phase !== 'over' ? ' pen-side-now' : ''}${out ? ' pen-side-out' : ''}`}
              aria-label={fmt(txt.scoreLabel, { name: nameOf(id), goals: view.goals[id], taken: view.taken[id] })}>
              <i className="pen-dot" style={{ background: colorOf(id) }} />
              <span className="pen-name">{nameOf(id)}</span>
              <b className="pen-goals">{view.goals[id]}</b>
              <span className="pen-role">{out ? txt.left : role}</span>
              <span className="pen-pips" aria-hidden="true">
                {Array.from({ length: slots }, (_, i) => {
                  const k = mine[i];
                  const hide = k && anim && lk && !resultShown && i === mine.length - 1 && lk.by === id;
                  const cls = !k || hide ? 'pen-pip' : k.outcome === 'goal' ? 'pen-pip pen-pip-goal' : 'pen-pip pen-pip-miss';
                  return <i key={i} className={`${cls}${i >= view.perSide ? ' pen-pip-sd' : ''}`} />;
                })}
              </span>
            </div>
          );
        })}
      </div>

      <div
        ref={fieldRef}
        className={`pen-field${drag ? ' pen-dragging' : ''}`}
        tabIndex={canKick ? 0 : -1}
        aria-label={txt.fieldLabel}
        onPointerDown={onDown}
        onPointerMove={onMoveP}
        onPointerUp={onUp}
        onPointerCancel={onCancel}
        onLostPointerCapture={onCancel}
        onKeyDown={onKey}
      >
        <svg className="pen-scene" width={box.w} height={box.h} viewBox={`0 0 ${box.w} ${box.h}`} aria-hidden="true">
          <defs>
            <radialGradient id="pen-glow" cx="0.5" cy="0.5" r="0.5">
              <stop offset="0" stopColor="#fff" stopOpacity="0.55" /><stop offset="0.25" stopColor="#fff" stopOpacity="0.14" /><stop offset="1" stopColor="#fff" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="pen-pool" cx="0.5" cy="0.35" r="0.75">
              <stop offset="0" stopColor="#fff" stopOpacity="0.16" /><stop offset="0.6" stopColor="#fff" stopOpacity="0.04" /><stop offset="1" stopColor="#000" stopOpacity="0.25" />
            </radialGradient>
          </defs>
          {stadium}
          <Net sc={sc} hitKey={showGoalFx ? lk.n : null} />
          {ballBehind && <Ball sc={sc} pos={ballPos} spin={spin} />}
          <Frame sc={sc} />
          <Keeper sc={sc} pose={pose} color={colorOf(keeperId)} />
          {!ballBehind && <Ball sc={sc} pos={ballPos} spin={spin} />}
          {struck && (
            <g className="pen-turf" aria-hidden="true">
              {[-14, -6, 4, 12, -10, 8].map((dx, i) => (
                <line key={i} x1={ballPx[0]} y1={ballPx[1] + 4} x2={ballPx[0] + dx * 0.3} y2={ballPx[1] + 2} style={{ '--dx': `${dx}px`, '--dy': `${-10 - (i % 3) * 6}px` }} />
              ))}
            </g>
          )}
          {showGoalFx && (
            <g key={lk.n} className="pen-flashes" aria-hidden="true">
              {[0.1, 0.22, 0.37, 0.5, 0.63, 0.78, 0.9].map((fx, i) => (
                <circle key={i} cx={box.w * fx} cy={sc.P(0, 2 + (i % 3) * 3, -9)[1]} r="2.2" style={{ animationDelay: `${i * 90}ms` }} />
              ))}
            </g>
          )}
          {drag && drag.path.length > 1 && <polyline className="pen-swipe" points={pts(drag.path.map((p) => [p.x, p.y]))} />}
          {aimPx && (
            <g className="pen-aim" transform={`translate(${aimPx[0].toFixed(1)} ${aimPx[1].toFixed(1)})`}>
              <circle r="11" /><line x1="-16" x2="-6" y1="0" y2="0" /><line x1="6" x2="16" y1="0" y2="0" /><line x1="0" x2="0" y1="-16" y2="-6" /><line x1="0" x2="0" y1="6" y2="16" />
            </g>
          )}
        </svg>

        {canDive && !sent && (
          <div className="pen-zones" role="group" aria-label={txt.zones}>
            {ZONES.map((_, z) => {
              const col = z % 3, row = Math.floor(z / 3);
              const style = {
                left: `${gl + col * colW}px`, width: `${colW}px`,
                top: `${row === 0 ? rowTop : mid}px`, height: `${row === 0 ? mid - rowTop : rowBot - mid}px`,
              };
              return <button key={z} type="button" className="pen-zone" style={style} aria-label={txt[`zone${z}`]} onClick={() => dive(z)}><i aria-hidden="true" /></button>;
            })}
          </div>
        )}
        {myZone != null && view.phase === 'choose' && (
          <div className="pen-zone-picked" aria-hidden="true" style={{
            left: `${gl + (myZone % 3) * colW}px`, width: `${colW}px`,
            top: `${myZone < 3 ? rowTop : mid}px`, height: `${myZone < 3 ? mid - rowTop : rowBot - mid}px`,
          }} />
        )}

        <div className="pen-top">
          <span className={`pen-chip${view.sudden ? ' pen-chip-sd' : ''}`}>{view.phase === 'over' ? txt.matchOver : kickLine}</span>
          {secsLeft != null && <span className={`pen-chip pen-secs${secsLeft <= 5 ? ' pen-secs-low' : ''}`}>{fmt(txt.seconds, { s: secsLeft })}</span>}
        </div>
        {secsLeft != null && (
          <div className="pen-timer" role="timer" aria-label={fmt(txt.seconds, { s: secsLeft })}>
            <span style={{ transform: `scaleX(${frac})` }} className={secsLeft <= 5 ? 'pen-timer-low' : ''} />
          </div>
        )}
        {outcomeWord && view.phase !== 'choose' && (
          <div key={lk.n} className={`pen-banner pen-banner-${lk.outcome}`} aria-hidden="true">
            {outcomeWord}{lk.auto?.kick ? <small>{txt.hurried}</small> : null}
          </div>
        )}
        {canKick && !sent && (aim.touched || drag) && (
          <div className="pen-readout" aria-live="off">
            <span>{txt.power}</span><span className="pen-bar" aria-hidden="true"><i style={{ transform: `scaleX(${aim.power})` }} /></span>
            <span>{txt.curl}</span><span className="pen-bar pen-bar-curl" aria-hidden="true"><i style={{ transform: `translateX(${(aim.curve * 50).toFixed(0)}%)` }} /></span>
          </div>
        )}
      </div>

      <p className="pen-status" aria-live="polite">{status}</p>
    </div>
  );
}
