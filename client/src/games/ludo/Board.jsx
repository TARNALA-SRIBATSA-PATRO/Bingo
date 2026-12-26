// Ludo board. Draws a 15 x 15 cross-shaped board in inline SVG: four corner bases, the 52-cell
// track with star safe cells, coloured home columns, the centre home, pin tokens and a 3D-looking
// die. Rules live in games/ludo; this only renders the view and sends { type: 'roll' } or
// { type: 'move', token }.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n';
import meta from './meta.js';
import { useGameSound } from '../../play/feel/sound';
import { haptic } from '../../utils/haptics';
import { useReal, Dice3D, Pawn, Pit, TexturePattern, Sheen, hopAlong, liftAndPlace, knock, calm } from '../../play/real';
import './Board.css';
import useViewQueue from '../../play/useViewQueue';

const U = 10; // one cell in board units; the board is 150 x 150
const BASE = -1;
const HOME = 56;
const HOP_MS = 130;
const FALLBACK = ['var(--bad)', 'var(--info)', 'var(--ok)', 'var(--brass)'];

// Rotate a continuous board point a quarter turn clockwise about the centre, k times.
function rot([x, y], k) {
  let p = [x, y];
  for (let i = 0; i < k; i++) p = [15 - p[1], p[0]];
  return p;
}
// Seat 0 (top-left) segment of the track, as cell centres; the other seats are rotations.
const SEG0 = [[1, 6], [2, 6], [3, 6], [4, 6], [5, 6], [6, 5], [6, 4], [6, 3], [6, 2], [6, 1], [6, 0], [7, 0], [8, 0]]
  .map(([c, r]) => [c + 0.5, r + 0.5]);
const TRACK = [0, 1, 2, 3].flatMap((k) => SEG0.map((p) => rot(p, k)));
const HOMECOL = [0, 1, 2, 3].map((k) => [1, 2, 3, 4, 5].map((c) => rot([c + 0.5, 7.5], k)));
const STARTS = [0, 13, 26, 39];
const STARS = [8, 21, 34, 47];
const BASE_ORIGIN = [[0, 0], [9, 0], [9, 9], [0, 9]];
const SLOTS = [[2, 2.05], [4, 2.05], [2, 3.85], [4, 3.85]];
const HOME_SPOTS = [[6.45, 6.95], [6.45, 8.05], [6.95, 7.5], [6.3, 7.5]];

const f2 = (n) => Math.round(n * 100) / 100;
const fill = (s, vars) => String(s).replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
const reducedMotion = () => {
  if (typeof window === 'undefined') return true;
  if (document.documentElement.classList.contains('lite')) return true;
  return !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
};
const colorOf = (p, seat) => (typeof p?.color === 'string' ? p.color : p?.color?.solid) || FALLBACK[seat];

// Centre of a token in board units (before stacking offsets).
function spot(seat, pos, idx) {
  if (pos === BASE || pos === null || pos === undefined) {
    const [ox, oy] = BASE_ORIGIN[seat];
    return [(ox + SLOTS[idx][0]) * U, (oy + SLOTS[idx][1]) * U];
  }
  if (pos >= HOME) { const [x, y] = rot(HOME_SPOTS[idx], seat); return [x * U, y * U]; }
  if (pos > 50) { const [x, y] = HOMECOL[seat][pos - 51]; return [x * U, y * U]; }
  const [x, y] = TRACK[(seat * 13 + pos) % 52];
  return [x * U, y * U];
}

function starPath(cx, cy, r) {
  let d = '';
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    d += `${i ? 'L' : 'M'}${f2(cx + rr * Math.cos(a))},${f2(cy + rr * Math.sin(a))}`;
  }
  return d + 'Z';
}

// Static board art: drawn once per colour set.
function BoardArt({ seatColors, activeSeats }) {
  const cells = [];
  TRACK.forEach(([x, y], i) => {
    const startSeat = STARTS.indexOf(i);
    const col = startSeat >= 0 && activeSeats[startSeat] ? seatColors[startSeat] : null;
    cells.push(
      <rect key={`t${i}`} className="ludo-cell" x={(x - 0.5) * U} y={(y - 0.5) * U} width={U} height={U}
        style={col ? { fill: col } : undefined} />,
    );
    if (STARS.includes(i)) cells.push(<path key={`s${i}`} className="ludo-star" d={starPath(x * U, y * U, 3.6)} />);
    if (startSeat >= 0 && col) cells.push(<path key={`ss${i}`} className="ludo-star ludo-star-start" d={starPath(x * U, y * U, 3.1)} />);
    if (startSeat >= 0 && !col) {
      const [nx, ny] = TRACK[i + 1];
      const ang = (Math.atan2(ny - y, nx - x) * 180) / Math.PI;
      cells.push(
        <path key={`a${i}`} className="ludo-start-arrow" transform={`translate(${x * U} ${y * U}) rotate(${f2(ang)})`}
          d="M-2.2,-2.6 L1.8,0 L-2.2,2.6" />,
      );
    }
  });
  HOMECOL.forEach((col, seat) => col.forEach(([x, y], j) => {
    cells.push(
      <rect key={`h${seat}-${j}`} className="ludo-cell ludo-homecell" x={(x - 0.5) * U} y={(y - 0.5) * U} width={U} height={U}
        style={{ fill: activeSeats[seat] ? seatColors[seat] : undefined }} />,
    );
  }));
  const tri = [0, 1, 2, 3].map((seat) => {
    const pts = [[6, 6], [6, 9], [7.5, 7.5]].map((p) => rot(p, seat)).map(([x, y]) => `${x * U},${y * U}`).join(' ');
    return <polygon key={`c${seat}`} className="ludo-tri" points={pts} style={activeSeats[seat] ? { fill: `url(#ludo-c${seat})` } : undefined} />;
  });
  return (
    <g>
      <rect className="ludo-frame" x="0" y="0" width="150" height="150" rx="6" fill="url(#ludo-wood)" />
      <Sheen x={0} y={0} width={150} height={150} rx={6} />
      <rect x="0.6" y="0.6" width="148.8" height="148.8" rx="5.5" fill="none" stroke="url(#rl-rim)" strokeWidth="1.2" />
      {cells}
      {tri}
      <Sheen x={60} y={60} width={30} height={30} />
      <ellipse cx="76.3" cy="77.4" rx="5.6" ry="4.2" fill="url(#rl-contact)" />
      <rect x="72" y="72" width="6" height="6" rx="1" fill="url(#ludo-wood)" />
      <rect x="72" y="72" width="6" height="6" rx="1" fill="url(#rl-sheen)" />
      <rect x="72.15" y="72.15" width="5.7" height="5.7" rx="0.9" fill="none" stroke="url(#rl-rim)" strokeWidth="0.5" />
      <circle cx="75" cy="75" r="1.2" fill="url(#rl-dome)" />
      <rect className="ludo-center-edge" x="60" y="60" width="30" height="30" />
    </g>
  );
}

function Base({ seat, color, active, on, label, sub }) {
  const [ox, oy] = BASE_ORIGIN[seat];
  const x = ox * U, y = oy * U;
  return (
    <g className={`ludo-base${on ? ' on' : ''}${active ? '' : ' idle'}`}>
      <rect className="ludo-base-bg" x={x + 1} y={y + 1} width={58} height={58} rx={7} style={active ? { fill: `url(#ludo-b${seat})` } : undefined} />
      <rect className="ludo-base-pad" x={x + 6} y={y + 6} width={48} height={48} rx={5} />
      {SLOTS.map(([sx, sy], i) => (
        <g key={i}>
          <circle className="ludo-slot" cx={x + sx * U} cy={y + sy * U} r={6.2} style={{ stroke: active ? color : undefined }} />
          <Pit cx={x + sx * U} cy={y + sy * U} r={5.4} fill="color-mix(in srgb, var(--edge) 60%, #000)" />
        </g>
      ))}
      {label ? <text className="ludo-base-name" x={x + 30} y={y + 50.2} textAnchor="middle">{label}</text> : null}
      {sub ? <text className="ludo-base-sub" x={x + 30} y={y + 13.6} textAnchor="middle">{sub}</text> : null}
    </g>
  );
}

function Pin({ color, legal }) {
  return (
    <g className="ludo-pin">
      {legal ? <circle className="ludo-ring" cx="0" cy="-1.2" r="5.2" /> : null}
      <g className="ludo-pin-body">
        <Pawn x={0} y={3.4} size={9.6} color={color} />
      </g>
    </g>
  );
}

export default function Board({ view: liveView, me, players = [], onMove, disabled: disabledProp = false }) {
  // Views are shown one after another: a quick bot reply waits until the last move has finished moving.
  const rootRef = useRef(null);
  const [view, lagging] = useViewQueue(liveView, rootRef);
  const disabled = disabledProp || lagging;
  useReal();
  const lang = useLang() === 'hi' ? 'hi' : 'en';
  const T = useCallback((k, vars = {}) => fill(meta.text[k]?.[lang] ?? meta.text[k]?.en ?? k, vars), [lang]);

  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  const seats = view?.seats || {};
  const seatColors = useMemo(() => {
    const out = FALLBACK.slice();
    for (const [pid, seat] of Object.entries(seats)) out[seat] = colorOf(byId[pid], seat);
    return out;
  }, [seats, byId]);
  const activeSeats = useMemo(() => {
    const a = [false, false, false, false];
    for (const seat of Object.values(seats)) a[seat] = true;
    return a;
  }, [seats]);
  const seatPlayer = useMemo(() => {
    const a = [null, null, null, null];
    for (const [pid, seat] of Object.entries(seats)) a[seat] = pid;
    return a;
  }, [seats]);
  const nameOf = useCallback((pid) => (pid === me ? T('you') : byId[pid]?.name || '?'), [me, byId, T]);

  // Board size in pixels, for hit areas of at least 44 px.
  const stageRef = useRef(null);
  const [px, setPx] = useState(320);
  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => { const r = el.getBoundingClientRect(); if (r.width) setPx(r.width); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const hitR = Math.max(7, (24 * 150) / px);

  // Last move: tokens are drawn at their final squares, then the mover hops back along its path (FLIP) with a
  // tick per square; a captured token stays on its old square until the hop passes, is knocked, then is carried
  // back to its yard (liftAndPlace).
  const [busy, setBusy] = useState(false);
  const [burst, setBurst] = useState(null);
  const [homeBurst, setHomeBurst] = useState(null);
  const meRef = useRef(me);
  meRef.current = me;
  const seenMove = useRef(view?.lastMove?.seq ?? 0);
  const hopRefs = useRef({});   // 'pid-i' -> { hop, bump } elements
  const placed = useRef({});    // 'pid-i' -> { x, y, scale } as drawn
  const lmSeq = view?.lastMove?.seq ?? 0;
  const soundRef = useRef(null);
  useLayoutEffect(() => {
    const lm = view?.lastMove;
    if (!lm || lm.seq === seenMove.current) return undefined;
    seenMove.current = lm.seq;
    if (!lm.path?.length) return undefined;
    if (calm()) {
      // lite / reduced motion: a captured token fades out on its square and fades in at home
      (lm.captured || []).forEach((c) => {
        const cel = hopRefs.current[`${c.player}-${c.token}`]?.hop;
        const cf = placed.current[`${c.player}-${c.token}`];
        if (!cel || !cf) return;
        const [ox, oy] = spot(seats[c.player] ?? 0, c.from, c.token);
        const [hx, hy] = spot(seats[c.player] ?? 0, BASE, c.token);
        const at = `translate(${(ox - hx) / (cf.scale || 1)}px, ${(oy - hy) / (cf.scale || 1)}px)`;
        cel.animate([
          { transform: at, opacity: 1 }, { transform: at, opacity: 0, offset: 0.5 },
          { transform: 'none', opacity: 0, offset: 0.501 }, { transform: 'none', opacity: 1 },
        ], { duration: 600 });
      });
      return undefined;
    }
    const seat = seats[lm.by] ?? 0;
    const key = `${lm.by}-${lm.token}`;
    const el = hopRefs.current[key]?.hop;
    const fin = placed.current[key];
    if (!el || !fin) return undefined;
    const sc = fin.scale || 1;
    const rel = (st, tseat, tok, f) => { const [x, y] = spot(tseat, st, tok); return { x: (x - f.rx) / sc, y: (y - f.ry) / sc }; };
    const [frx, fry] = spot(seat, lm.path[lm.path.length - 1], lm.token);
    const f = { rx: frx, ry: fry };
    let alive = true;
    const timers = [];
    let hopMs = 0;
    let run;
    if (lm.from === BASE || lm.from == null) {
      const [sx, sy] = spot(seat, BASE, lm.token);
      hopMs = 420;
      run = liftAndPlace(el, { dx: (sx - frx) / sc, dy: (sy - fry) / sc, lift: 16, duration: hopMs });
      timers.push(setTimeout(() => alive && soundRef.current?.('tick'), hopMs * 0.8));
    } else {
      const stops = [lm.from, ...lm.path.slice(0, -1)].map((st) => rel(st, seat, lm.token, f));
      const stepMs = HOP_MS + 20;
      hopMs = stepMs * (stops.length);
      run = hopAlong(el, stops, { hop: 6, stepMs });
      for (let i = 1; i <= stops.length; i++) timers.push(setTimeout(() => alive && soundRef.current?.('tick'), stepMs * i - 40));
    }
    setBusy(true);
    // A captured token waits on its square until the hop lands, takes the knock, then travels backwards along
    // the track, square by square, to its start square and drops into its yard. It is one animation, so a
    // following move does not cut it short.
    const KNOCK = 240;
    const hits = [];
    let total = hopMs;
    (lm.captured || []).forEach((c) => {
      const ck = `${c.player}-${c.token}`;
      const cel = hopRefs.current[ck];
      const cf = placed.current[ck];
      if (!cel || !cf) return;
      const vseat = seats[c.player] ?? 0;
      const cs = cf.scale || 1;
      const [hx, hy] = spot(vseat, BASE, c.token);
      const squares = Array.from({ length: c.from + 1 }, (_, i) => c.from - i); // c.from ... 0
      const at = squares.map((pos) => { const [x, y] = spot(vseat, pos, c.token); return { x: (x - hx) / cs, y: (y - hy) / cs }; });
      const travel = Math.min(1400, Math.max(200, c.from * 40)); // about 40 ms a square, capped
      const drop = 240;
      const wait = hopMs + KNOCK;
      const all = wait + travel + drop;
      const tf = (p, lift = 0, extra = '') => `translate(${f2(p.x)}px, ${f2(p.y - lift)}px)${extra}`;
      const frames = [{ offset: 0, transform: tf(at[0]) }, { offset: wait / all, transform: tf(at[0]), easing: 'linear' }];
      // ease out along the track: fast away from the hit, slowing as it nears the start square
      const n = at.length - 1;
      for (let i = 1; i <= n; i++) {
        const timeAt = (frac) => 1 - Math.sqrt(1 - frac * 0.9);
        const norm = timeAt(1);
        const half = (i - 0.5) / n, end = i / n;
        const mid = { x: (at[i - 1].x + at[i].x) / 2, y: (at[i - 1].y + at[i].y) / 2 };
        frames.push({ offset: (wait + travel * (timeAt(half) / norm)) / all, transform: tf(mid, 2.2) });
        frames.push({ offset: (wait + travel * (timeAt(end) / norm)) / all, transform: tf(at[i]) });
      }
      const home = { x: 0, y: 0 };
      frames.push({ offset: (wait + travel + drop * 0.5) / all, transform: tf({ x: at[n].x / 2, y: at[n].y / 2 }, 9) });
      frames.push({ offset: (wait + travel + drop * 0.85) / all, transform: tf(home, 0, ' scale(1.1, 0.88)') });
      frames.push({ offset: 1, transform: 'none' });
      cel.hop.animate(frames, { duration: all });
      hits.push({ cel, x: at[0].x * cs + hx, y: at[0].y * cs + hy });
      total = Math.max(total, all);
    });
    if (hits.length) {
      timers.push(setTimeout(() => {
        soundRef.current?.('capture');
        if (lm.by === meRef.current || lm.captured.some((c) => c.player === meRef.current)) haptic('line');
        knock(stageRef.current, { dx: 0, dy: 2.5, duration: 220 });
        setBurst(hits.map((h) => ({ x: h.x, y: h.y })));
        const dirx = Math.sign(frx - hits[0].x) || 1;
        hits.forEach((h) => knock(h.cel.bump, { dx: dirx * 2.2, dy: 1.2, duration: KNOCK }));
      }, hopMs));
      timers.push(setTimeout(() => setBurst(null), hopMs + 420));
    }
    if (lm.to === HOME) {
      timers.push(setTimeout(() => {
        if (!alive) return;
        setHomeBurst(lm.seq);
        if (lm.by === meRef.current) haptic('line');
      }, hopMs));
      timers.push(setTimeout(() => alive && setHomeBurst(null), hopMs + 900));
    }
    run.then(() => { if (alive && !hits.length) setBusy(false); });
    if (hits.length) timers.push(setTimeout(() => setBusy(false), total));
    return () => { alive = false; timers.forEach(clearTimeout); setBusy(false); setBurst(null); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lmSeq]);

  // Die roll: tumble and flick faces when a new roll arrives (or while ours is on its way).
  const [rolling, setRolling] = useState(false);
  const [face, setFace] = useState(view?.die || 6);
  const [pending, setPending] = useState(false);
  const seenRoll = useRef(view?.rollSeq ?? 0);
  useEffect(() => {
    const seq = view?.rollSeq ?? 0;
    if (seq === seenRoll.current) return undefined;
    seenRoll.current = seq;
    setPending(false);
    if (reducedMotion()) { setFace(view.die); setRolling(false); return undefined; }
    setRolling(true);
    // The 3D die does the tumbling itself; keep its face fixed to the rolled value so it never
    // snaps between random faces (that read as flicker, not a roll).
    if (view.die) setFace(view.die);
    const to = setTimeout(() => { setRolling(false); }, 1000);
    return () => { clearTimeout(to); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view?.rollSeq]);
  useEffect(() => {
    if (!pending) return undefined;
    const to = setTimeout(() => setPending(false), 2500);
    return () => clearTimeout(to);
  }, [pending]);

  // Countdown for the current turn.
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    if (!view?.deadline || view.phase === 'over') return undefined;
    const iv = setInterval(() => setNowMs(Date.now()), 500);
    return () => clearInterval(iv);
  }, [view?.deadline, view?.phase]);

  // Latest event line, built from roll and move changes.
  const [event, setEvent] = useState('');
  const [sixKey, setSixKey] = useState(null);
  useEffect(() => {
    if (sixKey == null) return undefined;
    const t = setTimeout(() => setSixKey(null), 1700);
    return () => clearTimeout(t);
  }, [sixKey]);
  const sound = useGameSound();
  soundRef.current = sound;
  const evRoll = useRef(view?.rollSeq ?? 0);
  const evMove = useRef(view?.lastMove?.seq ?? 0);
  useEffect(() => {
    if (!view) return;
    let msg = null;
    const lr = view.lastRoll;
    if (lr && lr.seq !== evRoll.current) {
      evRoll.current = lr.seq;
      if (lr.forfeit) msg = T('forfeit');
      else if (lr.pass) msg = T('passed', { n: lr.value });
      else msg = T('rolled', { name: nameOf(lr.by), n: lr.value });
      if (!lr.forfeit) sound('dice');
      if (lr.value === 6 && !lr.forfeit) {
        setSixKey(lr.seq);
        setTimeout(() => soundRef.current?.('match'), reducedMotion() ? 0 : 650);
        if (lr.by === me) haptic('mark');
      }
      if (lr.forfeit && lr.by === me) haptic('line');
    }
    const mv = view.lastMove;
    if (mv && mv.seq !== evMove.current) {
      evMove.current = mv.seq;
      if (mv.captured?.length) msg = T('captured', { name: nameOf(mv.by) });
      else if (mv.to === HOME) msg = T('reachedHome', { name: nameOf(mv.by) });
      sound(mv.captured?.length ? 'capture' : mv.to === HOME ? 'goal' : 'place');
    }
    if (msg) setEvent(msg);
  }, [view, T, nameOf, sound, me]);

  // One die only, big enough to read at a glance (larger on a desktop screen).
  const dieSize = typeof window !== 'undefined' && window.innerWidth >= 1000 && window.innerHeight >= 640 ? 60 : 46;
  if (!view) return null;
  const over = view.phase === 'over';
  const myTurn = !over && view.turn === me && !disabled;
  const canRoll = myTurn && view.phase === 'roll' && !pending && !rolling && !busy;
  const canMove = myTurn && view.phase === 'move' && !busy;
  const legal = new Set(canMove ? view.legal : []);
  const turnSeat = view.turn != null ? seats[view.turn] : null;
  const dieColor = turnSeat != null ? seatColors[turnSeat] : 'var(--line-strong)';
  const secs = view.deadline && !over ? Math.max(0, Math.min(view.turnTime || 99, Math.ceil((view.deadline - nowMs) / 1000))) : null;

  const roll = () => { if (canRoll) { setPending(true); onMove?.({ type: 'roll' }); } };
  const move = (i) => { if (legal.has(i)) onMove?.({ type: 'move', token: i }); };

  // Displayed positions (animated token and captured tokens held back until the hop ends).
  const items = [];
  for (const pid of view.players) {
    const toks = view.tokens[pid];
    if (!toks) continue;
    const seat = seats[pid];
    toks.forEach((pos, i) => {
      items.push({ pid, seat, i, pos, legal: pid === me && legal.has(i) });
    });
  }
  // Stack tokens that share a spot (base slots and home spots are already distinct).
  const groups = new Map();
  for (const it of items) {
    const [x, y] = spot(it.seat, it.pos, it.i);
    it.x = x; it.y = y;
    const onTrack = it.pos !== BASE && it.pos < HOME;
    if (!onTrack) continue;
    const key = `${f2(x)},${f2(y)}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(it);
  }
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    const offs = g.length === 2 ? [[-1.9, 0], [1.9, 0]] : g.length === 3 ? [[-1.9, -1.4], [1.9, -1.4], [0, 1.6]] : [[-1.9, -1.6], [1.9, -1.6], [-1.9, 1.6], [1.9, 1.6]];
    g.forEach((it, k) => { const o = offs[k % offs.length]; it.x += o[0]; it.y += o[1]; it.scale = 0.72; });
  }
  for (const it of items) if (it.pos >= HOME) it.scale = 0.62;
  // Keep every pin (with its bob) inside the board edge, including stacked ones on the outer track rows.
  for (const it of items) {
    const sc = it.scale || 1;
    it.y = Math.min(150 - 5.6 * sc, Math.max(4.8 * sc + 1.8, it.y));
    it.x = Math.min(150 - 4 * sc, Math.max(4 * sc, it.x));
  }
  // Draw order: lower rows first, legal and moving tokens on top.
  const mv = view.lastMove;
  for (const it of items) it.moving = busy && !!mv && ((it.pid === mv.by && it.i === mv.token) || !!mv.captured?.some((c) => c.player === it.pid && c.token === it.i));
  items.sort((a, b) => (a.legal - b.legal) || (!!a.moving - !!b.moving) || (a.y - b.y));
  placed.current = {};
  for (const it of items) placed.current[`${it.pid}-${it.i}`] = { x: it.x, y: it.y, scale: it.scale || 1 };

  // Where each legal token would land: a ring on that square, also a tap target.
  const dests = [];
  if (canMove && view.die && seats[me] != null) {
    const seen = new Set();
    for (const i of view.legal) {
      const from = view.tokens[me][i];
      const to = from === BASE ? 0 : Math.min(HOME, from + view.die);
      if (seen.has(to)) continue;
      seen.add(to);
      const [x, y] = spot(seats[me], to, i);
      dests.push({ i, x, y, home: to >= HOME });
    }
  }

  const rankOf = (pid) => view.ranks.indexOf(pid);
  const statusMain = over
    ? (view.winner === me ? T('youWin') : T('theyWin', { name: nameOf(view.winner) }))
    : myTurn
      ? (view.phase === 'roll' ? (view.lastRoll?.by === me && view.lastRoll.value === 6 && !view.lastRoll.forfeit && !view.lastRoll.pass ? T('again') : T('yourRoll')) : T('yourMove', { n: view.die }))
      : (view.phase === 'roll' ? T('theirRoll', { name: nameOf(view.turn) }) : T('theirMove', { name: nameOf(view.turn) }));

  return (
    <div className="ludo" ref={rootRef}>
      <div className="ludo-stage">
        <svg ref={stageRef} className="ludo-board" viewBox="0 0 150 150" role="group" aria-label={T('boardLabel')}>
          <defs>
            {seatColors.map((c, s) => (
              <g key={s}>
                <radialGradient id={`ludo-g${s}`} cx="0.35" cy="0.3" r="0.85">
                  <stop offset="0" style={{ stopColor: `color-mix(in srgb, ${c} 62%, #fff)` }} />
                  <stop offset="0.5" style={{ stopColor: c }} />
                  <stop offset="1" style={{ stopColor: `color-mix(in srgb, ${c} 62%, #000)` }} />
                </radialGradient>
                <radialGradient id={`ludo-h${s}`} cx="0.35" cy="0.3" r="0.8">
                  <stop offset="0" style={{ stopColor: `color-mix(in srgb, ${c} 55%, #fff)` }} />
                  <stop offset="0.6" style={{ stopColor: c }} />
                  <stop offset="1" style={{ stopColor: `color-mix(in srgb, ${c} 70%, #000)` }} />
                </radialGradient>
                <linearGradient id={`ludo-b${s}`} x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" style={{ stopColor: `color-mix(in srgb, ${c} 80%, #fff)` }} />
                  <stop offset="1" style={{ stopColor: `color-mix(in srgb, ${c} 78%, #000)` }} />
                </linearGradient>
                <linearGradient id={`ludo-c${s}`} x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" style={{ stopColor: `color-mix(in srgb, ${c} 82%, #fff)` }} />
                  <stop offset="1" style={{ stopColor: `color-mix(in srgb, ${c} 82%, #000)` }} />
                </linearGradient>
              </g>
            ))}
          </defs>
          <defs>
            <TexturePattern id="ludo-wood" name="grain" tile={50} base="var(--rl-c-wood)" />
            <TexturePattern id="ludo-paper" name="paper" tile={40} base="var(--rl-c-paper)" />
          </defs>
          <BoardArt seatColors={seatColors} activeSeats={activeSeats} />
          {[0, 1, 2, 3].map((seat) => {
            const pid = seatPlayer[seat];
            const r = pid ? rankOf(pid) : -1;
            const rankTxt = r >= 0 ? meta.text.ranks[lang][r] : '';
            const tag = pid && view.gone?.[pid] ? T('left') : pid && view.away?.[pid] ? T('away') : rankTxt;
            const name = pid ? nameOf(pid) : '';
            return (
              <Base key={seat} seat={seat} color={seatColors[seat]} active={!!pid}
                on={!over && pid && view.turn === pid}
                label={name.length > 11 ? name.slice(0, 10).trimEnd() + '…' : name} sub={tag} />
            );
          })}
          {burst ? burst.map((c, k) => (
            <g key={`b${k}`} transform={`translate(${f2(c.x)} ${f2(c.y)})`}><circle className="ludo-burst" r="3" /><circle className="ludo-burst b2" r="3" /></g>
          )) : null}
          {dests.map((d) => (
            <g key={`d${d.i}`} transform={`translate(${f2(d.x)} ${f2(d.y)})`} className={`ludo-dest${d.home ? ' home' : ''}`}>
              <circle r="3.6" className="ludo-dest-ring" style={{ stroke: seatColors[seats[me]] }} />
              <circle r={f2(Math.max(4.6, hitR * 0.8))} className="ludo-hit" onClick={() => move(d.i)} aria-hidden="true" />
            </g>
          ))}
          {homeBurst != null ? (
            <g key={`hb${homeBurst}`} transform="translate(75 75)" className="ludo-home-burst">
              {[0, 1, 2, 3, 4, 5, 6, 7].map((k) => <circle key={k} r="1.3" style={{ '--a': `${k * 45}deg` }} />)}
              <circle r="4" className="ludo-burst" /><circle r="4" className="ludo-burst b2" />
            </g>
          ) : null}
          {items.map((it) => (
            <g key={`${it.pid}-${it.i}`}
              className={`ludo-tok${it.legal ? ' legal' : ''}`}
              style={{ transform: `translate(${f2(it.x)}px, ${f2(it.y)}px) scale(${it.scale || 1})` }}>
              <g ref={(e) => { const k = `${it.pid}-${it.i}`; if (e) { hopRefs.current[k] = { ...(hopRefs.current[k] || {}), hop: e }; } }}>
                <g ref={(e) => { const k = `${it.pid}-${it.i}`; if (e) { hopRefs.current[k] = { ...(hopRefs.current[k] || {}), bump: e }; } }}>
                  <Pin color={seatColors[it.seat]} legal={it.legal} />
                </g>
              </g>
              {it.legal ? (
                <circle className="ludo-hit" cx="0" cy="-1" r={f2(hitR / (it.scale || 1))} role="button" tabIndex={0}
                  aria-label={T('tokenLabel', { n: it.i + 1 })}
                  onClick={() => move(it.i)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); move(it.i); } }} />
              ) : null}
            </g>
          ))}
        </svg>
      </div>
      <div className="ludo-bar">
        <button type="button" className={`ludo-die-btn${canRoll ? ' ready' : ''}`} onClick={roll} disabled={!canRoll}
          aria-label={view.die ? T('dieLabel', { n: view.die }) : T('roll')}>
          <Dice3D value={view.die || face} rollKey={view.rollSeq} rolling={pending} size={dieSize} color={`color-mix(in srgb, ${dieColor} 25%, var(--rl-c-paper))`} label="" />
          {sixKey != null ? <span key={sixKey} className="ludo-six" aria-hidden="true">{T('six')}</span> : null}
        </button>
        <div className="ludo-status" aria-live="polite">
          <div className="ludo-status-main">
            {turnSeat != null && !over ? <span className="ludo-dot" style={{ background: dieColor }} /> : null}
            <span className="ludo-status-text">{statusMain}</span>
          </div>
          <div className="ludo-status-sub">
            {secs != null ? <span className={`ludo-secs${secs <= 5 ? ' low' : ''}`}>{T('secondsLeft', { s: secs })}</span> : null}
            <span className="ludo-event">{event}</span>
          </div>
        </div>
        <button type="button" className="ludo-roll rl-key rl-key-brass" onClick={roll} disabled={!canRoll}>
          {pending || (rolling && view.turn === me) ? T('rolling') : T('roll')}
        </button>
      </div>
    </div>
  );
}
