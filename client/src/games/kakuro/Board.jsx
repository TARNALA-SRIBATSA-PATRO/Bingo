// Kakuro: a printed puzzle on card, a number pad and private pencil notes. The digit sets that can make
// each run through the selected cell are listed above the pad, as in most kakuro apps.

const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const setText = (mask) => DIGITS.filter((d) => mask & (1 << (d - 1))).join('');

// The digit sets that still fit a run, given the digits already written in it (repeats fit nothing).
function runSets(run, cells) {
  let have = 0;
  for (const i of run.cells) if (cells[i]) have |= 1 << (cells[i] - 1);
  return combos(run.cells.length, run.sum).filter((m) => (m & have) === have);
}
import { useEffect, useRef, useState } from 'react';
import PuzzleShell, { useText, fill } from '../puzzlekit/PuzzleShell.jsx';
import { combos } from '../../../../games/kakuro/solver.js';
import meta from './meta.js';
import './Board.css';

export default function Board(props) {
  const { view, onMove, disabled } = props;
  const tx = useText(meta);
  const [sel, setSel] = useState(null);
  const [noteMode, setNoteMode] = useState(false);
  const [notes, setNotes] = useState({}); // cell -> bit mask, this screen only
  const game = view?.startedAt;
  useEffect(() => { setSel(null); setNotes({}); setNoteMode(false); }, [game]);
  const keys = useRef(null);
  useEffect(() => {
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName)) return;
      if (/^[1-9]$/.test(e.key)) keys.current?.(Number(e.key));
      else if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') keys.current?.(0);
      else if (e.key.startsWith('Arrow') && keys.current?.step?.(e.key)) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  if (!view) return null;
  const { n, open, runs } = view.puzzle;
  const mine = view.mine;
  const cells = mine?.board.cells || new Array(n * n).fill(0);
  const canAct = !!mine && !disabled && view.phase === 'play' && view.progress[props.me] !== 100;
  const hint = mine?.hint;
  const active = hint ? hint.i : sel;

  const press = (d) => {
    if (!canAct || active === null) return;
    if (noteMode && d) {
      if (!cells[active]) setNotes((o) => ({ ...o, [active]: (o[active] || 0) ^ (1 << d) }));
      return;
    }
    if (!d) setNotes((o) => ({ ...o, [active]: 0 }));
    else {
      // A digit written in a run is no longer a possibility for the other cells of that run.
      const peers = runs.filter((r) => r.cells.includes(active)).flatMap((r) => r.cells);
      setNotes((o) => {
        const next = { ...o, [active]: 0 };
        for (const i of peers) if (next[i]) next[i] &= ~(1 << d);
        return next;
      });
    }
    if (cells[active] !== d) onMove({ type: 'set', i: active, d });
  };
  // Arrow keys move the selection to the next white cell that way.
  press.step = (key) => {
    const [dr, dc] = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[key] || [0, 0];
    if (!dr && !dc) return false;
    const from = sel ?? open.findIndex(Boolean);
    let r = Math.floor(from / n);
    let c = from % n;
    for (;;) {
      r += dr; c += dc;
      if (r < 0 || c < 0 || r >= n || c >= n) return true;
      if (open[r * n + c]) { setSel(r * n + c); return true; }
    }
  };
  keys.current = press;

  const sums = {}; // black cell -> { across, down }
  const inRun = new Set();
  const bad = new Set();
  for (const run of runs) {
    const head = run.cells[0] - (run.across ? 1 : n);
    (sums[head] ||= {})[run.across ? 'across' : 'down'] = run.sum;
    const digits = run.cells.map((i) => cells[i]);
    const total = digits.reduce((a, b) => a + b, 0);
    run.cells.forEach((i, k) => {
      if (digits[k] && digits.indexOf(digits[k]) !== digits.lastIndexOf(digits[k])) bad.add(i);
      if (total > run.sum || (digits.every(Boolean) && total !== run.sum)) bad.add(i);
    });
    if (active !== null && run.cells.includes(active)) run.cells.forEach((i) => inRun.add(i));
  }
  const helper = active === null ? [] : runs.filter((r) => r.cells.includes(active)).map((run) => {
    const sets = runSets(run, cells);
    const list = sets.length ? sets.slice(0, 6).map(setText).join(' ') + (sets.length > 6 ? ` +${sets.length - 6}` : '') : tx.none;
    return fill(run.across ? tx.across : tx.down, { sum: run.sum, len: run.cells.length, list });
  });

  return (
    <PuzzleShell
      {...props}
      tx={tx}
      bestKey={`kakuro:${view.options.difficulty}`}
      className="kk"
      controls={(
        <>
        <p className="kk-combos" aria-live="polite">{helper.length ? helper.map((t) => <span key={t}>{t}</span>) : <span>{tx.pick}</span>}</p>
        <div className="kk-pad">
          {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => (
            <button key={d} type="button" className="pk-btn kk-key" disabled={!canAct} aria-label={fill(tx.digit, { d })} onClick={() => press(d)}>{d}</button>
          ))}
          <button type="button" className="pk-btn kk-erase" disabled={!canAct} onClick={() => press(0)}>{tx.erase}</button>
          <button type="button" className={`pk-btn kk-notes-btn${noteMode ? ' on' : ''}`} aria-pressed={noteMode} onClick={() => setNoteMode((v) => !v)}>{tx.notes}</button>
        </div>
        </>
      )}
    >
      <div className="kk-grid rl-mat rl-paper" style={{ '--n': n }}>
        {open.map((o, i) => {
          if (!o) {
            const s = sums[i];
            return (
              <div key={i} className={`kk-block${s ? ' has' : ''}`}>
                {s?.across ? <b className="across">{s.across}</b> : null}
                {s?.down ? <b className="down">{s.down}</b> : null}
              </div>
            );
          }
          const d = cells[i];
          return (
            <button
              key={i}
              type="button"
              className={`pk-cell kk-cell${active === i ? ' sel' : ''}${inRun.has(i) ? ' run' : ''}${bad.has(i) ? ' bad' : ''}${hint?.i === i ? ' is-hint' : ''}`}
              aria-label={fill(tx.cell, { r: Math.floor(i / n), c: i % n, v: d || tx.blank })}
              onClick={() => setSel(i)}
            >
              {d ? <span className="kk-digit">{d}</span> : notes[i] ? (
                <span className="kk-notes">{[1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => <i key={k}>{notes[i] & (1 << k) ? k : ''}</i>)}</span>
              ) : null}
              {hint?.i === i && !d ? <span className="kk-ghost">{hint.d}</span> : null}
            </button>
          );
        })}
      </div>
    </PuzzleShell>
  );
}
