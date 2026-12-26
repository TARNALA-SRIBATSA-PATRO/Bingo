import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n';
import meta from './meta.js';
import { POINTS, ADJ } from '../../../../games/morris/index.js';
import { useViewSound } from '../../play/feel/sound';
import { withBuzz } from '../../play/feel/buzz';
import { useReal, liftAndPlace, dropIn, Disc, Pit } from '../../play/real';
import './Board.css';

const FALLBACK = ['var(--brass)', 'var(--info)'];
const N = 7; // lattice cells across
const XY = POINTS.map(([r, c]) => [c + 0.5, r + 0.5]);

function say(entry, lang, vars) {
  const s = (entry && (entry[lang] || entry.en)) || '';
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k]))) : s;
}

// A turned stone counter: a disc with real thickness and a groove, drawn by the realism kit.
function Stone({ color }) {
  return (
    <svg className="mo-stone" viewBox="0 0 100 100" aria-hidden="true">
      <Disc cx={50} cy={45} r={44} depth={9} color={color} />
    </svg>
  );
}

// The point whose lattice cell holds (x, y) in board units, i.e. the nearest point within half a cell.
function pointAt(x, y) {
  for (let i = 0; i < 24; i++) {
    if (Math.abs(XY[i][0] - x) <= 0.5 && Math.abs(XY[i][1] - y) <= 0.5) return i;
  }
  return -1;
}

const LINES = (() => {
  const seen = new Set();
  const out = [];
  for (let a = 0; a < 24; a++) for (const b of ADJ[a]) {
    const k = a < b ? `${a}-${b}` : `${b}-${a}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(`M${XY[a][0]} ${XY[a][1]}L${XY[b][0]} ${XY[b][1]}`);
  }
  return out.join('');
})();

export default function Board({ view, me, players = [], onMove, disabled = false }) {
  useViewSound(view, (p, n, s) => tableSounds(p, n, withBuzz(s)));
  useReal();
  const lang = useLang();
  const T = meta.text;
  const [sel, setSel] = useState(null);       // selected own piece (moving phase)
  const [drag, setDrag] = useState(null);     // { from, x, y, moved }
  const [cursor, setCursor] = useState(null); // keyboard focus point
  const svgRef = useRef(null);
  const boardRef = useRef(null);
  const seen = useRef(null);

  const sig = view ? `${view.moves}-${view.turn}-${view.phase}` : '';
  useEffect(() => { setSel(null); setDrag(null); }, [sig]);

  // The moved piece rises and is set down where it lands; a placed piece drops onto its point.
  useLayoutEffect(() => {
    if (!view) return;
    if (seen.current === null) { seen.current = view.moves; return; }
    if (seen.current === view.moves) return;
    seen.current = view.moves;
    const lm = view.lastMove;
    const board = boardRef.current;
    if (!lm || !board || lm.type === 'remove') return;
    const el = board.querySelector(`.mo-piece[data-pt="${lm.to}"]`);
    if (!el) return;
    const cs = board.getBoundingClientRect().width / N;
    if (lm.type === 'move') {
      const dx = (XY[lm.from][0] - XY[lm.to][0]) * cs, dy = (XY[lm.from][1] - XY[lm.to][1]) * cs;
      liftAndPlace(el, { dx, dy, lift: cs * (lm.fly ? 0.7 : 0.3) });
    } else {
      dropIn(el, { from: -cs * 0.55, duration: 380 });
    }
  }, [view?.moves]); // eslint-disable-line react-hooks/exhaustive-deps

  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  if (!view || !Array.isArray(view.board)) return null;

  const [id0, id1] = view.players;
  const mySide = me === id1 ? 2 : 1;
  const color = (side) => byId[side === 1 ? id0 : id1]?.color || FALLBACK[side - 1];
  const name = (id) => (id === me ? say(T.you, lang) : byId[id]?.name || '');
  const last = view.lastMove || null; // never the raw move prop: it has no result yet
  const play = view.phase === 'play';
  const myTurn = play && view.turn === me && !disabled && view.players.includes(me);
  const stage = view.stage;
  const legal = myTurn ? view.legal || [] : [];

  // What a tap may do right now.
  const placeSet = new Set(), removeSet = new Set(), fromSet = new Set();
  const toSet = new Set();
  for (const m of legal) {
    if (m.type === 'place') placeSet.add(m.to);
    else if (m.type === 'remove') removeSet.add(m.at);
    else { fromSet.add(m.from); if (sel === m.from) toSet.add(m.to); }
  }
  const dragFrom = drag ? drag.from : null;
  if (dragFrom !== null) for (const m of legal) if (m.type === 'move' && m.from === dragFrom) toSet.add(m.to);

  const tap = (p) => {
    if (!myTurn || p < 0) return;
    if (placeSet.has(p)) { onMove?.({ type: 'place', to: p }); return; }
    if (removeSet.has(p)) { onMove?.({ type: 'remove', at: p }); return; }
    if (sel !== null && toSet.has(p)) { const from = sel; setSel(null); onMove?.({ type: 'move', from, to: p }); return; }
    if (fromSet.has(p)) { setSel(sel === p ? null : p); return; }
    setSel(null);
  };

  const toUser = (e) => {
    const svg = svgRef.current;
    const m = svg?.getScreenCTM?.();
    if (!m) return null;
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return { x: pt.x, y: pt.y };
  };

  const onDown = (e) => {
    if (!myTurn || e.button > 0) return;
    const u = toUser(e);
    if (!u) return;
    const p = pointAt(u.x, u.y);
    if (p >= 0 && fromSet.has(p)) {
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
      setDrag({ from: p, x: u.x, y: u.y, sx: u.x, sy: u.y, moved: false });
    }
  };
  const onMoveP = (e) => {
    if (!drag) return;
    const u = toUser(e);
    if (!u) return;
    const moved = drag.moved || Math.hypot(u.x - drag.sx, u.y - drag.sy) > 0.25;
    setDrag({ ...drag, x: u.x, y: u.y, moved });
  };
  const onUp = (e) => {
    const u = toUser(e);
    const p = u ? pointAt(u.x, u.y) : -1;
    if (drag) {
      const d = drag;
      setDrag(null);
      if (d.moved) {
        if (p >= 0 && legal.some((m) => m.type === 'move' && m.from === d.from && m.to === p)) { setSel(null); onMove?.({ type: 'move', from: d.from, to: p }); }
        else setSel(d.from);
        return;
      }
    }
    tap(p);
  };

  const onKey = (e) => {
    const dir = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
    if (dir) {
      e.preventDefault();
      const cur = cursor ?? sel ?? 0;
      let best = cur, bd = Infinity;
      for (let i = 0; i < 24; i++) {
        const dx = XY[i][0] - XY[cur][0], dy = XY[i][1] - XY[cur][1];
        const along = dx * dir[0] + dy * dir[1];
        if (along <= 0) continue;
        const off = Math.abs(dx * dir[1]) + Math.abs(dy * dir[0]);
        const d = along + off * 2;
        if (d < bd) { bd = d; best = i; }
      }
      setCursor(best);
    } else if ((e.key === 'Enter' || e.key === ' ') && cursor !== null) {
      e.preventDefault();
      tap(cursor);
    } else if (e.key === 'Escape') { setSel(null); setCursor(null); }
  };

  // Status line.
  let status, tone = '';
  if (view.phase === 'over') {
    const loserId = view.players.find((p) => p !== view.winner);
    if (view.left && view.left !== me) status = say(T.opponentLeft, lang, { name: byId[view.left]?.name || '' });
    else if (view.reason === 'timeout') status = say(view.winner === me ? T.youWin : T.forfeit, lang, { name: name(loserId) });
    else if (view.draw) status = say(view.reason === 'repetition' ? T.drawRepeat : view.reason === 'quiet' ? T.drawQuiet : T.draw, lang);
    else if (view.winner === me) { status = say(T.youWin, lang); tone = 'good'; }
    else status = say(T.theyWin, lang, { name: name(view.winner) });
    if (view.reason === 'blocked' && !view.draw && view.winner) status = `${status}. ${say(T.blocked, lang, { name: name(loserId) })}`;
  } else if (last?.auto && last.by !== view.turn) status = say(T.timedOut, lang, { name: name(last.by) });
  else if (view.turn === me) {
    tone = 'turn';
    status = say(stage === 'remove' ? T.yourRemove : stage === 'place' ? T.yourPlace : sel !== null ? T.pickTarget : stage === 'fly' ? T.yourFly : T.yourMove, lang);
  } else if (view.pending === 'remove') status = say(T.theyRemove, lang, { name: name(view.turn) });
  else status = say(byId[view.turn]?.isBot ? T.thinking : T.theirTurn, lang, { name: name(view.turn) });

  const strip = (id, side) => {
    const hand = view.hand?.[id] ?? 0;
    const on = view.onBoard?.[id] ?? 0;
    const fly = view.flying && hand === 0 && on === 3 && play;
    return (
      <div className={`mo-side rl-mat rl-wood-dark rl-plaque ${play && view.turn === id ? 'is-turn' : ''}`} style={{ '--mo-c': color(side) }}>
        <span className="mo-dot" />
        <span className="mo-name">{name(id)}</span>
        <span className="mo-hand" aria-hidden="true">
          {Array.from({ length: hand }, (_, i) => <i key={i} className="mo-hand-pc" />)}
        </span>
        <span className="mo-count">
          {hand ? say(T.inHand, lang, { n: hand }) : say(T.onBoard, lang, { n: on })}
          {fly ? <b className="mo-fly">{say(T.flying, lang)}</b> : null}
        </span>
      </div>
    );
  };

  const millSet = last?.mills?.length && last.by ? last.mills : [];
  const lastPts = new Set(last && last.type !== 'remove' ? [last.to, last.from].filter((x) => x !== null && x !== undefined) : []);
  const ghost = last?.type === 'remove' && view.board[last.at] === 0 ? { at: last.at, side: last.by === id0 ? 2 : 1 } : null;
  const oppId = mySide === 1 ? id1 : id0;
  const meId = mySide === 1 ? id0 : id1;
  const pct = (v) => `${(v / N) * 100}%`;

  const ariaFor = (p) => {
    const v = view.board[p];
    let s = say(T.point, lang, { n: p + 1 });
    s += `, ${v ? say(v === mySide ? T.own : T.theirs, lang) : say(T.empty, lang)}`;
    if (toSet.has(p) || placeSet.has(p)) s += `, ${say(T.target, lang)}`;
    if (removeSet.has(p)) s += `, ${say(T.canRemove, lang)}`;
    return s;
  };

  return (
    <div className="mo" style={{ '--mo-a': color(1), '--mo-b': color(2) }}>
      {strip(oppId, mySide === 1 ? 2 : 1)}
      <div className="mo-frame rl-mat rl-wood rl-frame rl-bevel-lg">
        <div
          ref={boardRef}
          className={`mo-board rl-mat rl-stone rl-surface ${myTurn ? 'is-live' : ''} ${stage === 'remove' && myTurn ? 'is-remove' : ''}`}
          role="application"
          tabIndex={0}
          aria-label={cursor !== null ? ariaFor(cursor) : say(T.boardLabel, lang)}
          onKeyDown={onKey}
          onBlur={() => setCursor(null)}
        >
          <svg
            ref={svgRef}
            className="mo-svg"
            viewBox={`0 0 ${N} ${N}`}
            onPointerDown={onDown}
            onPointerMove={onMoveP}
            onPointerUp={onUp}
            onPointerCancel={() => setDrag(null)}
          >
            <path className="mo-line-lo" d={LINES} transform="translate(0.025 0.03)" />
            <path className="mo-line" d={LINES} />
            {millSet.map((m) => (
              <path key={m.join('-')} className="mo-mill" d={`M${XY[m[0]][0]} ${XY[m[0]][1]}L${XY[m[2]][0]} ${XY[m[2]][1]}`} />
            ))}
            {XY.map(([x, y], i) => (
              <g key={i} className={`mo-pt ${lastPts.has(i) ? 'is-last' : ''}`}>
                <Pit cx={x} cy={y} r={0.15} />
                {(toSet.has(i) || placeSet.has(i)) && <circle className="mo-hint" cx={x} cy={y} r={0.2} />}
                {cursor === i && <rect className="mo-cursor" x={x - 0.47} y={y - 0.47} width={0.94} height={0.94} rx={0.12} />}
              </g>
            ))}
          </svg>
          <div className="mo-pieces" aria-hidden="true">
            {ghost && (
              <span key={`g${view.moves}`} className="mo-piece is-ghost" style={{ left: pct(XY[ghost.at][0]), top: pct(XY[ghost.at][1]) }}>
                <Stone color={color(ghost.side)} />
              </span>
            )}
            {view.board.map((v, i) => {
              if (!v) return null;
              const dragging = drag && drag.moved && drag.from === i;
              const x = dragging ? drag.x : XY[i][0], y = dragging ? drag.y : XY[i][1];
              const cls = ['mo-piece', 'rl-liftable', sel === i || dragging ? 'is-lifted' : '', dragging ? 'is-drag' : '',
                fromSet.has(i) && sel === null && !drag ? 'is-movable' : '', removeSet.has(i) ? 'is-prey' : '',
                millSet.some((m) => m.includes(i)) ? 'in-mill' : ''].filter(Boolean).join(' ');
              return (
                <span key={i} data-pt={i} className={cls} style={{ left: pct(x), top: pct(y) }}>
                  <Stone color={color(v)} />
                </span>
              );
            })}
          </div>
          {view.phase === 'over' && (
            <div className={`mo-result ${tone === 'good' ? 'is-good' : ''}`} aria-hidden="true"><span>{status}</span></div>
          )}
        </div>
      </div>
      <div className="mo-foot">
        {strip(meId, mySide)}
        <div className={`mo-status rl-mat rl-wood-dark rl-plaque ${tone ? `is-${tone}` : ''}`} aria-live="polite">
          <span className="mo-status-text">{status}</span>
          {sel !== null && myTurn && (
            <button type="button" className="mo-clear" onClick={() => setSel(null)}>{say(T.cancel, lang)}</button>
          )}
        </div>
      </div>
    </div>
  );
}

// Sounds from what changed in the view (play/feel/sound.js).
function tableSounds(p, n, sound) {
  const m = n.lastMove;
  if (!m || (n.moves || 0) <= (p.moves || 0)) return;
  if (m.type === 'remove') sound('capture');
  else {
    sound('place');
    if (m.mills?.length) setTimeout(() => sound('goal'), 160);
  }
}

