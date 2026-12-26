// Tower of Hanoi: turned wooden discs on brass pegs. Drag the top disc, or tap a peg then another (keys
// 1, 2 and 3 work as taps). While a disc is lifted the pegs it may go to are marked; a move onto a smaller
// disc is stopped here with a short note instead of being sent.

const legal = (pegs, a, b) => a !== b && pegs[a].length > 0 && (!pegs[b].length || pegs[b][pegs[b].length - 1] > pegs[a][pegs[a].length - 1]);
import { useEffect, useRef, useState } from 'react';
import PuzzleShell, { useText, fill } from '../puzzlekit/PuzzleShell.jsx';
import meta from './meta.js';
import './Board.css';

export default function Board(props) {
  const { view, onMove, disabled } = props;
  const tx = useText(meta);
  const [from, setFrom] = useState(null);
  const [drag, setDrag] = useState(null); // { peg, dx, dy }
  const [refused, setRefused] = useState(null); // peg that just refused a disc
  const start = useRef(null);
  const keys = useRef(null);
  useEffect(() => {
    if (refused === null) return undefined;
    const id = setTimeout(() => setRefused(null), 1600);
    return () => clearTimeout(id);
  }, [refused]);
  useEffect(() => {
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName)) return;
      if (/^[1-3]$/.test(e.key)) keys.current?.(Number(e.key) - 1);
      else if (e.key === 'Escape') keys.current?.(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  if (!view) return null;
  const { discs, best } = view.puzzle;
  const mine = view.mine;
  const pegs = mine?.board.pegs || [[], [], []];
  const canAct = !!mine && !disabled && view.phase === 'play';
  const hint = mine?.hint;

  const pegAt = (el, x) => {
    const r = el.getBoundingClientRect();
    return Math.max(0, Math.min(2, Math.floor((3 * (x - r.left)) / r.width)));
  };
  const act = (a, b) => {
    if (a === b || !pegs[a].length) return;
    if (!legal(pegs, a, b)) { setRefused(b); return; }
    setRefused(null);
    onMove({ type: 'move', from: a, to: b });
  };
  const tapPeg = (p) => {
    if (!canAct) return;
    if (p < 0) { setFrom(null); return; }
    if (from === null) { if (pegs[p].length) setFrom(p); return; }
    act(from, p);
    setFrom(null);
  };
  keys.current = tapPeg;
  const lifted = drag ? drag.peg : from;
  const down = (e) => {
    if (!canAct || e.button > 0) return;
    const peg = pegAt(e.currentTarget, e.clientX);
    e.currentTarget.setPointerCapture(e.pointerId);
    start.current = { peg, x: e.clientX, y: e.clientY, moved: false };
  };
  const move = (e) => {
    const s = start.current;
    if (!s) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (!s.moved && Math.hypot(dx, dy) < 8) return;
    s.moved = true;
    if (pegs[s.peg].length) { setDrag({ peg: s.peg, dx, dy }); setFrom(null); }
  };
  const up = (e) => {
    const s = start.current;
    start.current = null;
    setDrag(null);
    if (!s) return;
    if (s.moved) act(s.peg, pegAt(e.currentTarget, e.clientX));
    else tapPeg(s.peg);
  };

  return (
    <PuzzleShell {...props} tx={tx} bestKey={`hanoi:${discs}`} className="hn" extra={<span className="pk-stat"><small>{tx.target}</small><b>{best}</b></span>}>
      <div
        className="hn-table rl-mat rl-felt"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => { start.current = null; setDrag(null); }}
      >
        {[0, 1, 2].map((p) => (
          <button
            key={p}
            type="button"
            className={`hn-peg${from === p ? ' is-from' : ''}${lifted !== null && legal(pegs, lifted, p) ? ' can' : ''}${refused === p ? ' no' : ''}${hint && (hint.from === p || hint.to === p) ? ' is-hint' : ''}${p === 2 ? ' is-goal' : ''}`}
            aria-label={fill(tx.peg, { n: p + 1, d: pegs[p].length })}
            onClick={(e) => { if (e.detail === 0) tapPeg(p); }}
          >
            <span className="hn-rod rl-mat rl-brass" />
            {pegs[p].map((d, k) => {
              const top = k === pegs[p].length - 1;
              const lifted = top && (from === p || drag?.peg === p);
              return (
                <span
                  key={d}
                  className={`hn-disc rl-mat ${['rl-wood-light', 'rl-wood', 'rl-wood-dark'][d % 3]}${lifted ? ' is-up' : ''}`}
                  style={{
                    width: `${34 + (62 * d) / discs}%`,
                    bottom: `calc(var(--base) + ${k} * var(--dh))`,
                    transform: top && drag?.peg === p ? `translate(calc(-50% + ${drag.dx}px), ${drag.dy}px)` : undefined,
                  }}
                >
                  <i>{d}</i>
                </span>
              );
            })}
            <span className="hn-base rl-mat rl-wood-dark" />
          </button>
        ))}
        <p className="hn-note" role="status">{refused !== null ? tx.smaller : ''}</p>
      </div>
    </PuzzleShell>
  );
}
