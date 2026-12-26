import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n/index.js';
import { simulate, RIM_Y, RIM_R, BALL_R, RELEASE_Y, BOARD_LO, BOARD_HI, BOARD_GAP, ANGLE_MIN, ANGLE_MAX } from '../../../../games/basketball/physics.js';
import meta from './meta.js';
import { useGameSound, useViewSound } from '../../play/feel/sound';
import { useReal } from '../../play/real';
import './Board.css';

// Side view, hoop frame: X = metres from the hoop centre (court side negative), Y = metres up.
const X_MIN = -7.7, X_MAX = 1.5, Y_TOP = 5.0;
const BOARD_X = RIM_R + BOARD_GAP;
const POLE_X = 1.15;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const fmt = (s, vars) => String(s).replace(/\{(\w+)\}/g, (m, k) => (vars[k] == null ? m : String(vars[k])));
const calmMode = () =>
  typeof window !== 'undefined' &&
  (document.documentElement.classList.contains('lite') || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
const isLite = () => typeof document !== 'undefined' && document.documentElement.classList.contains('lite');

function sceneOf(w, h) {
  const s = Math.max(8, Math.min(w / (X_MAX - X_MIN), (h - 18) / Y_TOP));
  const floorY = h - Math.max(14, (h - Y_TOP * s) * 0.42);
  const ox = (w - (X_MAX - X_MIN) * s) / 2 - X_MIN * s;
  return { w, h, s, floorY, X: (m) => ox + m * s, Y: (m) => floorY - m * s };
}

// The ball: leather orange with black seams, lit from the top left.
function Ball({ x, y, r, spin = 0, money = false, ghost = false }) {
  return (
    <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`} className={`bb-ball${money ? ' bb-ball-money' : ''}${ghost ? ' bb-ball-ghost' : ''}`}>
      <circle r={r} className="bb-ball-skin" />
      <circle r={r} fill="url(#rl-pat-speck)" opacity="0.5" />
      <g transform={`rotate(${spin.toFixed(0)})`}>
        <line x1={-r} y1="0" x2={r} y2="0" className="bb-seam" />
        <line x1="0" y1={-r} x2="0" y2={r} className="bb-seam" />
        <path d={`M${-r * 0.62},${-r * 0.78} Q${-r * 0.1},0 ${-r * 0.62},${r * 0.78}`} className="bb-seam" />
        <path d={`M${r * 0.62},${-r * 0.78} Q${r * 0.1},0 ${r * 0.62},${r * 0.78}`} className="bb-seam" />
      </g>
      {money && <circle r={r * 0.98} className="bb-money-ring" />}
      <circle r={r} fill="url(#rl-dome)" />
      <ellipse cx={-r * 0.38} cy={-r * 0.42} rx={r * 0.32} ry={r * 0.2} fill="url(#rl-spec)" />
    </g>
  );
}

function Shooter({ sc, d, color, jumpKey, aimAngle }) {
  const s = sc.s;
  const fx = sc.X(-d - 0.32);
  const foot = sc.floorY;
  const hip = sc.Y(0.95), sh = sc.Y(1.45), head = sc.Y(1.66);
  const hand = [sc.X(-d), sc.Y(RELEASE_Y)];
  const lw = Math.max(3, 0.13 * s);
  const tilt = clamp((aimAngle - 50) * 0.15, -4, 4);
  return (
    <g className="bb-shooter" key={jumpKey || 'idle'} aria-hidden="true">
      <ellipse className="bb-shadow" cx={fx + 0.08 * s} cy={foot + 1} rx={0.42 * s} ry={Math.max(2, 0.05 * s)} />
      <g className={jumpKey ? 'bb-jump' : undefined}>
        <g transform={`rotate(${tilt.toFixed(1)} ${fx} ${foot})`}>
          <path className="bb-leg" style={{ strokeWidth: lw * 1.15 }} d={`M${fx - 0.05 * s},${hip} L${fx - 0.1 * s},${sc.Y(0.5)} L${fx - 0.08 * s},${foot - 2}`} />
          <path className="bb-leg bb-leg-front" style={{ strokeWidth: lw * 1.15 }} d={`M${fx + 0.05 * s},${hip} L${fx + 0.12 * s},${sc.Y(0.5)} L${fx + 0.1 * s},${foot - 2}`} />
          <path className="bb-shoe" d={`M${fx - 0.2 * s},${foot - 1} h${0.2 * s} v${-0.06 * s} h${-0.18 * s} z`} />
          <path className="bb-shoe" d={`M${fx},${foot - 1} h${0.24 * s} v${-0.06 * s} h${-0.22 * s} z`} />
          <path className="bb-shorts" style={{ fill: color }} d={`M${fx - 0.15 * s},${sc.Y(1.02)} h${0.3 * s} l${0.03 * s},${0.36 * s} h${-0.36 * s} z`} />
          <path className="bb-jersey" style={{ fill: color }} d={`M${fx - 0.16 * s},${sh} h${0.32 * s} l${-0.02 * s},${hip - sh + 0.06 * s} h${-0.28 * s} z`} />
          <path d={`M${fx - 0.16 * s},${sh} h${0.32 * s} l${-0.02 * s},${hip - sh + 0.06 * s} h${-0.28 * s} z`} fill="url(#rl-sheen)" />
          <path className="bb-trim" d={`M${fx - 0.09 * s},${sh} q${0.09 * s},${0.12 * s} ${0.18 * s},0`} />
          <circle className="bb-skin" cx={fx} cy={head} r={0.13 * s} />
          <path className="bb-hair" d={`M${fx - 0.13 * s},${head - 0.01 * s} a${0.13 * s},${0.13 * s} 0 0 1 ${0.26 * s},0 q${-0.12 * s},${-0.05 * s} ${-0.26 * s},0 z`} />
          <circle cx={fx} cy={head} r={0.13 * s} fill="url(#rl-dome)" />
          <path className="bb-arm" style={{ strokeWidth: lw * 0.75 }} d={`M${fx + 0.1 * s},${sh + 0.02 * s} L${(fx + hand[0]) / 2 + 0.02 * s},${sc.Y(1.9)} L${hand[0] - 0.02 * s},${hand[1] + 0.1 * s}`} />
          <path className="bb-arm bb-arm-back" style={{ strokeWidth: lw * 0.7 }} d={`M${fx - 0.06 * s},${sh + 0.02 * s} L${fx - 0.02 * s},${sc.Y(1.95)} L${hand[0] - 0.12 * s},${hand[1] + 0.02 * s}`} />
        </g>
      </g>
    </g>
  );
}

function Hoop({ sc, swishKey, back }) {
  const s = sc.s;
  const rx = RIM_R * s, ry = Math.max(2, 0.055 * s);
  const cx = sc.X(0), cy = sc.Y(RIM_Y);
  const netH = 0.44 * s;
  if (back) {
    return (
      <g aria-hidden="true">
        {/* stanchion, arm and padding */}
        <rect className="bb-pole" x={sc.X(POLE_X) - 0.07 * s} y={sc.Y(3.45)} width={0.14 * s} height={sc.floorY - sc.Y(3.45)} />
        <rect x={sc.X(POLE_X) - 0.07 * s} y={sc.Y(3.45)} width={0.14 * s} height={sc.floorY - sc.Y(3.45)} fill="url(#rl-sheen)" />
        <path className="bb-arm-steel" d={`M${sc.X(POLE_X)},${sc.Y(3.4)} L${sc.X(BOARD_X + 0.06)},${sc.Y(3.4)} M${sc.X(POLE_X)},${sc.Y(3.0)} L${sc.X(BOARD_X + 0.06)},${sc.Y(3.35)}`} />
        <rect className="bb-pad" x={sc.X(POLE_X) - 0.22 * s} y={sc.Y(1.6)} width={0.44 * s} height={sc.floorY - sc.Y(1.6)} rx={0.06 * s} />
        <rect x={sc.X(POLE_X) - 0.22 * s} y={sc.Y(1.6)} width={0.44 * s} height={sc.floorY - sc.Y(1.6)} rx={0.06 * s} fill="url(#rl-sheen)" />
        <rect className="bb-base" x={sc.X(POLE_X) - 0.36 * s} y={sc.floorY - 0.16 * s} width={0.72 * s} height={0.16 * s} rx={0.03 * s} />
        {/* the glass seen nearly edge-on: a slim face in perspective, then its edge */}
        <path className="bb-glass" d={`M${sc.X(BOARD_X)},${sc.Y(BOARD_HI)} L${sc.X(BOARD_X + 0.3)},${sc.Y(BOARD_HI + 0.12)} L${sc.X(BOARD_X + 0.3)},${sc.Y(BOARD_LO - 0.08)} L${sc.X(BOARD_X)},${sc.Y(BOARD_LO)} Z`} />
        <path className="bb-glass-square" d={`M${sc.X(BOARD_X + 0.08)},${sc.Y(3.5)} L${sc.X(BOARD_X + 0.22)},${sc.Y(3.53)} L${sc.X(BOARD_X + 0.22)},${sc.Y(3.06)} L${sc.X(BOARD_X + 0.08)},${sc.Y(3.06)} Z`} />
        <rect className="bb-glass-edge" x={sc.X(BOARD_X)} y={sc.Y(BOARD_HI)} width={Math.max(2.5, 0.05 * s)} height={(BOARD_HI - BOARD_LO) * s} />
        <line className="bb-glass-glint" x1={sc.X(BOARD_X) + 1} y1={sc.Y(BOARD_HI) + 3} x2={sc.X(BOARD_X) + 1} y2={sc.Y(BOARD_LO) - 3} />
        {/* bracket and the back half of the rim */}
        <path className="bb-bracket" d={`M${sc.X(BOARD_X)},${cy - 0.02 * s} L${cx + rx},${cy} M${sc.X(BOARD_X)},${cy + 0.14 * s} L${cx + rx * 0.8},${cy + 2}`} />
        <path className="bb-rim bb-rim-back" style={{ strokeWidth: Math.max(2.4, 0.035 * s) }} d={`M${cx - rx},${cy} A${rx},${ry} 0 0 1 ${cx + rx},${cy}`} />
      </g>
    );
  }
  const strands = [];
  const n = 6;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const top = cx - rx + 2 * rx * t;
    const bot = cx - rx * 0.6 + 1.2 * rx * t;
    strands.push(`M${top.toFixed(1)},${(cy + ry * Math.sin(Math.PI * t) * 0.9).toFixed(1)} L${bot.toFixed(1)},${(cy + netH).toFixed(1)}`);
    if (i < n) {
      const top2 = cx - rx + 2 * rx * (i + 1) / n;
      const bot2 = cx - rx * 0.6 + 1.2 * rx * (i + 1) / n;
      strands.push(`M${top.toFixed(1)},${(cy + 2).toFixed(1)} L${((bot + bot2) / 2).toFixed(1)},${(cy + netH * 0.55).toFixed(1)} L${top2.toFixed(1)},${(cy + 2).toFixed(1)}`);
      strands.push(`M${((top + bot) / 2).toFixed(1)},${(cy + netH * 0.5).toFixed(1)} L${((bot + bot2) / 2).toFixed(1)},${(cy + netH).toFixed(1)}`);
    }
  }
  return (
    <g aria-hidden="true">
      <g className={swishKey ? 'bb-net bb-net-swish' : 'bb-net'} key={swishKey || 'net'} style={{ transformOrigin: `${cx}px ${cy}px` }}>
        <path className="bb-net-cord" d={strands.join(' ')} />
      </g>
      <path className="bb-rim" style={{ strokeWidth: Math.max(2.6, 0.04 * s) }} d={`M${cx - rx},${cy} A${rx},${ry} 0 0 0 ${cx + rx},${cy}`} />
      <path className="bb-rim-lit" d={`M${cx - rx * 0.9},${cy + ry * 0.3} A${rx},${ry} 0 0 0 ${cx},${cy + ry}`} />
    </g>
  );
}

// 25 balls of one rack: made, missed, money, still to shoot.
function Sheet({ row, label }) {
  return (
    <span className="bb-sheet" role="img" aria-label={label}>
      {[0, 1, 2, 3, 4].map((g) => (
        <span key={g} className="bb-sheet-spot">
          {[0, 1, 2, 3, 4].map((k) => {
            const v = row ? row[g * 5 + k] : -1;
            const cls = v < 0 ? 'bb-pip' : v > 0 ? 'bb-pip bb-pip-in' : 'bb-pip bb-pip-out';
            return <i key={k} className={`${cls}${k === 4 ? ' bb-pip-money' : ''}`} />;
          })}
        </span>
      ))}
    </span>
  );
}

export default function Board({ view, me, players = [], onMove, disabled = false }) {
  useReal();
  const lang = useLang();
  const txt = meta.text[lang] || meta.text.en;
  const sound = useGameSound();
  const fieldRef = useRef(null);
  const [box, setBox] = useState({ w: 360, h: 260 });
  const [aim, setAim] = useState({ angle: 52, power: 0.55, touched: false });
  const [drag, setDrag] = useState(null);
  const dragRef = useRef(null);
  const [now, setNow] = useState(() => Date.now());
  const [, setTick] = useState(0);
  const anims = useRef([]); // { key, shot, t0, fired: Set }
  const seen = useRef(null);
  const [pop, setPop] = useState(null);
  const [swishKey, setSwishKey] = useState(null);
  const [sparks, setSparks] = useState(null);
  const sentBall = useRef(null);

  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  const colorOf = useCallback((id) => byId[id]?.color || 'var(--info)', [byId]);
  const nameOf = (id) => (id === me ? txt.you : byId[id]?.name || '?');

  useLayoutEffect(() => {
    const el = fieldRef.current;
    if (!el) return undefined;
    const measure = () => {
      const w = el.clientWidth, h = el.clientHeight; // inside the border, where the scene is drawn
      if (w > 0 && h > 0) setBox({ w, h });
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const sc = useMemo(() => sceneOf(box.w, box.h), [box.w, box.h]);
  const left = view?.left || [];
  const racks = view?.racks || {};
  const actors = useMemo(() => {
    if (!view || view.phase !== 'shoot') return [];
    if (view.mode === 'turns') return view.shooter && racks[view.shooter] && !racks[view.shooter].done ? [view.shooter] : [];
    return view.players.filter((p) => !left.includes(p) && racks[p] && !racks[p].done);
  }, [view, racks, left]);
  const mine = racks[me];
  const myTurn = !!view && !disabled && actors.includes(me);
  // Whose shots the court shows: mine when I am shooting this rack, else the shooter.
  const focus = mine && view?.mode === 'race' ? me : view?.shooter || (mine ? me : view?.next?.shooter || view?.players?.[0]);
  const focusRack = racks[focus];
  const ballNo = focusRack ? Math.min(24, focusRack.ball) : 0;
  const spotIdx = Math.floor(ballNo / 5);
  const d = view?.spots?.[spotIdx]?.d || 5;
  const sent = sentBall.current;
  const canShoot = !!(myTurn && mine && !(sent && sent.ball === mine.ball && now - sent.at < 2500));

  // ---- shot animation: every new shot of the focused player flies along its recorded frames
  const shots = view?.shots || [];
  const newest = shots.length ? shots[shots.length - 1].n : 0;
  useEffect(() => {
    if (seen.current === null) { seen.current = newest; return undefined; }
    const fresh = shots.filter((s) => s.n > seen.current);
    if (!fresh.length) return undefined;
    seen.current = newest;
    const calm = calmMode();
    for (const s of fresh) {
      if (s.by !== focus) continue;
      sound('flip');
      if (calm || !s.frames?.length) { land(s); continue; }
      anims.current.push({ key: s.n, shot: s, t0: performance.now(), fired: new Set() });
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newest]);

  const land = useCallback((s) => {
    if (s.made) {
      sound(s.money ? 'goal' : 'match');
      setPop({ key: s.n, text: fmt(txt.made, { n: s.pts }), sub: s.swish ? txt.swish : s.bank ? txt.bank : s.money ? txt.money : '', good: true });
      if (!isLite() && !calmMode()) setSparks({ key: s.n, money: s.money });
    } else {
      setPop({ key: s.n, text: txt.miss, sub: s.auto ? txt.hurried : '', good: false });
    }
  }, [sound, txt]);

  // One rAF loop for every ball in the air.
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      const t = performance.now();
      const list = anims.current;
      if (list.length) {
        for (const a of list) {
          const fi = (t - a.t0) / a.shot.frameMs;
          for (const ev of a.shot.events || []) {
            const id = `${ev.type}:${ev.f}`;
            if (fi >= ev.f && !a.fired.has(id)) {
              a.fired.add(id);
              if (ev.type === 'rim') sound('thunk');
              else if (ev.type === 'board') sound('drop');
              else if (ev.type === 'floor') sound('place');
              else if (ev.type === 'net') { setSwishKey(`${a.key}`); land(a.shot); a.landed = true; }
            }
          }
          if (fi >= a.shot.frames.length - 1) {
            a.done = true;
            if (!a.landed && !a.shot.made) land(a.shot);
          }
        }
        anims.current = list.filter((a) => !a.done);
        setTick((n) => (n + 1) % 1e6);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [land, sound]);

  useEffect(() => {
    if (!pop) return undefined;
    const id = setTimeout(() => setPop(null), 1400);
    return () => clearTimeout(id);
  }, [pop]);
  useEffect(() => {
    if (!sparks) return undefined;
    const id = setTimeout(() => setSparks(null), 900);
    return () => clearTimeout(id);
  }, [sparks]);

  // clock
  const ticking = view && (view.phase === 'shoot' || view.phase === 'between');
  const lastSec = useRef(null);
  useEffect(() => {
    if (!ticking) return undefined;
    const id = setInterval(() => setNow(Date.now()), 250);
    setNow(Date.now());
    return () => clearInterval(id);
  }, [ticking]);
  const secsLeft = view?.phase === 'shoot' && view.roundEndAt ? Math.max(0, Math.ceil((view.roundEndAt - now) / 1000)) : null;
  useEffect(() => {
    if (secsLeft == null || !mine || mine.done) return;
    if (secsLeft !== lastSec.current && secsLeft <= 5 && secsLeft > 0 && actors.includes(me)) sound(secsLeft === 1 ? 'tickLast' : 'tick');
    lastSec.current = secsLeft;
  }, [secsLeft, mine, actors, me, sound]);

  useViewSound(view, (p, n, play) => {
    if (p.phase !== 'shoot' && n.phase === 'shoot' && (n.mode === 'race' ? n.racks?.[me] : n.shooter === me)) play('turn');
  });

  useEffect(() => { if (!myTurn) { dragRef.current = null; setDrag(null); } }, [myTurn]);

  const shoot = useCallback((a) => {
    if (!canShoot) return;
    const was = sentBall.current;
    if (was && was.ball === mine.ball && Date.now() - was.at < 2500) return;
    // one shot per ball: wait for the server (or 2.5 s, if it never answers)
    sentBall.current = { ball: mine.ball, at: Date.now() };
    onMove?.({ type: 'shoot', angle: Math.round(clamp(a.angle, ANGLE_MIN, ANGLE_MAX) * 10) / 10, power: Math.round(clamp(a.power, 0, 1) * 1000) / 1000 });
  }, [canShoot, mine, onMove]);

  // Swipe toward the hoop: the swipe's direction is the launch angle, its length the strength.
  const maxPull = clamp(Math.min(box.w, box.h * 1.4) * 0.6, 140, 380);
  const aimFromDrag = (dr, x, y) => {
    let dx = x - dr.x;
    const dy = dr.y - y;
    const len = Math.hypot(dx, dy);
    if (dx < 0) dx = -dx;
    const angle = clamp((Math.atan2(Math.max(dy, 0.0001), Math.max(dx, 0.0001)) * 180) / Math.PI, ANGLE_MIN, ANGLE_MAX);
    return { angle, power: clamp(len / maxPull, 0, 1), len, up: dy > 0 };
  };
  const local = (e) => {
    const r = fieldRef.current.getBoundingClientRect();
    const el = fieldRef.current;
    return { x: e.clientX - r.left - (el.clientLeft || 0), y: e.clientY - r.top - (el.clientTop || 0) };
  };
  const onDown = (e) => {
    if (!canShoot || e.button > 0) return;
    e.preventDefault();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
    const p = local(e);
    dragRef.current = { id: e.pointerId, x: p.x, y: p.y, cx: p.x, cy: p.y };
    setDrag(dragRef.current);
  };
  const onMoveP = (e) => {
    const dr = dragRef.current;
    if (!dr || dr.id !== e.pointerId) return;
    const p = local(e);
    dragRef.current = { ...dr, cx: p.x, cy: p.y };
    setDrag(dragRef.current);
    const a = aimFromDrag(dr, p.x, p.y);
    if (a.len > 8 && a.up) setAim({ angle: a.angle, power: a.power, touched: true });
  };
  const onUp = (e) => {
    const dr = dragRef.current;
    if (!dr || dr.id !== e.pointerId) return;
    // Shoot what the player saw (the last move), not the lift-off point: a finger leaving the
    // glass slides a few pixels, which would change a short swipe.
    const p = local(e);
    const near = Math.hypot(p.x - dr.cx, p.y - dr.cy) < 16;
    const a = aimFromDrag(dr, near ? dr.cx : p.x, near ? dr.cy : p.y);
    dragRef.current = null;
    setDrag(null);
    if (a.len > 24 && a.up) { setAim({ angle: a.angle, power: a.power, touched: true }); shoot(a); }
  };
  const onCancel = () => { dragRef.current = null; setDrag(null); };
  const onKey = (e) => {
    if (!canShoot) return;
    const step = e.shiftKey ? 2 : 0.5;
    let { angle, power } = aim;
    if (e.key === 'ArrowUp') angle += step;
    else if (e.key === 'ArrowDown') angle -= step;
    else if (e.key === 'ArrowRight') power += step / 50;
    else if (e.key === 'ArrowLeft') power -= step / 50;
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); shoot(aim); return; }
    else return;
    e.preventDefault();
    setAim({ angle: clamp(angle, ANGLE_MIN, ANGLE_MAX), power: clamp(power, 0, 1), touched: true });
  };

  // Aim guide: the first part of the calm-hand arc, so judging the rest stays the skill.
  const guide = useMemo(() => {
    if (!canShoot || !aim.touched) return null;
    const sim = simulate(d, aim.angle, aim.power, { frames: true });
    const pts = sim.frames.slice(1, Math.max(3, Math.ceil(sim.frames.length * 0.3)));
    return pts.filter((_, i) => i % 2 === 0).map(([x, y]) => [sc.X(x - d), sc.Y(y)]);
  }, [canShoot, aim, d, sc]);

  // Floor planks and arena seats: drawn once per size.
  const planks = useMemo(() => {
    let p = '';
    const depth = box.h - sc.floorY;
    for (let k = 1; k < 6; k++) {
      const y = sc.floorY + depth * (k * k) / 36;
      p += `M0 ${y.toFixed(1)}H${box.w}`;
    }
    let seed = 11;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let k = 0; k < 6; k++) {
      const y0 = sc.floorY + depth * (k * k) / 36, y1 = sc.floorY + depth * ((k + 1) * (k + 1)) / 36;
      for (let x = rnd() * 80; x < box.w; x += 60 + rnd() * 90) p += `M${x.toFixed(1)} ${y0.toFixed(1)}V${y1.toFixed(1)}`;
    }
    return p;
  }, [box.w, box.h, sc.floorY]);
  const seats = useMemo(() => {
    let p = '';
    const top = Math.max(8, sc.Y(Y_TOP) - 10);
    const bottom = sc.Y(1.1);
    for (let y = top + 10; y < bottom; y += Math.max(9, sc.s * 0.32)) p += `M0 ${y.toFixed(1)}H${box.w}`;
    return p;
  }, [box.w, sc]);

  if (!view) return null;

  // balls in the air
  const tNow = performance.now();
  const flying = anims.current.map((a) => {
    const fr = a.shot.frames;
    const f = clamp((tNow - a.t0) / a.shot.frameMs, 0, fr.length - 1);
    const i = Math.min(fr.length - 2, Math.floor(f));
    const u = f - i;
    const p0 = fr[Math.max(0, i)], p1 = fr[Math.min(fr.length - 1, i + 1)];
    const x = p0[0] + (p1[0] - p0[0]) * u, y = p0[1] + (p1[1] - p0[1]) * u;
    return { key: a.key, x: x - a.shot.d, y, spin: -f * 24, money: a.shot.money, inNet: a.shot.made && y < RIM_Y && y > RIM_Y - 0.6 && Math.abs(x - a.shot.d) < RIM_R };
  });
  const lastMine = [...shots].reverse().find((s) => s.by === focus);
  const ballR = BALL_R * sc.s;
  const holding = focusRack && !focusRack.done && view.phase === 'shoot' && (!flying.length || canShoot);
  const left5 = focusRack ? (focusRack.done ? 0 : 5 - (focusRack.ball % 5)) : 5;
  const moneyNow = focusRack && focusRack.ball % 5 === 4;
  const shownAngle = canShoot && aim.touched ? aim.angle : 52;

  // status line
  let status;
  if (view.phase === 'over') status = txt.over;
  else if (view.phase === 'between') status = view.next ? (view.mode === 'race' ? (view.round === 0 && !shots.length ? txt.getReady : txt.raceNext) : fmt(txt.next, { name: nameOf(view.next.shooter) })) : txt.over;
  else if (myTurn) status = view.mode === 'race' ? txt.raceGo : txt.yourRack;
  else if (mine && mine.done && view.mode === 'race') status = txt.rackDone;
  else status = fmt(txt.shooting, { name: nameOf(view.shooter || actors[0]) });

  const timeFrac = secsLeft != null && view.roundMs ? clamp((view.roundEndAt - now) / view.roundMs, 0, 1) : view.phase === 'between' ? 1 : 0;
  const hoopX = sc.X(0), rimY = sc.Y(RIM_Y);

  return (
    <div className={`bb${myTurn ? ' bb-myturn' : ''}`}>
      <div
        ref={fieldRef}
        className={`bb-field${drag ? ' bb-dragging' : ''}`}
        tabIndex={myTurn ? 0 : -1}
        aria-label={txt.fieldLabel}
        onPointerDown={onDown}
        onPointerMove={onMoveP}
        onPointerUp={onUp}
        onPointerCancel={onCancel}
        onLostPointerCapture={onCancel}
        onKeyDown={onKey}
      >
        <svg className="bb-scene" width={box.w} height={box.h} viewBox={`0 0 ${box.w} ${box.h}`} aria-hidden="true">
          <defs>
            <radialGradient id="bb-light" cx="0.5" cy="0" r="1">
              <stop offset="0" stopColor="#fff" stopOpacity="0.22" /><stop offset="0.55" stopColor="#fff" stopOpacity="0.05" /><stop offset="1" stopColor="#fff" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="bb-floor-fade" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#000" stopOpacity="0.3" /><stop offset="0.35" stopColor="#000" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity="0.25" />
            </linearGradient>
            <linearGradient id="bb-gloss" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset="0.5" stopColor="#fff" stopOpacity="0.16" /><stop offset="1" stopColor="#fff" stopOpacity="0" />
            </linearGradient>
          </defs>
          {/* arena: stands in the dark, lights above */}
          <rect className="bb-arena" x="0" y="0" width={box.w} height={sc.floorY} />
          <path className="bb-seats" d={seats} />
          <rect className="bb-wall" x="0" y={sc.Y(1.1)} width={box.w} height={sc.floorY - sc.Y(1.1)} />
          <line className="bb-wall-trim" x1="0" y1={sc.Y(1.1)} x2={box.w} y2={sc.Y(1.1)} />
          {[0.18, 0.5, 0.82].map((f) => (
            <g key={f}>
              <path d={`M${box.w * f - 8},0 L${box.w * f - box.w * 0.16},${sc.floorY} L${box.w * f + box.w * 0.16},${sc.floorY} L${box.w * f + 8},0 Z`} fill="url(#bb-light)" className="bb-beam" />
              <rect className="bb-lamp" x={box.w * f - 9} y="2" width="18" height="4" rx="2" />
            </g>
          ))}
          {/* court: maple planks with a varnish sheen, painted key and spot marks */}
          <rect className="bb-floor" x="0" y={sc.floorY} width={box.w} height={box.h - sc.floorY} />
          <rect x="0" y={sc.floorY} width={box.w} height={box.h - sc.floorY} fill="url(#rl-pat-grain)" opacity="0.55" />
          <path className="bb-planks" d={planks} />
          <rect className="bb-key" x={sc.X(-4.6)} y={sc.floorY} width={sc.X(BOARD_X) - sc.X(-4.6)} height={Math.max(4, (box.h - sc.floorY) * 0.55)} />
          <line className="bb-line" x1={sc.X(-4.6)} y1={sc.floorY} x2={sc.X(-4.6)} y2={sc.floorY + Math.max(4, (box.h - sc.floorY) * 0.55)} />
          <line className="bb-line" x1="0" y1={sc.floorY + 1} x2={box.w} y2={sc.floorY + 1} />
          {view.spots.map((sp, i) => (
            <ellipse key={i} className={`bb-spot${i === spotIdx ? ' bb-spot-now' : ''}`} cx={sc.X(-sp.d)} cy={sc.floorY + Math.max(3, (box.h - sc.floorY) * 0.35)} rx={Math.max(4, 0.16 * sc.s)} ry={Math.max(2, 0.05 * sc.s)} />
          ))}
          <rect x="0" y={sc.floorY} width={box.w} height={box.h - sc.floorY} fill="url(#bb-floor-fade)" />
          <rect x="0" y={sc.floorY} width={box.w} height={Math.max(3, (box.h - sc.floorY) * 0.3)} fill="url(#bb-gloss)" className="bb-sheen" />

          <Hoop sc={sc} back />

          {/* rack beside the shooter: balls still to shoot from this spot, money ball last */}
          {Array.from({ length: left5 }, (_, k) => {
            const idx = 5 - left5 + k;
            return (
              <g key={`r${idx}`}>
                <ellipse className="bb-shadow" cx={sc.X(-d + 0.5 + k * 0.27)} cy={sc.floorY + 1} rx={ballR * 0.9} ry={Math.max(1.5, ballR * 0.25)} />
                <Ball x={sc.X(-d + 0.5 + k * 0.27)} y={sc.floorY - ballR - 0.04 * sc.s} r={ballR} money={idx === 4} />
              </g>
            );
          })}
          <rect className="bb-rack" x={sc.X(-d + 0.3)} y={sc.floorY - 0.04 * sc.s} width={1.35 * sc.s} height={Math.max(2, 0.04 * sc.s)} rx="1" />

          <Shooter sc={sc} d={d} color={colorOf(focus)} jumpKey={lastMine && flying.some((f) => f.key === lastMine.n) ? lastMine.n : null} aimAngle={shownAngle} />

          {holding && <Ball x={sc.X(-d)} y={sc.Y(RELEASE_Y)} r={ballR} money={moneyNow} />}

          {/* ball shadows on the floor, then the balls */}
          {flying.map((b) => (
            <ellipse key={`s${b.key}`} className="bb-shadow" cx={sc.X(b.x) + 0.1 * sc.s} cy={sc.floorY + 1} rx={ballR * clamp(1.1 - b.y * 0.12, 0.35, 1.1)} ry={Math.max(1.5, ballR * 0.25)} opacity={clamp(1 - b.y * 0.15, 0.2, 0.9)} />
          ))}
          {flying.map((b) => <Ball key={b.key} x={sc.X(b.x)} y={sc.Y(b.y)} r={ballR} spin={b.spin} money={b.money} />)}
          <Hoop sc={sc} swishKey={swishKey} />

          {sparks && (
            <g className="bb-sparks" key={sparks.key} transform={`translate(${hoopX.toFixed(1)} ${(rimY + 0.2 * sc.s).toFixed(1)})`}>
              {[[-22, -18], [-14, -30], [0, -34], [14, -30], [22, -18], [-28, -4], [28, -4], [0, -22]].map(([dx, dy], i) => (
                <circle key={i} r={sparks.money ? 2.6 : 2} className={sparks.money ? 'bb-spark bb-spark-money' : 'bb-spark'} style={{ '--dx': `${dx}px`, '--dy': `${dy}px`, animationDelay: `${i * 18}ms` }} />
              ))}
            </g>
          )}
          {guide && guide.map(([x, y], i) => <circle key={i} className="bb-guide" cx={x} cy={y} r={Math.max(1.6, 2.6 - i * 0.12)} />)}
          {drag && <line className="bb-pull" x1={drag.x} y1={drag.y} x2={drag.cx} y2={drag.cy} />}
          {drag && <circle className="bb-pull-dot" cx={drag.x} cy={drag.y} r="5" />}
        </svg>

        {pop && (
          <div key={pop.key} className={`bb-pop${pop.good ? ' bb-pop-good' : ''}`} style={{ left: `${clamp(hoopX, 60, box.w - 60)}px`, top: `${clamp(rimY - 0.9 * sc.s, 54, box.h - 40)}px` }}>
            <b>{pop.text}</b>{pop.sub && <span>{pop.sub}</span>}
          </div>
        )}

        <div className="bb-hud">
          <div className="bb-chip bb-spotchip">
            <span>{fmt(txt.spot, { n: spotIdx + 1 })}</span>
            <b>{txt.spots[spotIdx]}</b>
          </div>
          <div className={`bb-chip bb-ballchip${moneyNow ? ' bb-chip-money' : ''}`}>
            <span>{view.rounds > 1 ? fmt(txt.rack, { n: view.round + 1, m: view.rounds }) : txt.thisSpot}</span>
            <b>{moneyNow ? txt.money : fmt(txt.ball, { n: (ballNo % 5) + 1 })}</b>
          </div>
          {secsLeft != null && (
            <div className={`bb-chip bb-clock${secsLeft <= 10 ? ' bb-clock-low' : ''}`} role="timer" aria-label={fmt(txt.seconds, { s: secsLeft })}>
              <b>{fmt(txt.seconds, { s: secsLeft })}</b>
              <span className="bb-clockbar" aria-hidden="true"><i style={{ transform: `scaleX(${timeFrac})` }} /></span>
            </div>
          )}
        </div>
        {canShoot && aim.touched && (
          <div className="bb-readout" aria-live="off">
            <span>{txt.arc} <b>{aim.angle.toFixed(1)}°</b></span>
            <span className="bb-powerbar" aria-hidden="true"><i style={{ transform: `scaleX(${aim.power})` }} /></span>
            <span>{txt.power} <b>{Math.round(aim.power * 100)}%</b></span>
          </div>
        )}
      </div>

      <div className="bb-panel">
        <p className="bb-status" aria-live="polite">{status}</p>
        <div className="bb-scores" role="table" aria-label={txt.scoreTable}>
          {view.players.map((id) => {
            const out = left.includes(id);
            const now2 = actors.includes(id);
            const row = view.sheet?.[id]?.[view.round];
            return (
              <div role="row" key={id} className={`bb-row${now2 ? ' bb-row-now' : ''}${out ? ' bb-row-out' : ''}${id === me ? ' bb-row-me' : ''}`}>
                <span role="cell" className="bb-who">
                  <i className="bb-dot" style={{ background: colorOf(id) }} />
                  <span className="bb-name">{nameOf(id)}</span>
                </span>
                <span role="cell" className="bb-sheet-cell">
                  {out ? <em>{txt.left}</em> : <Sheet row={row} label={fmt(txt.sheetLabel, { name: nameOf(id), pts: view.totals?.[id] ?? 0 })} />}
                </span>
                <span role="cell" className="bb-total"><b>{view.totals?.[id] ?? 0}</b></span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
