// Backgammon board. A wooden case drawn in inline SVG (300 x 230 units): 24 inlaid points, the
// bar, a bear-off tray, stacked checkers and the doubling cube, with two kit Dice3D dice on the
// roller's side. Your home board is always bottom right. Tap a checker then a glowing point, or
// drag it; hit-testing maps the finger through the measured board box onto the exact zone drawn
// (point column, bar or tray), then the nearest legal one within 22 px. Rules live in
// games/backgammon; this sends { type: 'roll' | 'move' {from,to} | 'undo' | 'double' | 'take' | 'drop' }.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n';
import meta from './meta.js';
import { useGameSound } from '../../play/feel/sound';
import { withBuzz } from '../../play/feel/buzz';
import { useReal, Dice3D, TexturePattern, liftAndPlace, knock, calm } from '../../play/real';
import './Board.css';
import useViewQueue from '../../play/useViewQueue';

const W = 300, H = 230;
const R = 9.3;             // checker radius
const PW = 20;             // point width
const LX = 8, RX = 148;    // left edge of the left and right halves
const BAR_X = 128, BAR_W = 20;
const TRAY_X = 272, TRAY_W = 22;
const TOP = 9, BOT = 221, MID = 115, PT_H = 92;
const fill = (s, vars) => String(s).replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
const CHK = ['color-mix(in srgb, var(--rl-c-paper) 92%, var(--brass))', 'color-mix(in srgb, var(--bad) 55%, var(--rl-c-wood-dark))'];

// Where absolute point i sits for a viewer in `seat` (home board bottom right).
function pointGeom(i, seat) {
  const j = seat === 1 ? 23 - i : i;
  if (j < 12) {
    const half = j < 6 ? RX : LX;
    return { x: half + (5 - (j % 6)) * PW + PW / 2, top: false };
  }
  const k = j - 12;
  return { x: (k < 6 ? LX : RX) + (k % 6) * PW + PW / 2, top: true };
}
// Centre of the n-th checker (0 = against the edge) in a stack of `count` on a point.
function stackY(top, n, count) {
  const gap = count > 5 ? Math.min(2 * R, (PT_H - 2 * R) / (count - 1)) : 2 * R;
  return top ? TOP + R + n * gap : BOT - R - n * gap;
}
// Bar: the viewer's checkers above the middle, the opponent's below.
const barY = (mine, n, count) => {
  const gap = count > 4 ? Math.min(2 * R, 70 / (count - 1)) : 2 * R;
  return mine ? MID - 16 - R - n * gap : MID + 16 + R + n * gap;
};
// Tray: borne-off checkers lie on their edge as thin slabs.
const trayY = (mine, n) => (mine ? BOT - 3 - n * 5.6 : TOP + 3 + n * 5.6);

function Checker({ seat, cx, cy }) {
  return (
    <g className="bg-chk">
      <ellipse cx={cx + 1} cy={cy + 1.6} rx={R} ry={R * 0.9} fill="url(#rl-contact)" />
      <circle cx={cx} cy={cy + 0.9} r={R} style={{ fill: `color-mix(in srgb, ${CHK[seat]} 60%, #000)` }} />
      <circle cx={cx} cy={cy} r={R} style={{ fill: CHK[seat] }} />
      <circle cx={cx} cy={cy} r={R * 0.62} className="bg-chk-groove" />
      <circle cx={cx} cy={cy} r={R} fill="url(#rl-dome)" opacity="0.8" />
      <ellipse cx={cx - R * 0.35} cy={cy - R * 0.45} rx={R * 0.35} ry={R * 0.2} fill="url(#rl-spec)" />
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
  const nameOf = useCallback((pid) => (pid === me ? T('you') : byId[pid]?.name || '?'), [me, byId, T]);
  const isPlayer = view?.seat?.[me] !== undefined;
  const seat = isPlayer ? view.seat[me] : 0; // spectators see seat 0's side
  const myId = isPlayer ? me : view?.players?.[0];
  const oppId = view ? view.players.find((p) => p !== myId) : null;

  // Measured board box (px) for hit-testing and dice size.
  const svgRef = useRef(null);
  const [boxW, setBoxW] = useState(340);
  useEffect(() => {
    const el = svgRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => { const r = el.getBoundingClientRect(); if (r.width) setBoxW(r.width); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const unitPx = boxW / W;

  const over = view?.phase === 'over';
  const myTurn = !!view && !over && view.turn === me && !disabled;
  const canStep = myTurn && view.phase === 'move';
  const legal = useMemo(() => (canStep ? view.legal || [] : []), [canStep, view?.legal]);
  const sources = useMemo(() => new Set(legal.map((l) => l.from)), [legal]);
  const [sel, setSel] = useState(null);
  const [drag, setDrag] = useState(null); // { from, x, y } in board units while dragging
  useEffect(() => { setSel(null); setDrag(null); }, [view?.moveSeq, view?.rollSeq, view?.phase, view?.turn]);
  const targets = useMemo(() => new Set(sel === null ? [] : legal.filter((l) => l.from === sel).map((l) => l.to)), [sel, legal]);

  // ---- move animation (FLIP): the moved checker is drawn at its new place, then carried from the old ----
  const chkRefs = useRef({});
  const seenMove = useRef(view?.moveSeq ?? 0);
  const soundRef = useRef(null);
  const posOf = useCallback((where, sideSeat, n, count) => {
    if (where === 'bar') return { x: BAR_X + BAR_W / 2, y: barY(sideSeat === seat, n, count) };
    if (where === 'off') return { x: TRAY_X + TRAY_W / 2, y: trayY(sideSeat === seat, n) };
    const g = pointGeom(where, seat);
    return { x: g.x, y: stackY(g.top, n, count) };
  }, [seat]);
  useLayoutEffect(() => {
    const lm = view?.lastMove;
    if (!lm || lm.seq === seenMove.current) return undefined;
    seenMove.current = lm.seq;
    if (lm.undo || calm()) return undefined;
    const mSeat = view.seat[lm.by];
    const sign = mSeat === 0 ? 1 : -1;
    const nowCount = lm.to === 'off' ? view.off[mSeat] : Math.abs(view.points[lm.to]);
    const fromCount = lm.from === 'bar' ? view.bar[mSeat] + 1 : Math.max(0, view.points[lm.from] * sign) + 1;
    const el = chkRefs.current[`${lm.to}-${mSeat}-${nowCount - 1}`];
    if (!el) return undefined;
    const a = posOf(lm.to, mSeat, nowCount - 1, nowCount);
    const b = posOf(lm.from, mSeat, fromCount - 1, fromCount);
    let alive = true;
    const run = liftAndPlace(el, { dx: (b.x - a.x) * unitPx, dy: (b.y - a.y) * unitPx, lift: 16, duration: 420 });
    let hitP = Promise.resolve();
    let hold = null;
    if (lm.hit) {
      const oSeat = 1 - mSeat;
      const n = view.bar[oSeat];
      const hel = chkRefs.current[`bar-${oSeat}-${n - 1}`];
      if (hel) {
        const hb = posOf('bar', oSeat, n - 1, n);
        const dx = (a.x - hb.x) * unitPx, dy = (a.y - hb.y) * unitPx;
        const tf = `translate(${dx}px, ${dy}px)`;
        hold = hel.animate([{ transform: tf }, { transform: tf }], { duration: 440, fill: 'forwards' });
        hitP = (async () => {
          await run;
          if (!alive) return;
          soundRef.current?.('capture');
          await knock(hel, { dx: 2, dy: 1, duration: 200 });
          const p = liftAndPlace(hel, { dx, dy, lift: 20, duration: 480 });
          hold.cancel();
          await p;
        })();
      }
    }
    void hitP;
    // A fill:'forwards' hold left running would keep the hit checker drawn off its place.
    return () => { alive = false; hold?.cancel(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view?.lastMove?.seq]);

  // ---- clock ----
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    if (!view?.deadline || over) return undefined;
    const iv = setInterval(() => setNowMs(Date.now()), 500);
    return () => clearInterval(iv);
  }, [view?.deadline, over]);

  // ---- events and sounds ----
  const rawSound = useGameSound();
  const sound = useMemo(() => withBuzz(rawSound), [rawSound]);
  soundRef.current = sound;
  const [event, setEvent] = useState('');
  const [pending, setPending] = useState(false);
  const ev = useRef({ roll: view?.rollSeq ?? 0, move: view?.moveSeq ?? 0, game: view?.gameNo ?? 0, over, cube: view?.cube?.offeredBy ?? null });
  useEffect(() => {
    if (!view) return;
    let msg = null;
    const e = ev.current;
    const lr = view.lastRoll;
    if (lr && lr.seq !== e.roll) {
      e.roll = lr.seq;
      setPending(false);
      msg = lr.pass ? T('passed', { name: nameOf(lr.by) }) : T(lr.opening ? 'opening' : 'rolled', { name: nameOf(lr.by), a: lr.dice[0], b: lr.dice[1] });
      sound('dice');
    }
    const lm = view.lastMove;
    if (lm && lm.seq !== e.move) {
      e.move = lm.seq;
      if (lm.hit) msg = T('hit', { name: nameOf(lm.by) });
      if (!lm.undo && (calm() || !lm.hit)) sound(lm.to === 'off' ? 'drop' : 'place');
    }
    if ((view.cube?.offeredBy ?? null) !== e.cube) {
      e.cube = view.cube?.offeredBy ?? null;
      if (e.cube && e.cube !== me) msg = T('offered', { name: nameOf(e.cube), v: (view.cube.value || 1) * 2 });
    }
    if (view.phase === 'over' && !e.over) { e.over = true; sound(view.winner === me ? 'win' : 'lose'); }
    else if (view.phase === 'gameover' && view.gameNo !== e.game) { e.game = view.gameNo; sound('goal'); }
    if (msg) setEvent(msg);
  }, [view, T, nameOf, sound, me]);
  useEffect(() => {
    if (!pending) return undefined;
    const t = setTimeout(() => setPending(false), 2500);
    return () => clearTimeout(t);
  }, [pending]);

  // ---- hit-testing: board units from the measured box; exact zone first, then nearest candidate ----
  const toBoard = (e) => {
    const r = svgRef.current.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  };
  const zoneAt = ({ x, y }) => {
    if (x >= TRAY_X - 3) return 'off';
    if (x >= BAR_X && x < BAR_X + BAR_W) return 'bar';
    for (let i = 0; i < 24; i++) {
      const g = pointGeom(i, seat);
      if (Math.abs(x - g.x) <= PW / 2 && (g.top ? y < MID : y >= MID)) return i;
    }
    return null;
  };
  const nearest = ({ x, y }, cands) => {
    let best = null, bestD = Infinity;
    for (const c of cands) {
      let cx, cy;
      if (c === 'off') { cx = TRAY_X + TRAY_W / 2; cy = y; } else if (c === 'bar') { cx = BAR_X + BAR_W / 2; cy = y; } else {
        const g = pointGeom(c, seat);
        cx = g.x; cy = g.top ? Math.min(y, MID - 1) : Math.max(y, MID);
      }
      const d = Math.hypot(cx - x, cy - y);
      if (d < bestD) { bestD = d; best = c; }
    }
    return bestD * unitPx <= 22 ? best : null;
  };
  const pick = (pt, cands) => { const z = zoneAt(pt); return cands.has(z) ? z : nearest(pt, cands); };

  const sendStep = (from, to) => { setSel(null); onMove?.({ type: 'move', from, to }); };
  const choose = (pt) => {
    if (!canStep) return; // taps are taken during an animation too: the view is already final
    if (sel !== null) {
      const t = pick(pt, targets);
      if (t !== null) { sendStep(sel, t); return; }
    }
    const s = pick(pt, sources);
    if (s !== null && s !== sel) {
      // One possible destination: play it at once.
      const only = legal.filter((l) => l.from === s);
      if (only.length === 1 && new Set(only.map((l) => l.to)).size === 1 && sources.size === 1) { sendStep(s, only[0].to); return; }
      setSel(s); sound('tap'); return;
    }
    setSel(null);
  };

  const down = useRef(null);
  const onPointerDown = (e) => {
    if (!canStep || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const pt = toBoard(e);
    const s = pick(pt, sources);
    down.current = { id: e.pointerId, pt, from: s, moved: false };
    if (s !== null) { try { svgRef.current.setPointerCapture(e.pointerId); } catch { /* not capturable */ } }
  };
  const onPointerMove = (e) => {
    const d = down.current;
    if (!d || d.id !== e.pointerId || d.from === null) return;
    const pt = toBoard(e);
    if (!d.moved && Math.hypot(pt.x - d.pt.x, pt.y - d.pt.y) * unitPx < 8) return;
    if (!d.moved) { d.moved = true; setSel(d.from); }
    setDrag({ from: d.from, x: Math.min(W - R, Math.max(R, pt.x)), y: Math.min(H - R, Math.max(R, pt.y)) });
  };
  const onPointerUp = (e) => {
    const d = down.current;
    down.current = null;
    if (!d || d.id !== e.pointerId) return;
    try { svgRef.current.releasePointerCapture(e.pointerId); } catch { /* released */ }
    const pt = toBoard(e);
    if (d.moved) {
      setDrag(null);
      const tg = new Set(legal.filter((l) => l.from === d.from).map((l) => l.to));
      const t = pick(pt, tg);
      if (t !== null) sendStep(d.from, t); else setSel(d.from);
      return;
    }
    choose(pt);
  };
  const onPointerCancel = () => { down.current = null; setDrag(null); };
  const onKey = (z) => (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    if (sel !== null && targets.has(z)) sendStep(sel, z);
    else if (sources.has(z)) setSel(z === sel ? null : z);
  };

  if (!view) return null;

  // ---- checkers as drawn ----
  const chks = [];
  for (let i = 0; i < 24; i++) {
    const v = view.points[i];
    if (!v) continue;
    const s = v > 0 ? 0 : 1, n = Math.abs(v);
    const g = pointGeom(i, seat);
    for (let k = 0; k < n; k++) chks.push({ key: `${i}-${s}-${k}`, seat: s, x: g.x, y: stackY(g.top, k, n), top: k === n - 1, where: i });
  }
  for (const s of [0, 1]) {
    const n = view.bar[s];
    for (let k = 0; k < n; k++) chks.push({ key: `bar-${s}-${k}`, seat: s, x: BAR_X + BAR_W / 2, y: barY(s === seat, k, n), top: k === n - 1, where: 'bar' });
  }
  if (drag) {
    const lift = chks.filter((c) => c.where === drag.from && c.top && (drag.from !== 'bar' || c.seat === seat)).pop();
    if (lift) { lift.x = drag.x; lift.y = drag.y; lift.dragging = true; }
  }
  const numberOf = (i) => (seat === 1 ? 24 - i : i + 1);

  const secs = view.deadline && !over && view.phase !== 'gameover' ? Math.max(0, Math.min(view.turnTime || 99, Math.ceil((view.deadline - nowMs) / 1000))) : null;
  const nextSecs = view.phase === 'gameover' && view.deadline ? Math.max(0, Math.ceil((view.deadline - nowMs) / 1000)) : null;
  const cube = view.cube || {};
  const canDouble = myTurn && view.phase === 'roll' && cube.enabled && !view.crawford && (cube.owner === null || cube.owner === me) && cube.value < 64;
  const canRoll = myTurn && view.phase === 'roll' && !pending;
  const answering = myTurn && view.phase === 'double';
  const remainingN = (view.remaining || []).length;
  const lg = view.lastGame;
  const wonTxt = lg ? T(lg.points === 1 ? 'gameWon' : 'gameWonN', { name: nameOf(lg.winner), n: lg.points }) : '';
  let status;
  if (over) status = view.winner === me ? T('youWin') : T('theyWin', { name: nameOf(view.winner) });
  else if (view.phase === 'gameover') status = wonTxt;
  else if (view.phase === 'double') status = answering ? T('answer', { v: cube.value * 2 }) : T('youOffered', { name: nameOf(view.turn) });
  else if (myTurn) status = view.phase === 'roll' ? T('yourRoll') : sel !== null ? T('pickTarget') : T('yourMove', { n: remainingN });
  else status = view.phase === 'roll' ? T('theirRoll', { name: nameOf(view.turn) }) : T('theirMove', { name: nameOf(view.turn) });
  const kindTxt = lg && (view.phase === 'gameover' || over) ? (lg.dropped ? T('dropped') : lg.kind === 'gammon' ? T('gammon') : lg.kind === 'backgammon' ? T('backgammon') : '') : '';

  // Dice on the roller's side: one kit die per die.
  const dice = view.dice || null;
  const roller = view.lastRoll?.by;
  const diceSize = Math.max(26, Math.min(48, Math.round(unitPx * 19)));
  const diceLeftPct = (((roller === myId ? RX : LX) + 3 * PW) / W) * 100;
  let used = [false, false];
  if (dice && view.phase === 'move') {
    const rem = (view.remaining || []).slice();
    if (dice[0] === dice[1]) used = [rem.length <= 1, rem.length === 0];
    else used = dice.map((d) => { const k = rem.indexOf(d); if (k >= 0) { rem.splice(k, 1); return false; } return true; });
  }
  const doublesLeft = dice && dice[0] === dice[1] && view.phase === 'move' ? remainingN : 0;

  const plate = (pid, mine) => {
    if (!pid) return null;
    const s = view.seat[pid];
    const tag = view.gone?.[pid] ? T('left') : view.away?.[pid] ? T('away') : T('pips', { n: view.pips[s] });
    return (
      <div className={`bg-plate${view.turn === pid && !over ? ' on' : ''}${mine ? ' mine' : ''}`}>
        <span className="bg-plate-chk" style={{ background: CHK[s] }} aria-hidden="true" />
        <span className="bg-plate-name">{nameOf(pid)}</span>
        <span className="bg-plate-meta">{tag}</span>
        {view.match > 1 ? <span className="bg-plate-score">{view.score[pid]}</span> : null}
      </div>
    );
  };

  const tri = (x, top) => {
    const y0 = top ? TOP : BOT, y1 = top ? TOP + PT_H : BOT - PT_H;
    return `M${x - PW / 2 + 0.6} ${y0} L${x} ${y1} L${x + PW / 2 - 0.6} ${y0} Z`;
  };

  return (
    <div className="bg" ref={rootRef}>
      <div className="bg-top">
        {plate(oppId, false)}
        {view.match > 1 ? <span className="bg-match">{T('score', { a: view.score[myId], b: view.score[oppId], n: view.match })}</span> : null}
        {plate(myId, true)}
      </div>
      <div className="bg-stage">
        <div className="bg-boardwrap">
          <svg ref={svgRef} className={`bg-board${drag ? ' is-dragging' : ''}${over && view.winner === me ? ' won' : ''}`} viewBox={`0 0 ${W} ${H}`}
            role="group" aria-label={T('boardLabel')}
            onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerCancel}>
            <defs>
              <TexturePattern id="bg-wood" name="grain" tile={70} base="var(--rl-c-wood-dark)" />
              <TexturePattern id="bg-field" name="fibre" tile={30} base="color-mix(in srgb, var(--ok) 30%, var(--rl-c-wood-dark))" />
              <TexturePattern id="bg-pt-a" name="grain" tile={30} base="var(--rl-c-wood-light)" />
              <TexturePattern id="bg-pt-b" name="grain" tile={30} base="color-mix(in srgb, var(--bad) 60%, var(--rl-c-wood-dark))" />
            </defs>
            <rect x="0" y="0" width={W} height={H} rx="7" fill="url(#bg-wood)" />
            <rect x="0" y="0" width={W} height={H} rx="7" fill="url(#rl-sheen)" />
            <rect x="0.6" y="0.6" width={W - 1.2} height={H - 1.2} rx="6.5" fill="none" stroke="url(#rl-rim)" strokeWidth="1.2" />
            {[LX, RX].map((x) => <rect key={x} x={x} y={TOP} width={6 * PW} height={BOT - TOP} fill="url(#bg-field)" className="bg-field" />)}
            {Array.from({ length: 24 }, (_, i) => {
              const { x, top } = pointGeom(i, seat);
              const isT = targets.has(i), isSrc = sources.has(i), isSel = sel === i;
              return (
                <g key={i}>
                  <path d={tri(x, top)} fill={i % 2 ? 'url(#bg-pt-a)' : 'url(#bg-pt-b)'} className="bg-pt" />
                  {isT ? <path d={tri(x, top)} className="bg-pt-target" /> : null}
                  {(isSrc && sel === null) || isSel ? <rect x={x - PW / 2 + 1} y={top ? TOP + 0.5 : BOT - PT_H - 0.5} width={PW - 2} height={PT_H} rx="3" className={`bg-pt-src${isSel ? ' sel' : ''}`} /> : null}
                  {isT || isSrc ? (
                    <rect x={x - PW / 2} y={top ? TOP : MID} width={PW} height={top ? MID - TOP : BOT - MID} className="bg-zone"
                      role="button" tabIndex={0} aria-label={T('pointLabel', { n: numberOf(i), c: Math.abs(view.points[i]) })} onKeyDown={onKey(i)} />
                  ) : null}
                </g>
              );
            })}
            {/* bar */}
            <rect x={BAR_X} y="0" width={BAR_W} height={H} fill="url(#bg-wood)" />
            <rect x={BAR_X} y="0" width={BAR_W} height={H} fill="url(#rl-sheen)" />
            <path d={`M${BAR_X} 0 V${H} M${BAR_X + BAR_W} 0 V${H}`} className="bg-seam" />
            {[MID - 52, MID + 52].map((y) => <circle key={y} cx={BAR_X + BAR_W / 2} cy={y} r="1.6" className="bg-hinge" />)}
            {sources.has('bar') ? (
              <rect x={BAR_X + 1} y={TOP} width={BAR_W - 2} height={MID - TOP} rx="3" className={`bg-pt-src${sel === 'bar' ? ' sel' : ''}`}
                role="button" tabIndex={0} aria-label={T('barLabel')} onKeyDown={onKey('bar')} />
            ) : null}
            {/* bear-off tray */}
            <rect x={TRAY_X} y={TOP} width={TRAY_W} height={BOT - TOP} rx="2" className="bg-tray" />
            {targets.has('off') ? (
              <rect x={TRAY_X} y={MID} width={TRAY_W} height={BOT - MID} rx="2" className="bg-tray-target"
                role="button" tabIndex={0} aria-label={T('offLabel')} onKeyDown={onKey('off')} />
            ) : null}
            {[0, 1].map((s) => Array.from({ length: view.off[s] }, (_, k) => {
              const y = trayY(s === seat, k);
              return (
                <g key={`off-${s}-${k}`} ref={(e) => { if (e) chkRefs.current[`off-${s}-${k}`] = e; }}>
                  <rect x={TRAY_X + 2} y={y - 2.4} width={TRAY_W - 4} height={4.8} rx="1.6" style={{ fill: CHK[s] }} className="bg-slab" />
                  <rect x={TRAY_X + 2} y={y - 2.4} width={TRAY_W - 4} height={4.8} rx="1.6" fill="url(#rl-sheen)" />
                </g>
              );
            }))}
            {/* doubling cube */}
            {cube.enabled ? (() => {
              const cy = cube.owner === null ? MID : cube.owner === myId ? MID + 30 : MID - 30;
              const cx = BAR_X + BAR_W / 2;
              return (
                <g className={`bg-cube${cube.offeredBy ? ' offered' : ''}`} role="img" aria-label={T('cubeLabel', { v: cube.value })}>
                  <rect x={cx - 9} y={cy - 9} width="18" height="18" rx="3" className="bg-cube-body" />
                  <rect x={cx - 9} y={cy - 9} width="18" height="18" rx="3" fill="url(#rl-sheen)" />
                  <text x={cx} y={cy + 3.8} textAnchor="middle" className="bg-cube-num">{cube.value === 1 ? 64 : cube.value}</text>
                </g>
              );
            })() : null}
            {chks.filter((c) => !c.dragging).map((c) => (
              <g key={c.key} ref={(e) => { if (e) chkRefs.current[c.key] = e; }}><Checker seat={c.seat} cx={c.x} cy={c.y} /></g>
            ))}
            {chks.filter((c) => c.dragging).map((c) => (
              <g key={c.key} className="bg-lifted"><Checker seat={c.seat} cx={c.x} cy={c.y} /></g>
            ))}
          </svg>
          {dice && !over ? (
            <div className="bg-dice" style={{ left: `${diceLeftPct}%` }} role="img" aria-label={T('diceLabel', { a: dice[0], b: dice[1] })}>
              {[0, 1].map((k) => (
                <span key={k} className={`bg-die${used[k] ? ' used' : ''}`}>
                  <Dice3D value={dice[k]} rollKey={view.rollSeq} size={diceSize}
                    color={roller === myId ? 'var(--rl-c-paper)' : 'color-mix(in srgb, var(--bad) 35%, var(--rl-c-paper))'} label="" />
                </span>
              ))}
              {doublesLeft ? <span className="bg-dbl">{`x${doublesLeft}`}</span> : null}
            </div>
          ) : null}
          {(view.phase === 'gameover' || over) && lg ? (
            <div className="bg-banner rl-mat rl-plaque rl-wood-dark" role="status">
              <span className="bg-banner-t">{wonTxt}{kindTxt ? ` · ${kindTxt}` : ''}</span>
              {nextSecs != null ? <span className="bg-banner-s">{T('nextGame', { s: nextSecs })}</span> : null}
            </div>
          ) : null}
        </div>
      </div>
      <div className="bg-bar">
        <div className="bg-status" aria-live="polite">
          <div className="bg-status-main">{status}</div>
          <div className="bg-status-sub">
            {secs != null ? <span className={`bg-secs${secs <= 5 ? ' low' : ''}`}>{T('secondsLeft', { s: secs })}</span> : null}
            {view.crawford ? <span className="bg-note">{T('crawford')}</span> : null}
            <span className="bg-event">{event}</span>
          </div>
        </div>
        <div className="bg-actions">
          {answering ? (
            <>
              <button type="button" className="bg-btn rl-key" onClick={() => onMove?.({ type: 'drop' })}>{T('drop')}</button>
              <button type="button" className="bg-btn rl-key rl-key-brass" onClick={() => onMove?.({ type: 'take' })}>{T('take')}</button>
            </>
          ) : canStep ? (
            <button type="button" className="bg-btn rl-key" onClick={() => onMove?.({ type: 'undo' })} disabled={!view.canUndo}>{T('undo')}</button>
          ) : (
            <>
              {cube.enabled ? <button type="button" className="bg-btn rl-key" onClick={() => onMove?.({ type: 'double' })} disabled={!canDouble}>{T('double')}</button> : null}
              <button type="button" className="bg-btn bg-roll rl-key rl-key-brass" onClick={() => { if (canRoll) { setPending(true); onMove?.({ type: 'roll' }); } }} disabled={!canRoll}>
                {pending ? T('rolling') : T('roll')}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
