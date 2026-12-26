// Mahjong: stacked ivory tiles on a felt cloth. On small screens the tiles stay large enough to tap
// and the cloth scrolls; "Whole board" shows everything at once.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import PuzzleShell, { useText, fill } from '../puzzlekit/PuzzleShell.jsx';
import { useGameSound, useViewSound } from '../../play/feel/sound';
import { haptic } from '../../utils/haptics';
import { PAIRS, geometry, isFree, matches, openPairs, canClear } from '../../../../games/mahjong/field.js';
import TileFace, { faceName } from './TileFace.jsx';
import meta from './meta.js';
import './Board.css';

const MIN_TILE = 40;
const MAX_TILE = 72;
const DEPTH = 0.12;

export default function Board(props) {
  const { view, me, onMove, disabled } = props;
  const tx = useText(meta);
  const sound = useGameSound();
  const boxRef = useRef(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [whole, setWhole] = useState(false);
  const [sel, setSel] = useState(null);
  const [bad, setBad] = useState(null);
  const [leaving, setLeaving] = useState([]);
  const previous = useRef(null);
  const centred = useRef(false);

  const mine = view?.mine;
  const layout = view?.puzzle.layout;
  const g = layout ? geometry(layout) : null;
  const tiles = mine?.board.tiles || null;

  useViewSound(view, (p, n, play) => {
    if (!p.mine || !n.mine) return;
    if (n.mine.board.shuffles < p.mine.board.shuffles) play('deal');
  });

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return undefined;
    // A tutorial shows the whole board; it is only watched, not tapped.
    if (el.closest('[class*="tutp"]')) setWhole(true);
    const read = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [!!g]); // eslint-disable-line react-hooks/exhaustive-deps

  // Tiles that just went away fade out; a new board clears the selection.
  useEffect(() => {
    const before = previous.current;
    previous.current = tiles;
    setSel(null);
    if (!before || !tiles || before === tiles) return undefined;
    const gone = [];
    before.forEach((f, i) => { if (f >= 0 && tiles[i] < 0) gone.push([i, f]); });
    if (gone.length !== 2) { setLeaving([]); return undefined; }
    haptic('capture');
    setLeaving(gone);
    const id = setTimeout(() => setLeaving([]), 320);
    return () => clearTimeout(id);
  }, [JSON.stringify(tiles)]); // eslint-disable-line react-hooks/exhaustive-deps

  const pairs = useMemo(() => (g && tiles ? openPairs(g, tiles) : []), [g, tiles]);
  // A shuffle needs a shuffle left and a shape that can still be cleared (the server checks the same).
  const shuffleOk = useMemo(() => !!(g && tiles && mine.board.shuffles > 0 && canClear(layout, tiles)), [g, tiles, mine?.board.shuffles]); // eslint-disable-line react-hooks/exhaustive-deps

  const fit = g && box.w ? Math.min((box.w - 8) / (g.w / 2 + g.d * DEPTH), (box.h - 8) / ((g.h / 2) * (4 / 3) + g.d * DEPTH)) : 0;
  const canZoom = fit > 0 && fit < MIN_TILE;
  const zoomed = canZoom && !whole;
  const u = Math.max(8, zoomed ? MIN_TILE + 2 : Math.min(fit, MAX_TILE));
  const th = (u * 4) / 3;
  const off = u * DEPTH;
  const place = (i) => {
    const p = g.pos[i];
    return { left: (p.x / 2) * u + (g.d - 1 - p.z) * off, top: (p.y / 2) * th + (g.d - 1 - p.z) * off, width: u, height: th };
  };

  // Zoomed in: if no open pair is on screen (or a hint points elsewhere), bring one into view.
  const hint = mine?.hint;
  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!zoomed || !el || !g) { centred.current = false; return; }
    // Start in the middle of the layout, then only move when there is nothing to tap in view.
    if (!centred.current) {
      centred.current = true;
      el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
      el.scrollTop = (el.scrollHeight - el.clientHeight) / 2;
    }
    const inView = (i) => {
      const r = place(i);
      return r.left >= el.scrollLeft && r.left + r.width <= el.scrollLeft + el.clientWidth && r.top >= el.scrollTop && r.top + r.height <= el.scrollTop + el.clientHeight;
    };
    const hinted = hint?.type === 'pair' ? [hint.a, hint.b] : null;
    if (hinted ? hinted.every(inView) : pairs.some((p) => p.every(inView))) return;
    const want = hinted || pairs[0];
    if (!want) return;
    const a = place(want[0]);
    const still = document.documentElement.classList.contains('lite') || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({ left: a.left + u / 2 - el.clientWidth / 2, top: a.top + th / 2 - el.clientHeight / 2, behavior: still ? 'auto' : 'smooth' });
  }, [zoomed, box.w, box.h, hint, JSON.stringify(tiles)]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!view) return null;
  const canAct = !!mine && !disabled && view.phase === 'play' && view.status[me] === 'playing';
  const shown = tiles || [];
  const has = (i) => shown[i] >= 0;
  const left = mine ? PAIRS - mine.board.lines : PAIRS;

  const tap = (i) => {
    if (!canAct) return;
    if (!isFree(g, has, i)) { sound('miss'); haptic('move'); setBad(i); return; }
    if (sel === i) { sound('tap'); setSel(null); return; }
    if (sel !== null && has(sel) && matches(shown[sel], shown[i])) { onMove({ type: 'pair', a: sel, b: i }); setSel(null); return; }
    sound(sel === null ? 'tap' : 'miss');
    if (sel !== null) setBad(i);
    setSel(i);
  };

  const tile = (i, f, extra, ghost) => {
    const free = !ghost && isFree(g, has, i);
    const hinted = hint && (hint.a === i || hint.b === i);
    return (
      <button
        key={ghost ? `gone-${i}` : i}
        type="button"
        data-t={ghost ? undefined : i}
        className={`mj-tile${free ? ' free' : ''}${sel === i ? ' is-sel' : ''}${hinted ? ' is-hint' : ''}${bad === i ? ' is-bad' : ''}${extra}`}
        style={{ ...place(i), '--off': `${off}px`, zIndex: g.pos[i].z * 1000 + g.pos[i].y * 30 + g.pos[i].x }}
        aria-label={fill(tx.tile, { face: faceName(f, tx), state: free ? tx.free : tx.blocked })}
        aria-pressed={sel === i}
        aria-hidden={ghost || undefined}
        tabIndex={free && canAct ? 0 : -1}
        onClick={ghost ? undefined : () => tap(i)}
        onAnimationEnd={() => { if (bad === i) setBad(null); }}
      >
        <TileFace f={f} tx={tx} />
      </button>
    );
  };

  const shuffles = mine?.board.shuffles ?? 0;
  const stuck = canAct && !pairs.length && left > 0;

  return (
    <PuzzleShell
      {...props}
      tx={tx}
      bestKey={`mahjong:${layout}`}
      className="mj"
      racerText={(v) => fill(tx.leftN, { n: PAIRS - Math.ceil((v * PAIRS) / 100) })}
      extra={<span className="pk-stat"><small>{tx.pairsLeft}</small><b>{left}</b></span>}
      controls={mine ? (
        <>
          {/* A fixed slot, so the board keeps its size when this line comes and goes. */}
          <div className="mj-line">
            {stuck ? <div className="pk-banner" role="status">{!view.solo ? tx.stuckRace : shuffleOk ? tx.stuck : tx.stuckNoShuffle}</div>
              : zoomed ? <div className="mj-pan">{tx.pan}</div> : null}
          </div>
          <div className="pk-row">
            <button type="button" className="pk-btn mj-shuffle" disabled={!canAct || !shuffleOk} onClick={() => onMove({ type: 'shuffle' })}>{fill(tx.shuffle, { n: shuffles })}</button>
            {canZoom ? <button type="button" className="pk-btn mj-zoom" onClick={() => setWhole((w) => !w)}>{zoomed ? tx.whole : tx.closer}</button> : null}
          </div>
        </>
      ) : null}
    >
      <div className={`mj-view rl-mat rl-felt${zoomed ? ' zoomed' : ''}`} ref={boxRef} role="group" aria-label={tx.board}>
        {g && box.w ? (
          <div className="mj-cloth" style={{ width: (g.w / 2) * u + (g.d - 1) * off + off, height: (g.h / 2) * th + (g.d - 1) * off + off }}>
            {shown.map((f, i) => (f >= 0 ? tile(i, f, '', false) : null))}
            {leaving.map(([i, f]) => tile(i, f, ' is-gone', true))}
          </div>
        ) : null}
      </div>
    </PuzzleShell>
  );
}
