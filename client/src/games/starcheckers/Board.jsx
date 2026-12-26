import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n';
import meta from './meta.js';
import { useViewSound } from '../../play/feel/sound';
import { withBuzz } from '../../play/feel/buzz';
import { useReal, Marble, TexturePattern, hopAlong, liftAndPlace, landSquash } from '../../play/real';
import { HOLES, POINTS, NB, JUMP, N_HOLES, opposite } from '../../../../games/starcheckers/index.js';
import ZoomBoard from '../../play/ZoomBoard';
import './Board.css';

const FALLBACK = ['var(--bad)', 'var(--info)', 'var(--ok)', 'var(--brass)', 'var(--ink-2)', 'var(--ink-3)'];
const SPACING = Math.sqrt(3);    // distance between neighbouring holes in board units
const HIT = SPACING / Math.sqrt(3); // the nearest hole is the one under the finger (its hexagonal cell)
const SNAP = SPACING * 1.2;      // off the holes (past the star's edge): nearest useful hole within this reach
const MARBLE_R = 0.7;
const HOLE_R = 0.46;
// The star's outline (unrotated): its six tips and six inner corners.
const STAR = (() => {
  const pts = [];
  for (let k = 0; k < 12; k++) {
    const ang = (Math.PI / 6) * k + Math.PI / 2;
    const r = k % 2 === 0 ? 12 * 1.0 + 1.9 : 6.93 + 1.1;
    pts.push([r * Math.cos(ang), r * Math.sin(ang)]);
  }
  return pts;
})();
const VB = 14.4; // half-size of the view box (the star is 6-fold symmetric, so any 60-degree turn fits)

function say(entry, lang, vars) {
  const s = (entry && (entry[lang] || entry.en)) || '';
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k]))) : s;
}

// Landings for one more jump from `q` for a chain that started at path[0] (same rule as the server).
function jumpsFrom(board, path) {
  const from = path[0], q = path[path.length - 1];
  const seen = new Set(path);
  const out = [];
  for (let d = 0; d < 6; d++) {
    const over = NB[q][d], land = JUMP[q][d];
    if (land < 0 || over === from || board[over] === 0) continue;
    if (board[land] !== 0 || seen.has(land)) continue;
    out.push(land);
  }
  return out;
}

export default function Board({ view, me, players = [], onMove, disabled = false }) {
  useViewSound(view, (p, n, s) => tableSounds(p, n, withBuzz(s)));
  useReal();
  const lang = useLang();
  const T = meta.text;
  const svgRef = useRef(null);
  const [path, setPath] = useState([]);    // the chain being built: [from, landing, ...]
  const [press, setPress] = useState(-1);  // hole under a pressed finger
  const [cursor, setCursor] = useState(-1); // keyboard focus hole
  const sig = view ? `${view.moves}-${view.turn}-${view.phase}` : '';
  useEffect(() => { setPath([]); setPress(-1); }, [sig]);

  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  const ids = view?.players || [];
  const myPoint = view?.seats?.[me];
  const turnPoint = Number.isInteger(myPoint) ? myPoint : (view?.seats?.[ids[0]] ?? 0);
  // Rotate the star so your own point is at the bottom.
  const pos = useMemo(() => {
    const th = (-turnPoint * Math.PI) / 3;
    const c = Math.cos(th), s = Math.sin(th);
    return HOLES.map((h) => ({ x: h.x * c - h.y * s, y: h.x * s + h.y * c }));
  }, [turnPoint]);
  const starPts = useMemo(() => {
    const th = (-turnPoint * Math.PI) / 3;
    const c = Math.cos(th), s = Math.sin(th);
    return STAR.map(([x, y]) => `${(x * c - y * s).toFixed(3)},${(x * s + y * c).toFixed(3)}`).join(' ');
  }, [turnPoint]);

  // Movement: the marble that just moved hops along its path (or is lifted and set down for a step).
  const seen = useRef(null);
  const sentRef = useRef(null);
  useLayoutEffect(() => {
    if (!view) return;
    if (seen.current === null || view.moves < seen.current) { seen.current = view.moves; return; }
    if (seen.current === view.moves) return;
    seen.current = view.moves;
    const lm = view.lastMove;
    const svg = svgRef.current;
    if (!lm?.path || lm.path.length < 2 || !svg) return;
    const to = lm.path[lm.path.length - 1];
    const el = svg.querySelector(`[data-m="${to}"] .sc-m-in`);
    if (!el) return;
    // A chain you just built yourself is already shown where it ended: only set it down.
    if (sentRef.current && sentRef.current === lm.path.join('-')) { sentRef.current = null; landSquash(el, { amount: 0.8 }); return; }
    const off = (i) => ({ x: pos[i].x - pos[to].x, y: pos[i].y - pos[to].y });
    if (lm.path.length === 2 && NB[lm.path[0]].includes(to)) {
      const o = off(lm.path[0]);
      liftAndPlace(el, { dx: o.x, dy: o.y, lift: 0.9, duration: 380 });
    } else {
      hopAlong(el, lm.path.slice(0, -1).map(off), { hop: 1.1, stepMs: 230 });
    }
  }, [view?.moves]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!view || !Array.isArray(view.board) || view.board.length !== N_HOLES) return null;

  const slotColor = (slot) => byId[ids[slot - 1]]?.color || FALLBACK[(slot - 1) % FALLBACK.length];
  const colorOf = (id) => slotColor(ids.indexOf(id) + 1);
  const name = (id) => (id === me ? say(T.you, lang) : byId[id]?.name || '');
  const mySlot = ids.indexOf(me) + 1;
  const myTurn = view.phase === 'play' && view.turn === me && !disabled && mySlot > 0;
  const legal = myTurn && Array.isArray(view.legal) ? view.legal : [];

  // What the board looks like with the chain so far (the marble sits at the end of the chain).
  const board = view.board.slice();
  if (path.length > 1) { board[path[0]] = 0; board[path[path.length - 1]] = mySlot; }
  const origins = new Set(legal.map((p) => p[0]));
  const targets = new Set();
  if (myTurn && path.length === 1) {
    for (const p of legal) if (p[0] === path[0] && p.length === 2 && NB[path[0]].includes(p[1])) targets.add(p[1]);
    for (const l of jumpsFrom(view.board, path)) targets.add(l);
  } else if (myTurn && path.length > 1) {
    for (const l of jumpsFrom(view.board, path)) targets.add(l);
  }
  const chainTip = path.length > 1 ? path[path.length - 1] : -1;

  const submit = (p) => { sentRef.current = p.length > 2 ? p.join('-') : null; setPath([]); setPress(-1); onMove?.({ type: 'move', path: p }); };
  const act = (i) => {
    if (!myTurn || i < 0) return;
    if (path.length && targets.has(i)) {
      const np = [...path, i];
      const isStep = path.length === 1 && NB[path[0]].includes(i);
      if (isStep || !jumpsFrom(view.board, np).length) submit(np);
      else setPath(np);
      return;
    }
    if (path.length > 1 && i === chainTip) { submit(path); return; }
    if (path.length === 1 && i === path[0]) { setPath([]); return; }
    if (path.length <= 1 && origins.has(i)) { setPath([i]); return; }
    if (path.length > 1) return; // keep a chain in progress; Clear resets it
    setPath([]);
  };

  // Holes a tap can do something with right now.
  const useful = (i) => targets.has(i) || i === chainTip || (path.length <= 1 && origins.has(i));
  // Hit test: pointer -> SVG user units (measured on the svg itself) -> the hole whose cell holds the
  // point (the nearest hole, at most SPACING / sqrt3 away). Only a tap off the holes, past the star's
  // edge, snaps to the nearest useful hole within SNAP. While a finger is down the ring shows the hole
  // that will be used, and sliding the finger moves it before it lifts.
  const holeAt = (e) => {
    const svg = svgRef.current;
    const m = svg?.getScreenCTM?.();
    if (!m) return -1;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    let best = -1, bd = HIT * HIT, near = -1, nd = SNAP * SNAP;
    for (let i = 0; i < N_HOLES; i++) {
      const dx = pos[i].x - p.x, dy = pos[i].y - p.y;
      const d = dx * dx + dy * dy;
      if (d <= bd) { bd = d; best = i; }
      if (d <= nd && useful(i)) { nd = d; near = i; }
    }
    return best >= 0 ? best : near;
  };
  const onDown = (e) => {
    if (!myTurn || (e.pointerType === 'mouse' && e.button !== 0)) return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
    setPress(holeAt(e));
  };
  const onMoveP = (e) => { if (press !== -1 || e.buttons) { if (myTurn && (e.pointerType !== 'mouse' || e.buttons)) setPress(holeAt(e)); } };
  const onUp = (e) => {
    if (!myTurn) return;
    const i = holeAt(e);
    setPress(-1);
    act(i);
  };

  const onKey = (e) => {
    const dirs = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
    const v = dirs[e.key];
    if (v) {
      e.preventDefault();
      const cur = cursor >= 0 ? cursor : (path[path.length - 1] ?? [...origins][0] ?? 60);
      let best = cur, bs = 0.3;
      for (const n of NB[cur]) {
        if (n < 0) continue;
        const dx = pos[n].x - pos[cur].x, dy = pos[n].y - pos[cur].y;
        const s = (dx * v[0] + dy * v[1]) / Math.hypot(dx, dy);
        if (s > bs) { bs = s; best = n; }
      }
      setCursor(best);
    } else if ((e.key === 'Enter' || e.key === ' ') && cursor >= 0) {
      e.preventDefault();
      act(cursor);
    } else if (e.key === 'Escape') setPath([]);
  };

  // Status line.
  const last = view.lastMove || null; // never the raw move prop: it has no result yet
  let status, tone = '';
  if (view.phase === 'over') {
    if (view.winner === me) { status = say(T.youWin, lang); tone = 'good'; }
    else if (view.winner) status = say(T.theyWin, lang, { name: name(view.winner) });
    else status = say(view.reason === 'turns' ? T.turnsOver : T.draw, lang);
    if (view.reason === 'left' && view.left && view.left !== me && ids.length === 2) status = say(T.opponentLeft, lang, { name: byId[view.left]?.name || '' });
  } else if (myTurn) {
    status = say(path.length > 1 ? T.keepJumping : path.length === 1 ? T.pickHole : T.yourTurn, lang);
    tone = 'turn';
  } else if (last?.auto && last.by !== view.turn) status = say(T.timedOut, lang, { name: name(last.by) });
  else if (view.passed?.length) status = say(T.passed, lang, { name: name(view.passed[0]) });
  else status = say(byId[view.turn]?.isBot ? T.thinking : T.theirTurn, lang, { name: name(view.turn) });

  const turnsLeft = Number.isInteger(myPoint) ? (view.homeLimit || 30) - (view.turns?.[me] || 0) : 99;
  const stillHome = Number.isInteger(myPoint) && POINTS[myPoint].cells.some((i) => view.board[i] === mySlot);
  const warnHome = view.phase === 'play' && stillHome && turnsLeft <= 8 && turnsLeft > 0;

  // Seat tints: each player's home point in their colour; your target ringed.
  const tri = (p) => POINTS[p].cells;
  const seatPoints = ids.map((id) => ({ id, p: view.seats[id], slot: ids.indexOf(id) + 1 }));
  const myTarget = Number.isInteger(myPoint) ? opposite(myPoint) : -1;
  const lastPath = last?.path || [];
  const pathD = (p) => p.map((i, k) => `${k ? 'L' : 'M'}${pos[i].x.toFixed(3)} ${pos[i].y.toFixed(3)}`).join('');

  const outText = (id) => {
    const r = view.outReason?.[id];
    return r === 'left' ? say(T.outLeft, lang) : r === 'stalled' ? say(T.outStalled, lang) : r === 'timeout' ? say(T.outTimeout, lang) : '';
  };
  const ariaFor = (i) => {
    const v = board[i];
    let s = say(T.hole, lang, { n: i + 1 });
    if (v) s += `, ${v === mySlot ? say(T.own, lang) : say(T.theirs, lang, { name: name(ids[v - 1]) })}`;
    if (targets.has(i)) s += `, ${say(T.target, lang)}`;
    return s;
  };

  return (
    <div className="sc" style={{ '--sc-me': mySlot ? slotColor(mySlot) : 'var(--ink-3)' }}>
      <ul className={`sc-seats n${ids.length}`} aria-label={say(T.boardLabel, lang)}>
        {seatPoints.map(({ id }) => {
          const out = view.out?.includes(id);
          return (
            <li key={id} className={`sc-seat rl-mat rl-wood-dark rl-plaque ${view.phase === 'play' && view.turn === id ? 'is-turn' : ''} ${out ? 'is-out' : ''} ${view.winner === id ? 'is-win' : ''}`} style={{ '--sc-c': colorOf(id) }}>
              <span className="sc-dot" aria-hidden="true" />
              <span className="sc-name">{name(id)}</span>
              <span className="sc-count">{out ? outText(id) : say(T.across, lang, { n: view.home?.[id] ?? 0 })}</span>
            </li>
          );
        })}
      </ul>

      <ZoomBoard cols={13} className="sc-zoom">
      <div className="sc-frame rl-mat rl-wood-dark rl-frame rl-bevel-lg">
        <div className={`sc-surface rl-surface ${myTurn ? 'is-live' : ''}`}>
          {view.phase === 'over' && (
            <div className={`sc-result ${tone === 'good' ? 'is-good' : ''}`} aria-hidden="true"><span>{status}</span></div>
          )}
          <svg
            ref={svgRef}
            className="sc-svg"
            viewBox={`${-VB} ${-VB} ${VB * 2} ${VB * 2}`}
            role="application"
            tabIndex={0}
            aria-label={cursor >= 0 ? ariaFor(cursor) : say(T.boardLabel, lang)}
            onPointerDown={onDown}
            onPointerMove={onMoveP}
            onPointerUp={onUp}
            onPointerCancel={() => setPress(-1)}
            onKeyDown={onKey}
            onBlur={() => setCursor(-1)}
          >
            <defs>
              <TexturePattern id="sc-wood" name="grain" tile={16} base="var(--sc-wood)" rotate={8} />
            </defs>
            {/* The wooden star, with its own grain and a lit edge */}
            <polygon className="sc-star-sh" points={starPts} transform="translate(0.25 0.45)" />
            <polygon className="sc-star" points={starPts} fill="url(#sc-wood)" />
            <polygon className="sc-star-lit" points={starPts} fill="url(#rl-sheen)" />
            <polygon className="sc-star-rim" points={starPts} />

            {/* Home tints */}
            {seatPoints.map(({ id, p }) => (
              <g key={`t${id}`} className={`sc-tint ${view.out?.includes(id) ? 'is-out' : ''}`} style={{ '--sc-c': colorOf(id) }}>
                {tri(p).map((i) => <circle key={i} cx={pos[i].x} cy={pos[i].y} r={SPACING * 0.58} />)}
              </g>
            ))}
            {myTarget >= 0 && (
              <g className="sc-goal" style={{ '--sc-c': slotColor(mySlot) }}>
                {tri(myTarget).map((i) => <circle key={i} cx={pos[i].x} cy={pos[i].y} r={HOLE_R + 0.2} />)}
              </g>
            )}

            {/* Holes */}
            {pos.map((p, i) => (
              <g key={`h${i}`}>
                <circle className="sc-hole" cx={p.x} cy={p.y} r={HOLE_R} />
                <circle cx={p.x} cy={p.y} r={HOLE_R} fill="url(#rl-recess)" />
              </g>
            ))}

            {/* Last move's path */}
            {lastPath.length > 1 && path.length < 2 && (
              <path className="sc-trail" d={pathD(lastPath)} style={{ '--sc-c': colorOf(last.by) }} />
            )}
            {path.length > 1 && <path className="sc-trail is-mine" d={pathD(path)} />}

            {/* Places you can move to */}
            {[...targets].map((i) => (
              <circle key={`g${i}`} className={`sc-target ${press === i ? 'is-press' : ''}`} cx={pos[i].x} cy={pos[i].y} r={HOLE_R + 0.12} />
            ))}

            {/* Marbles */}
            {board.map((v, i) => {
              if (!v) return null;
              const sel = path[0] === i || i === chainTip;
              const can = myTurn && !path.length && origins.has(i);
              return (
                <g key={`m${i}`} data-m={i} className={`sc-m ${sel ? 'is-sel' : ''} ${can ? 'is-can' : ''}`} transform={`translate(${pos[i].x.toFixed(3)} ${pos[i].y.toFixed(3)})`}>
                  <g className="sc-m-in">
                    <Marble cx={0} cy={0} r={MARBLE_R} color={slotColor(v)} />
                  </g>
                </g>
              );
            })}
            {lastPath.length > 1 && path.length < 2 && view.board[lastPath[lastPath.length - 1]] && (
              <circle className="sc-lastring" cx={pos[lastPath[lastPath.length - 1]].x} cy={pos[lastPath[lastPath.length - 1]].y} r={MARBLE_R + 0.16} />
            )}

            {/* Finger feedback: a ring around the hole under a pressed finger */}
            {press >= 0 && (
              <circle className={`sc-press ${targets.has(press) || origins.has(press) || press === chainTip ? 'is-ok' : ''}`} cx={pos[press].x} cy={pos[press].y} r={SPACING * 0.78} />
            )}
            {cursor >= 0 && <circle className="sc-cursor" cx={pos[cursor].x} cy={pos[cursor].y} r={MARBLE_R + 0.28} />}
          </svg>
        </div>
      </div>
      </ZoomBoard>

      <div className={`sc-status rl-mat rl-wood-dark rl-plaque ${tone ? `is-${tone}` : ''}`} aria-live="polite">
        <span className="sc-status-text">{warnHome && !path.length ? say(T.leaveHome, lang, { n: turnsLeft }) : status}</span>
        {myTurn && path.length > 1 && (
          <button type="button" className="sc-btn is-end rl-key rl-key-brass" onClick={() => submit(path)}>{say(T.endTurn, lang)}</button>
        )}
        {myTurn && path.length > 0 && (
          <button type="button" className="sc-btn rl-key" onClick={() => setPath([])}>{say(T.cancel, lang)}</button>
        )}
      </div>
    </div>
  );
}

// Sounds from what changed in the view (play/feel/sound.js): a marble set down, a hop per jump.
function tableSounds(p, n, sound) {
  const m = n.lastMove;
  if (n.phase === 'over' && p.phase !== 'over') { setTimeout(() => sound('goal'), 200); }
  if (!m || (n.moves || 0) <= (p.moves || 0)) return;
  const hops = m.path.length - 1;
  const step = hops === 1 && NB[m.path[0]].includes(m.path[1]);
  if (step) { sound('place'); return; }
  for (let k = 0; k < Math.min(hops, 6); k++) setTimeout(() => sound(k === hops - 1 ? 'place' : 'tap'), k * 230);
}
