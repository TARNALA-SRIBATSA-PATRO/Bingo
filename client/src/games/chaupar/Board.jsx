// Chaupar board. An embroidered cross-shaped cloth on a wooden table, drawn in inline SVG on a
// 19 x 19 grid: four arms of 3 x 8 squares with castle crosses, the charkoni in the middle, the
// players' waiting pieces in the table corners, wooden cone pieces and a tray of cowrie shells.
// The cloth is turned so your own arm is at the bottom. Rules live in games/chaupar; this only
// renders the view and sends { type: 'throw' } or { type: 'move', piece }.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n';
import meta from './meta.js';
import { useGameSound } from '../../play/feel/sound';
import { haptic } from '../../utils/haptics';
import { useReal, TexturePattern, hopAlong, liftAndPlace, knock, calm } from '../../play/real';
import { PATHS, CASTLES, BASE, HOME } from '../../../../games/chaupar/index.js';
import './Board.css';
import useViewQueue from '../../play/useViewQueue';

const U = 10; // one square in board units; the board is 190 x 190
const FALLBACK = ['var(--bad)', 'var(--info)', 'var(--ok)', 'var(--brass)'];
const f2 = (n) => Math.round(n * 100) / 100;
const fill = (s, vars) => String(s).replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
const colorOf = (p, i) => (typeof p?.color === 'string' ? p.color : p?.color?.solid) || FALLBACK[i % 4];
const reducedMotion = () => {
  if (typeof window === 'undefined') return true;
  if (document.documentElement.classList.contains('lite')) return true;
  return !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
};

// Square centres in grid units, turned k quarter turns counter-clockwise about the middle.
const rotC = ([x, y], k) => { let p = [x, y]; for (let i = 0; i < ((k % 4) + 4) % 4; i++) p = [p[1], 19 - p[0]]; return p; };
const centre = ([x, y]) => [x + 0.5, y + 0.5];
// Table corners (top-left of an 8 x 8 area) for display arms 0..3: bottom-left, bottom-right, top-right, top-left.
const CORNERS = [[0, 11], [11, 11], [11, 0], [0, 0]];

// Every square of the cloth: arms (3 x 8) and the charkoni.
const ARM_SQUARES = (() => {
  const out = [];
  for (let k = 0; k < 4; k++) for (let x = 8; x <= 10; x++) for (let y = 11; y <= 18; y++) out.push({ c: [x, y], k, mid: x === 9 });
  return out;
})();
const CASTLE_KEYS = new Set(CASTLES.map(([x, y]) => `${x},${y}`));

// The cross outline of the cloth, in grid units.
const CROSS = 'M8 0 H11 V8 H19 V11 H11 V19 H8 V11 H0 V8 H8 Z';

function Cowrie({ up, i, seq, n }) {
  // Deterministic scatter per shell and throw, so every client draws the same fall.
  const h = (Math.sin((seq + 1) * 12.9898 + i * 78.233) * 43758.5453) % 1;
  const r = Math.abs(h);
  const rot = Math.round((r - 0.5) * 70);
  const dx = Math.round((r - 0.5) * 18);
  return (
    <span className="cp-cowrie-wrap" style={{ '--i': i, '--rot': `${rot}deg`, '--dx': `${dx}px`, '--n': n }}>
      <span className="cp-cowrie-shadow" />
      <svg className={`cp-cowrie${up ? ' up' : ''}`} viewBox="0 0 40 28" aria-hidden="true">
        {up ? (
          <>
            <ellipse cx="20" cy="14" rx="18" ry="12" className="cp-cw-under" />
            <ellipse cx="20" cy="14" rx="18" ry="12" fill="url(#rl-sheen)" />
            <path d="M5 14 Q20 9.5 35 14 Q20 18.5 5 14 Z" className="cp-cw-mouth" />
            {[9, 12.5, 16, 19.5, 23, 26.5, 30].map((x) => (
              <g key={x}>
                <path d={`M${x} ${12.6} v1.2`} className="cp-cw-tooth" />
                <path d={`M${x + 1} ${15.4} v-1.2`} className="cp-cw-tooth" />
              </g>
            ))}
          </>
        ) : (
          <>
            <ellipse cx="20" cy="14" rx="18" ry="12" className="cp-cw-back" />
            <ellipse cx="13" cy="11" rx="4" ry="2.4" className="cp-cw-spot" />
            <ellipse cx="27" cy="17" rx="3.4" ry="2" className="cp-cw-spot" />
            <ellipse cx="20" cy="14" rx="18" ry="12" fill="url(#rl-dome)" />
            <ellipse cx="14" cy="8.5" rx="5" ry="2" fill="url(#rl-spec)" />
          </>
        )}
        <ellipse cx="20" cy="14" rx="17.6" ry="11.6" fill="none" className="cp-cw-rim" />
      </svg>
    </span>
  );
}

// A turned wooden cone piece standing with its foot at (0, 0); about 0.85 squares tall at scale 1.
function Cone({ seat }) {
  return (
    <g className="cp-cone">
      <ellipse cx="0.7" cy="0.4" rx="4.2" ry="1.5" fill="url(#rl-contact)" />
      <ellipse cx="0" cy="-0.4" rx="3.5" ry="1.25" style={{ fill: `color-mix(in srgb, var(--cp-c${seat}) 55%, #000)` }} />
      <path d="M-3.5 -0.6 L-1.05 -7 L1.05 -7 L3.5 -0.6 Q0 0.8 -3.5 -0.6 Z" fill={`url(#cp-g${seat})`} />
      <path d="M-3.5 -0.6 L-1.05 -7 L1.05 -7 L3.5 -0.6 Q0 0.8 -3.5 -0.6 Z" fill="url(#cp-grain)" opacity="0.35" />
      <path d="M-2.6 -3 Q0 -2.2 2.6 -3" className="cp-cone-ring" />
      <circle cx="0" cy="-8" r="1.7" fill={`url(#cp-g${seat})`} />
      <circle cx="0" cy="-8" r="1.7" fill="url(#rl-dome)" />
      <ellipse cx="-0.6" cy="-8.6" rx="0.55" ry="0.35" fill="url(#rl-spec)" />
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
  const byId = useMemo(() => Object.fromEntries(players.map((p, i) => [p.id, { ...p, idx: i }])), [players]);
  const arms = view?.arms || {};
  const myArm = arms[me] ?? 0;
  const k = (4 - myArm) % 4; // display turn so my arm is at the bottom
  const dispArm = useCallback((a) => (a + k) % 4, [k]);
  const nameOf = useCallback((pid) => (pid === me ? T('you') : byId[pid]?.name || '?'), [me, byId, T]);
  const seatOfPid = useCallback((pid) => arms[pid] ?? 0, [arms]);
  const colors = useMemo(() => {
    const out = FALLBACK.slice();
    for (const [pid, arm] of Object.entries(arms)) out[arm] = colorOf(byId[pid], byId[pid]?.idx ?? arm);
    return out;
  }, [arms, byId]);

  // Board size in px: hit radius of at least 24 px and readable corner text.
  const stageRef = useRef(null);
  const [px, setPx] = useState(340);
  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => { const r = el.getBoundingClientRect(); if (r.width) setPx(r.width); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const perPx = 190 / Math.max(120, px);
  const hitR = Math.max(6, 24 * perPx);
  const nameFs = Math.max(6.2, 12.5 * perPx);
  const subFs = Math.max(5.4, 12 * perPx);

  // Where a piece is drawn (board units, foot point).
  const spot = useCallback((pid, pos, idx, count) => {
    const arm = seatOfPid(pid);
    const d = dispArm(arm);
    if (pos === BASE || pos == null) {
      const [ox, oy] = CORNERS[d];
      const gap = count > 2 ? 1.65 : 2.2;
      const x0 = ox + 4 - (gap * (count - 1)) / 2;
      return [(x0 + idx * gap) * U, (oy + 6.75) * U, 1.2];
    }
    if (pos >= HOME) {
      const [x, y] = rotC([9.5 + (idx - (count - 1) / 2) * 0.62, 10.62], d);
      return [x * U, y * U, 0.62];
    }
    const [x, y] = centre(rotC(PATHS[arm][pos], k));
    return [x * U, (y + 0.3) * U, 1.3];
  }, [seatOfPid, dispArm, k]);

  // ---- animation of the last move (FLIP, as in Ludo) ----
  const [busy, setBusy] = useState(false);
  const [burst, setBurst] = useState(null);
  const seenMove = useRef(view?.lastMove?.seq ?? 0);
  const refs = useRef({});
  const placed = useRef({});
  const soundRef = useRef(null);
  const meRef = useRef(me);
  meRef.current = me;
  const lmSeq = view?.lastMove?.seq ?? 0;
  useLayoutEffect(() => {
    const lm = view?.lastMove;
    if (!lm || lm.seq === seenMove.current) return undefined;
    seenMove.current = lm.seq;
    if (calm()) return undefined;
    const key = `${lm.by}-${lm.piece}`;
    const el = refs.current[key]?.hop;
    const fin = placed.current[key];
    if (!el || !fin) return undefined;
    const count = view.pieceCount || 4;
    const sc = fin.scale || 1;
    let alive = true;
    const timers = [];
    let run, hopMs;
    if (lm.enter || lm.from === BASE) {
      const [sx, sy] = spot(lm.by, BASE, lm.piece, count);
      hopMs = 480;
      run = liftAndPlace(el, { dx: (sx - fin.x) / sc, dy: (sy - fin.y) / sc, lift: 18, duration: hopMs });
      timers.push(setTimeout(() => alive && soundRef.current?.('place'), hopMs * 0.8));
    } else {
      const stops = [];
      for (let p = lm.from; p < lm.to; p++) {
        const [x, y] = p >= HOME ? spot(lm.by, HOME, lm.piece, count) : spot(lm.by, p, lm.piece, count);
        stops.push({ x: (x - fin.x) / sc, y: (y - fin.y) / sc });
      }
      const stepMs = Math.max(45, Math.min(140, Math.round(1500 / stops.length)));
      hopMs = stepMs * stops.length;
      run = hopAlong(el, stops, { hop: 5, stepMs });
      const ticks = Math.min(stops.length, 10);
      for (let i = 1; i <= ticks; i++) timers.push(setTimeout(() => alive && soundRef.current?.('tick'), (hopMs * i) / ticks - 30));
    }
    setBusy(true);
    const holds = [];
    (lm.captured || []).forEach((c) => {
      const ck = `${c.player}-${c.piece}`;
      const cel = refs.current[ck];
      const cf = placed.current[ck];
      if (!cel?.hop || !cf) return;
      const cs = cf.scale || 1;
      const [ox, oy] = spot(c.player, c.from, c.piece, count);
      const dx = (ox - cf.x) / cs, dy = (oy - cf.y) / cs;
      const tf = `translate(${dx}px, ${dy}px)`;
      const hold = cel.hop.animate([{ transform: tf }, { transform: tf }], { duration: hopMs + 500, fill: 'forwards' });
      holds.push({ hold, cel, dx, dy, ox, oy });
    });
    (async () => {
      await run;
      if (!alive) return;
      if (holds.length) {
        setBurst(holds.map((h) => ({ x: h.ox, y: h.oy })));
        soundRef.current?.('capture');
        if (lm.by === meRef.current || lm.captured.some((c) => c.player === meRef.current)) haptic('line');
        knock(stageRef.current, { dx: 0, dy: 2.5, duration: 220 });
        await Promise.all(holds.map((h) => knock(h.cel.bump, { dx: 2, dy: 1.2, duration: 260 })));
        if (!alive) return;
        setBurst(null);
        await Promise.all(holds.map((h) => { const p = liftAndPlace(h.cel.hop, { dx: h.dx, dy: h.dy, lift: 22, duration: 600 }); h.hold.cancel(); return p; }));
      }
      if (alive) setBusy(false);
    })();
    return () => { alive = false; timers.forEach(clearTimeout); holds.forEach((h) => h.hold.cancel()); setBusy(false); setBurst(null); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lmSeq]);

  // ---- cowrie throw ----
  const [pending, setPending] = useState(false);
  const [tumbling, setTumbling] = useState(false);
  const seenThrow = useRef(view?.throwSeq ?? 0);
  useEffect(() => {
    const seq = view?.throwSeq ?? 0;
    if (seq === seenThrow.current) return undefined;
    seenThrow.current = seq;
    setPending(false);
    if (reducedMotion()) return undefined;
    setTumbling(true);
    const t = setTimeout(() => setTumbling(false), 900);
    return () => clearTimeout(t);
  }, [view?.throwSeq]);
  useEffect(() => {
    if (!pending) return undefined;
    const t = setTimeout(() => setPending(false), 2500);
    return () => clearTimeout(t);
  }, [pending]);

  // ---- clock ----
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    if (!view?.deadline || view.phase === 'over') return undefined;
    const iv = setInterval(() => setNowMs(Date.now()), 500);
    return () => clearInterval(iv);
  }, [view?.deadline, view?.phase]);

  // ---- event line and sounds ----
  const [event, setEvent] = useState('');
  const sound = useGameSound();
  soundRef.current = sound;
  const evThrow = useRef(view?.throwSeq ?? 0);
  const evMove = useRef(view?.lastMove?.seq ?? 0);
  const evOver = useRef(view?.phase === 'over');
  useEffect(() => {
    if (!view) return;
    let msg = null;
    const lt = view.lastThrow;
    if (lt && lt.seq !== evThrow.current) {
      evThrow.current = lt.seq;
      msg = lt.pass ? T('passed', { n: lt.value }) : T(lt.grace ? 'threwGrace' : 'threw', { name: nameOf(lt.by), n: lt.value });
      sound('dice');
    }
    const mv = view.lastMove;
    if (mv && mv.seq !== evMove.current) {
      evMove.current = mv.seq;
      if (mv.captured?.length) msg = T('captured', { name: nameOf(mv.by) });
      else if (mv.to === HOME) msg = T('reachedHome', { name: nameOf(mv.by) });
      else if (mv.enter) msg = T('entered', { name: nameOf(mv.by) });
      if (calm()) sound(mv.captured?.length ? 'capture' : mv.to === HOME ? 'goal' : 'place');
      else if (mv.to === HOME) setTimeout(() => soundRef.current?.('goal'), 900);
      if (mv.to === HOME && mv.by === me) haptic('line');
    }
    if (view.phase === 'over' && !evOver.current) {
      evOver.current = true;
      sound((view.winners || []).includes(me) ? 'win' : 'lose');
    }
    if (msg) setEvent(msg);
  }, [view, T, nameOf, sound, me]);

  // ---- pointer: nearest legal piece under the finger, measured on the drawn board ----
  const over = view?.phase === 'over';
  const myTurn = !!view && !over && view.turn === me && !disabled;
  const canThrow = myTurn && view.phase === 'throw' && !pending && !tumbling;
  const canMove = myTurn && view.phase === 'move' && !busy;
  const legal = useMemo(() => new Set(canMove ? view.legal : []), [canMove, view?.legal]);
  const throwNow = () => { if (canThrow) { setPending(true); onMove?.({ type: 'throw' }); } };
  const move = (i) => { if (legal.has(i)) onMove?.({ type: 'move', piece: i }); };

  if (!view) return null;
  const count = view.pieceCount || 4;

  // Pieces as drawn.
  const items = [];
  for (const pid of view.players) {
    const toks = view.pieces[pid];
    if (!toks) continue;
    const seat = seatOfPid(pid);
    toks.forEach((pos, i) => {
      const [x, y, scale] = spot(pid, pos, i, count);
      items.push({ pid, seat, i, pos, x, y, scale, legal: pid === me && legal.has(i) });
    });
  }
  const groups = new Map();
  for (const it of items) {
    if (it.pos === BASE || it.pos >= HOME) continue;
    const key = `${f2(it.x)},${f2(it.y)}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(it);
  }
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    const offs = g.length === 2 ? [[-2, 0], [2, 0]] : g.length === 3 ? [[-2, -1.2], [2, -1.2], [0, 1.4]] : [[-2, -1.4], [2, -1.4], [-2, 1.4], [2, 1.4]];
    g.forEach((it, j) => { const o = offs[j % offs.length]; it.x += o[0]; it.y += o[1]; it.scale = 0.92; });
  }
  const mv = view.lastMove;
  for (const it of items) it.moving = busy && mv && it.pid === mv.by && it.i === mv.piece;
  items.sort((a, b) => (a.legal - b.legal) || (!!a.moving - !!b.moving) || (a.y - b.y));
  placed.current = {};
  for (const it of items) placed.current[`${it.pid}-${it.i}`] = { x: it.x, y: it.y, scale: it.scale };

  // Destinations of the legal pieces, drawn as stitched rings.
  const dests = [];
  if (canMove && view.throw) {
    for (const i of view.legal) {
      const p = view.pieces[me][i];
      const to = p === BASE ? 0 : p + view.throw.value;
      const [x, y] = to >= HOME ? spot(me, HOME, i, count) : spot(me, to, i, count);
      dests.push({ i, x, y: to >= HOME ? y - 3 : y - 2.8 });
    }
  }

  const onPointer = (e) => {
    if (!canMove || !legal.size) return;
    const svg = stageRef.current;
    if (!svg) return;
    const r = svg.getBoundingClientRect();
    const bx = ((e.clientX - r.left) / r.width) * 190;
    const by = ((e.clientY - r.top) / r.height) * 190;
    let best = null, bestD = Infinity;
    for (const it of items) {
      if (!it.legal) continue;
      const d = Math.hypot(it.x - bx, it.y - 4 * it.scale - by);
      if (d < bestD) { bestD = d; best = it; }
    }
    for (const d of dests) {
      const dd = Math.hypot(d.x - bx, d.y - by);
      if (dd < bestD) { bestD = dd; best = { i: d.i }; }
    }
    if (best && bestD <= hitR * 1.15) { e.preventDefault(); move(best.i); }
  };

  const teamOf = (pid) => (view.team ? view.team[pid] : null);
  const winners = view.winners || [];
  const statusMain = over
    ? (winners.includes(me) ? T(view.team ? 'youWinTeam' : 'youWin') : T('theyWin', { name: winners.map(nameOf).join(' + ') || '?' }))
    : myTurn
      ? (view.phase === 'throw'
        ? (view.lastThrow?.by === me && view.lastMove?.by === me && (view.lastThrow.grace || view.lastMove?.captured?.length) ? T('again') : T('yourThrow'))
        : (view.throw?.grace ? T('yourMoveGrace', { n: view.throw.value }) : T('yourMove', { n: view.throw?.value })))
      : (view.phase === 'throw' ? T('theirThrow', { name: nameOf(view.turn) }) : T('theirMove', { name: nameOf(view.turn) }));
  const secs = view.deadline && !over ? Math.max(0, Math.min(view.turnTime || 99, Math.ceil((view.deadline - nowMs) / 1000))) : null;
  const turnColor = view.turn ? colors[seatOfPid(view.turn)] : 'var(--line-strong)';
  const lt = view.lastThrow;
  const shells = lt?.shells || new Array(view.shells || 6).fill(0);
  const upCount = shells.reduce((a, b) => a + b, 0);
  const winSeats = new Set(winners.map(seatOfPid));
  const maxNameChars = Math.max(4, Math.floor(72 / (nameFs * 0.56)));

  return (
    <div className="cp" ref={rootRef}>
      <div className="cp-stage">
        <svg ref={stageRef} className="cp-board" viewBox="0 0 190 190" role="group" aria-label={T('boardLabel')}
          onPointerUp={onPointer} style={{ '--cp-c0': colors[0], '--cp-c1': colors[1], '--cp-c2': colors[2], '--cp-c3': colors[3] }}>
          <defs>
            <TexturePattern id="cp-wood" name="grain" tile={60} base="var(--rl-c-wood-dark)" />
            <TexturePattern id="cp-cloth" name="fibre" tile={24} base="color-mix(in srgb, var(--bad) 62%, var(--rl-c-wood-dark))" />
            <TexturePattern id="cp-cloth-mid" name="fibre" tile={24} base="color-mix(in srgb, var(--brass) 55%, var(--rl-c-wood-dark))" />
            <TexturePattern id="cp-grain" name="grain" tile={12} base="transparent" />
            {colors.map((c, s) => (
              <linearGradient key={s} id={`cp-g${s}`} x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" style={{ stopColor: `color-mix(in srgb, ${c} 60%, #fff)` }} />
                <stop offset="0.45" style={{ stopColor: `color-mix(in srgb, ${c} 82%, var(--rl-c-wood))` }} />
                <stop offset="1" style={{ stopColor: `color-mix(in srgb, ${c} 55%, #000)` }} />
              </linearGradient>
            ))}
          </defs>
          {/* table */}
          <rect x="0" y="0" width="190" height="190" rx="7" fill="url(#cp-wood)" />
          <rect x="0" y="0" width="190" height="190" rx="7" fill="url(#rl-sheen)" />
          <rect x="0.6" y="0.6" width="188.8" height="188.8" rx="6.5" fill="none" stroke="url(#rl-rim)" strokeWidth="1.2" />
          {/* cloth with its shadow on the table */}
          <path d={CROSS} transform="translate(1.4 2.2) scale(10)" className="cp-cloth-shadow" />
          <path d={CROSS} transform="scale(10)" fill="url(#cp-cloth)" />
          {ARM_SQUARES.map(({ c, k: armK, mid }) => {
            const [x, y] = rotC(centre(c), armK);
            const castle = CASTLE_KEYS.has(`${rotC(centre(c), armK).map((v) => v - 0.5).join(',')}`);
            return (
              <g key={`${armK}-${c[0]}-${c[1]}`}>
                <rect x={(x - 0.5) * U + 0.7} y={(y - 0.5) * U + 0.7} width={U - 1.4} height={U - 1.4} rx="0.8"
                  className={`cp-sq${mid ? ' mid' : ''}`} fill={mid ? 'url(#cp-cloth-mid)' : 'url(#cp-cloth)'} />
                <rect x={(x - 0.5) * U + 1.4} y={(y - 0.5) * U + 1.4} width={U - 2.8} height={U - 2.8} rx="0.5" className="cp-stitch" />
                {castle ? <path className="cp-castle" d={`M${x * U - 3} ${y * U - 3} L${x * U + 3} ${y * U + 3} M${x * U + 3} ${y * U - 3} L${x * U - 3} ${y * U + 3}`} /> : null}
              </g>
            );
          })}
          {/* arm owner's thread at the mouth of each middle column */}
          {[0, 1, 2, 3].map((a) => {
            const pid = Object.keys(arms).find((p) => arms[p] === a);
            if (!pid) return null;
            const [x, y] = rotC([9.5, 11.5], dispArm(a));
            return <circle key={`m${a}`} cx={x * U} cy={y * U} r="3.1" className="cp-mouth" style={{ stroke: colors[a] }} />;
          })}
          {/* charkoni */}
          <rect x="80" y="80" width="30" height="30" className="cp-charkoni" fill="url(#cp-cloth-mid)" />
          <rect x="80" y="80" width="30" height="30" fill="url(#rl-sheen)" />
          {[0, 1, 2, 3].map((d) => {
            const pts = [[8, 8], [11, 8], [9.5, 9.5]].map((p) => rotC(p, d + 2)).map(([x, y]) => `${x * U},${y * U}`).join(' ');
            const a = (d - k + 4) % 4;
            const has = Object.values(arms).includes(a);
            return <polygon key={`t${d}`} points={pts} className={`cp-tri${winSeats.has(a) ? ' won' : ''}`} style={has ? { fill: `color-mix(in srgb, ${colors[a]} 55%, transparent)` } : undefined} />;
          })}
          <rect x="82.2" y="82.2" width="25.6" height="25.6" className="cp-stitch" />
          {/* players in the table corners */}
          {[0, 1, 2, 3].map((a) => {
            const pid = Object.keys(arms).find((p) => arms[p] === a);
            if (!pid) return null;
            const [ox, oy] = CORNERS[dispArm(a)];
            const toks = view.pieces[pid] || [];
            const nm = nameOf(pid);
            const name = nm.length > maxNameChars ? nm.slice(0, maxNameChars - 1).trimEnd() + '…' : nm;
            const homeN = toks.filter((p) => p === HOME).length;
            const sub = view.gone?.[pid] ? T('left') : view.away?.[pid] ? T('away')
              : (view.team && pid !== me && teamOf(pid) === teamOf(me) ? T('partner') + ' · ' : '') + T('home', { n: homeN });
            const on = !over && view.turn === pid;
            return (
              <g key={`p${a}`} className={`cp-seat${on ? ' on' : ''}`}>
                <rect x={ox * U + 4} y={oy * U + 4} width={72} height={72} rx={5} className="cp-plaque" />
                <rect x={ox * U + 4} y={oy * U + 4} width={72} height={72} rx={5} className="cp-plaque-edge" style={{ stroke: colors[a] }} />
                <text x={ox * U + 40} y={oy * U + 6 + nameFs * 1.05} textAnchor="middle" className="cp-name" style={{ fontSize: `${f2(nameFs)}px` }}>{name}</text>
                <text x={ox * U + 40} y={oy * U + 8 + nameFs * 1.05 + subFs * 1.15} textAnchor="middle" className="cp-sub" style={{ fontSize: `${f2(subFs)}px` }}>{sub}</text>
                <rect x={ox * U + 8} y={oy * U + 50} width={64} height={22} rx={4} className="cp-pouch" />
              </g>
            );
          })}
          {burst ? burst.map((c, j) => (
            <g key={`b${j}`} transform={`translate(${f2(c.x)} ${f2(c.y - 4)})`}><circle className="cp-burst" r="3" /><circle className="cp-burst b2" r="3" /></g>
          )) : null}
          {dests.map((d) => <circle key={`d${d.i}`} cx={f2(d.x)} cy={f2(d.y)} r="3.6" className="cp-dest" />)}
          {items.map((it) => {
            const key = `${it.pid}-${it.i}`;
            return (
              <g key={key} className={`cp-piece${it.legal ? ' legal' : ''}`} style={{ transform: `translate(${f2(it.x)}px, ${f2(it.y)}px) scale(${it.scale})` }}>
                <g ref={(e) => { if (e) refs.current[key] = { ...(refs.current[key] || {}), hop: e }; }}>
                  <g ref={(e) => { if (e) refs.current[key] = { ...(refs.current[key] || {}), bump: e }; }}>
                    {it.legal ? <circle className="cp-ring" cx="0" cy="-4" r="5.6" /> : null}
                    <g className="cp-piece-body"><Cone seat={it.seat} /></g>
                  </g>
                </g>
                {it.legal ? (
                  <circle className="cp-hit" cx="0" cy="-4" r={f2(hitR / it.scale)} role="button" tabIndex={0}
                    aria-label={it.pos === BASE ? T('enterLabel') : T('pieceLabel', { n: it.i + 1 })}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); move(it.i); } }} />
                ) : null}
              </g>
            );
          })}
        </svg>
      </div>
      <div className="cp-bar">
        <button type="button" className={`cp-tray rl-mat rl-felt${tumbling ? ' is-tumbling' : ''}${canThrow ? ' ready' : ''}`} key={view.throwSeq}
          onClick={throwNow} disabled={!canThrow}
          aria-label={lt ? T('shellsLabel', { n: upCount, v: lt.value }) : T('throw')}>
          {shells.map((up, i) => <Cowrie key={i} i={i} up={!!up} seq={view.throwSeq || 0} n={shells.length} />)}
          {lt ? <span className={`cp-value${lt.grace ? ' grace' : ''}`}>{lt.value}</span> : null}
        </button>
        <div className="cp-status" aria-live="polite">
          <div className="cp-status-main">
            {!over && view.turn ? <span className="cp-dot" style={{ background: turnColor }} /> : null}
            <span className="cp-status-text">{statusMain}</span>
          </div>
          <div className="cp-status-sub">
            {secs != null ? <span className={`cp-secs${secs <= 5 ? ' low' : ''}`}>{T('secondsLeft', { s: secs })}</span> : null}
            <span className="cp-event">{event}</span>
          </div>
        </div>
        <button type="button" className="cp-throw rl-key rl-key-brass" onClick={throwNow} disabled={!canThrow}>
          {pending ? T('throwing') : T('throw')}
        </button>
      </div>
    </div>
  );
}
