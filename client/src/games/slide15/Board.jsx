// Sliding Puzzle: wooden tiles in a tray. Tap a tile in line with the gap, swipe, or use the arrow keys
// (an arrow moves the tile on that side of the gap toward it, as in most 15-puzzle apps). In picture
// mode a Picture button shows the finished picture while it is on.
import { useEffect, useRef, useState } from 'react';
import PuzzleShell, { useText, fill } from '../puzzlekit/PuzzleShell.jsx';
import Scene from './Scene.jsx';
import meta from './meta.js';
import './Board.css';

export default function Board(props) {
  const { view, onMove, disabled } = props;
  const tx = useText(meta);
  const start = useRef(null);
  const keys = useRef(null);
  const [peek, setPeek] = useState(false);
  useEffect(() => {
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName)) return;
      if (e.key.startsWith('Arrow') && keys.current?.(e.key)) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  if (!view) return null;
  const { n, picture } = view.puzzle;
  const mine = view.mine;
  const tiles = mine?.board.tiles || [];
  const gap = tiles.indexOf(0);
  const pic = view.options.tiles === 'picture';
  const canAct = !!mine && !disabled && view.phase === 'play' && view.progress[props.me] !== 100;
  const inLine = (i) => i !== gap && (i % n === gap % n || Math.floor(i / n) === Math.floor(gap / n));
  const slide = (i) => { if (canAct && inLine(i)) onMove({ type: 'slide', i }); };

  // The tile on the far side of the gap from the way it should move (swipe right pulls the left one in).
  const toward = (dir) => {
    if (dir === 'right' && gap % n > 0) return gap - 1;
    if (dir === 'left' && gap % n < n - 1) return gap + 1;
    if (dir === 'down' && gap >= n) return gap - n;
    if (dir === 'up' && gap < n * n - n) return gap + n;
    return -1;
  };
  keys.current = (key) => {
    const i = toward({ ArrowRight: 'right', ArrowLeft: 'left', ArrowDown: 'down', ArrowUp: 'up' }[key]);
    if (i >= 0) slide(i);
    return !!mine;
  };
  const up = (e) => {
    const s = start.current;
    start.current = null;
    if (!s) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (Math.hypot(dx, dy) < 18) { slide(s.i); return; }
    // A swipe moves the tile on the far side of the gap into it.
    const i = Math.abs(dx) > Math.abs(dy) ? toward(dx > 0 ? 'right' : 'left') : toward(dy > 0 ? 'down' : 'up');
    if (i >= 0) slide(i);
  };

  // Keyed by tile value so each tile keeps its element and glides.
  const order = [...tiles.keys()].filter((i) => tiles[i]).sort((a, b) => tiles[a] - tiles[b]);
  return (
    <PuzzleShell
      {...props}
      tx={tx}
      bestKey={`slide15:${n}`}
      className="sl"
      controls={pic ? (
        <div className="pk-row">
          <button type="button" className={`pk-btn sl-peek${peek ? ' on' : ''}`} aria-pressed={peek} onClick={() => setPeek((v) => !v)}>{peek ? tx.hidePicture : tx.showPicture}</button>
        </div>
      ) : null}
    >
      <div className="sl-tray rl-mat rl-wood-dark">
        <div
          className="sl-field"
          onPointerDown={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            const c = Math.floor((n * (e.clientX - r.left)) / r.width);
            const row = Math.floor((n * (e.clientY - r.top)) / r.height);
            e.currentTarget.setPointerCapture(e.pointerId);
            start.current = { x: e.clientX, y: e.clientY, i: row * n + c };
          }}
          onPointerUp={up}
          onPointerCancel={() => { start.current = null; }}
        >
          {order.map((i) => {
            const v = tiles[i];
            return (
              <button
                key={v}
                type="button"
                className={`sl-tile rl-mat rl-wood-light${v === i + 1 ? ' home' : ''}${mine?.hint?.i === i ? ' is-hint' : ''}`}
                style={{ width: `${100 / n}%`, height: `${100 / n}%`, transform: `translate(${(i % n) * 100}%, ${Math.floor(i / n) * 100}%)` }}
                aria-label={fill(tx.tile, { v })}
                onClick={(e) => { if (e.detail === 0) slide(i); }}
              >
                {pic && (
                  <svg viewBox={`${((v - 1) % n) * (300 / n)} ${Math.floor((v - 1) / n) * (300 / n)} ${300 / n} ${300 / n}`} aria-hidden="true">
                    <Scene kind={picture} />
                  </svg>
                )}
                <span className={pic ? 'sl-tag' : 'sl-num'}>{v}</span>
              </button>
            );
          })}
          {pic && peek ? (
            <svg className="sl-peek-pic" viewBox="0 0 300 300" aria-hidden="true"><Scene kind={picture} /></svg>
          ) : null}
        </div>
      </div>
    </PuzzleShell>
  );
}
