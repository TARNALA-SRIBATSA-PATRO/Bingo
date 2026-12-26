import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n/index.js';
import { popTiming, FAN, ANGLE_MAX, Z0 } from '../../../../games/gillidanda/index.js';
import meta from './meta.js';
import { useGameSound, useViewSound } from '../../play/feel/sound';
import { useReal } from '../../play/real';
import './Board.css';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const fmt = (s, vars) => s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] == null ? m : String(vars[k])));
const calm = () =>
  typeof window !== 'undefined' &&
  (document.documentElement.classList.contains('lite') || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
const METER_MS = 1150; // one sweep of the pop needle there and back
const K = 16; // perspective depth (m)

// Ground (x across, y down the field, z up; metres) -> screen px, seen from behind the striker.
function sceneOf(w, h) {
  const horizon = Math.round(h * 0.2);
  const base = Math.round(h - Math.max(h * 0.14, 68));
  const sx = Math.min(w / 20, h / 12);
  const f = (y) => K / (K + Math.max(-K * 0.6, y));
  return {
    w, h, horizon, base, sx, f,
    P: (x, y, z = 0) => {
      const k = f(y);
      return [w / 2 + x * sx * k, horizon + (base - horizon) * k - z * sx * k];
    },
  };
}
const pt = (p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`;

function Fielder({ sc, x, y, color, catching, label }) {
  const k = sc.f(y) * sc.sx;
  const [fx, fy] = sc.P(x, y);
  const hgt = 1.7 * k;
  const arm = catching ? -0.55 : 0.1;
  return (
    <g className={`gd-fielder${catching ? ' gd-catching' : ''}`} aria-label={label}>
      <ellipse cx={fx + hgt * 0.18} cy={fy} rx={hgt * 0.32} ry={hgt * 0.07} className="gd-shadow" />
      <line x1={fx - hgt * 0.09} y1={fy} x2={fx - hgt * 0.05} y2={fy - hgt * 0.45} className="gd-leg" style={{ strokeWidth: Math.max(1.4, hgt * 0.09) }} />
      <line x1={fx + hgt * 0.09} y1={fy} x2={fx + hgt * 0.05} y2={fy - hgt * 0.45} className="gd-leg" style={{ strokeWidth: Math.max(1.4, hgt * 0.09) }} />
      <rect x={fx - hgt * 0.14} y={fy - hgt * 0.82} width={hgt * 0.28} height={hgt * 0.42} rx={hgt * 0.08} style={{ fill: color }} className="gd-shirt" />
      <rect x={fx - hgt * 0.14} y={fy - hgt * 0.82} width={hgt * 0.28} height={hgt * 0.42} rx={hgt * 0.08} fill="url(#rl-sheen)" />
      <line x1={fx - hgt * 0.13} y1={fy - hgt * 0.76} x2={fx - hgt * 0.32} y2={fy - hgt * (0.55 - arm)} className="gd-arm" style={{ strokeWidth: Math.max(1.2, hgt * 0.07) }} />
      <line x1={fx + hgt * 0.13} y1={fy - hgt * 0.76} x2={fx + hgt * 0.32} y2={fy - hgt * (0.55 - arm)} className="gd-arm" style={{ strokeWidth: Math.max(1.2, hgt * 0.07) }} />
      <circle cx={fx} cy={fy - hgt * 0.92} r={hgt * 0.11} className="gd-skin" />
      <circle cx={fx} cy={fy - hgt * 0.92} r={hgt * 0.11} fill="url(#rl-dome)" />
    </g>
  );
}

// The gilli: a short wooden spindle, tapered both ends.
function Gilli({ x, y, size, spin }) {
  const L = Math.max(7, size);
  return (
    <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${spin.toFixed(0)})`} className="gd-gilli">
      <path d={`M${-L / 2},0 L${-L * 0.3},${-L * 0.14} L${L * 0.3},${-L * 0.14} L${L / 2},0 L${L * 0.3},${L * 0.14} L${-L * 0.3},${L * 0.14} Z`} className="gd-wood" />
      <path d={`M${-L / 2},0 L${-L * 0.3},${-L * 0.14} L${L * 0.3},${-L * 0.14} L${L / 2},0 Z`} fill="url(#rl-sheen)" />
      <line x1={-L * 0.3} y1={-L * 0.06} x2={L * 0.3} y2={-L * 0.06} className="gd-grain" />
    </g>
  );
}

function Striker({ sc, swing, color }) {
  const [px, py] = sc.P(-0.75, -0.9);
  const hgt = 1.75 * sc.f(-0.9) * sc.sx;
  // danda: resting low behind, or swung through toward the field
  const ang = swing ? -70 : 35;
  const hx = px + hgt * 0.22, hy = py - hgt * 0.5;
  const L = hgt * 0.62;
  const r = (ang * Math.PI) / 180;
  return (
    <g className="gd-striker" aria-hidden="true">
      <ellipse cx={px + hgt * 0.25} cy={py} rx={hgt * 0.34} ry={hgt * 0.07} className="gd-shadow" />
      <line x1={px - hgt * 0.1} y1={py} x2={px - hgt * 0.04} y2={py - hgt * 0.46} className="gd-leg" style={{ strokeWidth: hgt * 0.1 }} />
      <line x1={px + hgt * 0.12} y1={py} x2={px + hgt * 0.05} y2={py - hgt * 0.46} className="gd-leg" style={{ strokeWidth: hgt * 0.1 }} />
      <rect x={px - hgt * 0.16} y={py - hgt * 0.84} width={hgt * 0.32} height={hgt * 0.44} rx={hgt * 0.09} style={{ fill: color }} />
      <rect x={px - hgt * 0.16} y={py - hgt * 0.84} width={hgt * 0.32} height={hgt * 0.44} rx={hgt * 0.09} fill="url(#rl-sheen)" />
      <circle cx={px} cy={py - hgt * 0.95} r={hgt * 0.12} className="gd-skin" />
      <path d={`M${px - hgt * 0.12},${py - hgt * 0.97} a${hgt * 0.12},${hgt * 0.12} 0 0 1 ${hgt * 0.24},0 Z`} className="gd-hair" />
      <line x1={px + hgt * 0.12} y1={py - hgt * 0.76} x2={hx} y2={hy} className="gd-arm" style={{ strokeWidth: hgt * 0.08 }} />
      <g className={swing ? 'gd-danda gd-swung' : 'gd-danda'}>
        <line x1={hx} y1={hy} x2={hx + Math.cos(r) * L} y2={hy + Math.sin(r) * L} className="gd-danda-wood" style={{ strokeWidth: Math.max(3, hgt * 0.07) }} />
        <line x1={hx} y1={hy} x2={hx + Math.cos(r) * L} y2={hy + Math.sin(r) * L} className="gd-danda-lit" style={{ strokeWidth: Math.max(1, hgt * 0.02) }} />
      </g>
    </g>
  );
}

export default function Board({ view, me, players = [], onMove, disabled = false, deadline: deadlineProp }) {
  useReal();
  const lang = useLang();
  const txt = meta.text[lang] || meta.text.en;
  const fieldRef = useRef(null);
  const [box, setBox] = useState({ w: 360, h: 300 });
  const [now, setNow] = useState(() => Date.now());
  const [stage, setStage] = useState({ name: 'ready' }); // ready | air | sent
  const [swipe, setSwipe] = useState(null);
  const swipeRef = useRef(null);
  const stageRef = useRef(stage);
  stageRef.current = stage;
  const [aimKey, setAimKey] = useState({ angle: 0, power: 0.8 });
  const [needle, setNeedle] = useState(0.5);
  const [airZ, setAirZ] = useState(null);
  const [sel, setSel] = useState([]);
  const [anim, setAnim] = useState(null); // { n, p }
  const [doneN, setDoneN] = useState(null);
  const seen = useRef(null);
  const sound = useGameSound();

  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  const colorOf = useCallback((id) => byId[id]?.color || 'var(--ink-2)', [byId]);
  const nameOf = (id) => (id === me ? txt.you : byId[id]?.name || '?');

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

  const shots = view?.shots || [];
  const last = shots[shots.length - 1] || null;
  const strikeKey = view ? `${view.round}:${view.striker}:${view.strike}:${shots.length ? last.n : 0}` : '';
  const canStrike = !!view && view.phase === 'strike' && view.striker === me && !view.struck && !disabled;
  const canField = !!view && view.phase === 'strike' && view.captain === me && !view.placed && !disabled;

  // A new strike: reset the crease and the captain's picks.
  useEffect(() => {
    setStage({ name: 'ready' });
    setSel([]);
    setAirZ(null);
    swipeRef.current = null;
    setSwipe(null);
  }, [strikeKey]);

  // Clock
  useEffect(() => {
    if (!view || view.phase !== 'strike') return undefined;
    const id = setInterval(() => setNow(Date.now()), 250);
    setNow(Date.now());
    return () => clearInterval(id);
  }, [view?.phase, view?.deadline]); // eslint-disable-line react-hooks/exhaustive-deps

  // The pop needle sweeps while waiting for the tap; the gilli hangs in the air after it.
  useEffect(() => {
    if (!canStrike || stage.name === 'sent') return undefined;
    let raf = 0;
    const t0 = performance.now();
    const tick = (t) => {
      const st = stageRef.current;
      if (st.name === 'ready') {
        setNeedle(0.5 - 0.5 * Math.cos((2 * Math.PI * (t - t0)) / METER_MS));
      } else if (st.name === 'air') {
        const u = (t - st.t0) / st.air;
        if (u > 1 + 350 / st.air) {
          // the gilli dropped back into the dust: the swing never came
          setStage({ name: 'sent' });
          setAirZ(null);
          onMove?.({ type: 'strike', pop: st.pop, timing: 2, angle: 0, power: 0.5 });
          return;
        }
        setAirZ(u <= 1 ? 4 * st.peak * u * (1 - u) + Z0 * (1 - u) : 0);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [canStrike, stage.name]); // eslint-disable-line react-hooks/exhaustive-deps

  const pop = useCallback(() => {
    if (!canStrike || stageRef.current.name !== 'ready') return;
    const p = Math.round(needle * 100) / 100;
    const tm = popTiming(p);
    sound('tap');
    const st = { name: 'air', t0: performance.now(), pop: p, air: tm.air, ideal: tm.ideal, half: tm.half, peak: 0.6 + 1.6 * tm.height };
    stageRef.current = st;
    setStage(st);
  }, [canStrike, needle, sound]);

  const swing = useCallback((angle, power) => {
    const st = stageRef.current;
    if (!canStrike || st.name !== 'air') return;
    const t = performance.now() - st.t0;
    const timing = clamp((t - st.ideal) / st.half, -2, 2);
    const s2 = { name: 'sent', swingAt: performance.now() };
    stageRef.current = s2;
    setStage(s2);
    setAirZ(null);
    onMove?.({
      type: 'strike', pop: st.pop, timing: Math.round(timing * 100) / 100,
      angle: Math.round(clamp(angle, -ANGLE_MAX, ANGLE_MAX) * 10) / 10,
      power: Math.round(clamp(power, 0.1, 1) * 100) / 100,
    });
  }, [canStrike, onMove]);

  // Swipe: measured in the field element's own box, with pointer capture.
  const maxLen = Math.max(120, Math.min(box.w, box.h) * 0.5);
  const local = (e) => {
    const r = fieldRef.current.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const aimOf = (d, x, y) => {
    const dx = x - d.x, dy = y - d.y;
    const len = Math.hypot(dx, dy);
    const angle = clamp((Math.atan2(dx, Math.abs(dy) || 0.0001) * 180) / Math.PI, -ANGLE_MAX, ANGLE_MAX);
    return { angle, power: clamp(len / maxLen, 0.1, 1), len };
  };
  const onDown = (e) => {
    if (!canStrike || e.button > 0) return;
    e.preventDefault();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
    if (stageRef.current.name === 'ready') pop();
    const p = local(e);
    swipeRef.current = { id: e.pointerId, x: p.x, y: p.y, cx: p.x, cy: p.y };
    setSwipe(swipeRef.current);
  };
  const onMoveP = (e) => {
    const d = swipeRef.current;
    if (!d || d.id !== e.pointerId) return;
    const p = local(e);
    swipeRef.current = { ...d, cx: p.x, cy: p.y };
    setSwipe(swipeRef.current);
  };
  const onUp = (e) => {
    const d = swipeRef.current;
    if (!d || d.id !== e.pointerId) return;
    const p = local(e);
    swipeRef.current = null;
    setSwipe(null);
    const a = aimOf(d, p.x, p.y);
    if (a.len >= 24 && stageRef.current.name === 'air') swing(a.angle, a.power);
  };
  const onCancel = () => { swipeRef.current = null; setSwipe(null); };
  const onKey = (e) => {
    if (!canStrike) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      setAimKey((a) => ({ ...a, angle: clamp(a.angle + (e.key === 'ArrowLeft' ? -3 : 3), -ANGLE_MAX, ANGLE_MAX) }));
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      setAimKey((a) => ({ ...a, power: clamp(a.power + (e.key === 'ArrowUp' ? 0.05 : -0.05), 0.1, 1) }));
    } else if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      if (stageRef.current.name === 'ready') pop();
      else if (stageRef.current.name === 'air') swing(aimKey.angle, aimKey.power);
    }
  };

  // Shot animation: the first time a strike appears; strikes present at mount are shown landed.
  const lastRef = useRef(last);
  lastRef.current = last;
  const lastN = last?.n ?? null;
  useEffect(() => {
    const l = lastRef.current;
    if (!l) { if (seen.current === null) seen.current = new Set(); return undefined; }
    if (seen.current === null) { seen.current = new Set([l.n]); setDoneN(l.n); return undefined; }
    if (seen.current.has(l.n)) return undefined;
    seen.current.add(l.n);
    const land = () => sound(l.caught ? 'capture' : l.whiff ? 'miss' : l.wide ? 'foul' : 'thunk');
    if (!l.whiff) sound('strike');
    if (calm() || !l.path?.length) { land(); setAnim(null); setDoneN(l.n); return undefined; }
    const end = l.path[l.path.length - 1];
    const dur = clamp(700 + Math.hypot(end[0], end[1]) * 26, 900, 2300);
    const t0 = performance.now();
    let raf = 0;
    const tick = (t) => {
      const p = Math.min(1, (t - t0) / dur);
      setAnim({ n: l.n, p });
      if (p < 1) raf = requestAnimationFrame(tick);
      else { land(); setAnim(null); setDoneN(l.n); }
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); setAnim(null); setDoneN(l.n); };
  }, [lastN]); // eslint-disable-line react-hooks/exhaustive-deps

  useViewSound(view, (p, v, play) => {
    if (p.phase !== 'over' && v.phase === 'over' && (v.winners || []).includes(me)) play('win');
    else if (p.phase !== 'strike' && v.phase === 'strike' && v.striker === me) play('turn');
  });

  if (!view) return null;

  const deadline = deadlineProp ?? view.deadline;
  const secsLeft = view.phase === 'strike' && deadline ? Math.max(0, Math.ceil((deadline - now) / 1000)) : null;
  const timeFrac = secsLeft != null && view.strikeMs ? clamp((deadline - now) / view.strikeMs, 0, 1) : 0;

  // What to draw on the field
  const flying = anim && last && anim.n === last.n ? last : null;
  const landed = last && doneN === last.n && !anim ? last : null;
  const showShot = view.phase !== 'strike' && last ? last : null;
  const revealed = showShot ? showShot.fielders : null;
  const picks = canField ? sel : view.myPlacement || (view.phase === 'strike' && view.captain === me ? sel : null);
  const fielderSpots = revealed || picks || [];
  const captainId = showShot ? showShot.captain : view.captain;

  let ball = null;
  let trail = null;
  if (flying && flying.path) {
    const pts = flying.path;
    const f = anim.p * (pts.length - 1);
    const i = Math.min(pts.length - 2, Math.floor(f));
    const a = pts[Math.max(0, i)], b = pts[Math.min(pts.length - 1, i + 1)];
    const t = f - i;
    const x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, z = a[2] + (b[2] - a[2]) * t;
    ball = { x, y, z, spin: anim.p * 2400 };
    trail = pts.slice(0, i + 1).map(([px, py, pz]) => pt(sc.P(px, py, pz))).concat(pt(sc.P(x, y, z))).join(' ');
  } else if (landed && landed.path && !landed.whiff) {
    const e = landed.path[landed.path.length - 1];
    ball = { x: e[0], y: e[1], z: e[2], spin: 20 };
  } else if (airZ != null) {
    ball = { x: 0, y: 0, z: airZ, spin: airZ * 260 };
  }

  // Status
  let status;
  if (view.phase === 'over') {
    if (view.players.length === 1) status = (view.winners || []).includes(me) ? txt.soloWin : txt.soloMiss;
    else status = (view.winners || []).includes(me) ? txt.youWin : txt.over;
  } else if (flying) status = txt.flying;
  else if (view.phase === 'flight' && landed) {
    const nm = nameOf(landed.id);
    status = landed.caught ? fmt(txt.caught, { name: nm }) : landed.whiff ? fmt(txt.whiff, { name: nm }) : landed.wide ? txt.wide : fmt(txt.scored, { name: nm, n: landed.dandas });
  } else if (canField) status = sel.length === 3 ? fmt(txt.picked, { n: 3 }) : txt.setField;
  else if (view.phase === 'strike' && view.captain === me) status = fmt(txt.fieldSet, { name: nameOf(view.striker) });
  else if (canStrike) status = stage.name === 'air' ? txt.swipe : txt.tapToPop;
  else if (view.phase === 'strike' && view.striker === me) status = txt.waitField;
  else if (view.phase === 'strike') status = view.captain && !view.placed && view.struck ? fmt(txt.fielding, { name: nameOf(view.captain) }) : fmt(txt.striking, { name: nameOf(view.striker) });
  else status = txt.flying;

  // Field geometry
  const fanR = (FAN * Math.PI) / 180;
  const far = 58;
  const L0 = sc.P(0, 0), Lf = sc.P(-Math.sin(fanR) * far, Math.cos(fanR) * far), Rf = sc.P(Math.sin(fanR) * far, Math.cos(fanR) * far);
  const arcs = [20, 40, 60].map((d) => {
    const m = d * (view.geo?.danda || 0.75);
    const p = [];
    for (let a = -FAN; a <= FAN + 0.1; a += 6) { const r = (a * Math.PI) / 180; p.push(pt(sc.P(Math.sin(r) * m, Math.cos(r) * m))); }
    const lab = sc.P(Math.sin(fanR) * m, Math.cos(fanR) * m);
    return { d, pts: p.join(' '), lab };
  });
  const spots = view.geo?.spots || [];
  const aim = swipe ? aimOf(swipe, swipe.cx, swipe.cy) : canStrike && stage.name !== 'sent' ? { angle: aimKey.angle, power: aimKey.power, len: 0, key: true } : null;
  const aimLine = aim && (swipe ? aim.len > 10 : true) ? (() => {
    const r = (aim.angle * Math.PI) / 180, m = 10 + aim.power * 40;
    const pts = [];
    for (let d = 0; d <= m; d += m / 8) pts.push(pt(sc.P(Math.sin(r) * d, Math.cos(r) * d)));
    return pts.join(' ');
  })() : null;
  const pit = sc.P(0, 0);
  const pitW = 0.5 * sc.f(0) * sc.sx;
  const strikeZone = stage.name === 'air' ? sc.P(0, 0, 4 * stage.peak * 0.68 * 0.32 + Z0 * 0.32) : null;
  const round = view.round;
  const myInnings = (id) => shots.filter((s) => s.id === id && s.round === round);
  const winner = view.phase === 'over' && (view.winners || []).includes(me);

  return (
    <div className={`gd${canStrike ? ' gd-myturn' : ''}`}>
      <div
        ref={fieldRef}
        className={`gd-field${swipe ? ' gd-dragging' : ''}`}
        tabIndex={canStrike ? 0 : -1}
        aria-label={txt.fieldLabel}
        onPointerDown={onDown}
        onPointerMove={onMoveP}
        onPointerUp={onUp}
        onPointerCancel={onCancel}
        onLostPointerCapture={onCancel}
        onKeyDown={onKey}
      >
        <svg className="gd-scene" width={box.w} height={box.h} viewBox={`0 0 ${box.w} ${box.h}`} aria-hidden="true">
          <defs>
            <linearGradient id="gd-sky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="color-mix(in srgb, var(--info) 30%, var(--bg))" />
              <stop offset="0.65" stopColor="color-mix(in srgb, var(--brass) 45%, var(--bad))" />
              <stop offset="1" stopColor="color-mix(in srgb, var(--brass) 80%, var(--ink))" />
            </linearGradient>
            <linearGradient id="gd-earth" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="color-mix(in srgb, var(--brass) 40%, var(--edge))" />
              <stop offset="1" stopColor="color-mix(in srgb, var(--brass-deep) 55%, var(--bad))" />
            </linearGradient>
            <radialGradient id="gd-glow" cx="0.5" cy="0.5" r="0.5">
              <stop offset="0" stopColor="var(--brass)" stopOpacity="0.75" /><stop offset="1" stopColor="var(--brass)" stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect x="0" y="0" width={box.w} height={sc.horizon + 2} fill="url(#gd-sky)" />
          <circle cx={box.w * 0.74} cy={sc.horizon - box.h * 0.035} r={box.h * 0.16} fill="url(#gd-glow)" />
          <circle cx={box.w * 0.74} cy={sc.horizon - box.h * 0.035} r={Math.max(8, box.h * 0.04)} className="gd-sun" />
          {/* village line: trees and huts against the low sun */}
          <g className="gd-treeline">
            {Array.from({ length: 11 }, (_, i) => {
              const x = (i + 0.3 + (i % 2) * 0.35) * (box.w / 10.5);
              const r = Math.min(box.w * 0.05, (i % 3 === 0 ? 0.04 : i % 3 === 1 ? 0.03 : 0.022) * box.h);
              return i % 4 === 2 ? (
                <path key={i} d={`M${x - r},${sc.horizon} V${sc.horizon - r * 0.8} L${x},${sc.horizon - r * 1.5} L${x + r},${sc.horizon - r * 0.8} V${sc.horizon} Z`} />
              ) : (
                <g key={i}>
                  <rect x={x - r * 0.08} y={sc.horizon - r * 1.2} width={r * 0.16} height={r * 1.2} />
                  <ellipse cx={x} cy={sc.horizon - r * 1.35} rx={r * 1.1} ry={r * 0.8} />
                  <ellipse cx={x - r * 0.6} cy={sc.horizon - r * 1.05} rx={r * 0.7} ry={r * 0.5} />
                </g>
              );
            })}
            <rect x="0" y={sc.horizon - 3} width={box.w} height="4" />
          </g>
          <rect x="0" y={sc.horizon} width={box.w} height={box.h - sc.horizon} fill="url(#gd-earth)" />
          <rect x="0" y={sc.horizon} width={box.w} height={box.h - sc.horizon} fill="url(#rl-pat-speck)" opacity="0.45" />
          <polygon className="gd-pitch" points={`${pt(L0)} ${pt(Lf)} ${pt(Rf)}`} />
          <line className="gd-chalk" x1={L0[0]} y1={L0[1]} x2={Lf[0]} y2={Lf[1]} />
          <line className="gd-chalk" x1={L0[0]} y1={L0[1]} x2={Rf[0]} y2={Rf[1]} />
          {arcs.map((a) => (
            <g key={a.d}>
              <polyline className="gd-arc" points={a.pts} />
              <text className="gd-arc-label" x={a.lab[0] + 4} y={a.lab[1] - 3}>{a.d}</text>
            </g>
          ))}
          {spots.map((s, i) => {
            const [x, y] = sc.P(s.x, s.y);
            const rx = (view.geo?.reach || 3) * sc.f(s.y) * sc.sx;
            return <ellipse key={i} className="gd-spot" cx={x} cy={y} rx={rx} ry={rx * 0.32 * sc.f(s.y) + 2} />;
          })}
          {aimLine && <polyline className="gd-aim" points={aimLine} />}
          {/* the pit, the gilli at rest across it, the striker */}
          <ellipse className="gd-pit" cx={pit[0]} cy={pit[1]} rx={pitW} ry={pitW * 0.3} />
          {strikeZone && <ellipse className="gd-zone" cx={strikeZone[0]} cy={strikeZone[1]} rx={pitW * 1.4} ry={pitW * 0.55} />}
          {view.phase === 'strike' && !ball && <Gilli x={pit[0]} y={pit[1] - 2} size={pitW * 1.5} spin={-8} />}
          <Striker sc={sc} swing={stage.name === 'sent' || !!flying} color={colorOf(view.striker)} />
          {[...fielderSpots].sort((a, b) => spots[b].y - spots[a].y).map((i) => (
            <Fielder key={i} sc={sc} x={spots[i].x} y={spots[i].y} color={captainId ? colorOf(captainId) : 'var(--ink-3)'}
              catching={!!(landed && landed.caught && landed.caught.i === i)} label={fmt(txt.spot, { n: i + 1 })} />
          ))}
          {flying && trail && <polyline className="gd-trail" points={trail} />}
          {ball && (() => {
            const g = sc.P(ball.x, ball.y, 0), b = sc.P(ball.x, ball.y, ball.z);
            const size = Math.max(7, 0.3 * sc.f(ball.y) * sc.sx * 2.2);
            return (
              <g>
                <ellipse className="gd-shadow" cx={g[0]} cy={g[1]} rx={size * 0.45} ry={size * 0.14} opacity={clamp(1 - ball.z / 12, 0.2, 0.8)} />
                <Gilli x={b[0]} y={b[1]} size={size} spin={ball.spin} />
              </g>
            );
          })()}
          {landed && !landed.whiff && !landed.caught && landed.path && (() => {
            const e = landed.path[landed.path.length - 1];
            const [x, y] = sc.P(e[0], e[1]);
            return (
              <g key={landed.n}>
                <g className="gd-dust">
                  {[-1, -0.4, 0.3, 1].map((d, i) => <circle key={i} cx={x + d * 8} cy={y - 2} r="4" style={{ '--dx': `${d * 10}px` }} />)}
                </g>
                <g className="gd-flag">
                  <line x1={x} y1={y} x2={x} y2={y - 26} className="gd-flag-pole" />
                  <rect x={x} y={y - 26} width={landed.wide ? 26 : 30} height="14" rx="2" className="gd-flag-cloth" />
                  <text x={x + 3} y={y - 15.5} className="gd-flag-text">{landed.wide ? '0' : landed.dandas}</text>
                </g>
              </g>
            );
          })()}
          {swipe && aim && aim.len > 6 && <line className="gd-swipe" x1={swipe.x} y1={swipe.y} x2={swipe.cx} y2={swipe.cy} />}
        </svg>

        {secsLeft != null && (
          <div className="gd-timer" role="timer" aria-label={fmt(txt.seconds, { s: secsLeft })}>
            <span style={{ transform: `scaleX(${timeFrac})` }} className={secsLeft <= 4 ? 'gd-timer-low' : ''} />
          </div>
        )}
        <div className="gd-hud">
          <span className="gd-chip">{fmt(txt.round, { r: view.round, n: view.rounds })}</span>
          <span className="gd-chip">{fmt(txt.strike, { s: view.strike, n: view.strikes })}</span>
          {view.par != null && <span className="gd-chip">{fmt(txt.target, { n: view.par })}</span>}
        </div>

        {canField && (
          <div className="gd-pick rl-mat rl-wood-dark rl-bevel" onPointerDown={(e) => e.stopPropagation()}>
            {/* the nine spots as the field lies: far row on top, the striker's left on the left */}
            <div className="gd-pickgrid">
              {[2, 1, 0].flatMap((r) => [0, 1, 2].map((c) => r * 3 + c)).map((i) => {
                const on = sel.includes(i);
                return (
                  <button
                    key={i}
                    type="button"
                    className={`gd-spotbtn${on ? ' gd-on' : ''}`}
                    aria-pressed={on}
                    aria-label={fmt(txt.spot, { n: i + 1 })}
                    onClick={() => setSel((v) => (v.includes(i) ? v.filter((k) => k !== i) : v.length < 3 ? [...v, i] : v))}
                  ><i /></button>
                );
              })}
            </div>
            <button
              type="button"
              className="gd-confirm rl-key rl-key-brass"
              disabled={sel.length !== 3}
              onClick={() => onMove?.({ type: 'field', spots: sel.slice() })}
            >
              {sel.length === 3 ? txt.confirm : fmt(txt.picked, { n: sel.length })}
            </button>
          </div>
        )}

        {canStrike && stage.name !== 'sent' && (
          <div className="gd-meter-wrap" onPointerDown={(e) => { if (stage.name === 'ready') e.stopPropagation(); }}>
            <div className="gd-meter rl-mat rl-wood-dark rl-recess" aria-hidden="true">
              <span className="gd-meter-sweet" />
              <span className="gd-needle" style={{ left: `${(stage.name === 'air' ? stage.pop : needle) * 100}%` }} />
            </div>
            <button
              type="button"
              className="gd-popbtn rl-key rl-key-brass"
              onClick={() => (stage.name === 'ready' ? pop() : swing(aimKey.angle, aimKey.power))}
            >
              {stage.name === 'ready' ? txt.pop : txt.swing}
            </button>
          </div>
        )}
        {winner && <div className="gd-cele" aria-hidden="true"><span>{view.players.length === 1 ? txt.soloWin : txt.youWin}</span></div>}
      </div>

      <p className="gd-status" aria-live="polite">{status}</p>

      <div className="gd-scores-wrap">
        <table className="gd-scores" aria-label={txt.scoreTable}>
          <tbody>
            {view.players.map((id) => {
              const out = view.active && view.active[id] === false;
              return (
                <tr key={id} className={`${view.striker === id && view.phase !== 'over' ? 'gd-row-now' : ''}${out ? ' gd-row-out' : ''}`}>
                  <td className="gd-who"><i className="gd-dot" style={{ background: colorOf(id) }} /><span className="gd-name">{nameOf(id)}</span></td>
                  <td className="gd-pips">
                    {out ? <em>{txt.left}</em> : myInnings(id).map((s) => (
                      <span key={s.n} className={`gd-pip${s.caught || s.whiff || s.wide ? ' gd-pip-zero' : ''}`} title={s.auto ? txt.auto : undefined}>
                        {flying && flying.n === s.n ? '·' : s.dandas}
                      </span>
                    ))}
                  </td>
                  <td className="gd-total"><b>{view.totals?.[id] ?? 0}</b></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
