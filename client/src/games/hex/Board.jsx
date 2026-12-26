import { useEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n';
import meta from './meta.js';
import { useViewSound } from '../../play/feel/sound';
import { withBuzz } from '../../play/feel/buzz';
import { useReal, Sphere } from '../../play/real';
import ZoomBoard from '../../play/ZoomBoard';
import './Board.css';

const T = meta.text;
function say(entry, lang, vars) {
  const s = (entry && (entry[lang] || entry.en)) || '';
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k]))) : s;
}
const COLOR = { 1: 'var(--bad)', 2: 'var(--info)' };
const S3 = Math.sqrt(3) / 2;
const R = 1 / Math.sqrt(3);
const HEX = Array.from({ length: 6 }, (_, k) => { const a = (Math.PI / 180) * (60 * k - 90); return [Math.cos(a) * R, Math.sin(a) * R]; });

// Geometry for an n x n board: centres, the hexagon path, the frame triangles and the viewBox.
const GEO = {};
function geoOf(n) {
  if (GEO[n]) return GEO[n];
  const xy = [];
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) xy.push([c + r / 2, r * S3]);
  const hexPath = (x, y, k = 1) => 'M' + HEX.map(([dx, dy]) => `${(x + dx * k).toFixed(3)} ${(y + dy * k).toFixed(3)}`).join('L') + 'Z';
  const corners = [xy[0], xy[n - 1], xy[n * n - 1], xy[n * (n - 1)]]; // TL TR BR BL
  const cx = (corners[0][0] + corners[2][0]) / 2, cy = (corners[0][1] + corners[2][1]) / 2;
  const grow = (p, d) => { const vx = p[0] - cx, vy = p[1] - cy, l = Math.hypot(vx, vy); return [p[0] + (vx / l) * d, p[1] + (vy / l) * d]; };
  const out = corners.map((p) => grow(p, 1.25));
  const tri = (a, b) => `M${cx} ${cy}L${a[0]} ${a[1]}L${b[0]} ${b[1]}Z`;
  const xs = out.map((p) => p[0]), ys = out.map((p) => p[1]);
  const pad = 0.15;
  const box = { x0: Math.min(...xs) - pad, y0: Math.min(...ys) - pad };
  box.w = Math.max(...xs) + pad - box.x0;
  box.h = Math.max(...ys) + pad - box.y0;
  GEO[n] = {
    xy, box, hexPath,
    frame: { top: tri(out[0], out[1]), right: tri(out[1], out[2]), bottom: tri(out[2], out[3]), left: tri(out[3], out[0]), outline: `M${out.map((p) => p.join(' ')).join('L')}Z` },
    cells: xy.map(([x, y]) => hexPath(x, y, 0.96)).join(''),
  };
  return GEO[n];
}

export default function Board({ view, me, players = [], onMove, disabled = false }) {
  useViewSound(view, (p, n, s) => tableSounds(p, n, withBuzz(s)));
  useReal();
  const lang = useLang();
  const [pending, setPending] = useState(null);
  const [hover, setHover] = useState(null);
  const [cursor, setCursor] = useState(null);
  const svgRef = useRef(null);
  const fine = useMemo(() => typeof window !== 'undefined' && window.matchMedia?.('(pointer: fine)').matches, []);
  const sig = view ? `${view.moves}-${view.turn}-${view.phase}` : '';
  useEffect(() => { setPending(null); setHover(null); }, [sig]);
  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  if (!view || !Array.isArray(view.board)) return null;

  const n = view.size;
  const g = geoOf(n);
  const play = view.phase === 'play';
  const myColor = view.red === me ? 1 : view.blue === me ? 2 : 0;
  const myTurn = play && view.turn === me && !disabled && myColor > 0;
  const name = (id) => (id === me ? say(T.you, lang) : byId[id]?.name || '');
  const last = view.lastMove;
  const path = new Set(view.path || []);

  const cellAt = (e) => {
    const m = svgRef.current?.getScreenCTM?.();
    if (!m) return -1;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    // nearest centre; rows first, then the column on that row
    let best = -1, bd = Infinity;
    const r0 = Math.round(p.y / S3);
    for (let r = Math.max(0, r0 - 1); r <= Math.min(n - 1, r0 + 1); r++) {
      const c0 = Math.round(p.x - r / 2);
      for (let c = Math.max(0, c0 - 1); c <= Math.min(n - 1, c0 + 1); c++) {
        const i = r * n + c, d = Math.hypot(g.xy[i][0] - p.x, g.xy[i][1] - p.y);
        if (d < bd) { bd = d; best = i; }
      }
    }
    return bd <= 0.6 ? best : -1;
  };
  const place = (cell) => { setPending(null); onMove?.({ type: 'place', cell }); };
  const choose = (i) => {
    if (!myTurn || i < 0 || view.board[i]) return;
    if (fine || pending === i) place(i);
    else setPending(i);
  };
  const onUp = (e) => { if (e.button > 0) return; choose(cellAt(e)); };
  const onHover = (e) => { if (!fine || !myTurn) return; const i = cellAt(e); setHover(i >= 0 && !view.board[i] ? i : null); };
  const onKey = (e) => {
    const d = { ArrowUp: -n, ArrowDown: n, ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (d) {
      e.preventDefault();
      const cur = cursor ?? Math.floor((n * n) / 2);
      const nxt = cur + d;
      if (nxt >= 0 && nxt < n * n && !(d === 1 && nxt % n === 0) && !(d === -1 && cur % n === 0)) setCursor(nxt);
      else setCursor(cur);
    } else if ((e.key === 'Enter' || e.key === ' ') && cursor !== null) { e.preventDefault(); if (myTurn && !view.board[cursor]) place(cursor); }
    else if (e.key === 'Escape') { setPending(null); setCursor(null); }
  };

  let status, tone = '';
  if (view.phase === 'over') {
    const loserId = view.players.find((p) => p !== view.winner);
    if (view.left && view.left !== me) status = say(T.opponentLeft, lang, { name: byId[view.left]?.name || '' });
    else if (view.reason === 'timeout') status = say(view.winner === me ? T.youWin : T.forfeit, lang, { name: name(loserId) });
    else if (view.winner === me) { status = say(T.youWin, lang); tone = 'good'; }
    else status = say(T.theyWin, lang, { name: name(view.winner) });
  } else if (last?.auto && last.by !== view.turn) status = say(T.timedOut, lang, { name: name(last.by) });
  else if (last?.type === 'swap' && view.turn === me) { status = say(T.swapped, lang, { name: name(last.by) }); tone = 'turn'; }
  else if (view.turn === me) { status = say(view.canSwap ? T.swapHint : T.yourTurn, lang); tone = 'turn'; }
  else status = say(byId[view.turn]?.isBot ? T.thinking : T.theirTurn, lang, { name: name(view.turn) });

  const count = (c) => view.board.filter((v) => v === c).length;
  const strip = (id) => {
    const c = id === view.red ? 1 : 2;
    return (
      <div className={`hx-side rl-mat rl-wood-dark rl-plaque ${play && view.turn === id ? 'is-turn' : ''}`} style={{ '--hx-c': COLOR[c] }}>
        <svg className="hx-dot" viewBox="-1 -1 2 2" aria-hidden="true"><Sphere cx={0} cy={0} r={0.8} color={COLOR[c]} /></svg>
        <span className="hx-name">{name(id)}<small>{say(c === 1 ? T.red : T.blue, lang)}</small></span>
        <span className="hx-count">{say(count(c) === 1 ? T.stoneOne : T.stones, lang, { n: count(c) })}</span>
      </div>
    );
  };
  const seated = view.players.includes(me);
  const oppId = seated ? view.players.find((p) => p !== me) : view.blue;
  const meId = seated ? me : view.red;
  const ghost = pending ?? hover;
  const ariaFor = (i) => {
    const v = view.board[i];
    return `${say(T.cell, lang, { r: Math.floor(i / n) + 1, c: (i % n) + 1 })}, ${v === 1 ? say(T.redStone, lang) : v === 2 ? say(T.blueStone, lang) : say(T.empty, lang)}`;
  };
  const stoneR = 0.36;

  return (
    <div className="hx" style={{ '--hx-ar': `${g.box.w} / ${g.box.h}`, '--hx-arn': g.box.w / g.box.h }}>
      {strip(oppId)}
      <ZoomBoard cols={Math.ceil(n * 1.5)} doubleTap={false} className="hx-zoom">
      <div className={`hx-board ${myTurn ? 'is-live' : ''}`} role="application" tabIndex={0}
        aria-label={cursor !== null ? ariaFor(cursor) : say(T.boardLabel, lang)} onKeyDown={onKey} onBlur={() => setCursor(null)}>
        <svg ref={svgRef} className="hx-svg" viewBox={`${g.box.x0} ${g.box.y0} ${g.box.w} ${g.box.h}`}
          onPointerUp={onUp} onPointerMove={onHover} onPointerLeave={() => setHover(null)}>
          <g className="hx-frame">
            <path d={g.frame.top} className="is-red" />
            <path d={g.frame.bottom} className="is-red" />
            <path d={g.frame.left} className="is-blue" />
            <path d={g.frame.right} className="is-blue" />
            <path d={g.frame.outline} fill="url(#rl-sheen)" />
            <path d={g.frame.outline} className="hx-outline" />
          </g>
          <path d={g.cells} className="hx-cells" />
          <path d={g.cells} fill="url(#rl-pat-grain)" className="hx-grain" />
          <path d={g.cells} className="hx-cell-edge" />
          {last && last.type === 'place' && view.board[last.cell] ? <path d={g.hexPath(...g.xy[last.cell], 0.96)} className="hx-last" /> : null}
          {view.board.map((v, i) => {
            if (!v) return null;
            const [x, y] = g.xy[i];
            const isNew = last && last.cell === i;
            return (
              <g key={`${i}-${v}`} className={`hx-stone ${isNew ? 'is-new' : ''} ${path.has(i) ? 'is-path' : ''}`}>
                {path.has(i) && <circle cx={x} cy={y} r={stoneR + 0.1} className="hx-glow" />}
                <Sphere cx={x} cy={y} r={stoneR} color={COLOR[v]} />
              </g>
            );
          })}
          {myTurn && ghost !== null && !view.board[ghost] ? (
            <g className="hx-ghost"><circle cx={g.xy[ghost][0]} cy={g.xy[ghost][1]} r={stoneR} style={{ fill: COLOR[myColor] }} /></g>
          ) : null}
          {cursor !== null ? <path d={g.hexPath(...g.xy[cursor], 0.9)} className="hx-cursor" /> : null}
        </svg>
        {view.phase === 'over' && <div className={`hx-result ${tone === 'good' ? 'is-good' : ''}`} aria-hidden="true"><span>{status}</span></div>}
      </div>
      </ZoomBoard>
      <div className="hx-foot">
        {strip(meId)}
        <div className={`hx-status rl-mat rl-wood-dark rl-plaque ${tone ? `is-${tone}` : ''}`} aria-live="polite">
          <span className="hx-status-text">{status}</span>
        </div>
        {myTurn && (pending !== null || view.canSwap) ? (
          <div className="hx-actions">
            {pending !== null ? (
              <>
                <button type="button" className="hx-btn rl-key rl-key-brass" onClick={() => place(pending)}>{say(T.confirm, lang)}</button>
                <button type="button" className="hx-btn hx-btn-quiet" onClick={() => setPending(null)}>{say(T.cancel, lang)}</button>
              </>
            ) : (
              <button type="button" className="hx-btn rl-key rl-key-brass" onClick={() => onMove?.({ type: 'swap' })}>{say(T.swap, lang)}</button>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function tableSounds(p, n, sound) {
  if ((n.moves || 0) <= (p.moves || 0)) return;
  sound(n.lastMove?.type === 'swap' ? 'flip' : 'place');
  if (n.phase === 'over' && n.path?.length) setTimeout(() => sound('goal'), 220);
}
