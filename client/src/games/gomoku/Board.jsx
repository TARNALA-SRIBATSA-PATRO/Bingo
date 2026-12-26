import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n';
import meta from './meta.js';
import { useViewSound } from '../../play/feel/sound';
import { useReal, Sphere, dropIn } from '../../play/real';
import { haptic } from '../../utils/haptics';
import './Board.css';

const FALLBACK = { X: 'var(--brass)', O: 'var(--info)' };
// Cells smaller than this (in CSS px) are too small to hit by eye. There a touch shows the stone and a
// magnified view above the finger; sliding moves it and lifting places it (one tap, as in the best Go
// and Gomoku apps). Players who want a check can turn on "Tap twice to place": the first tap
// previews, the second on the same point places.
const DIRECT_PX = 30;
const CONFIRM_KEY = 'khel_gmk_confirm';
const readConfirm = () => { try { return localStorage.getItem(CONFIRM_KEY) === '1'; } catch { return false; } };

function say(entry, lang, vars) {
  const s = (entry && (entry[lang] || entry.en)) || '';
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k]))) : s;
}

function starPoints(n) {
  const a = 3, b = n - 4, m = (n - 1) / 2;
  return [[a, a], [a, b], [b, a], [b, b], [m, m]];
}

export default function Board({ view, me, players = [], onMove, disabled = false, lastMove }) {
  useViewSound(view, (p, n, sound) => tableSounds(p, n, sound, me));
  useReal();
  const lang = useLang();
  const T = meta.text;
  const wrapRef = useRef(null);
  const [cellPx, setCellPx] = useState(24);
  const [preview, setPreview] = useState(null); // { r, c } waiting for a second tap
  const [hover, setHover] = useState(null);     // mouse only
  const [press, setPress] = useState(null);     // { r, c } under a finger that is down
  const [confirm, setConfirm] = useState(readConfirm);
  const pressRef = useRef(null);  // pointerId of the finger placing a stone
  const skipClick = useRef(0); // time of the last lift: its click is not a second placing

  const n = view?.size || 15;
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => setCellPx(el.clientWidth / n));
    ro.observe(el);
    setCellPx(el.clientWidth / n);
    return () => ro.disconnect();
  }, [n, view?.board]);

  // The stone just placed drops a short way onto its point (the sound is played by useViewSound).
  const placed = useRef(null);
  useLayoutEffect(() => {
    if (!view?.board) return;
    const count = view.board.filter(Boolean).length;
    const before = placed.current;
    placed.current = count;
    if (before !== null && count > before) dropIn(wrapRef.current?.querySelector('.gmk-stone.is-last .gmk-stone-in'), { from: -0.7, duration: 380 });
  }, [view?.board]); // eslint-disable-line react-hooks/exhaustive-deps

  // Any change of position clears a pending preview.
  const stamp = view ? `${view.round}:${view.board?.filter(Boolean).length}:${view.phase}` : '';
  useEffect(() => { setPreview(null); setHover(null); setPress(null); pressRef.current = null; }, [stamp]);

  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  if (!view || !Array.isArray(view.board)) return null;

  const idFor = (mark) => Object.keys(view.marks || {}).find((id) => view.marks[id] === mark);
  const colorFor = (mark) => byId[idFor(mark)]?.color || FALLBACK[mark];
  const name = (id) => (id === me ? say(T.you, lang) : byId[id]?.name || '');

  const { board, phase, turn, winLine } = view;
  const last = view.lastMove || lastMove || null;
  const myTurn = phase === 'play' && turn === me && !disabled;
  const myMark = view.marks?.[me];
  const direct = cellPx >= DIRECT_PX;

  let status, tone = '';
  if (phase === 'over') {
    if (view.left && view.left !== me) status = say(T.opponentLeft, lang, { name: byId[view.left]?.name || '' });
    else if (view.reason === 'timeout' && view.winner !== me) status = say(T.forfeit, lang, { name: name(view.players.find((p) => p !== view.winner)) });
    else if (view.draw) status = say(T.drawMatch, lang);
    else if (view.winner === me) { status = say(T.youWin, lang); tone = 'good'; }
    else status = say(T.theyWin, lang, { name: name(view.winner) });
  } else if (phase === 'between') {
    if (!view.roundWinner) status = say(T.drawRound, lang);
    else if (view.roundWinner === me) { status = say(T.youWinRound, lang); tone = 'good'; }
    else status = say(T.theyWinRound, lang, { name: name(view.roundWinner) });
  } else if (press && myTurn) {
    status = say(T.liftToPlace, lang); tone = 'tag';
  } else if (preview && myTurn) {
    status = say(T.tapAgain, lang); tone = 'tag';
  } else if (last?.auto) {
    status = say(T.timedOut, lang, { name: name(last.by) });
  } else if (!last && view.rounds > 1) {
    // a fresh round: say who opens it (the starter alternates every round)
    status = say(turn === me ? T.youStart : T.theyStart, lang, { name: name(turn) });
    if (turn === me) tone = 'turn';
  } else if (turn === me) {
    status = say(T.yourTurn, lang); tone = 'turn';
  } else {
    status = say(byId[turn]?.isBot ? T.thinking : T.theirTurn, lang, { name: name(turn) });
  }
  const turnMark = phase === 'play' ? view.marks?.[turn] : null;

  function pick(r, c) {
    if (!myTurn || board[r * n + c]) return;
    if (direct || (preview && preview.r === r && preview.c === c)) {
      setPreview(null);
      onMove?.({ type: 'place', r, c });
    } else {
      setPreview({ r, c });
    }
  }

  // One-tap placing on a small board: the stone follows the finger and is placed where it lifts.
  const slide = !direct && !confirm;
  function onDown(e) {
    if (!slide || !myTurn || e.pointerType === 'mouse' || e.button > 0 || pressRef.current !== null) return;
    pressRef.current = e.pointerId;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
    setPreview(null);
    setPress(cellAt(e));
  }
  function onSlide(e) {
    if (pressRef.current !== e.pointerId) return;
    const p = cellAt(e);
    setPress((q) => (p && q && p.r === q.r && p.c === q.c ? q : p));
  }
  function onUp(e) {
    if (pressRef.current !== e.pointerId) return;
    pressRef.current = null;
    skipClick.current = performance.now();
    const p = cellAt(e);
    setPress(null);
    if (p && myTurn && !board[p.r * n + p.c]) onMove?.({ type: 'place', r: p.r, c: p.c });
  }
  function onCancel(e) {
    if (pressRef.current !== e.pointerId) return;
    pressRef.current = null;
    setPress(null);
  }
  function toggleConfirm() {
    const v = !confirm;
    setConfirm(v);
    setPreview(null);
    try { localStorage.setItem(CONFIRM_KEY, v ? '1' : '0'); } catch { /* private mode */ }
  }

  function cellAt(e) {
    const rect = e.currentTarget.getBoundingClientRect();
    const c = Math.floor(((e.clientX - rect.left) / rect.width) * n);
    const r = Math.floor(((e.clientY - rect.top) / rect.height) * n);
    if (r < 0 || c < 0 || r >= n || c >= n) return null;
    return { r, c };
  }

  function onKey(e) {
    const d = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
    if (d) {
      e.preventDefault();
      const cur = preview || last || { r: (n - 1) >> 1, c: (n - 1) >> 1 };
      setPreview({ r: Math.min(n - 1, Math.max(0, cur.r + d[0])), c: Math.min(n - 1, Math.max(0, cur.c + d[1])) });
    } else if ((e.key === 'Enter' || e.key === ' ') && preview && myTurn && !board[preview.r * n + preview.c]) {
      e.preventDefault();
      setPreview(null);
      onMove?.({ type: 'place', r: preview.r, c: preview.c });
    } else if (e.key === 'Escape') setPreview(null);
  }

  const myColor = myMark ? colorFor(myMark) : 'var(--ink-3)';
  const ghost = myTurn ? (press || preview || (direct ? hover : null)) : null;
  const focus = myTurn ? (press || preview) : null;
  const ghostOk = ghost && !board[ghost.r * n + ghost.c];
  const stars = starPoints(n);
  const inWin = new Set(winLine || []);

  // Magnified bubble for the preview, kept inside the board and off the finger.
  let bubble = null;
  if (focus && ghostOk) {
    const R = 1.5;
    const up = focus.r + 0.5 - 2.9 >= R + 0.2;
    bubble = {
      x: Math.min(n - R - 0.2, Math.max(R + 0.2, focus.c + 0.5)),
      y: up ? focus.r + 0.5 - 2.9 : focus.r + 0.5 + 2.9,
      tick: up ? 1 : -1,
    };
  }

  const style = { '--gmk-x': colorFor('X'), '--gmk-o': colorFor('O'), '--gmk-me': myColor };

  const stones = [];
  for (let i = 0; i < board.length; i++) {
    const m = board[i];
    if (!m) continue;
    const r = (i / n) | 0, c = i % n;
    const isLast = last && last.r === r && last.c === c;
    // Each stone is cut a little differently: a small, steady shift in tone from its place on the board.
    const v = (((r * 7 + c * 13) % 9) - 4) * 1.6;
    const tone = v >= 0 ? `color-mix(in srgb, ${colorFor(m)} ${100 - v}%, #fff)` : `color-mix(in srgb, ${colorFor(m)} ${100 + v}%, #000)`;
    stones.push(
      <g key={i} className={`gmk-stone ${isLast ? 'is-last' : ''} ${inWin.has(i) ? 'in-win' : ''}`} style={{ color: tone }} transform={`translate(${c + 0.5} ${r + 0.5})`}>
        <g className="gmk-stone-in">
          <Sphere cx={0} cy={0} r={0.43} color={tone} />
          {m === 'O' && <circle className="gmk-hole" r="0.2" />}
          {isLast && <circle className="gmk-last" r="0.14" />}
        </g>
      </g>,
    );
  }

  let winPath = null;
  if (winLine && winLine.length >= 5) {
    const a = winLine[0], b = winLine[winLine.length - 1];
    winPath = { x1: (a % n) + 0.5, y1: ((a / n) | 0) + 0.5, x2: (b % n) + 0.5, y2: ((b / n) | 0) + 0.5 };
  }

  const lines = [];
  for (let i = 0; i < n; i++) {
    lines.push(`M0.5 ${i + 0.5}H${n - 0.5}`, `M${i + 0.5} 0.5V${n - 0.5}`);
  }

  const ariaCell = ghost
    ? say(ghostOk ? T.cellPreview : T.cellEmpty, lang, { r: ghost.r + 1, c: ghost.c + 1 })
    : say(T.boardLabel, lang);

  return (
    <div className="gmk" style={style}>
      <div className="gmk-status" aria-live="polite">
        {view.rounds > 1 && <span className="gmk-round">{say(T.round, lang, { n: view.round, total: view.rounds })}</span>}
        <span className={`gmk-turn rl-mat rl-wood-dark rl-plaque ${tone ? `is-${tone}` : ''}`}>
          {turnMark && <span className="gmk-chip rl-ball" style={{ '--rl-color': colorFor(turnMark) }} />}
          <span className="gmk-turn-text">{status}</span>
        </span>
        {!direct && (
          <button type="button" className={`gmk-confirm rl-key${confirm ? ' rl-key-brass is-on' : ''}`} aria-pressed={confirm} onClick={toggleConfirm}>
            {say(T.confirmOpt, lang)}
          </button>
        )}
      </div>

      <div className="gmk-frame rl-mat rl-wood rl-frame rl-bevel-lg">
      <div
        ref={wrapRef}
        className={`gmk-board rl-mat rl-wood-light rl-surface ${myTurn ? 'is-live' : ''} ${myTurn && slide ? 'is-slide' : ''} ${winLine ? 'has-win' : ''}`}
        role="application"
        tabIndex={0}
        aria-label={ariaCell}
        onKeyDown={onKey}
      >
        {(phase === 'over' || phase === 'between') && (
          <div className={`gmk-result ${tone === 'good' ? 'is-good' : ''} ${winLine?.some((i) => i < n * 4) ? 'is-low' : ''}`} aria-hidden="true"><span>{status}</span></div>
        )}
        <svg
          className="gmk-svg"
          viewBox={`0 0 ${n} ${n}`}
          onClick={(e) => { if (performance.now() - skipClick.current < 500) return; const p = cellAt(e); if (p) pick(p.r, p.c); }}
          onPointerDown={onDown}
          onPointerUp={onUp}
          onPointerCancel={onCancel}
          onPointerMove={(e) => { if (pressRef.current !== null) onSlide(e); else if (e.pointerType === 'mouse' && myTurn) setHover(cellAt(e)); }}
          onPointerLeave={() => setHover(null)}
        >
          <path className="gmk-grid" d={lines.join('')} />
          {stars.map(([r, c]) => <circle key={`${r}-${c}`} className="gmk-star" cx={c + 0.5} cy={r + 0.5} r="0.12" />)}

          {focus && ghostOk && (
            <g className="gmk-guide">
              <path d={`M0.5 ${focus.r + 0.5}H${n - 0.5}M${focus.c + 0.5} 0.5V${n - 0.5}`} />
            </g>
          )}

          {winPath && <line className="gmk-winline" {...winPath} />}
          {stones}
          {winLine && winLine.map((i) => (
            <circle key={`w${i}`} className="gmk-ring" cx={(i % n) + 0.5} cy={((i / n) | 0) + 0.5} r="0.56" />
          ))}

          {ghostOk && (
            <g className="gmk-ghost" transform={`translate(${ghost.c + 0.5} ${ghost.r + 0.5})`}>
              <ellipse className="gmk-ghost-sh" cx="0.2" cy="0.34" rx="0.4" ry="0.3" fill="url(#rl-contact)" />
              <g className="gmk-ghost-st">
                <circle r="0.43" />
                <circle r="0.43" fill="url(#rl-dome)" />
              </g>
            </g>
          )}

          {bubble && (
            <g className="gmk-bubble" aria-hidden="true">
              <path className="gmk-tick" d={`M${focus.c + 0.5} ${focus.r + 0.5}L${bubble.x} ${bubble.y}`} />
              <circle className="gmk-lens" cx={bubble.x} cy={bubble.y} r="1.5" />
              <path className="gmk-cross" d={`M${bubble.x - 1.2} ${bubble.y}H${bubble.x + 1.2}M${bubble.x} ${bubble.y - 1.2}V${bubble.y + 1.2}`} />
              <circle className="gmk-lens-stone" cx={bubble.x} cy={bubble.y} r="0.95" />
              <circle cx={bubble.x} cy={bubble.y} r="0.95" fill="url(#rl-dome)" />
              {myMark === 'O' && <circle className="gmk-lens-hole" cx={bubble.x} cy={bubble.y} r="0.45" />}
            </g>
          )}
        </svg>
      </div>
      </div>
    </div>
  );
}

// Sounds from what changed in the view (play/feel/sound.js).
const changed = (a, b) => JSON.stringify(a || null) !== JSON.stringify(b || null);
function tableSounds(p, n, sound, me) {
  if (n.phase === 'between' && p.phase !== 'between' && n.roundWinner) {
    setTimeout(() => sound(n.roundWinner === me ? 'match' : 'thunk'), 420);
    if (n.roundWinner === me) haptic('line');
  }
  if (n.lastMove && n.round === p.round && changed(n.lastMove, p.lastMove)) { sound('place'); if (n.lastMove.by === me) haptic('move'); }
}
