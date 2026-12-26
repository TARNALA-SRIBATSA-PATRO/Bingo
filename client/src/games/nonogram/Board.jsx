// Nonogram: squared paper. Fill or cross; drag along a row or a column to paint several cells.
import { useRef, useState } from 'react';
import PuzzleShell, { useText, fill } from '../puzzlekit/PuzzleShell.jsx';
import meta from './meta.js';
import ZoomBoard from '../../play/ZoomBoard';
import './Board.css';

const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const clueOf = (line) => {
  const out = [];
  let run = 0;
  for (const v of line) { if (v === 1) run += 1; else if (run) { out.push(run); run = 0; } }
  if (run) out.push(run);
  return out;
};

export default function Board(props) {
  const { view, onMove, disabled } = props;
  const tx = useText(meta);
  const [mode, setMode] = useState(1);
  const [drag, setDrag] = useState(null); // { from, to, v }
  const ref = useRef(null);
  if (!view) return null;
  const { n, rows, cols } = view.puzzle;
  const mine = view.mine;
  const cells = mine?.board.cells || new Array(n * n).fill(0);
  const canAct = !!mine && !disabled && view.phase === 'play' && view.progress[props.me] !== 100;

  const cellAt = (e) => {
    const r = ref.current.getBoundingClientRect();
    const c = Math.max(0, Math.min(n - 1, Math.floor((n * (e.clientX - r.left)) / r.width)));
    const row = Math.max(0, Math.min(n - 1, Math.floor((n * (e.clientY - r.top)) / r.height)));
    return row * n + c;
  };
  // The straight segment from the first cell, along whichever way the finger has gone further.
  const segment = (from, to) => {
    const dr = Math.floor(to / n) - Math.floor(from / n);
    const dc = (to % n) - (from % n);
    const across = Math.abs(dc) >= Math.abs(dr);
    const len = across ? dc : dr;
    const step = (across ? 1 : n) * Math.sign(len);
    return Array.from({ length: Math.abs(len) + 1 }, (_, k) => from + k * step);
  };
  const paint = (list, v) => {
    const changed = list.filter((i) => cells[i] !== v);
    if (changed.length) onMove({ type: 'paint', cells: changed, v });
  };
  const valueFor = (i, m) => (cells[i] === m ? 0 : m);

  const down = (e) => {
    if (!canAct || (e.button !== 0 && e.button !== 2)) return;
    const i = cellAt(e);
    ref.current.setPointerCapture(e.pointerId);
    setDrag({ from: i, to: i, v: valueFor(i, e.button === 2 ? 2 : mode) });
  };
  const move = (e) => {
    if (!drag) return;
    const to = cellAt(e);
    if (to !== drag.to) setDrag({ ...drag, to });
  };
  const up = () => {
    if (!drag) return;
    paint(segment(drag.from, drag.to), drag.v);
    setDrag(null);
  };

  const preview = new Set(drag ? segment(drag.from, drag.to) : []);
  // While dragging, the clues of the row and column under the finger light up and the run length shows.
  const curRow = drag ? Math.floor(drag.to / n) : -1;
  const curCol = drag ? drag.to % n : -1;
  const maxRow = Math.max(1, ...rows.map((c) => c.length));
  const maxCol = Math.max(1, ...cols.map((c) => c.length));
  return (
    <PuzzleShell
      {...props}
      tx={tx}
      bestKey={`nonogram:${n}`}
      className="ng"
      extra={<span className="pk-stat ng-run"><small>{tx.run}</small><b>{drag ? preview.size : '-'}</b></span>}
      controls={(
        <div className="pk-row">
          <button type="button" className={`pk-btn ng-fill${mode === 1 ? ' on' : ''}`} aria-pressed={mode === 1} onClick={() => setMode(1)}>{tx.fill}</button>
          <button type="button" className={`pk-btn ng-cross${mode === 2 ? ' on' : ''}`} aria-pressed={mode === 2} onClick={() => setMode(2)}>{tx.cross}</button>
        </div>
      )}
    >
      {/* Drag paints lines, so one finger stays with the puzzle; two fingers pan and zoom. */}
      <ZoomBoard cols={n + Math.ceil(maxRow / 2)} oneFingerPan={false} className="ng-zoom">
      <div className="ng-sheet rl-mat rl-paper" style={{ '--n': n, '--rc': maxRow, '--cc': maxCol }}>
        <span />
        <div className="ng-cols">
          {cols.map((clue, c) => {
            const done = same(clueOf(Array.from({ length: n }, (_, r) => cells[r * n + c])), clue);
            return <div key={c} className={`ng-col${done ? ' done' : ''}${c % 2 ? ' alt' : ''}${c === curCol ? ' cur' : ''}`}>{(clue.length ? clue : [0]).map((v, k) => <b key={k}>{v}</b>)}</div>;
          })}
        </div>
        <div className="ng-rows">
          {rows.map((clue, r) => {
            const done = same(clueOf(cells.slice(r * n, r * n + n)), clue);
            return <div key={r} className={`ng-row${done ? ' done' : ''}${r % 2 ? ' alt' : ''}${r === curRow ? ' cur' : ''}`}>{(clue.length ? clue : [0]).map((v, k) => <b key={k}>{v}</b>)}</div>;
          })}
        </div>
        <div
          ref={ref}
          className="ng-grid"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={() => setDrag(null)}
          onContextMenu={(e) => e.preventDefault()}
        >
          {cells.map((value, i) => {
            const v = preview.has(i) ? drag.v : value;
            const r = Math.floor(i / n);
            const c = i % n;
            return (
              <button
                key={i}
                type="button"
                tabIndex={n > 5 ? -1 : 0}
                className={`pk-cell ng-cell v${v}${(c + 1) % 5 === 0 && c < n - 1 ? ' br' : ''}${(r + 1) % 5 === 0 && r < n - 1 ? ' bb' : ''}${mine?.hint?.cells.includes(i) ? ' is-hint' : ''}`}
                aria-label={fill(tx.cell, { r: r + 1, c: c + 1, s: [tx.blank, tx.filled, tx.crossed][v] })}
                onClick={(e) => { if (e.detail === 0 && canAct) paint([i], valueFor(i, mode)); }}
              />
            );
          })}
        </div>
      </div>
      </ZoomBoard>
    </PuzzleShell>
  );
}
