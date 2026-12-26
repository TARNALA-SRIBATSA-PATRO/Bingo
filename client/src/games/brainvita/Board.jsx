// Brainvita board: a round wooden board with carved holes, glass marbles and a gutter round the rim
// where jumped marbles roll. Tap a marble then a hole, or drag it there. Alone: undo, start again,
// hint and a best result kept on this device. In a race: your board, and the others' counts.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n/index.js';
import { useReal, Marble, Pit, TexturePattern, hopAlong, dropIn, knock, calm } from '../../play/real';
import { useViewSound, play } from '../../play/feel/sound';
import { haptic } from '../../utils/haptics';
import { SHAPES, legalJumps } from '../../../../games/brainvita/shapes.js';
import { hint, lineMove } from '../../../../games/brainvita/solver.js';
import POLICY from '../../../../games/brainvita/policy.json';
import meta from './meta.js';
import './Board.css';

const P = 100; // board units per hole spacing
const BEST_KEY = 'khelo_brainvita_v1';
const fill = (str, vars) => String(str).replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k])));
const fmt = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

function readBest() {
  try { return JSON.parse(localStorage.getItem(BEST_KEY) || '{}') || {}; } catch { return {}; }
}

function geometry(shape) {
  const play_ = (shape.reach + 0.4) * P; // playing field
  const track = play_ + 18; // middle of the gutter
  const rim = track + 24; // outer edge
  return { field: play_, track, rim, view: rim + 6, at: shape.pos.map(([x, y]) => [x * P, y * P]) };
}

// Where the k-th jumped marble comes to rest: filling the gutter from the bottom, side by side.
function gutterSpot(k, track) {
  const step = 31 / track;
  const a = Math.PI / 2 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * step;
  return [Math.cos(a) * track, Math.sin(a) * track];
}

// Time on the clock, measured against the server (clockSkew). Falls back to counting from now
// when the start time is not usable (tutorial replays).
function useClock(view, clockSkew, running) {
  const base = useRef({ key: null, start: 0 });
  if (base.current.key !== view.startedAt) {
    const now = Date.now();
    let start = view.startedAt - (clockSkew || 0);
    if (start > now + 2000 || now - start > 24 * 3600 * 1000) start = now;
    base.current = { key: view.startedAt, start };
  }
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return undefined;
    setNow(Date.now());
    const i = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(i);
  }, [running, view.startedAt]);
  return Math.max(0, now - base.current.start);
}

export default function Board({ view, me, players, onMove, disabled, clockSkew }) {
  useReal();
  useViewSound(view, tableSounds);
  const lang = useLang();
  const t = meta.text[lang] || meta.text.en;
  const shape = SHAPES[view.opts.board];
  const geo = useMemo(() => geometry(shape), [shape]);
  const mine = view.mine;
  // A spectator has no board of their own: show the untouched start.
  const cells = mine ? mine.cells : shape.holes.map((_, i) => (i === view.startHole ? '0' : '1')).join('');
  const removed = mine ? mine.moves : 0;
  const live = !!mine && !view.over && !mine.done && !disabled;
  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);

  const [sel, setSel] = useState(null);
  const [drag, setDrag] = useState(null); // { from, x, y }
  const [pending, setPending] = useState(null); // jump sent, view not back yet
  const [tip, setTip] = useState(null); // { from, to, left, solved }
  const [thinking, setThinking] = useState(false);
  const svgRef = useRef(null);
  const marbleRefs = useRef(new Map());
  const gutterRefs = useRef(new Map());
  const press = useRef(null);
  const dropped = useRef(false);
  const touched = useRef(false);
  const prev = useRef({ cells, removed });

  const moves = useMemo(() => (live ? legalJumps(shape, cells) : []), [live, shape, cells]);
  const movable = useMemo(() => new Set(moves.map((j) => j.from)), [moves]);
  const held = drag ? drag.from : sel;
  const targets = useMemo(() => new Set(moves.filter((j) => j.from === held).map((j) => j.to)), [moves, held]);

  // Motion for what just changed: hop and roll for a jump, a drop for a marble put back.
  useLayoutEffect(() => {
    const p = prev.current;
    if (p.cells === cells) return;
    prev.current = { cells, removed };
    setSel(null);
    setDrag(null);
    setPending(null);
    setTip(null);
    press.current = null;
    const byHand = dropped.current;
    dropped.current = false;
    if (removed === p.removed + 1 && mine?.last) {
      const [from, to] = mine.last;
      const [fx, fy] = geo.at[from];
      const [tx, ty] = geo.at[to];
      if (!byHand) hopAlong(marbleRefs.current.get(to), [{ x: fx - tx, y: fy - ty }], { hop: 45, stepMs: 300 });
      const el = gutterRefs.current.get(removed - 1);
      if (el && !calm()) {
        const [gx, gy] = gutterSpot(removed - 1, geo.track);
        const ox = (fx + tx) / 2 - gx;
        const oy = (fy + ty) / 2 - gy;
        el.style.transformBox = 'fill-box';
        el.style.transformOrigin = '50% 50%';
        el.animate([
          { transform: `translate(${ox}px, ${oy}px) rotate(0deg)` },
          { transform: `translate(${ox * 0.45}px, ${oy * 0.45}px) rotate(200deg)`, offset: 0.5 },
          { transform: 'translate(0px, 0px) rotate(360deg)' },
        ], { duration: 620, delay: byHand ? 0 : 160, easing: 'cubic-bezier(0.45, 0.05, 0.35, 1)', fill: 'backwards' });
      }
    } else if (removed === p.removed - 1) {
      for (let i = 0; i < cells.length; i++) {
        if (cells[i] === '1' && p.cells[i] === '0') dropIn(marbleRefs.current.get(i), { from: -50, duration: 340 });
      }
    }
  }, [cells, removed, mine, geo]);

  // A refused or lost move must not leave the marble drawn where it was never accepted.
  useEffect(() => {
    if (!pending) return undefined;
    const i = setTimeout(() => setPending(null), 2500);
    return () => clearTimeout(i);
  }, [pending]);

  // ---- clock and best result --------------------------------------------------------------
  const running = !view.over && !(mine && (view.solo ? mine.stuck : mine.done));
  const elapsed = useClock(view, clockSkew, running);
  const shownMs = view.over && view.finishedAt !== null ? view.finishedAt - view.startedAt : elapsed;
  const remaining = view.endsAt === null ? 0 : Math.max(0, view.durationMs - elapsed);
  const bestKey = `${view.opts.board}:${view.opts.start}`;
  const [best, setBest] = useState(() => readBest()[bestKey] || null);
  const ended = view.solo && !!mine && (mine.stuck || view.over);
  useEffect(() => {
    if (!ended || !touched.current) return;
    const entry = { left: mine.left, perfect: mine.rating === 'genius', ms: Math.round(shownMs) };
    const all = readBest();
    const old = all[bestKey];
    const better = !old || entry.left < old.left || (entry.left === old.left && (entry.perfect > old.perfect || (entry.perfect === old.perfect && entry.ms < old.ms)));
    if (!better) return;
    all[bestKey] = entry;
    try { localStorage.setItem(BEST_KEY, JSON.stringify(all)); } catch { /* private mode */ }
    setBest(entry);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recorded once, when the board stops
  }, [ended]);

  // ---- input -------------------------------------------------------------------------------
  const send = useCallback((move) => {
    touched.current = true;
    setTip(null);
    onMove(move);
  }, [onMove]);

  const jump = useCallback((from, to, byHand) => {
    dropped.current = byHand;
    setSel(null);
    setPending({ from, to });
    send({ type: 'jump', from, to });
  }, [send]);

  const toBoard = (e) => {
    const m = svgRef.current?.getScreenCTM();
    if (!m) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return [p.x, p.y];
  };
  // The nearest of the given holes within `reach` hole spacings of a point.
  const nearest = (pt, holes, reach) => {
    let hit = null;
    let d = reach * P;
    for (const i of holes) {
      const dd = Math.hypot(pt[0] - geo.at[i][0], pt[1] - geo.at[i][1]);
      if (dd <= d) { d = dd; hit = i; }
    }
    return hit;
  };
  const tapHole = (i) => {
    if (targets.has(i) && sel !== null) { jump(sel, i, false); return; }
    if (movable.has(i)) { setSel(sel === i ? null : i); play('tap'); return; }
    setSel(null);
    if (cells[i] === '1') knock(marbleRefs.current.get(i), { dx: 7, dy: 0 });
  };

  const onDown = (e) => {
    if (!live || pending || press.current || e.button > 0) return;
    const pt = toBoard(e);
    if (!pt) return;
    // Holes that matter right now win a near miss, so small screens stay forgiving.
    const useful = [...movable, ...(sel !== null ? targets : [])];
    let i = nearest(pt, useful, 0.6);
    if (i === null) i = nearest(pt, shape.holes.keys(), 0.55);
    if (i === null) { setSel(null); return; }
    e.preventDefault();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
    press.current = { id: e.pointerId, hole: i, x: e.clientX, y: e.clientY, dragging: false, wasSel: sel === i };
    if (movable.has(i)) setSel(i);
  };
  const onMovePointer = (e) => {
    const s = press.current;
    if (!s || s.id !== e.pointerId || !movable.has(s.hole)) return;
    if (!s.dragging && Math.hypot(e.clientX - s.x, e.clientY - s.y) < 7) return;
    const pt = toBoard(e);
    if (!pt) return;
    if (!s.dragging) { s.dragging = true; play('tap'); }
    setDrag({ from: s.hole, x: pt[0], y: pt[1] });
  };
  const onUp = (e) => {
    const s = press.current;
    if (!s || s.id !== e.pointerId) return;
    press.current = null;
    if (s.dragging) {
      setDrag(null);
      const pt = toBoard(e);
      const to = pt && nearest(pt, moves.filter((j) => j.from === s.hole).map((j) => j.to), 0.7);
      if (to !== null && to !== undefined) jump(s.hole, to, true);
      return;
    }
    if (movable.has(s.hole)) { if (s.wasSel) setSel(null); else play('tap'); return; }
    tapHole(s.hole);
  };
  const onCancel = () => { press.current = null; setDrag(null); };
  const onKey = (e, i) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    if (live && !pending) tapHole(i);
  };

  const askHint = () => {
    setThinking(true);
    // Let the button repaint before the search.
    setTimeout(() => {
      const line = POLICY.boards[view.opts.board].line[view.startHole];
      const next = lineMove(shape, line, view.startHole, cells, removed);
      const found = next
        ? { jump: next, solved: true }
        : hint(shape, cells, { target: view.finish < 0 ? null : view.finish, w: POLICY.w });
      if (prev.current.cells === cells && found.jump) setTip({ from: found.jump.from, to: found.jump.to, left: found.left, solved: found.solved && view.best === 1 });
      setThinking(false);
    }, 30);
  };

  // ---- drawing -------------------------------------------------------------------------------
  const shownCells = pending ? cells.split('').map((c, i) => (i === pending.from ? '0' : i === pending.to ? '1' : c)).join('') : cells;
  const marbleHoles = [...shape.holes.keys()].filter((i) => shownCells[i] === '1' && !(drag && drag.from === i));
  // The marble that just landed is drawn last, so it hops over the others.
  const lastTo = mine?.last ? mine.last[1] : null;
  marbleHoles.sort((a, b) => (a === lastTo ? 1 : 0) - (b === lastTo ? 1 : 0));

  const others = view.players.filter((id) => id !== me);
  const nameOf = (id) => byId[id]?.name || '';
  let message = '';
  if (view.over && !view.solo) {
    const w = view.winners;
    message = w.length !== 1 ? t.draw : w[0] === me ? t.won : fill(t.lost, { name: nameOf(w[0]) });
    if (mine) message = `${message}. ${t[mine.rating]}`;
  } else if (mine && (view.over || mine.stuck || mine.done)) {
    message = `${mine.stuck ? t.stuck : ''}${mine.stuck ? '. ' : ''}${t[mine.rating]}`;
    if (!view.solo && !view.over) message = `${message}. ${t.waiting}`;
  } else if (tip) {
    message = tip.solved ? t.hintShown : fill(t.hintFar, { n: tip.left });
  } else if (live) {
    message = t.pick;
  }

  return (
    <div className="bv-root">
      <div className="bv-head">
        <div className="bv-stats">
          <span><small>{t.marbles}</small><b className="bv-left">{mine ? mine.left : shape.n - 1}</b></span>
          <span><small>{t.jumps}</small><b>{removed}</b></span>
          {view.endsAt === null
            ? <span><small>{t.time}</small><b>{fmt(shownMs)}</b></span>
            : <span className={remaining < 30000 && !view.over ? 'is-low' : ''}><small>{t.timeLeft}</small><b role="timer">{fmt(view.over ? 0 : remaining)}</b></span>}
        </div>
        {view.solo ? (
          <p className="bv-best">{best ? fill(t.best, { n: best.left, t: fmt(best.ms) }) : fill(t.noBest, { n: view.best })}</p>
        ) : (
          <ul className="bv-others">
            {others.map((id) => {
              const b = view.boards[id];
              return (
                <li key={id} style={{ '--pc': byId[id]?.color }}>
                  <i aria-hidden="true" />
                  <span className="bv-name">{nameOf(id)}</span>
                  <b>{b.left}</b>
                  <small>{b.gone ? t.left : b.done ? t.done : `${t.jumps} ${b.moves}`}</small>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="bv-stage">
        <svg
          ref={svgRef}
          className="bv-board"
          viewBox={`${-geo.view} ${-geo.view} ${geo.view * 2} ${geo.view * 2}`}
          role="group"
          aria-label={t.board}
          onPointerDown={onDown}
          onPointerMove={onMovePointer}
          onPointerUp={onUp}
          onPointerCancel={onCancel}
          onDragStart={(e) => e.preventDefault()}
        >
          <defs>
            <TexturePattern id="bv-grain" name="grain" tile={260} />
          </defs>
          <circle cx="6" cy="8" r={geo.rim - 2} fill="url(#rl-contact)" />
          <circle r={geo.rim} className="bv-wood" />
          <circle r={geo.rim} fill="url(#bv-grain)" />
          <circle r={geo.rim} fill="url(#rl-sheen)" />
          <circle r={geo.rim - 3} fill="none" stroke="url(#rl-rim)" strokeWidth="6" />
          <circle r={geo.track} fill="none" className="bv-gutter" strokeWidth="33" />
          <circle r={geo.track + 15} fill="none" stroke="url(#rl-rim)" strokeWidth="4" />
          <circle r={geo.track - 15} fill="none" stroke="url(#rl-rim-in)" strokeWidth="4" />

          {geo.at.map(([x, y], i) => (
            <Pit key={i} cx={x} cy={y} r={31} />
          ))}
          {geo.at.map(([x, y], i) => (targets.has(i) && !pending ? <circle key={i} className="bv-target" cx={x} cy={y} r={38} /> : null))}
          {tip && <circle className="bv-hint" cx={geo.at[tip.to][0]} cy={geo.at[tip.to][1]} r={41} />}
          {held !== null && <circle className="bv-held" cx={geo.at[held][0]} cy={geo.at[held][1]} r={42} />}

          {Array.from({ length: removed }, (_, k) => {
            const [x, y] = gutterSpot(k, geo.track);
            return (
              <g key={k} ref={(el) => { if (el) gutterRefs.current.set(k, el); else gutterRefs.current.delete(k); }}>
                <Marble cx={x} cy={y} r={14} color="var(--info)" />
              </g>
            );
          })}

          {marbleHoles.map((i) => (
            <g key={i} ref={(el) => { if (el) marbleRefs.current.set(i, el); else marbleRefs.current.delete(i); }}>
              <Marble cx={geo.at[i][0]} cy={geo.at[i][1]} r={held === i && !drag ? 39 : 36} color="var(--info)" />
            </g>
          ))}
          {tip && <circle className="bv-hint" cx={geo.at[tip.from][0]} cy={geo.at[tip.from][1]} r={41} />}
          {drag && (
            <g className="bv-drag">
              <ellipse cx={drag.x + 16} cy={drag.y + 30} rx="40" ry="30" fill="url(#rl-contact)" />
              <Marble cx={drag.x} cy={drag.y} r={42} color="var(--info)" shadow={false} />
            </g>
          )}

          {geo.at.map(([x, y], i) => (
            <circle
              key={i}
              className="bv-hole"
              cx={x}
              cy={y}
              r={46}
              role="button"
              tabIndex={live && (movable.has(i) || targets.has(i)) ? 0 : -1}
              aria-label={`${fill(t.hole, { n: i + 1 })}, ${shownCells[i] === '1' ? t.marble : t.empty}`}
              aria-pressed={sel === i}
              onKeyDown={(e) => onKey(e, i)}
            />
          ))}
        </svg>
      </div>

      <p className="bv-msg" role="status" aria-live="polite">{message}</p>

      {view.solo && !!mine && (
        // Kept (hidden) when the game ends, so the board does not grow.
        <div className="bv-tools" style={view.over ? { visibility: 'hidden' } : undefined}>
          <button type="button" className="btn btn-secondary rl-key bv-undo" onClick={() => send({ type: 'undo' })} disabled={disabled || !removed}>{t.undo}</button>
          <button type="button" className="btn btn-secondary rl-key bv-restart" onClick={() => send({ type: 'restart' })} disabled={disabled || !removed}>{t.restart}</button>
          {mine.stuck
            ? <button type="button" className="btn btn-primary rl-key bv-end" onClick={() => send({ type: 'done' })} disabled={disabled}>{t.end}</button>
            : <button type="button" className="btn btn-primary rl-key bv-tip" onClick={askHint} disabled={disabled || thinking}>{thinking ? t.thinking : t.hint}</button>}
        </div>
      )}
    </div>
  );
}

// A click when a marble lands, a clack as the jumped one drops into the gutter.
function tableSounds(p, n, sound) {
  if (!p.mine || !n.mine) return;
  if (n.mine.moves === p.mine.moves + 1) {
    sound('place');
    haptic('move');
    setTimeout(() => sound('tick'), 520);
  } else if (n.mine.moves < p.mine.moves) sound('drop');
}
