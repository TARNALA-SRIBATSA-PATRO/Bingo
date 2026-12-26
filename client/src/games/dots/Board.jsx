import { useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n';
import meta from './meta.js';
import { useViewSound } from '../../play/feel/sound';
import { useReal } from '../../play/real';
import { haptic } from '../../utils/haptics';
import './Board.css';

// Board units: 100 between neighbouring dots, PAD around the outer dots so edge lines have
// room to be tapped. Every point of the board belongs to its nearest line, so each line's
// target is a diamond one cell wide (about 49 px on a 6 x 6 board at 360 px).
const CELL = 100;
const PAD = 44;
const FALLBACK = ['var(--brass)', 'var(--info)', 'var(--ok)', 'var(--bad)'];

function say(entry, vars) {
  const s = entry || '';
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k]))) : s;
}

const keyOf = (l) => (l ? `${l.o}${l.r}-${l.c}` : '');
const same = (a, b) => !!a && !!b && a.o === b.o && a.r === b.r && a.c === b.c;
const idx = (n, l) => (l.o === 'h' ? l.r * n + l.c : l.r * (n + 1) + l.c);
const ownerOf = (view, l) => (l.o === 'h' ? view.h : view.v)[idx(view.size, l)];
const ends = (l) => {
  const x = PAD + l.c * CELL, y = PAD + l.r * CELL;
  return l.o === 'h' ? [x, y, x + CELL, y] : [x, y, x, y + CELL];
};
const mid = (l) => (l.o === 'h' ? [l.c + 0.5, l.r] : [l.c, l.r + 0.5]);

// Nearest line to a point given in board units.
function nearest(n, x, y) {
  const u = (x - PAD) / CELL, w = (y - PAD) / CELL;
  if (u < -0.75 || w < -0.75 || u > n + 0.75 || w > n + 0.75) return null;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const hr = clamp(Math.round(w), 0, n), hc = clamp(Math.floor(u), 0, n - 1);
  const vc = clamp(Math.round(u), 0, n), vr = clamp(Math.floor(w), 0, n - 1);
  const dh = Math.abs(w - hr) + Math.max(0, Math.abs(u - (hc + 0.5)) - 0.5);
  const dv = Math.abs(u - vc) + Math.max(0, Math.abs(w - (vr + 0.5)) - 0.5);
  return dh <= dv ? { o: 'h', r: hr, c: hc } : { o: 'v', r: vr, c: vc };
}

function allLines(n) {
  const out = [];
  for (let r = 0; r <= n; r++) for (let c = 0; c < n; c++) out.push({ o: 'h', r, c });
  for (let r = 0; r < n; r++) for (let c = 0; c <= n; c++) out.push({ o: 'v', r, c });
  return out;
}

export default function Board({ view, me, players = [], onMove, disabled = false, lastMove }) {
  useViewSound(view, (p, n, s) => tableSounds(p, n, s, me));
  useReal();
  const lang = useLang();
  const T = { ...meta.text.en, ...(meta.text[lang] || {}) };
  const svgRef = useRef(null);
  const [hover, setHover] = useState(null);
  const [press, setPress] = useState(null);
  const [cursor, setCursor] = useState(null);

  const n = view?.size || 0;
  const lines = useMemo(() => (n ? allLines(n) : []), [n]);
  const order = view?.players || [];
  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  const color = (id) => byId[id]?.color || FALLBACK[Math.max(0, order.indexOf(id)) % FALLBACK.length];
  const nameOf = (id) => (id === me ? say(T.you) : byId[id]?.name || '');
  const initial = (id) => (byId[id]?.name || '?').trim().charAt(0).toUpperCase() || '?';

  if (!view || !n || !Array.isArray(view.h)) return null;

  const last = view.lastMove || lastMove || null;
  const myTurn = !view.over && view.turn === me && !disabled;
  const open = (l) => !!l && ownerOf(view, l) === null;
  const size = n * CELL + 2 * PAD;
  const fresh = new Set((view.lastBoxes || []).map((b) => `${b.r}-${b.c}`));
  // Every line of the latest turn (a chain of extra turns) is marked, numbered in the order drawn.
  const streak = view.streak && view.streak.lines?.length > 1 ? view.streak : null;
  const streakNo = (l) => (streak ? streak.lines.findIndex((x) => same(x, l)) + 1 : 0);
  const took = view.streak && view.streak.by !== view.turn ? view.streak.boxes?.length || 0 : 0;

  // Status line.
  let status, tone = '';
  if (view.over) {
    const w = view.winners || [];
    if (view.draw) status = say(T.draw, { names: w.map(nameOf).join(', ') });
    else if (w[0] === me) { status = say(T.youWin); tone = 'good'; }
    else status = say(T.theyWin, { name: nameOf(w[0]) });
  } else if (last?.auto && last.by !== view.turn) {
    status = say(T.timedOut, { name: nameOf(last.by) });
  } else if (view.turn === me) {
    if (last && last.by === me && view.lastBoxes?.length) status = say(T.again);
    else if (took > 0 && view.streak.by !== me) status = say(took === 1 ? T.tookOne : T.took, { name: nameOf(view.streak.by), n: took });
    else status = say(T.yourTurn);
    tone = 'turn';
  } else {
    status = say(byId[view.turn]?.isBot ? T.thinking : T.theirTurn, { name: nameOf(view.turn) });
  }

  // Pointer: every point maps to its nearest line.
  const lineAt = (e) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (!rect.width) return null;
    const x = ((e.clientX - rect.left) / rect.width) * size;
    const y = ((e.clientY - rect.top) / rect.height) * size;
    return nearest(n, x, y);
  };
  const onPointerDown = (e) => {
    if (!myTurn || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const l = lineAt(e);
    if (!open(l)) return;
    setPress(l);
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* capture is optional */ }
  };
  const onPointerMove = (e) => {
    if (!myTurn) return;
    const l = lineAt(e);
    if (press) { if (open(l)) setPress(l); return; }
    if (e.pointerType === 'mouse') setHover(open(l) ? l : null);
  };
  const onPointerUp = (e) => {
    if (!press) return;
    const l = lineAt(e);
    setPress(null);
    setHover(null);
    if (myTurn && open(l) && same(l, press)) onMove?.({ o: l.o, r: l.r, c: l.c });
  };
  const onPointerCancel = () => setPress(null);
  const onPointerLeave = () => setHover(null);

  // Keyboard: arrows move a cursor to the nearest line in that direction, Enter or Space draws.
  const onKeyDown = (e) => {
    const dirs = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] };
    const cur = cursor && lines.some((l) => same(l, cursor)) ? cursor : lines.find(open) || lines[0];
    if (dirs[e.key]) {
      e.preventDefault();
      const [dx, dy] = dirs[e.key];
      const [cx, cy] = mid(cur);
      let best = null, bestD = Infinity;
      for (const l of lines) {
        const [x, y] = mid(l);
        const along = (x - cx) * dx + (y - cy) * dy;
        if (along <= 0.01) continue;
        const off = Math.abs((x - cx) * dy) + Math.abs((y - cy) * dx);
        const d = along + off * 2;
        if (d < bestD) { bestD = d; best = l; }
      }
      setCursor(best || cur);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (myTurn && open(cur)) onMove?.({ o: cur.o, r: cur.r, c: cur.c });
      setCursor(cur);
    }
  };

  const preview = myTurn ? (press || hover) : null;
  const meColor = color(me);
  const active = view.active || order;

  return (
    <div className="dab" style={{ '--dab-me': meColor }}>
      <div className={`dab-scores n${order.length}`} style={{ gridTemplateColumns: `repeat(${order.length}, minmax(0, 1fr))` }}>
        {order.map((id) => {
          const gone = !active.includes(id);
          const turn = !view.over && view.turn === id;
          const won = view.over && (view.winners || []).includes(id);
          const n2 = view.scores?.[id] || 0;
          return (
            <div
              key={id}
              className={`dab-score rl-mat rl-wood-dark rl-plaque${turn ? ' is-turn' : ''}${gone ? ' is-gone' : ''}${won ? ' is-won' : ''}`}
              style={{ '--dab-c': color(id) }}
              aria-label={say(T.scoreLabel, { name: nameOf(id), n: n2 })}
            >
              <span className="dab-score-chip" aria-hidden="true">{initial(id)}</span>
              <span className="dab-score-name">{gone ? say(T.left) : nameOf(id)}</span>
              <span className="dab-score-n">{n2}</span>
            </div>
          );
        })}
      </div>

      <div className={`dab-status rl-mat rl-wood-dark rl-plaque${tone ? ` is-${tone}` : ''}`} aria-live="polite">
        <span className="dab-status-text">{status}</span>
      </div>

      <div className={`dab-board rl-mat rl-wood rl-bevel-lg rl-drop${myTurn ? ' is-live' : ''}`}>
        <span className="dab-clip rl-mat rl-brass" aria-hidden="true" />
        <div className="dab-sheet rl-mat rl-paper">
        <svg
          ref={svgRef}
          className="dab-svg"
          viewBox={`0 0 ${size} ${size}`}
          role="group"
          tabIndex={0}
          aria-label={say(T.boardLabel, { n })}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerCancel}
          onPointerLeave={onPointerLeave}
          onKeyDown={onKeyDown}
          onBlur={() => setCursor(null)}
        >
          <defs>
            <filter id="dab-rough" filterUnits="userSpaceOnUse" x="0" y="0" width={size} height={size}>
              <feTurbulence type="fractalNoise" baseFrequency="0.08" numOctaves="2" seed="4" result="n" />
              <feDisplacementMap in="SourceGraphic" in2="n" scale="3.2" />
            </filter>
            {order.map((id, k) => (
              <pattern key={id} id={`dab-h${k}`} width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <line x1="0" y1="0" x2="0" y2="9" strokeWidth="3.2" style={{ stroke: color(id) }} />
              </pattern>
            ))}
          </defs>
          {/* boxes */}
          {view.boxes.map((owner, i) => {
            if (!owner) return null;
            const r = Math.floor(i / n), c = i % n;
            const x = PAD + c * CELL, y = PAD + r * CELL;
            const isNew = fresh.has(`${r}-${c}`);
            return (
              <g key={`b${i}`} className={`dab-box${isNew ? ' is-new' : ''}${view.over && (view.winners || []).includes(owner) ? ' is-champ' : ''}`} style={{ '--dab-c': color(owner) }}>
                <rect className="dab-wash" x={x + 8} y={y + 8} width={CELL - 16} height={CELL - 16} rx="4" />
                <rect className="dab-hatch" x={x + 8} y={y + 8} width={CELL - 16} height={CELL - 16} rx="4" fill={`url(#dab-h${Math.max(0, order.indexOf(owner))})`} />
                <text className="dab-badge" x={x + CELL / 2} y={y + CELL / 2} dy="0.36em" textAnchor="middle" transform={`rotate(${((i * 7) % 11) - 5} ${x + CELL / 2} ${y + CELL / 2})`}>{initial(owner)}</text>
              </g>
            );
          })}

          {/* empty slots */}
          {lines.map((l) => {
            if (!open(l)) return null;
            const [x1, y1, x2, y2] = ends(l);
            return <line key={`s${keyOf(l)}`} className="dab-slot" x1={x1} y1={y1} x2={x2} y2={y2} />;
          })}

          {/* last line glow */}
          {last && !open(last) && (() => {
            const [x1, y1, x2, y2] = ends(last);
            return <line key={`g${keyOf(last)}-${view.moves}`} className="dab-glow" x1={x1} y1={y1} x2={x2} y2={y2} style={{ stroke: color(last.by) }} />;
          })()}

          {/* drawn lines */}
          <g className="dab-marks" filter="url(#dab-rough)">
          {lines.map((l) => {
            const owner = ownerOf(view, l);
            if (owner === null) return null;
            const [x1, y1, x2, y2] = ends(l);
            const cls = `dab-line${same(l, last) ? ' is-last' : ''}${streakNo(l) ? ' is-streak' : ''}`;
            const pen = { x1, y1, x2, y2, pathLength: 1 };
            return (
              <g key={`d${keyOf(l)}`} className="dab-pen" style={{ stroke: color(owner) }}>
                <line className={`${cls} dab-bleed`} {...pen} />
                <line className={`${cls} dab-ink`} {...pen} />
                <line className={`${cls} dab-gloss`} {...pen} x1={x1 - 1.5} y1={y1 - 2} x2={x2 - 1.5} y2={y2 - 2} />
              </g>
            );
          })}

          </g>

          {/* order marks for a chain of extra turns */}
          {streak && streak.lines.map((l, i) => {
            const [x1, y1, x2, y2] = ends(l);
            const x = (x1 + x2) / 2, y = (y1 + y2) / 2;
            return (
              <g key={`n${keyOf(l)}`} className="dab-step" aria-hidden="true">
                <circle cx={x} cy={y} r="11" style={{ fill: color(streak.by) }} />
                <text x={x} y={y + 4.5}>{i + 1}</text>
              </g>
            );
          })}

          {/* preview of the line under the finger or mouse */}
          {preview && (() => {
            const [x1, y1, x2, y2] = ends(preview);
            return <line className={`dab-preview${press ? ' is-press' : ''}`} x1={x1} y1={y1} x2={x2} y2={y2} />;
          })()}

          {/* keyboard cursor */}
          {cursor && (() => {
            const [x1, y1, x2, y2] = ends(cursor);
            return <line className="dab-cursor" x1={x1} y1={y1} x2={x2} y2={y2} />;
          })()}

          {/* dots */}
          {Array.from({ length: (n + 1) * (n + 1) }, (_, i) => {
            const r = Math.floor(i / (n + 1)), c = i % (n + 1);
            return <circle key={`p${i}`} className="dab-dot" cx={PAD + c * CELL} cy={PAD + r * CELL} r="8.5" />;
          })}
        </svg>
        </div>
      </div>
    </div>
  );
}

// Sounds from what changed in the view (play/feel/sound.js).
function tableSounds(p, n, sound, me) {
  const owned = (v) => (v.boxes || []).filter((b) => b !== null && b !== undefined).length;
  if (owned(n) > owned(p)) {
    sound('capture');
    haptic('capture');
    // two boxes at once, or a long chain, earns a second sting
    if (owned(n) - owned(p) > 1 || (n.streak?.boxes?.length || 0) === 3) setTimeout(() => sound('match'), 200);
  } else if ((n.moves || 0) > (p.moves || 0)) {
    sound('tap');
    if (n.lastMove?.by === me) haptic('move');
  }
}
