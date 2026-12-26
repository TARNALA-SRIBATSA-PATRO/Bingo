import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n/index.js';
import meta from './meta.js';
import { useGameSound, useViewSound } from '../../play/feel/sound';
import { useReal, TexturePattern } from '../../play/real';
import {
  PINS, LANE_HALF, LANE_LEN, OIL_LEN, BALL_R, PIN_R, X_MAX, ANGLE_MAX, KICK_X, DECK_Y, PIT_Y,
} from '../../../../games/bowling/physics.js';
import './Board.css';

// ---- helpers -------------------------------------------------------------------------------
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const JITTER_PX = 16;       // finger wobble on lift-off, ignored
const MIN_SWIPE = 0.12;     // of the lane box height
const RESULT_MS = 1700;
const calmMotion = () => {
  try { return document.documentElement.classList.contains('lite') || window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
};
const lite = () => { try { return document.documentElement.classList.contains('lite'); } catch { return false; } };
const PIN_H = 0.38;
const Y_NEAR = -1.3, Y_FAR = 20.1;

// Lane projection for a box of w x h px: lane metres (x across, y down the lane) -> screen px.
function geomOf(w, h) {
  // camera distance behind the foul line (m). A phone is narrow, so the camera stands further
  // back there: less perspective, so the pins at the far end stay big enough to read.
  const D = w < 560 ? 28 : 16;
  const sOf = (y) => D / (y + D);
  const maskH = Math.max(26, h * 0.1);
  // the strip under the near end of the lane holds the spot, speed and spin readout
  const yb = h - (h > 220 ? (w < 340 ? 52 : 34) : 4), yt = maskH;
  const K = (yb - yt) / (sOf(Y_NEAR) - sOf(Y_FAR));
  const hz = yt - K * sOf(Y_FAR);
  const sN = sOf(Y_NEAR);
  const kf = Math.max(40, Math.min((w / 2 - 6) / (1.0 * sN), (h * 0.62) / (2 * LANE_HALF * sN)));
  const cx = w / 2;
  const px = (y) => kf * sOf(y);
  return {
    w, h, maskH, cx, kf, px,
    X: (x, y) => cx + x * px(y),
    Y: (y) => hz + K * sOf(y),
    // screen -> lane, on the ground plane
    laneY: (sy) => D / ((sy - hz) / K) - D,
    laneX: (sx, y) => (sx - cx) / px(y),
  };
}

// Upright pin silhouette, base at (0,0), belly radius R, height H.
function pinPath(R, H) {
  return `M${-0.55 * R},0 Q${-1.05 * R},${-0.15 * H} ${-R},${-0.3 * H} Q${-0.9 * R},${-0.5 * H} ${-0.38 * R},${-0.63 * H}`
    + ` Q${-0.62 * R},${-0.78 * H} ${-0.5 * R},${-0.9 * H} Q${-0.3 * R},${-H} 0,${-H} Q${0.3 * R},${-H} ${0.5 * R},${-0.9 * H}`
    + ` Q${0.62 * R},${-0.78 * H} ${0.38 * R},${-0.63 * H} Q${0.9 * R},${-0.5 * H} ${R},${-0.3 * H} Q${1.05 * R},${-0.15 * H} ${0.55 * R},0 Z`;
}

function PinArt({ R, H }) {
  const d = pinPath(R, H);
  const sw = Math.max(1, H * 0.045);
  return (
    <>
      <path d={d} className="bw-pin" />
      <path d={d} fill="url(#rl-sheen)" />
      <line x1={-0.44 * R} x2={0.44 * R} y1={-0.6 * H} y2={-0.6 * H} className="bw-pin-band" style={{ strokeWidth: sw }} />
      <line x1={-0.42 * R} x2={0.42 * R} y1={-0.68 * H} y2={-0.68 * H} className="bw-pin-band" style={{ strokeWidth: sw }} />
      <ellipse cx={-0.35 * R} cy={-0.36 * H} rx={0.22 * R} ry={0.16 * H} className="bw-pin-gloss" />
    </>
  );
}

// Snapshots from the recorded frames: [{ bx, by, pins: [{ x, y, st, t0, dir } | null] }].
// st: 0 standing, 1 toppling, 2 lying, 3 pit. t0: frame index the pin started to fall.
export function expandFrames(roll) {
  const pins = PINS.map((p, i) => (roll.before[i] ? { x: p[0], y: p[1], st: 0, t0: -1, ang: 0 } : null));
  const out = [];
  roll.frames.forEach((f, k) => {
    for (let j = 2; j + 3 < f.length; j += 4) {
      const i = f[j];
      const cur = pins[i];
      if (!cur) continue;
      const x = f[j + 1] / 1000, y = f[j + 2] / 1000, st = f[j + 3];
      const dx = x - cur.x, dy = y - cur.y;
      const ang = Math.abs(dx) + Math.abs(dy) > 0.002 ? Math.atan2(dy, dx) : cur.ang || (i % 2 ? 1.2 : 1.9);
      pins[i] = { x, y, st, t0: cur.t0 >= 0 ? cur.t0 : k, ang };
    }
    out.push({ bx: f[0] / 1000, by: f[1] / 1000, pins: pins.map((p) => (p ? { ...p } : null)) });
  });
  return out;
}

// Score-sheet marks for one frame.
export function marksOf(r, last) {
  if (!r || !r.length) return [];
  if (!last) {
    if (r[0] === 10) return ['', 'X'];
    const a = r[0] === 0 ? '-' : String(r[0]);
    if (r.length < 2) return [a];
    return [a, r[0] + r[1] === 10 ? '/' : r[1] === 0 ? '-' : String(r[1])];
  }
  const out = [];
  let fresh = true, prev = 0;
  for (const v of r) {
    if (fresh && v === 10) { out.push('X'); continue; }
    if (!fresh) { out.push(prev + v === 10 ? '/' : v === 0 ? '-' : String(v)); fresh = true; continue; }
    out.push(v === 0 ? '-' : String(v)); prev = v; fresh = false;
  }
  return out;
}

// ---- static lane art (redrawn only on resize) ------------------------------------------------
const LaneArt = memo(function LaneArt({ g }) {
  const { X, Y, w, h, maskH } = g;
  const quad = (x0, x1, y0, y1) => `${X(x0, y0)},${Y(y0)} ${X(x1, y0)},${Y(y0)} ${X(x1, y1)},${Y(y1)} ${X(x0, y1)},${Y(y1)}`;
  const boards = [];
  for (let b = 1; b < 39; b++) {
    const x = -LANE_HALF + (b * 2 * LANE_HALF) / 39;
    boards.push(<line key={b} x1={X(x, Y_NEAR + 1.3)} y1={Y(0)} x2={X(x, PIT_Y - 0.05)} y2={Y(PIT_Y - 0.05)} className={b % 5 ? 'bw-board' : 'bw-board bw-board-5'} />);
  }
  const arrows = [-15, -10, -5, 0, 5, 10, 15].map((b) => {
    const x = (b * 2 * LANE_HALF) / 39;
    const y = 4.6 + Math.abs(b) * 0.06;
    const s = g.px(y);
    return <polygon key={b} className="bw-arrow" points={`${X(x, y)},${Y(y + 0.32)} ${X(x, y) - 0.03 * s},${Y(y)} ${X(x, y) + 0.03 * s},${Y(y)}`} />;
  });
  const dots = [-12, -8, -4, 4, 8, 12].map((b) => {
    const x = (b * 2 * LANE_HALF) / 39;
    return <ellipse key={b} className="bw-dot" cx={X(x, 2.1)} cy={Y(2.1)} rx={0.014 * g.px(2.1)} ry={0.008 * g.px(2.1)} />;
  });
  const deck = PINS.map((p, i) => <ellipse key={i} className="bw-spot" cx={X(p[0], p[1])} cy={Y(p[1])} rx={0.03 * g.px(p[1])} ry={0.014 * g.px(p[1])} />);
  return (
    <g aria-hidden="true">
      <defs>
        <TexturePattern id="bw-maple" name="grain" tile={140} base="var(--rl-c-wood-light)" />
        <TexturePattern id="bw-dark" name="grain" tile={160} base="var(--rl-c-wood-dark)" />
        <linearGradient id="bw-oil" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0.2" />
          <stop offset="0.7" stopColor="#fff" stopOpacity="0.07" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="bw-spot" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#fff" stopOpacity="0.28" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="bw-gutter" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#000" stopOpacity="0.55" />
          <stop offset="0.5" stopColor="#000" stopOpacity="0.25" />
          <stop offset="1" stopColor="#000" stopOpacity="0.55" />
        </linearGradient>
      </defs>
      <rect x="0" y="0" width={w} height={h} className="bw-hall" />
      <rect x="0" y="0" width={w} height={h} fill="url(#bw-dark)" opacity="0.55" />
      {/* capping and gutters either side */}
      <polygon points={quad(-1.35, 1.35, Y_NEAR, PIT_Y + 0.6)} className="bw-cap" />
      <polygon points={quad(-LANE_HALF - 0.24, -LANE_HALF, Y_NEAR + 1.3, PIT_Y)} className="bw-gutter" />
      <polygon points={quad(LANE_HALF, LANE_HALF + 0.24, Y_NEAR + 1.3, PIT_Y)} className="bw-gutter" />
      <polygon points={quad(-LANE_HALF - 0.24, -LANE_HALF, Y_NEAR + 1.3, PIT_Y)} fill="url(#bw-gutter)" />
      <polygon points={quad(LANE_HALF, LANE_HALF + 0.24, Y_NEAR + 1.3, PIT_Y)} fill="url(#bw-gutter)" />
      {/* approach, lane and pin deck */}
      <polygon points={quad(-LANE_HALF - 0.24, LANE_HALF + 0.24, Y_NEAR, 0)} fill="url(#bw-maple)" />
      <polygon points={quad(-LANE_HALF - 0.24, LANE_HALF + 0.24, Y_NEAR, 0)} className="bw-approach" />
      <polygon points={quad(-LANE_HALF, LANE_HALF, 0, PIT_Y)} fill="url(#bw-maple)" />
      <polygon points={quad(-LANE_HALF, LANE_HALF, 0, PIT_Y)} className="bw-lane" />
      {boards}
      <polygon points={quad(-KICK_X, KICK_X, DECK_Y, PIT_Y)} className="bw-deck" />
      <polygon points={quad(-KICK_X, -LANE_HALF - 0.02, DECK_Y, PIT_Y)} className="bw-kick" />
      <polygon points={quad(LANE_HALF + 0.02, KICK_X, DECK_Y, PIT_Y)} className="bw-kick" />
      {/* the oil pattern: a wet sheen on the front two thirds with long light reflections */}
      <polygon points={quad(-LANE_HALF, LANE_HALF, 0, OIL_LEN)} fill="url(#bw-oil)" className="bw-oil" />
      <polygon points={quad(-0.1, 0.06, 0.3, OIL_LEN - 1)} className="bw-reflect" />
      <polygon points={quad(-0.36, -0.3, 0.6, OIL_LEN - 3)} className="bw-reflect bw-reflect-2" />
      <polygon points={quad(0.28, 0.33, 0.6, OIL_LEN - 3)} className="bw-reflect bw-reflect-2" />
      {dots}
      {arrows}
      <line x1={X(-LANE_HALF - 0.24, 0)} x2={X(LANE_HALF + 0.24, 0)} y1={Y(0)} y2={Y(0)} className="bw-foul" />
      {deck}
      <polygon points={quad(-1.35, 1.35, PIT_Y, Y_FAR + 3)} className="bw-pit" />
      <ellipse cx={X(0, LANE_LEN + 0.4)} cy={Y(LANE_LEN + 0.4)} rx={1.4 * g.px(LANE_LEN)} ry={0.5 * g.px(LANE_LEN)} fill="url(#bw-spot)" />
      {/* the masking panel over the pinsetter */}
      <rect x="0" y="0" width={w} height={maskH} fill="url(#bw-dark)" />
      <rect x="0" y="0" width={w} height={maskH} className="bw-mask" />
      <line x1="0" x2={w} y1={maskH - 1.5} y2={maskH - 1.5} className="bw-mask-trim" />
      <rect x="0" y="0" width={w} height={maskH} fill="url(#rl-sheen)" />
    </g>
  );
});

// The pins at rest (rack diagram) in the corner, like the screen above a real lane.
function Rack({ pins, label }) {
  const pos = [[2, 3.6], [1.5, 2.7], [2.5, 2.7], [1, 1.8], [2, 1.8], [3, 1.8], [0.5, 0.9], [1.5, 0.9], [2.5, 0.9], [3.5, 0.9]];
  const n = pins.filter(Boolean).length;
  return (
    <div className="bw-rack rl-mat rl-wood-dark rl-bevel" role="img" aria-label={label.replace('{n}', n)}>
      <svg viewBox="0 0 4 4.4" aria-hidden="true">
        {pos.map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r="0.34" className={pins[i] ? 'bw-rack-up' : 'bw-rack-down'} />
        ))}
      </svg>
    </div>
  );
}

function Sheet({ view, ids, nameOf, colorOf, txt }) {
  const n = view.nFrames;
  const cols = Array.from({ length: n }, (_, i) => i);
  return (
    <div className="bw-sheet rl-mat rl-paper rl-bevel" style={{ '--bw-n': n }}>
      <table aria-label={txt.sheetLabel}>
        <thead>
          <tr>
            <th className="bw-sh-name" scope="col"><span className="bw-vh">{txt.frameHead}</span></th>
            {cols.map((f) => <th key={f} scope="col" className={view.frame === f && view.phase !== 'over' ? 'is-now' : ''}>{f + 1}</th>)}
            <th className="bw-sh-tot" scope="col">{txt.total}</th>
          </tr>
        </thead>
        <tbody>
          {ids.map((id) => {
            const left = view.left.includes(id);
            const fr = view.frames[id] || [];
            return (
              <tr key={id} className={`${view.turn === id && view.phase !== 'over' ? 'is-turn' : ''}${left ? ' is-left' : ''}`} style={{ '--pc': colorOf(id) }}>
                <th scope="row" className="bw-sh-name">
                  <i className="bw-sh-dot" aria-hidden="true" />
                  <span className="bw-sh-nm">{nameOf(id)}</span>
                </th>
                {cols.map((f) => {
                  const mk = marksOf(fr[f], f === n - 1);
                  const run = view.running[id]?.[f];
                  return (
                    <td key={f} className={f === n - 1 ? 'is-last' : ''}>
                      <span className="bw-sh-marks">{(mk.length ? mk : ['\u00a0']).map((m, k) => <b key={k} className={m === 'X' || m === '/' ? 'is-mark' : ''}>{m || '\u00a0'}</b>)}</span>
                      <span className="bw-sh-run">{run == null ? '\u00a0' : run}</span>
                    </td>
                  );
                })}
                <td className="bw-sh-tot"><b>{left ? txt.left : view.totals[id]}</b></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ---- board ---------------------------------------------------------------------------------
export default function Board({ view, me, players = [], onMove, disabled = false }) {
  useReal();
  const lang = useLang() === 'hi' ? 'hi' : 'en';
  const txt = meta.text[lang] || meta.text.en;
  const fmt = (s, v = {}) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v[k] == null ? m : String(v[k])));
  const sound = useGameSound();

  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  const colorOf = useCallback((id) => byId[id]?.color || 'var(--info)', [byId]);
  const nameOf = useCallback((id) => (id === me ? txt.you : byId[id]?.name || '?'), [byId, me, txt.you]);

  // measure the lane box
  const fieldRef = useRef(null);
  const [box, setBox] = useState({ w: 320, h: 420 });
  useLayoutEffect(() => {
    const el = fieldRef.current;
    if (!el) return undefined;
    const measure = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) setBox((b) => (Math.round(r.width) === b.w && Math.round(r.height) === b.h ? b : { w: Math.round(r.width), h: Math.round(r.height) }));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const g = useMemo(() => geomOf(box.w, box.h), [box.w, box.h]);

  // ---- roll animation ----
  const roll = view?.lastRoll || null;
  const seen = useRef(roll ? roll.n : 0);
  const [anim, setAnim] = useState(null);     // { snap, prog, n }
  const [after, setAfter] = useState(null);   // final snapshot of the last roll, until the rack is swept
  const [result, setResult] = useState(null); // { key, text, kind }
  const [sparks, setSparks] = useState(null);

  useEffect(() => {
    if (!roll || roll.n === seen.current) return undefined;
    seen.current = roll.n;
    const snaps = expandFrames(roll);
    const finalSnap = snaps[snaps.length - 1];
    const kind = roll.mark || (roll.gutter && roll.count === 0 ? 'gutter' : 'pins');
    const text = roll.mark === 'strike' ? txt.strike : roll.mark === 'spare' ? txt.spare
      : roll.gutter && roll.count === 0 ? txt.gutter : roll.count === 0 ? txt.none : roll.count === 1 ? txt.pin : fmt(txt.pins, { n: roll.count });
    const done = () => {
      setAnim(null);
      setAfter({ n: roll.n, snap: finalSnap });
      setResult({ key: roll.n, text: roll.auto ? `${fmt(txt.auto, { name: nameOf(roll.by) })}. ${text}` : text, kind });
      if (roll.mark === 'strike') sound('goal');
      else if (roll.mark === 'spare') sound('match');
      else if (roll.count === 0) sound('miss');
    };
    sound('thunk');
    if (calmMotion() || !snaps.length) { done(); return undefined; }
    const fms = roll.frameMs || 33.3;
    const total = (snaps.length - 1) * fms;
    let hitAt = -1;
    for (let k = 1; k < snaps.length && hitAt < 0; k++) if (snaps[k].pins.some((p, i) => p && p.st > 0 && snaps[k - 1].pins[i]?.st === 0)) hitAt = k;
    let lastFallen = 0;
    let gutterSaid = false;
    const t0 = performance.now();
    let raf = 0;
    const tick = (tNow) => {
      const t = clamp(tNow - t0, 0, total);
      const fi = Math.min(snaps.length - 1, Math.floor(t / fms));
      const u = clamp((t - fi * fms) / fms, 0, 1);
      const a = snaps[fi], b = snaps[Math.min(snaps.length - 1, fi + 1)];
      const fallen = a.pins.filter((p) => p && p.st > 0).length;
      if (fi >= hitAt && hitAt > 0 && lastFallen === 0) {
        sound('strike');
        if (!lite()) {
          const p = a.pins.find((q) => q && q.st > 0);
          if (p) setSparks({ key: roll.n, x: p.x, y: p.y });
        }
      } else if (fallen > lastFallen + 1) sound('capture');
      lastFallen = Math.max(lastFallen, fallen);
      if (!gutterSaid && Math.abs(a.bx) > LANE_HALF + 0.05) { gutterSaid = true; sound('drop'); }
      setAnim({ n: roll.n, fi, snap: {
        bx: a.bx + (b.bx - a.bx) * u, by: a.by + (b.by - a.by) * u,
        pins: a.pins.map((p, i) => {
          const q = b.pins[i];
          if (!p) return null;
          if (!q || p.st === 0) return p;
          return { ...q, x: p.x + (q.x - p.x) * u, y: p.y + (q.y - p.y) * u, prog: clamp((fi + u - p.t0) / 7, 0, 1) };
        }),
      } });
      if (t < total) raf = requestAnimationFrame(tick);
      else done();
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); setAnim(null); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roll?.n]);

  useEffect(() => {
    if (!result) return undefined;
    const t = setTimeout(() => setResult(null), RESULT_MS);
    return () => clearTimeout(t);
  }, [result]);
  useEffect(() => {
    if (!sparks) return undefined;
    const t = setTimeout(() => setSparks(null), 900);
    return () => clearTimeout(t);
  }, [sparks]);
  // the rack is swept when the next ball is up
  useEffect(() => { if (view?.phase === 'aim' || view?.phase === 'over') setAfter((a) => (a && view.phase === 'aim' ? null : a)); }, [view?.phase, view?.turn, view?.ball]);

  useViewSound(view, (p, n, s) => {
    if (n.phase === 'aim' && n.turn === me && !(p.phase === 'aim' && p.turn === me && p.ball === n.ball)) s('turn');
    if (n.phase === 'over' && p.phase !== 'over') {
      const live = n.players.filter((id) => !n.left.includes(id));
      const best = Math.max(...live.map((id) => n.totals[id]));
      if (live.includes(me)) s(n.totals[me] === best ? 'win' : 'lose');
    }
  });

  // ---- clock ----
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!view || view.phase !== 'aim' || !view.deadline) return undefined;
    const id = setInterval(() => setNow(Date.now()), 250);
    setNow(Date.now());
    return () => clearInterval(id);
  }, [view?.phase, view?.deadline]);

  // ---- aim ----
  const myTurn = !!view && view.phase === 'aim' && view.turn === me && !disabled && !anim;
  const [spot, setSpot] = useState(0);
  const [aim, setAim] = useState({ angle: 0, speed: 0.6, hook: 0, touched: false });
  const [sent, setSent] = useState(false);
  const [drag, setDrag] = useState(null);
  const dragRef = useRef(null);
  useEffect(() => { setSent(false); }, [view?.rollNo, view?.turn, view?.ball]);
  useEffect(() => {
    if (!sent) return undefined;
    const t = setTimeout(() => setSent(false), 4000);
    return () => clearTimeout(t);
  }, [sent]);
  useEffect(() => { if (!myTurn) { dragRef.current = null; setDrag(null); } }, [myTurn]);
  const canBowl = myTurn && !sent;

  const bowl = useCallback((m) => {
    if (!canBowl) return;
    setSent(true);
    onMove?.({
      type: 'bowl',
      x: Math.round(clamp(m.x, -X_MAX, X_MAX) * 1000) / 1000,
      angle: Math.round(clamp(m.angle, -ANGLE_MAX, ANGLE_MAX) * 100) / 100,
      hook: Math.round(clamp(m.hook, -1, 1) * 100) / 100,
      speed: Math.round(clamp(m.speed, 0, 1) * 100) / 100,
    });
  }, [canBowl, onMove]);

  const ballScreen = { x: g.X(spot, -0.45), y: g.Y(-0.45) - BALL_R * g.px(-0.45) * 0.9, r: BALL_R * g.px(-0.45) };
  const local = (e) => {
    const r = fieldRef.current.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, t: e.timeStamp || performance.now() };
  };
  // Where a swipe from (x0, y0) along (dx, dy) on screen points at the head pin's depth.
  const swipeAim = (d, ex, ey) => {
    const pts = d.pts;
    const ax = d.x, ay = d.y;
    const vx = ex - ax, vy = ey - ay;
    const len = Math.hypot(vx, vy);
    const upY = g.Y(LANE_LEN);
    const k = vy < -1 ? (upY - ballScreen.y) / vy : 0;
    const tx = ballScreen.x + vx * k;
    const xt = g.laneX(tx, LANE_LEN);
    const angle = clamp((Math.atan((xt - spot) / LANE_LEN) * 180) / Math.PI, -ANGLE_MAX, ANGLE_MAX);
    // speed: over the last 140 ms of the swipe, in lane-box heights per second
    const tEnd = pts[pts.length - 1].t;
    let p0 = pts[0];
    for (let i = pts.length - 1; i >= 0; i--) { p0 = pts[i]; if (tEnd - pts[i].t > 140) break; }
    const pEnd = pts[pts.length - 1];
    const dt = Math.max(16, pEnd.t - p0.t);
    const v = (Math.hypot(pEnd.x - p0.x, pEnd.y - p0.y) / dt) * 1000 / Math.max(200, g.h);
    const speed = clamp((v - 0.7) / 3.3, 0, 1);
    // spin: how far the path bows out from the straight chord (bowing left turns it right)
    let dev = 0;
    if (len > 1) for (const p of pts) {
      const c = ((p.x - ax) * vy - (p.y - ay) * vx) / len; // + = left of the chord on screen
      if (Math.abs(c) > Math.abs(dev)) dev = c;
    }
    const rel = dev / Math.max(1, len);
    const hook = Math.abs(rel) < 0.03 ? 0 : clamp(rel * 5, -1, 1);
    return { angle, speed, hook, len };
  };
  const onDown = (e) => {
    if (!canBowl || e.button > 0) return;
    e.preventDefault();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
    const p = local(e);
    const onBall = Math.hypot(p.x - ballScreen.x, p.y - ballScreen.y) < Math.max(30, ballScreen.r * 1.8);
    dragRef.current = { id: e.pointerId, mode: onBall ? 'spot' : 'swipe', x: p.x, y: p.y, cx: p.x, cy: p.y, pts: [p], spot0: spot, grabDx: p.x - ballScreen.x };
    setDrag(dragRef.current);
  };
  const onMoveP = (e) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    const p = local(e);
    let nd = { ...d, cx: p.x, cy: p.y, pts: [...d.pts.slice(-40), p] };
    if (d.mode === 'spot') {
      // grabbed the ball and pushed it up the lane: that is a throw
      if (d.y - p.y > 26 && d.y - p.y > Math.abs(p.x - d.x) * 1.2) nd = { ...nd, mode: 'swipe', x: d.x, y: d.y };
      else setSpot(clamp(g.laneX(p.x - d.grabDx, -0.45), -X_MAX, X_MAX));
    }
    if (nd.mode === 'swipe' && nd.pts.length > 2) {
      const a = swipeAim(nd, p.x, p.y);
      if (a.len > 12) setAim({ angle: a.angle, speed: a.speed, hook: a.hook, touched: true });
    }
    dragRef.current = nd;
    setDrag(nd);
  };
  const onUp = (e) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    dragRef.current = null;
    setDrag(null);
    if (d.mode !== 'swipe') return;
    const p = local(e);
    // the lift-off point wobbles: use the last move unless the finger really travelled
    const near = Math.hypot(p.x - d.cx, p.y - d.cy) < JITTER_PX;
    const ex = near ? d.cx : p.x, ey = near ? d.cy : p.y;
    const pts = near ? d.pts : [...d.pts, p];
    const a = swipeAim({ ...d, pts }, ex, ey);
    if (d.y - ey < g.h * MIN_SWIPE) return; // too short, or not towards the pins
    setAim({ angle: a.angle, speed: a.speed, hook: a.hook, touched: true });
    bowl({ x: spot, angle: a.angle, hook: a.hook, speed: a.speed });
  };
  const onCancel = () => { dragRef.current = null; setDrag(null); };
  const onKey = (e) => {
    if (!canBowl) return;
    let { angle, speed, hook } = aim;
    let x = spot;
    if (e.key === 'ArrowLeft' && e.shiftKey) x -= 0.01;
    else if (e.key === 'ArrowRight' && e.shiftKey) x += 0.01;
    else if (e.key === 'ArrowLeft') angle -= 0.1;
    else if (e.key === 'ArrowRight') angle += 0.1;
    else if (e.key === 'ArrowUp') speed += 0.05;
    else if (e.key === 'ArrowDown') speed -= 0.05;
    else if (e.key === 'a' || e.key === 'A') hook -= 0.1;
    else if (e.key === 'd' || e.key === 'D') hook += 0.1;
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); bowl({ x, angle, hook, speed }); return; }
    else return;
    e.preventDefault();
    setSpot(clamp(x, -X_MAX, X_MAX));
    setAim({ angle: clamp(angle, -ANGLE_MAX, ANGLE_MAX), speed: clamp(speed, 0, 1), hook: clamp(hook, -1, 1), touched: true });
  };

  if (!view) return null;

  // ---- what to draw on the lane ----
  const snap = anim?.snap || (after && view.phase === 'roll' ? after.snap : null);
  let pins;
  if (snap) pins = snap.pins;
  else pins = PINS.map((p, i) => (view.pins[i] ? { x: p[0], y: p[1], st: 0 } : null));
  let ball = null;
  if (anim) ball = { x: anim.snap.bx, y: anim.snap.by };
  else if (view.phase === 'aim') ball = { x: view.turn === me ? spot : 0, y: -0.45 };
  const ballColor = colorOf(anim ? roll?.by : view.turn);

  const objs = [];
  pins.forEach((p, i) => { if (p && p.st !== 3) objs.push({ k: `p${i}`, y: p.y, p, i }); });
  if (ball && ball.y < PIT_Y + 0.3) objs.push({ k: 'ball', y: ball.y, ball });
  objs.sort((a, b) => b.y - a.y);

  const drawPin = (o) => {
    const p = o.p;
    const s = g.px(p.y);
    const R = PIN_R * s, H = PIN_H * s * 0.92;
    const sx = g.X(p.x, p.y), sy = g.Y(p.y);
    if (p.st === 0) {
      return (
        <g key={o.k} transform={`translate(${sx.toFixed(1)} ${sy.toFixed(1)})`}>
          <ellipse cx={R * 0.5} cy={R * 0.15} rx={R * 1.25} ry={R * 0.4} className="bw-shadow" />
          <PinArt R={R} H={H} />
        </g>
      );
    }
    // falling or lying: tip over along the way it was knocked
    const dirScreen = Math.cos(p.ang || 0) >= 0 ? 1 : -1;
    const prog = p.st === 1 ? (p.prog ?? 1) : 1;
    const tilt = dirScreen * (12 + 78 * prog);
    const spin = ((p.ang || 0) * 180) / Math.PI;
    return (
      <g key={o.k} transform={`translate(${sx.toFixed(1)} ${sy.toFixed(1)})`}>
        <ellipse cx="0" cy={R * 0.1} rx={H * 0.5 * prog + R} ry={R * 0.45} className="bw-shadow" />
        <g transform={prog >= 1 ? `rotate(${(spin * 0.25).toFixed(1)}) scale(1 0.62) rotate(${tilt.toFixed(1)})` : `rotate(${tilt.toFixed(1)})`}>
          <PinArt R={R} H={H} />
        </g>
      </g>
    );
  };
  const drawBall = (o) => {
    const b = o.ball;
    const s = g.px(Math.max(b.y, Y_NEAR));
    const r = BALL_R * s;
    const inGutter = Math.abs(b.x) > LANE_HALF + 0.02;
    const sx = g.X(b.x, b.y), sy = g.Y(b.y) - r * (inGutter ? 0.55 : 0.92);
    const fade = b.y > PIT_Y - 0.2 ? clamp(1 - (b.y - PIT_Y + 0.2) / 0.5, 0, 1) : 1;
    const turn = ((b.y / (2 * Math.PI * BALL_R)) * 360) % 360;
    return (
      <g key="ball" opacity={fade} style={{ '--bc': ballColor }}>
        <ellipse cx={sx + r * 0.3} cy={g.Y(b.y) + r * 0.05} rx={r * 1.05} ry={r * 0.32} className="bw-shadow" />
        <circle cx={sx} cy={sy} r={r} className="bw-ball" />
        <g transform={`rotate(${(-turn).toFixed(1)} ${sx} ${sy})`}>
          <circle cx={sx} cy={sy - r * 0.45} r={r * 0.12} className="bw-hole" />
          <circle cx={sx - r * 0.24} cy={sy - r * 0.2} r={r * 0.1} className="bw-hole" />
          <circle cx={sx + r * 0.24} cy={sy - r * 0.2} r={r * 0.1} className="bw-hole" />
        </g>
        <circle cx={sx} cy={sy} r={r} fill="url(#rl-dome)" />
        <ellipse cx={sx - r * 0.35} cy={sy - r * 0.4} rx={r * 0.28} ry={r * 0.18} className="bw-ball-spec" />
      </g>
    );
  };

  // aim guide: the straight part of the line, up to the end of the oil (the hook is the skill)
  let guide = null;
  if (canBowl && (aim.touched || drag)) {
    const t = Math.tan((aim.angle * Math.PI) / 180);
    const pts = [];
    for (let y = 0; y <= OIL_LEN + 0.01; y += OIL_LEN / 12) pts.push(`${g.X(spot + t * y, y).toFixed(1)},${g.Y(y).toFixed(1)}`);
    guide = pts.join(' ');
  }

  // status
  const live = view.players.filter((id) => !view.left.includes(id));
  let status;
  if (view.phase === 'over') {
    const best = live.length ? Math.max(...live.map((id) => view.totals[id])) : 0;
    const win = live.filter((id) => view.totals[id] === best);
    status = view.players.length === 1 ? fmt(txt.solo, { score: view.totals[view.players[0]] })
      : win.length === 1 ? fmt(txt.winner, { name: nameOf(win[0]), score: best }) : fmt(txt.winnersTie, { score: best });
  } else if (anim || view.phase === 'roll') status = txt.rolling;
  else if (view.turn === me) status = view.frame === view.nFrames - 1 && view.ball === 3 ? txt.yourBonus : view.ball > 1 ? txt.yourBall2 : txt.yourBall;
  else status = fmt(txt.bowling, { name: nameOf(view.turn) });

  const secsLeft = view.phase === 'aim' && view.deadline ? Math.max(0, Math.ceil((view.deadline - now) / 1000)) : null;
  const timeFrac = secsLeft != null && view.rollMs ? clamp((view.deadline - now) / view.rollMs, 0, 1) : 0;
  const rackPins = snap ? pins.map((p) => !!p && p.st === 0) : view.pins;
  const winnerPlaque = view.phase === 'over' && live.length > 0;

  return (
    <div className={`bw${canBowl ? ' is-myturn' : ''}`}><div className="bw-in">
      <div className="bw-stage">
        <div
          ref={fieldRef}
          className={`bw-field${drag ? ' is-dragging' : ''}`}
          tabIndex={canBowl ? 0 : -1}
          aria-label={txt.fieldLabel}
          onPointerDown={onDown}
          onPointerMove={onMoveP}
          onPointerUp={onUp}
          onPointerCancel={onCancel}
          onLostPointerCapture={onCancel}
          onKeyDown={onKey}
        >
          <svg className="bw-svg" width={box.w} height={box.h} viewBox={`0 0 ${box.w} ${box.h}`} aria-hidden="true">
            <LaneArt g={g} />
            {guide && <polyline className="bw-guide" points={guide} />}
            {objs.map((o) => (o.ball ? drawBall(o) : drawPin(o)))}
            {sparks && (
              <g key={sparks.key} className="bw-sparks" transform={`translate(${g.X(sparks.x, sparks.y).toFixed(1)} ${(g.Y(sparks.y) - PIN_H * g.px(sparks.y) * 0.4).toFixed(1)})`}>
                {[[-16, -12], [14, -14], [-20, 2], [18, 0], [-6, -20], [6, -18], [-12, 8], [12, 9]].map(([dx, dy], i) => (
                  <line key={i} x1="0" y1="0" x2={dx * 0.15} y2={dy * 0.15} className="bw-spark" style={{ '--dx': `${dx}px`, '--dy': `${dy}px`, animationDelay: `${i * 15}ms` }} />
                ))}
              </g>
            )}
          </svg>

          {secsLeft != null && (
            <div className="bw-timer" role="timer" aria-label={fmt(txt.seconds, { s: secsLeft })}>
              <span style={{ transform: `scaleX(${timeFrac})` }} className={secsLeft <= 5 ? 'is-low' : ''} />
            </div>
          )}
          <div className="bw-hud">
            <div className="bw-chip rl-mat rl-wood-dark rl-bevel">
              <span>{fmt(txt.frame, { f: Math.min(view.nFrames, view.frame + 1), n: view.nFrames })}</span>
              {view.phase !== 'over' && <b>{fmt(txt.ball, { b: view.ball })}</b>}
            </div>
            <Rack pins={rackPins} label={txt.deckLabel} />
          </div>
          {result && (
            <div key={result.key} className={`bw-result is-${result.kind} rl-mat rl-brass rl-plaque`} role="status">{result.text}</div>
          )}
          {winnerPlaque && !result && (
            <div className="bw-result is-final rl-mat rl-brass rl-plaque" role="status">{status}</div>
          )}
          {canBowl && (
            <div className="bw-readout" aria-live="off">
              <span>{txt.spot} <b>{spot === 0 ? '0' : `${spot > 0 ? '+' : ''}${Math.round((spot / (2 * LANE_HALF)) * 39)}`}</b></span>
              <span>{txt.speed} <b>{Math.round(aim.speed * 100)}%</b></span>
              <span>{txt.spin} <b>{aim.hook === 0 ? '0' : `${aim.hook > 0 ? '+' : ''}${Math.round(aim.hook * 100)}`}</b></span>
              {secsLeft != null && <span className="bw-secs">{fmt(txt.seconds, { s: secsLeft })}</span>}
            </div>
          )}
        </div>
      </div>
      <div className="bw-side">
        <p className="bw-status" aria-live="polite">{status}</p>
        <Sheet view={view} ids={view.players} nameOf={nameOf} colorOf={colorOf} txt={txt} />
      </div>
    </div></div>
  );
}

