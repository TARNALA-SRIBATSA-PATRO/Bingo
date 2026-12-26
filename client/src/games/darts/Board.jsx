import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n/index.js';
import {
  segmentAt, NUMBERS, R_BULL, R_OUTER_BULL, R_TREBLE_IN, R_TREBLE_OUT, R_DOUBLE_IN, R_DOUBLE_OUT, R_BOARD,
} from '../../../../games/darts/index.js';
import meta from './meta.js';
import { useGameSound, useViewSound } from '../../play/feel/sound';
import { useReal } from '../../play/real';
import { useStableBox } from '../../play/stableBox.js';
import './Board.css';

// Board space is millimetres from the bull, y up (as the rules use). The SVG uses y down, so
// every point is drawn at (x, -y). The viewBox is a square of side 2 * VB.
const VB = 240;
const FLY_MS = 280;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const fmt = (s, vars) => s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] == null ? m : String(vars[k])));
const calmMotion = () =>
  typeof window !== 'undefined' &&
  (document.documentElement.classList.contains('lite') ||
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

// Annular sector between radii r0..r1 and clockwise angles a0..a1 (degrees from 12 o'clock).
function sector(r0, r1, a0, a1) {
  const p = (r, a) => {
    const t = (a * Math.PI) / 180;
    return `${(r * Math.sin(t)).toFixed(2)},${(-r * Math.cos(t)).toFixed(2)}`;
  };
  return `M${p(r0, a0)} L${p(r1, a0)} A${r1},${r1} 0 0 1 ${p(r1, a1)} L${p(r0, a1)} A${r0},${r0} 0 0 0 ${p(r0, a0)} Z`;
}

const SEGMENTS = (() => {
  const out = [];
  NUMBERS.forEach((n, i) => {
    const a0 = i * 18 - 9, a1 = i * 18 + 9;
    const dark = i % 2 === 0; // 20 sits on a dark bed
    out.push({ key: `si${n}`, d: sector(R_OUTER_BULL, R_TREBLE_IN, a0, a1), cls: dark ? 'drt-bed-dk' : 'drt-bed-lt' });
    out.push({ key: `t${n}`, d: sector(R_TREBLE_IN, R_TREBLE_OUT, a0, a1), cls: dark ? 'drt-ring-a' : 'drt-ring-b' });
    out.push({ key: `so${n}`, d: sector(R_TREBLE_OUT, R_DOUBLE_IN, a0, a1), cls: dark ? 'drt-bed-dk' : 'drt-bed-lt' });
    out.push({ key: `d${n}`, d: sector(R_DOUBLE_IN, R_DOUBLE_OUT, a0, a1), cls: dark ? 'drt-ring-a' : 'drt-ring-b' });
  });
  return out;
})();

// The wire spider: radial wires and the ring wires.
const WIRES = (() => {
  let d = '';
  for (let i = 0; i < 20; i++) {
    const t = ((i * 18 - 9) * Math.PI) / 180;
    d += `M${(R_OUTER_BULL * Math.sin(t)).toFixed(2)},${(-R_OUTER_BULL * Math.cos(t)).toFixed(2)} L${(R_DOUBLE_OUT * Math.sin(t)).toFixed(2)},${(-R_DOUBLE_OUT * Math.cos(t)).toFixed(2)} `;
  }
  return d;
})();

const labelOf = (label, txt) => (label === 'BULL' ? txt.bull : label === 'M' ? txt.miss : label);

// A dart stuck in the board, seen from the oche: steel point hidden in the sisal, barrel and
// flight rising up and to the right toward the thrower's eye. Drawn at the origin, in mm.
function DartArt({ color, wobble }) {
  return (
    <g className={wobble ? 'drt-dart drt-wobble' : 'drt-dart'}>
      <ellipse className="drt-dart-shadow" cx="7" cy="9" rx="7" ry="2.6" transform="rotate(32 7 9)" />
      <line className="drt-dart-point" x1="0" y1="0" x2="3" y2="-5" />
      <line className="drt-dart-barrel" x1="2.6" y1="-4.4" x2="9.6" y2="-16" />
      <line className="drt-dart-knurl" x1="2.6" y1="-4.4" x2="9.6" y2="-16" />
      <line className="drt-dart-lit" x1="2.2" y1="-5.2" x2="8.8" y2="-16.2" />
      <line className="drt-dart-shaft" x1="9.6" y1="-16" x2="15" y2="-25" />
      <polygon points="13,-21.5 22,-31 19.5,-34 15.4,-26" fill={color} className="drt-flight" />
      <polygon points="13,-21.5 11.5,-35 15.8,-34.5 15.4,-26" fill={color} className="drt-flight drt-flight-dk" />
      <polygon points="13.8,-23 20,-29.6 18.8,-31" className="drt-flight-gloss" />
    </g>
  );
}

function Board3({ txt, children }) {
  const rimNums = NUMBERS.map((n, i) => {
    const t = (i * 18 * Math.PI) / 180;
    const r = 197;
    return (
      <text key={n} className="drt-num" x={(r * Math.sin(t)).toFixed(1)} y={(-r * Math.cos(t)).toFixed(1)} dominantBaseline="central" textAnchor="middle">{n}</text>
    );
  });
  return (
    <>
      <defs>
        <radialGradient id="drt-light" cx="0.32" cy="0.26" r="0.85">
          <stop offset="0" stopColor="#fff" stopOpacity="0.22" />
          <stop offset="0.55" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.38" />
        </radialGradient>
        <radialGradient id="drt-cast" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0.82" stopColor="#000" stopOpacity="0.5" />
          <stop offset="1" stopColor="#000" stopOpacity="0" />
        </radialGradient>
      </defs>
      {/* the board's own shadow on the cabinet, thrown down-right from the top-left lamp */}
      <circle cx="9" cy="12" r={R_BOARD + 10} fill="url(#drt-cast)" />
      {/* number ring: a dark band with a metal-wire edge */}
      <circle r={R_BOARD} className="drt-surround" />
      <circle r={R_BOARD} fill="url(#rl-pat-fibre)" opacity="0.35" />
      <circle r={R_BOARD - 1.5} className="drt-surround-edge" />
      <circle r={182} className="drt-numring-wire" />
      <g aria-hidden="true">{rimNums}</g>
      {/* the sisal bed */}
      <g className="drt-bed">
        {SEGMENTS.map((s) => <path key={s.key} d={s.d} className={s.cls} />)}
        <circle r={R_OUTER_BULL} className="drt-ring-b" />
        <circle r={R_BULL} className="drt-ring-a" />
        <circle r={R_DOUBLE_OUT} fill="url(#rl-pat-fibre)" className="drt-fibre" />
      </g>
      {/* wire spider */}
      <g className="drt-wire">
        <path d={WIRES} />
        {[R_BULL, R_OUTER_BULL, R_TREBLE_IN, R_TREBLE_OUT, R_DOUBLE_IN, R_DOUBLE_OUT].map((r) => <circle key={r} r={r} />)}
      </g>
      <g className="drt-wire-lit">
        {[R_TREBLE_IN, R_TREBLE_OUT, R_DOUBLE_IN, R_DOUBLE_OUT].map((r) => <circle key={r} r={r} transform="translate(-0.5 -0.5)" />)}
      </g>
      <circle r={R_BOARD} fill="url(#drt-light)" pointerEvents="none" />
      <title>{txt.boardLabel}</title>
      {children}
    </>
  );
}

export default function Board({ view, me, players = [], onMove, disabled = false }) {
  // the panel under the board keeps its tallest height, so the board never changes size mid-leg
  const sideRef = useRef(null);
  useStableBox(sideRef, !!view);
  useReal();
  const lang = useLang();
  const txt = meta.text[lang] || meta.text.en;
  const svgRef = useRef(null);
  const dragRef = useRef(null);
  const [aim, setAim] = useState({ x: 0, y: 103 });
  const [dragging, setDragging] = useState(false);
  const [sent, setSent] = useState(-1); // view.darts when this seat last threw; -1 = nothing pending
  const [fly, setFly] = useState(null); // { n, p, x, y, color }
  const [stuck, setStuck] = useState(null); // n of the dart that just landed (wobbles)
  const [now, setNow] = useState(() => Date.now());
  const sound = useGameSound();

  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  const colorOf = useCallback((id) => byId[id]?.color || 'var(--ink-2)', [byId]);
  const nameOf = (id) => (id === me ? txt.you : byId[id]?.name || '?');

  const myTurn = !!view && view.phase === 'aim' && view.turn === me && !disabled;
  const canThrow = myTurn && !fly && sent !== view?.darts;
  // A throw the server refused (or never answered) frees the hand again after a moment.
  useEffect(() => {
    if (sent < 0) return undefined;
    const t = setTimeout(() => setSent(-1), 4000);
    return () => clearTimeout(t);
  }, [sent]);

  // Table sounds that follow the view: a bust, a visit or leg changing hands.
  useViewSound(view, (p, n, play) => {
    if (n.phase === 'visit' && p.phase !== 'visit' && n.visit.some((d) => d.bust)) setTimeout(() => play('foul'), FLY_MS + 60);
    if (n.phase === 'legover' && p.phase !== 'legover') setTimeout(() => play('goal'), FLY_MS + 160);
    if (n.phase === 'aim' && p.phase !== 'aim' && n.turn === me) play('turn');
  });

  // Fly the newest dart in from the oche the first time it appears.
  const last = view?.lastThrow || null;
  const seen = useRef(last ? last.n : 0);
  useEffect(() => {
    if (!last || last.n === seen.current) return undefined;
    seen.current = last.n;
    const land = () => { sound(last.score > 0 || last.hit ? 'thunk' : 'miss'); setStuck(last.n); };
    if (calmMotion()) { land(); setFly(null); return undefined; }
    sound('flip');
    const t0 = performance.now();
    let raf = 0;
    const tick = (t) => {
      const p = clamp((t - t0) / FLY_MS, 0, 1);
      setFly({ n: last.n, p, x: last.x, y: last.y, color: colorOf(last.by) });
      if (p < 1) raf = requestAnimationFrame(tick);
      else { setFly(null); land(); }
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); setFly(null); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [last?.n]);
  useEffect(() => {
    if (stuck == null) return undefined;
    const t = setTimeout(() => setStuck(null), 700);
    return () => clearTimeout(t);
  }, [stuck]);

  useEffect(() => {
    if (!view || view.phase !== 'aim' || !view.deadline) return undefined;
    const id = setInterval(() => setNow(Date.now()), 250);
    setNow(Date.now());
    return () => clearInterval(id);
  }, [view?.phase, view?.deadline]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (!myTurn) { dragRef.current = null; setDragging(false); } }, [myTurn]);

  // Client px -> board mm, measured on the drawn square inside the SVG box (meet scaling).
  const toMm = (e) => {
    const r = svgRef.current.getBoundingClientRect();
    const size = Math.min(r.width, r.height);
    const left = r.left + (r.width - size) / 2, top = r.top + (r.height - size) / 2;
    const k = (2 * VB) / size;
    return {
      x: clamp((e.clientX - left) * k - VB, -R_BOARD + 1, R_BOARD - 1),
      y: clamp(VB - (e.clientY - top) * k, -R_BOARD + 1, R_BOARD - 1),
      px: e.clientX, py: e.clientY,
    };
  };
  const throwAt = (p) => {
    if (!canThrow) return;
    setSent(view.darts);
    onMove?.({ type: 'throw', x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100 });
  };
  // Press to aim, slide to adjust, let go to throw. A quick flick (the finger speeding off the
  // board) also throws, at the aim held before the flick began, so the flick itself never moves it.
  const FLICK_PX_MS = 1.1;
  const onDown = (e) => {
    if (!canThrow || e.button > 0) return;
    e.preventDefault();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
    const p = toMm(e);
    const t = e.timeStamp || performance.now();
    dragRef.current = { id: e.pointerId, ...p, t, held: { x: p.x, y: p.y }, flick: false };
    setDragging(true);
    setAim({ x: p.x, y: p.y });
  };
  const onMoveP = (e) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    const p = toMm(e);
    const t = e.timeStamp || performance.now();
    const dt = Math.max(1, t - d.t);
    const speed = Math.hypot(p.px - d.px, p.py - d.py) / dt;
    // fast = flicking right now; slowing down again (re-aiming quickly) resumes tracking
    const flick = speed > FLICK_PX_MS;
    dragRef.current = { ...d, ...p, t, flick, held: flick ? d.held : { x: p.x, y: p.y } };
    if (!flick) setAim({ x: p.x, y: p.y });
  };
  const onUp = (e) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    // Throw where the player was looking (the last steady aim), not the lift-off point: a finger
    // wobbles a few pixels as it leaves the glass.
    const p = toMm(e);
    const near = Math.hypot(p.px - d.px, p.py - d.py) < 16;
    const at = d.flick || near ? d.held : { x: p.x, y: p.y };
    dragRef.current = null;
    setDragging(false);
    setAim(at);
    throwAt(at);
  };
  const onCancel = () => { dragRef.current = null; setDragging(false); };
  const onKey = (e) => {
    if (!canThrow) return;
    const step = e.shiftKey ? 12 : 3;
    let { x, y } = aim;
    if (e.key === 'ArrowUp') y += step;
    else if (e.key === 'ArrowDown') y -= step;
    else if (e.key === 'ArrowRight') x += step;
    else if (e.key === 'ArrowLeft') x -= step;
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); throwAt(aim); return; }
    else return;
    e.preventDefault();
    setAim({ x: clamp(x, -R_BOARD + 1, R_BOARD - 1), y: clamp(y, -R_BOARD + 1, R_BOARD - 1) });
  };

  if (!view) return null;

  const sigma = view.sigma || 9;
  const clock = view.mode === 'clock';
  const ids = view.players;
  const solo = ids.length === 1;
  const aimSeg = segmentAt(aim.x, aim.y);
  const secsLeft = view.phase === 'aim' && view.deadline ? Math.max(0, Math.ceil((view.deadline - now) / 1000)) : null;
  const timeFrac = secsLeft != null && view.throwMs ? clamp((view.deadline - now) / view.throwMs, 0, 1) : 0;

  // Darts on the board: this visit's, minus the one still in the air.
  const onBoard = (view.visit || []).map((d, i) => ({ ...d, i, n: view.darts - (view.visit.length - 1 - i) }))
    .filter((d) => !(fly && fly.n === d.n));
  const thrower = view.turn || last?.by;
  const visitTotal = (view.visit || []).reduce((a, d) => a + d.score, 0);
  const visitBust = (view.visit || []).some((d) => d.bust);

  let status;
  if (view.phase === 'over') status = txt.over;
  else if (view.phase === 'legover') {
    const w = view.legWinners || [];
    status = w.length === 1 ? fmt(txt.legWon, { name: nameOf(w[0]) }) : txt.legsDrawn;
  } else if (view.phase === 'visit') status = `${nameOf(thrower)}: ${visitBust ? txt.bust : fmt(clock ? txt.hits : txt.visitTotal, { n: visitTotal })}`;
  else if (myTurn) status = txt.yourThrow;
  else status = fmt(txt.throwing, { name: nameOf(view.turn) });

  const legLine = solo ? txt.practice : view.legs > 1 ? fmt(txt.leg, { n: view.leg, of: view.legs }) : txt.legOne;
  const modeLine = clock ? txt.modeClock : view.mode;

  // Flying dart: from below the board (the oche) to the landing point, big and blurred to small.
  let flyEl = null;
  if (fly) {
    const e = 1 - (1 - fly.p) ** 3; // ease out: the dart slows as it meets the board
    const sx = fly.x * 0.6 + 60, sy = -(-VB - 120);
    const x = sx + (fly.x - sx) * e;
    const y = sy + (-fly.y - sy) * e - Math.sin(Math.PI * fly.p) * 40;
    const sc = 2.6 - 1.6 * e;
    flyEl = (
      <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${sc.toFixed(3)})`} opacity={0.5 + 0.5 * e}>
        <DartArt color={fly.color} />
      </g>
    );
  }

  const callout = view.phase === 'visit' && !fly ? (visitBust ? txt.bust : clock ? null : String(visitTotal)) : null;

  return (
    <div className={`drt${myTurn ? ' drt-myturn' : ''}`}>
      <div className="drt-wall rl-mat rl-wood-dark">
        <div className="drt-lamp" aria-hidden="true" />
        {secsLeft != null && (
          <div className="drt-timer" role="timer" aria-label={fmt(txt.seconds, { s: secsLeft })}>
            <span style={{ transform: `scaleX(${timeFrac})` }} className={secsLeft <= 4 ? 'drt-timer-low' : ''} />
          </div>
        )}
        <svg
          ref={svgRef}
          className={`drt-svg${dragging ? ' drt-dragging' : ''}`}
          viewBox={`${-VB} ${-VB} ${2 * VB} ${2 * VB}`}
          preserveAspectRatio="xMidYMid meet"
          tabIndex={canThrow ? 0 : -1}
          role="application"
          aria-label={txt.boardLabel}
          onPointerDown={onDown}
          onPointerMove={onMoveP}
          onPointerUp={onUp}
          onPointerCancel={onCancel}
          onLostPointerCapture={onCancel}
          onKeyDown={onKey}
        >
          <Board3 txt={txt}>
            {onBoard.map((d) => (
              <g key={`${view.leg}:${d.n}`} transform={`translate(${d.x} ${-d.y})`} className={d.bust ? 'drt-stuck drt-stuck-bust' : 'drt-stuck'}>
                <DartArt color={colorOf(thrower)} wobble={stuck === d.n} />
              </g>
            ))}
            {last && stuck === last.n && last.out && <circle className="drt-flash" cx={last.x} cy={-last.y} r="14" />}
            {canThrow && (
              <g className="drt-reticle" transform={`translate(${aim.x.toFixed(1)} ${(-aim.y).toFixed(1)})`} pointerEvents="none">
                <circle r={sigma * 2} className="drt-spread2" />
                <circle r={sigma} className="drt-spread" />
                <g className="drt-sway" style={{ '--sw': `${(sigma * 0.8).toFixed(1)}px` }}>
                  <circle r="2.2" className="drt-sway-dot" />
                </g>
                <line x1="-11" y1="0" x2="-4" y2="0" /><line x1="4" y1="0" x2="11" y2="0" />
                <line x1="0" y1="-11" x2="0" y2="-4" /><line x1="0" y1="4" x2="0" y2="11" />
              </g>
            )}
            {flyEl}
          </Board3>
        </svg>
        <div className="drt-hud">
          <span className="drt-chip">{modeLine}</span>
          <span className="drt-chip">{legLine}</span>
        </div>
        {view.phase === 'aim' && (
          <div className="drt-quiver" aria-label={fmt(txt.dartsLeft, { n: view.dartsLeft })}>
            {[0, 1, 2].map((i) => <i key={i} className={i < view.dartsLeft ? 'on' : ''} style={{ '--c': colorOf(view.turn) }} />)}
          </div>
        )}
        {canThrow && <div className="drt-aimchip" aria-live="off">{fmt(txt.aimAt, { seg: labelOf(aimSeg.label, txt) })}</div>}
        {callout && <div key={`${view.darts}`} className={`drt-callout${visitBust ? ' drt-callout-bust' : ''}`}>{callout}</div>}
      </div>

      <div className="drt-side" ref={sideRef}>
        <p className="drt-status" aria-live="polite">{status}</p>
        {!clock && view.phase === 'aim' && view.turn && view.remaining[view.turn] <= 170 && (
          <p className="drt-checkout">
            <span>{txt.checkout}</span>
            {view.checkout ? view.checkout.map((l, i) => <b key={i}>{labelOf(l, txt)}</b>) : <em>{txt.noCheckout}</em>}
          </p>
        )}
        <div className="drt-plaque rl-plaque rl-mat rl-wood-dark">
          <table className="drt-scores" aria-label={txt.scoreTable}>
            <tbody>
              {ids.map((id) => {
                const out = view.active && view.active[id] === false;
                const hist = view.history?.[id] || [];
                const lastV = hist[hist.length - 1];
                const onTurn = view.turn === id && (view.phase === 'aim' || view.phase === 'visit');
                const tgt = view.target?.[id];
                const big = clock ? (tgt > 21 ? txt.done : tgt === 21 ? txt.nextBull : fmt(txt.next, { n: tgt })) : view.remaining?.[id];
                return (
                  <tr key={id} className={`${onTurn ? 'drt-row-now' : ''}${out ? ' drt-row-out' : ''}`}>
                    <td className="drt-who">
                      <i className="drt-dot" style={{ background: colorOf(id) }} />
                      <span className="drt-name">{nameOf(id)}</span>
                    </td>
                    <td className="drt-legs">
                      {!solo && view.legs > 1 && Array.from({ length: view.legsToWin }, (_, k) => <i key={k} className={k < (view.legsWon?.[id] || 0) ? 'on' : ''} />)}
                      {solo && <span className="drt-small">{fmt(txt.darts, { n: view.dartsUsed?.[id] || 0 })}</span>}
                    </td>
                    <td className="drt-last">
                      {out ? <em>{txt.left}</em> : lastV ? <span className={lastV.bust ? 'drt-bustv' : ''}>{lastV.bust ? txt.bust : clock ? lastV.darts.length : lastV.total}</span> : null}
                    </td>
                    <td className={`drt-rem${clock ? ' drt-rem-clock' : ''}`}><b>{big}</b></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="drt-visit" aria-label={fmt(txt.dartsLeft, { n: view.dartsLeft })}>
            {[0, 1, 2].map((i) => {
              const d = view.visit?.[i];
              const showing = d && !(fly && fly.n === view.darts - (view.visit.length - 1 - i));
              return (
                <span key={i} className={`drt-slot${showing && d.bust ? ' drt-slot-bust' : ''}${showing && clock && d.hit ? ' drt-slot-hit' : ''}`}>
                  {showing ? labelOf(d.label, txt) : ''}
                </span>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
