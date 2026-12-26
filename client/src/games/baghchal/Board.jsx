import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n';
import meta from './meta.js';
import { GEO } from '../../../../games/baghchal/index.js';
import { useViewSound } from '../../play/feel/sound';
import { withBuzz } from '../../play/feel/buzz';
import { useReal, liftAndPlace, dropIn, knock, Disc, Pit } from '../../play/real';
import './Board.css';

const T = meta.text;
function say(entry, lang, vars) {
  const s = (entry && (entry[lang] || entry.en)) || '';
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k]))) : s;
}

// Board frame per variant: user-unit box around the points.
const BOX = {};
for (const [v, g] of Object.entries(GEO)) {
  const xs = g.xy.map((p) => p[0]), ys = g.xy.map((p) => p[1]);
  const pad = 0.5;
  const x0 = Math.min(...xs) - pad, y0 = Math.min(...ys) - pad;
  const w = Math.max(...xs) + pad - x0, h = Math.max(...ys) + pad - y0;
  let lines = '';
  for (const l of g.lines) lines += `M${g.xy[l[0]][0]} ${g.xy[l[0]][1]}` + l.slice(1).map((p) => `L${g.xy[p][0]} ${g.xy[p][1]}`).join('');
  // the nearest pair of points, for piece size
  let near = Infinity;
  for (let a = 0; a < g.n; a++) for (const b of g.adj[a]) near = Math.min(near, Math.hypot(g.xy[a][0] - g.xy[b][0], g.xy[a][1] - g.xy[b][1]));
  BOX[v] = { x0, y0, w, h, lines, piece: Math.min(0.82, near * 0.78) };
}

// Carved tokens: a stone disc with the animal cut into its face (strokes in the shade colour).
function TigerToken() {
  return (
    <svg className="bc-token" viewBox="0 0 100 100" aria-hidden="true">
      <Disc cx={50} cy={46} r={44} depth={9} color="var(--brass)" groove={false} />
      <g className="bc-carve" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d="M30 30 L26 18 L40 25 M70 30 L74 18 L60 25" />
        <path d="M28 32 Q50 18 72 32 Q80 50 66 64 Q50 74 34 64 Q20 50 28 32 Z" />
        <path d="M38 42 l6 3 M62 42 l-6 3 M44 56 Q50 61 56 56 M50 50 v6" />
        <path d="M30 44 l8 2 M29 52 l8 0 M70 44 l-8 2 M71 52 l-8 0 M50 26 v8 M44 28 l2 6 M56 28 l-2 6" />
      </g>
    </svg>
  );
}
function GoatToken() {
  return (
    <svg className="bc-token" viewBox="0 0 100 100" aria-hidden="true">
      <Disc cx={50} cy={46} r={40} depth={8} color="var(--ink)" groove={false} />
      <g className="bc-carve is-goat" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d="M40 30 Q30 18 22 24 M60 30 Q70 18 78 24" />
        <path d="M38 32 Q50 26 62 32 L60 52 Q50 66 40 52 Z" />
        <path d="M33 36 L26 40 M67 36 L74 40 M45 42 h1 M54 42 h1 M47 57 Q50 64 53 57" />
      </g>
    </svg>
  );
}

export default function Board({ view, me, players = [], onMove, disabled = false }) {
  useViewSound(view, (p, n, s) => tableSounds(p, n, withBuzz(s)));
  useReal();
  const lang = useLang();
  const [sel, setSel] = useState(null);
  const [drag, setDrag] = useState(null);
  const [cursor, setCursor] = useState(null);
  const svgRef = useRef(null);
  const boardRef = useRef(null);
  const seen = useRef(null);
  const sig = view ? `${view.moves}-${view.turn}-${view.phase}` : '';
  useEffect(() => { setSel(null); setDrag(null); }, [sig]);

  const geo = GEO[view?.variant] || GEO.baghchal;
  const box = BOX[view?.variant] || BOX.baghchal;
  const pctX = (x) => `${((x - box.x0) / box.w) * 100}%`;
  const pctY = (y) => `${((y - box.y0) / box.h) * 100}%`;

  // Moved pieces rise and land; a placed goat drops in; a captured goat knocks the board.
  useLayoutEffect(() => {
    if (!view) return;
    if (seen.current === null) { seen.current = view.moves; return; }
    if (seen.current === view.moves) return;
    seen.current = view.moves;
    const lm = view.lastMove;
    const board = boardRef.current;
    if (!lm || !board) return;
    const el = board.querySelector(`.bc-piece[data-pt="${lm.to}"]`);
    if (!el) return;
    const unit = board.getBoundingClientRect().width / box.w;
    if (lm.type === 'move') {
      const [fx, fy] = geo.xy[lm.from], [tx, ty] = geo.xy[lm.to];
      liftAndPlace(el, { dx: (fx - tx) * unit, dy: (fy - ty) * unit, lift: unit * (lm.over !== null ? 0.8 : 0.3) }).then(() => {
        if (lm.over !== null) knock(board, { dx: 1.5, dy: 2.5 });
      });
    } else dropIn(el, { from: -unit * 0.6, duration: 380 });
  }, [view?.moves]); // eslint-disable-line react-hooks/exhaustive-deps

  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  if (!view || !Array.isArray(view.board)) return null;

  const play = view.phase === 'play';
  const mine = view.goats === me ? 1 : view.tigers === me ? 2 : 0;
  const myTurn = play && view.turn === me && !disabled && mine > 0;
  const legal = myTurn ? view.legal || [] : [];
  const name = (id) => (id === me ? say(T.you, lang) : byId[id]?.name || '');
  const last = view.lastMove || null; // never the raw move prop: it has no result yet

  const placeSet = new Set(), fromSet = new Set(), toSet = new Set(), jumpSet = new Set();
  const active = drag ? drag.from : sel;
  for (const m of legal) {
    if (m.type === 'place') placeSet.add(m.to);
    else {
      fromSet.add(m.from);
      if (active === m.from) {
        toSet.add(m.to);
        if (!geo.adj[m.from].includes(m.to)) jumpSet.add(m.to);
      }
    }
  }
  const threats = new Set(view.threats || []);

  const pointAt = (x, y) => {
    let best = -1, bd = Infinity;
    geo.xy.forEach(([px, py], i) => { const d = Math.hypot(px - x, py - y); if (d < bd) { bd = d; best = i; } });
    return bd <= 0.75 ? best : -1;
  };
  const tap = (p) => {
    if (!myTurn || p < 0) return;
    if (placeSet.has(p)) { onMove?.({ type: 'place', to: p }); return; }
    if (sel !== null && toSet.has(p)) { const from = sel; setSel(null); onMove?.({ type: 'move', from, to: p }); return; }
    if (fromSet.has(p)) { setSel(sel === p ? null : p); return; }
    setSel(null);
  };
  const toUser = (e) => {
    const m = svgRef.current?.getScreenCTM?.();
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
    setDrag({ ...drag, x: u.x, y: u.y, moved: drag.moved || Math.hypot(u.x - drag.sx, u.y - drag.sy) > 0.25 });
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
      geo.xy.forEach(([x, y], i) => {
        const dx = x - geo.xy[cur][0], dy = y - geo.xy[cur][1];
        const along = dx * dir[0] + dy * dir[1];
        if (along <= 0.01) return;
        const d = along + (Math.abs(dx * dir[1]) + Math.abs(dy * dir[0])) * 2;
        if (d < bd) { bd = d; best = i; }
      });
      setCursor(best);
    } else if ((e.key === 'Enter' || e.key === ' ') && cursor !== null) { e.preventDefault(); tap(cursor); }
    else if (e.key === 'Escape') { setSel(null); setCursor(null); }
  };

  // Status line.
  let status, tone = '';
  if (view.phase === 'over') {
    const loserId = view.players.find((p) => p !== view.winner);
    if (view.left && view.left !== me) status = say(T.opponentLeft, lang, { name: byId[view.left]?.name || '' });
    else if (view.reason === 'timeout') status = say(view.winner === me ? T.youWin : T.forfeit, lang, { name: name(loserId) });
    else if (view.draw) status = say(view.reason === 'repetition' ? T.drawRepeat : T.drawQuiet, lang);
    else {
      const why = view.reason === 'captures' ? say(T.tigersWin, lang, { n: view.captured }) : view.winner === view.goats ? say(T.goatsWin, lang) : say(T.goatsStuck, lang);
      status = `${view.winner === me ? say(T.youWin, lang) : say(T.theyWin, lang, { name: name(view.winner) })}. ${why}`;
      if (view.winner === me) tone = 'good';
    }
  } else if (last?.auto && last.by !== view.turn) status = say(T.timedOut, lang, { name: name(last.by) });
  else if (view.turn === me) {
    tone = 'turn';
    status = say(view.stage === 'place' ? T.yourPlace : sel !== null ? T.pickTarget : view.stage === 'tiger' ? T.yourTiger : T.yourGoat, lang);
  } else status = say(byId[view.turn]?.isBot ? T.thinking : T.theirTurn, lang, { name: name(view.turn) });

  const strip = (id) => {
    const isTiger = id === view.tigers;
    return (
      <div className={`bc-side rl-mat rl-wood-dark rl-plaque ${play && view.turn === id ? 'is-turn' : ''}`}>
        <span className={`bc-badge ${isTiger ? 'is-tiger' : 'is-goat'}`} aria-hidden="true">{isTiger ? <TigerToken /> : <GoatToken />}</span>
        <span className="bc-name">{name(id)}<small>{say(isTiger ? T.tigers : T.goats, lang)}</small></span>
        {isTiger ? (
          <span className="bc-count">
            <span className="bc-pips" aria-hidden="true">{Array.from({ length: view.target }, (_, i) => <i key={i} className={i < view.captured ? 'is-on' : ''} />)}</span>
            {say(T.taken, lang, { n: view.captured, t: view.target })}
          </span>
        ) : (
          <span className="bc-count">{view.hand > 0 ? say(T.inHand, lang, { n: view.hand }) : null}</span>
        )}
      </div>
    );
  };

  const seated = view.players.includes(me);
  const oppId = seated ? view.players.find((p) => p !== me) : view.tigers;
  const meId = seated ? me : view.goats;
  const lastPts = new Set(last ? [last.to, last.from].filter((x) => x !== null && x !== undefined) : []);
  const ghost = last?.over !== null && last?.over !== undefined && !view.board[last.over] ? last.over : null;
  const ariaFor = (p) => {
    const v = view.board[p];
    let s = `${say(T.point, lang, { n: p + 1 })}, ${v === 2 ? say(T.tiger, lang) : v === 1 ? say(T.goat, lang) : say(T.empty, lang)}`;
    if (jumpSet.has(p)) s += `, ${say(T.capture, lang)}`;
    else if (toSet.has(p) || placeSet.has(p)) s += `, ${say(T.target, lang)}`;
    if (v === 1 && threats.has(p)) s += `, ${say(T.inDanger, lang)}`;
    return s;
  };

  return (
    <div className={`bc is-${view.variant}`} style={{ '--bc-ar': `${box.w} / ${box.h}`, '--bc-arn': box.w / box.h, '--bc-piece': `${(box.piece / box.w) * 100}%` }}>
      {strip(oppId)}
      <div className="bc-frame rl-mat rl-wood rl-frame rl-bevel-lg">
        <div
          ref={boardRef}
          className={`bc-board rl-mat rl-stone rl-surface ${myTurn ? 'is-live' : ''}`}
          role="application"
          tabIndex={0}
          aria-label={cursor !== null ? ariaFor(cursor) : say(T.boardLabel, lang)}
          onKeyDown={onKey}
          onBlur={() => setCursor(null)}
        >
          <svg ref={svgRef} className="bc-svg" viewBox={`${box.x0} ${box.y0} ${box.w} ${box.h}`}
            onPointerDown={onDown} onPointerMove={onMoveP} onPointerUp={onUp} onPointerCancel={() => setDrag(null)}>
            <path className="bc-line-lo" d={box.lines} transform="translate(0.025 0.03)" />
            <path className="bc-line" d={box.lines} />
            {geo.xy.map(([x, y], i) => (
              <g key={i} className={lastPts.has(i) ? 'is-last' : ''}>
                <Pit cx={x} cy={y} r={0.11} />
                {lastPts.has(i) && <circle className="bc-lastring" cx={x} cy={y} r={0.2} />}
                {(toSet.has(i) || placeSet.has(i)) && <circle className={`bc-hint ${jumpSet.has(i) ? 'is-jump' : ''}`} cx={x} cy={y} r={jumpSet.has(i) ? 0.24 : 0.18} />}
                {cursor === i && <circle className="bc-cursor" cx={x} cy={y} r={0.42} />}
              </g>
            ))}
          </svg>
          <div className="bc-pieces" aria-hidden="true">
            {ghost !== null && (
              <span key={`g${view.moves}`} className="bc-piece is-ghost" style={{ left: pctX(geo.xy[ghost][0]), top: pctY(geo.xy[ghost][1]) }}><GoatToken /></span>
            )}
            {view.board.map((v, i) => {
              if (!v) return null;
              const dragging = drag && drag.moved && drag.from === i;
              const [x, y] = dragging ? [drag.x, drag.y] : geo.xy[i];
              const cls = ['bc-piece', v === 2 ? 'is-tiger' : 'is-goat', 'rl-liftable', sel === i || dragging ? 'is-lifted' : '', dragging ? 'is-drag' : '',
                fromSet.has(i) && sel === null && !drag ? 'is-movable' : '', v === 1 && threats.has(i) && play ? 'is-danger' : ''].filter(Boolean).join(' ');
              return (
                <span key={i} data-pt={i} className={cls} style={{ left: pctX(x), top: pctY(y) }}>
                  {v === 2 ? <TigerToken /> : <GoatToken />}
                </span>
              );
            })}
          </div>
          {view.phase === 'over' && (
            <div className={`bc-result ${tone === 'good' ? 'is-good' : ''}`} aria-hidden="true"><span>{status}</span></div>
          )}
        </div>
      </div>
      <div className="bc-foot">
        {strip(meId)}
        <div className={`bc-status rl-mat rl-wood-dark rl-plaque ${tone ? `is-${tone}` : ''}`} aria-live="polite">
          <span className="bc-status-text">{status}</span>
          {sel !== null && myTurn && <button type="button" className="bc-clear" onClick={() => setSel(null)}>{say(T.cancel, lang)}</button>}
        </div>
      </div>
    </div>
  );
}

function tableSounds(p, n, sound) {
  const m = n.lastMove;
  if (!m || (n.moves || 0) <= (p.moves || 0)) return;
  if (m.over !== null && m.over !== undefined) { sound('move'); setTimeout(() => sound('capture'), 260); }
  else sound(m.type === 'place' ? 'place' : 'move');
}
