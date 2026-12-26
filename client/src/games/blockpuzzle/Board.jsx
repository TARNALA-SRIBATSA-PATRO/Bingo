// Block Puzzle: wooden blocks on a tray. Drag a piece onto the board (a faint copy shows exactly where
// it will land), or tap a piece and then tap the board.
import { useEffect, useRef, useState } from 'react';
import PuzzleShell, { useText, fill } from '../puzzlekit/PuzzleShell.jsx';
import { saveBest } from '../puzzlekit/best.js';
import { N, SHAPES, fits, drop } from '../../../../games/blockpuzzle/pieces.js';
import meta from './meta.js';
import './Board.css';

const WOOD = ['', 'rl-wood-light', 'rl-wood', 'rl-wood-dark', 'rl-brass'];
const sizeOf = (shape) => SHAPES[shape].reduce(([h, w], [r, c]) => [Math.max(h, r + 1), Math.max(w, c + 1)], [0, 0]);

function Piece({ shape }) {
  const [h, w] = sizeOf(shape);
  return (
    <span className="bp-piece" style={{ '--w': w, '--h': h }}>
      {SHAPES[shape].map(([r, c]) => <i key={`${r}-${c}`} className={`bp-block rl-mat ${WOOD[1 + (shape % 4)]}`} style={{ gridRow: r + 1, gridColumn: c + 1 }} />)}
    </span>
  );
}

export default function Board(props) {
  const { view, onMove, disabled } = props;
  const tx = useText(meta);
  const [picked, setPicked] = useState(null);
  const [drag, setDrag] = useState(null); // { slot, x, y, cell, at: [r, c] | null }
  const root = useRef(null);
  const grid = useRef(null);
  const press = useRef(null);
  // Leaving a stuck game without ending it still keeps the score.
  const unsaved = useRef(0);
  unsaved.current = view?.mine?.stuck && view.phase === 'play' && !disabled ? view.progress[props.me] : 0;
  useEffect(() => () => { if (unsaved.current) saveBest('blockpuzzle', { score: unsaved.current }); }, []);
  if (!view) return null;
  const mine = view.mine;
  const board = mine?.board || { cells: new Array(N * N).fill(0), tray: [null, null, null] };
  const canAct = !!mine && !disabled && view.phase === 'play' && view.status[props.me] === 'playing';
  const hint = mine?.hint;

  const place = (slot, r, c) => {
    const shape = board.tray[slot];
    if (!canAct || shape === null || !fits(board.cells, shape, r, c)) return;
    onMove({ type: 'place', slot, r, c });
    setPicked(null);
  };
  // Where the dragged piece is: its top left follows the finger (held above it on touch screens), and
  // snaps to the nearest cell of the board as measured on screen.
  const locate = (e, slot) => {
    const shape = board.tray[slot];
    const g = grid.current.getBoundingClientRect();
    const host = root.current.parentElement.getBoundingClientRect(); // the stage holds the floating piece
    const cell = g.width / N;
    const [h, w] = sizeOf(shape);
    const left = e.clientX - (w * cell) / 2;
    const top = e.pointerType === 'mouse' ? e.clientY - (h * cell) / 2 : e.clientY - h * cell - 36;
    const r = Math.round((top - g.top) / cell);
    const c = Math.round((left - g.left) / cell);
    return { slot, x: left - host.left, y: top - host.top, cell, at: fits(board.cells, shape, r, c) ? [r, c] : null };
  };
  const down = (slot) => (e) => {
    if (!canAct || board.tray[slot] === null || e.button > 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    press.current = { slot, x: e.clientX, y: e.clientY, moved: false };
  };
  const move = (e) => {
    const p = press.current;
    if (!p) return;
    if (!p.moved && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 8) return;
    p.moved = true;
    setPicked(null);
    setDrag(locate(e, p.slot));
  };
  const up = (e) => {
    const p = press.current;
    press.current = null;
    setDrag(null);
    if (!p) return;
    if (!p.moved) { setPicked((v) => (v === p.slot ? null : p.slot)); return; }
    const d = locate(e, p.slot);
    if (d.at) place(p.slot, d.at[0], d.at[1]);
  };

  // The faint copy, and the lines it would complete.
  const ghost = new Map();
  let full = { rows: [], cols: [] };
  const show = drag?.at ? { slot: drag.slot, r: drag.at[0], c: drag.at[1] } : hint && !drag ? hint : null;
  if (show && board.tray[show.slot] !== null && fits(board.cells, board.tray[show.slot], show.r, show.c)) {
    const shape = board.tray[show.slot];
    for (const [r, c] of SHAPES[shape]) ghost.set((show.r + r) * N + show.c + c, 1 + (shape % 4));
    full = drop(board.cells, shape, show.r, show.c);
  }

  const tapCell = (i) => {
    if (picked === null || board.tray[picked] === null) return;
    const [h, w] = sizeOf(board.tray[picked]);
    place(picked, Math.floor(i / N) - Math.floor((h - 1) / 2), (i % N) - Math.floor((w - 1) / 2));
  };

  return (
    <PuzzleShell
      {...props}
      tx={tx}
      bestKey="blockpuzzle"
      className="bp"
      extra={<span className="pk-stat"><small>{tx.combo}</small><b>{board.combo > 1 ? `x${board.combo}` : '-'}</b></span>}
      controls={(
        <div className="bp-tray rl-mat rl-wood-dark">
          {board.tray.map((shape, slot) => (
            <button
              key={slot}
              type="button"
              className={`bp-slot${picked === slot || hint?.slot === slot ? ' on' : ''}${drag?.slot === slot ? ' away' : ''}${shape !== null && canAct && !board.cells.some((_, i) => fits(board.cells, shape, Math.floor(i / N), i % N)) ? ' stuck' : ''}`}
              aria-label={fill(tx.piece, { n: slot + 1 })}
              disabled={!canAct || shape === null}
              onPointerDown={down(slot)}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={() => { press.current = null; setDrag(null); }}
              onClick={(e) => { if (e.detail === 0) setPicked((v) => (v === slot ? null : slot)); }}
            >
              {shape !== null ? <Piece shape={shape} /> : null}
            </button>
          ))}
        </div>
      )}
    >
      <div className="bp-wrap" ref={root}>
        <div className="bp-frame rl-mat rl-wood">
          <div className="bp-grid" ref={grid}>
            {board.cells.map((v, i) => {
              const r = Math.floor(i / N);
              const clearing = full.rows.includes(r) || full.cols.includes(i % N);
              return (
                <button
                  key={i}
                  type="button"
                  tabIndex={picked === null ? -1 : 0}
                  className={`pk-cell bp-cell${v ? ` full rl-mat ${WOOD[v]}` : ''}${ghost.has(i) ? ` ghost rl-mat ${WOOD[ghost.get(i)]}` : ''}${clearing ? ' clearing' : ''}`}
                  aria-label={fill(tx.cell, { r: r + 1, c: (i % N) + 1 })}
                  onClick={() => tapCell(i)}
                />
              );
            })}
          </div>
        </div>
      </div>
      {canAct && mine.stuck ? (
        <div className="bp-over" role="alertdialog" aria-label={tx.noMoves}>
          <b>{tx.noMoves}</b>
          <button type="button" className="pk-btn on" disabled={!mine.canUndo} onClick={() => onMove({ type: 'undo' })}>{tx.undoLast}</button>
          <button type="button" className="pk-btn" onClick={() => onMove({ type: 'resign' })}>{tx.endGame}</button>
        </div>
      ) : null}
      {drag && board.tray[drag.slot] !== null ? (
        <span className="bp-float" style={{ left: drag.x, top: drag.y, '--u': `${drag.cell}px` }}><Piece shape={board.tray[drag.slot]} /></span>
      ) : null}
    </PuzzleShell>
  );
}
