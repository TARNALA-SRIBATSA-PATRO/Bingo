// Word Search board: the letter tiles, a drag selection that snaps to straight lines, the word list
// and everyone's count.
import { useEffect, useRef, useState } from 'react';
import { useLang } from '../../i18n';
import { useReal } from '../../play/real';
import { useViewSound, useGameSound } from '../../play/feel/sound';
import { haptic } from '../../utils/haptics.js';
import { line, wordAt } from '../../../../games/wordsearch/grid.js';
import { useCountdown, clockText, fill } from './clock.js';
import meta from './meta.js';
import ZoomBoard from '../../play/ZoomBoard';
import './Board.css';

// The end cell of the straight line from `start` that best follows the finger at (fx, fy), given in
// cell units.
export function snap(start, fx, fy, n) {
  const sx = (start % n) + 0.5;
  const sy = Math.floor(start / n) + 0.5;
  const dx = fx - sx;
  const dy = fy - sy;
  if (Math.hypot(dx, dy) < 0.5) return start;
  const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
  const ux = Math.round(Math.cos(a));
  const uy = Math.round(Math.sin(a));
  let len = Math.round((dx * ux + dy * uy) / (ux * ux + uy * uy));
  const room = (p, u) => (u > 0 ? n - 1 - p : u < 0 ? p : n);
  len = Math.max(0, Math.min(len, room(start % n, ux), room(Math.floor(start / n), uy)));
  return (Math.floor(start / n) + uy * len) * n + (start % n) + ux * len;
}

function sounds(p, n, sound, me) {
  if (n.found.length > p.found.length) {
    const mine = n.found[n.found.length - 1].by === me;
    sound(mine ? 'match' : 'place');
    if (mine) haptic('line');
  }
}

export default function Board({ view, me, players = [], onMove, disabled }) {
  useReal();
  const sound = useGameSound();
  useViewSound(view, (p, n, s) => sounds(p, n, s, me));
  const lang = useLang();
  const T = meta.text[lang] || meta.text.en;
  const gridRef = useRef(null);
  const drag = useRef(null);
  const [sel, setSel] = useState(null); // { from, to }
  const [anchor, setAnchor] = useState(null); // first letter chosen by tap or keyboard
  const [cursor, setCursor] = useState(0);
  const [wrong, setWrong] = useState(null);
  const wrongTimer = useRef(0);
  useEffect(() => () => clearTimeout(wrongTimer.current), []);
  const key = `${view?.startedAt}-${view?.n}`;
  useEffect(() => { setSel(null); setAnchor(null); drag.current = null; }, [key]);
  const left = useCountdown(key, view?.startedAt, view?.deadline, view?.phase === 'play');

  if (!view) return null;
  const { n, grid, mode } = view;
  const canAct = view.phase === 'play' && view.active.includes(me) && !disabled;
  const byId = Object.fromEntries(players.map((p) => [p.id, p]));
  const colour = (id) => byId[id]?.color?.solid || byId[id]?.color || 'var(--brass)';
  const found = new Map();
  for (const f of view.found) if (!found.has(f.word) || f.by === me) found.set(f.word, f);
  const words = view.words.map((text) => ({ text }));

  const submit = (from, to) => {
    if (!canAct || from === to) return;
    const word = wordAt(grid, n, words, from, to);
    const mineAlready = word && view.found.some((f) => f.word === word && (mode === 'claim' || f.by === me));
    if (word && !mineAlready) { onMove?.({ type: 'select', from, to }); return; }
    setWrong({ from, to });
    sound('miss'); haptic('alert');
    clearTimeout(wrongTimer.current);
    wrongTimer.current = setTimeout(() => setWrong(null), 350);
  };

  // Finger position in cell units, measured on the element the letters are drawn in.
  const at = (e) => {
    const r = gridRef.current.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * n, ((e.clientY - r.top) / r.height) * n];
  };
  const cellAt = (e) => {
    const [x, y] = at(e);
    const c = Math.max(0, Math.min(n - 1, Math.floor(x)));
    const r = Math.max(0, Math.min(n - 1, Math.floor(y)));
    return r * n + c;
  };
  const down = (e) => {
    if (!canAct || e.button > 0 || drag.current) return;
    e.preventDefault();
    try { gridRef.current.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
    const from = cellAt(e);
    drag.current = { id: e.pointerId, from, to: from, moved: false };
    sound('tap'); haptic('move');
    setSel({ from, to: from });
  };
  const move = (e) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    const [x, y] = at(e);
    const to = snap(d.from, x, y, n);
    if (to !== d.from) d.moved = true;
    if (to !== d.to) { d.to = to; sound('tick'); }
    setSel((s) => (s && s.to === to && s.from === d.from ? s : { from: d.from, to }));
  };
  const up = (e) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    drag.current = null;
    const [x, y] = at(e);
    const to = snap(d.from, x, y, n);
    setSel(null);
    if (to !== d.from) { setAnchor(null); submit(d.from, to); } else if (!d.moved) pick(d.from);
  };
  const cancel = () => { drag.current = null; setSel(null); };
  // Tap (or Enter) on the first letter, then on the last.
  const pick = (i) => {
    if (anchor === null) setAnchor(i);
    else if (anchor === i) setAnchor(null);
    else if (line(anchor, i, n)) { setAnchor(null); submit(anchor, i); }
    else setAnchor(i);
  };
  const keys = (e) => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (step) {
      const x = Math.max(0, Math.min(n - 1, (cursor % n) + step[0]));
      const y = Math.max(0, Math.min(n - 1, Math.floor(cursor / n) + step[1]));
      setCursor(y * n + x);
    } else if ((e.key === 'Enter' || e.key === ' ') && canAct) pick(cursor);
    else return;
    e.preventDefault();
  };

  const capsule = (from, to, cls, color, k) => (
    <line
      key={k}
      className={cls}
      style={color ? { stroke: color } : undefined}
      x1={(from % n) + 0.5}
      y1={Math.floor(from / n) + 0.5}
      x2={(to % n) + 0.5}
      y2={Math.floor(to / n) + 0.5}
    />
  );
  const lit = sel || (anchor !== null ? { from: anchor, to: anchor } : null);
  const litCells = new Set(lit ? line(lit.from, lit.to, n) : []);
  const hinted = new Set(view.hints || []);
  const solo = view.players.length === 1;
  const order = [me, ...view.players.filter((id) => id !== me)].filter((id) => view.players.includes(id));
  const missed = view.answers ? view.answers.filter((a) => !found.has(a.word)) : [];

  return (
    <div className={`ws${view.lang === 'hi' ? ' is-hi' : ''}`}>
      <div className="ws-top">
        <span className="ws-mode">{T[mode]}</span>
        <ul className="ws-scores">
          {order.map((id) => (
            <li key={id} style={{ '--pc': colour(id) }} className={view.active.includes(id) ? '' : 'is-gone'}>
              <span className="ws-dot" />
              <span className="ws-rn">{id === me ? T.you : byId[id]?.name}</span>
              <b>{view.counts[id] || 0}</b>
            </li>
          ))}
        </ul>
        <span className="ws-clock" aria-label={T.time}>{view.phase === 'play' ? clockText(left) : '0:00'}</span>
        {solo && view.phase === 'play' ? (
          <button type="button" className="ws-hint" onClick={() => onMove?.({ type: 'hint' })} disabled={!canAct || !view.hintsLeft}>
            {fill(T.hint, { n: view.hintsLeft || 0 })}
          </button>
        ) : null}
      </div>

      <ul className="ws-words" aria-label={T.words}>
        {view.words.map((wd) => {
          const f = found.get(wd);
          return <li key={wd} className={f ? 'is-found' : ''} style={f ? { '--pc': colour(f.by) } : undefined}>{wd}</li>;
        })}
      </ul>

      <div className="ws-wrap">
        {/* Drag selects words, so one finger stays with the grid; two fingers pan and zoom. */}
        <ZoomBoard cols={n} oneFingerPan={false}>
        <div className="ws-board rl-mat rl-wood rl-bevel">
          <div
            ref={gridRef}
            className="ws-grid"
            style={{ '--n': n }}
            tabIndex={0}
            role="application"
            aria-label={`${T.grid}. ${fill(T.cell, { r: Math.floor(cursor / n) + 1, c: (cursor % n) + 1, l: grid[cursor] })}`}
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={cancel}
            onKeyDown={keys}
          >
            {grid.map((letter, i) => (
              <span key={i} data-i={i} className={`ws-cell${litCells.has(i) ? ' is-lit' : ''}${hinted.has(i) ? ' is-hint' : ''}${cursor === i ? ' is-cursor' : ''}`}>{letter}</span>
            ))}
            <svg className="ws-lines" viewBox={`0 0 ${n} ${n}`} aria-hidden="true">
              {view.found.map((f) => capsule(f.from, f.to, 'ws-found', colour(f.by), `${f.word}-${f.by}`))}
              {missed.map((a) => capsule(a.from, a.to, 'ws-missed', null, a.word))}
              {sel && capsule(sel.from, sel.to, 'ws-sel', null, 'sel')}
              {wrong && capsule(wrong.from, wrong.to, 'ws-wrong', null, 'wrong')}
            </svg>
          </div>
        </div>
        </ZoomBoard>
      </div>
    </div>
  );
}
