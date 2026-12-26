import { useMemo } from 'react';
import { useLang } from '../../i18n';
import meta from './meta.js';
import { useViewSound } from '../../play/feel/sound';
import { useReal } from '../../play/real';
import { haptic } from '../../utils/haptics';
import './Board.css';

const FALLBACK = { X: 'var(--brass)', O: 'var(--info)' };

function say(entry, lang, vars) {
  const s = (entry && (entry[lang] || entry.en)) || '';
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k]))) : s;
}

const center = (i) => [50 + (i % 3) * 100, 50 + Math.floor(i / 3) * 100];

function MarkX() {
  return (
    <svg className="ttt-mark ttt-x" viewBox="0 0 100 100" aria-hidden="true">
      <path className="ttt-sh" d="M31 33 L75 77 M75 33 L31 77" />
      <path className="ttt-th" d="M27 31 L71 75 M71 31 L27 75" />
      <path className="ttt-main" d="M27 27 L71 71 M71 27 L27 71" />
      <path className="ttt-hi" d="M24 23 L40 39 M69 23 L56 36" />
    </svg>
  );
}

function MarkO() {
  return (
    <svg className="ttt-mark ttt-o" viewBox="0 0 100 100" aria-hidden="true">
      <circle className="ttt-sh" cx="54" cy="56" r="23" />
      <circle className="ttt-th" cx="50" cy="54" r="23" />
      <circle className="ttt-main" cx="50" cy="50" r="23" />
      <circle className="ttt-hi" cx="48" cy="48" r="23" pathLength="100" strokeDasharray="16 84" transform="rotate(-165 50 50)" />
    </svg>
  );
}

export default function Board({ view, me, players = [], onMove, disabled = false, lastMove }) {
  useViewSound(view, (p, n, s) => tableSounds(p, n, s, me));
  useReal();
  const lang = useLang();
  const T = meta.text;

  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  const name = (id) => (id === me ? say(T.you, lang) : byId[id]?.name || '');
  const idFor = (mark) => (view ? Object.keys(view.marks || {}).find((id) => view.marks[id] === mark) : null);
  const colorFor = (mark) => byId[idFor(mark)]?.color || FALLBACK[mark];

  if (!view || !Array.isArray(view.board)) return null;

  const { board, phase, turn, winLine } = view;
  const last = view.lastMove || lastMove || null;
  const myTurn = phase === 'play' && turn === me && !disabled;
  const myMark = view.marks?.[me];

  // One status line above the board.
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

  let line = null;
  if (winLine && winLine.length === 3) {
    const [x1, y1] = center(winLine[0]);
    const [x2, y2] = center(winLine[2]);
    const dx = (x2 - x1) / 200, dy = (y2 - y1) / 200, ext = 26;
    line = { x1: x1 - dx * ext, y1: y1 - dy * ext, x2: x2 + dx * ext, y2: y2 + dy * ext, color: colorFor(board[winLine[0]]) };
  }

  const style = {
    '--ttt-x': colorFor('X'),
    '--ttt-o': colorFor('O'),
    '--ttt-me': myMark ? colorFor(myMark) : 'var(--ink-3)',
  };

  return (
    <div className="ttt" style={style}>
      <div className="ttt-status" aria-live="polite">
        {view.rounds > 1 && <span className="ttt-round">{say(T.round, lang, { n: view.round, total: view.rounds })}</span>}
        <span className={`ttt-turn rl-mat rl-wood-dark rl-plaque ${tone ? `is-${tone}` : ''}`}>
          {turnMark && <span className={`ttt-chip ttt-chip-${turnMark.toLowerCase()}`}>{turnMark === 'X' ? <MarkX /> : <MarkO />}</span>}
          <span className="ttt-turn-text">{status}</span>
        </span>
      </div>

      <div className={`ttt-board rl-mat rl-wood rl-bevel-lg rl-drop ${winLine ? 'has-win' : ''} ${myTurn ? 'is-live' : ''}`} role="grid" aria-label={say(T.boardLabel, lang)}>
        <svg className="ttt-grid" viewBox="0 0 300 300" aria-hidden="true">
          <path className="ttt-groove" d="M100 14 V286 M200 14 V286 M14 100 H286 M14 200 H286" />
          <path className="ttt-groove-lo" d="M103 15 V287 M203 15 V287 M15 103 H287 M15 203 H287" />
        </svg>
        {board.map((mark, i) => {
          const r = Math.floor(i / 3) + 1, c = (i % 3) + 1;
          const isLast = last && last.cell === i && mark;
          const inLine = winLine?.includes(i);
          const canPlay = myTurn && !mark;
          const cls = ['ttt-cell', mark ? `has-${mark.toLowerCase()}` : 'is-empty', isLast ? 'is-last' : '', inLine ? 'in-line' : '']
            .filter(Boolean).join(' ');
          return (
            <button
              key={`${view.round}-${i}`}
              type="button"
              role="gridcell"
              className={cls}
              disabled={!canPlay}
              aria-label={mark ? say(T.cellMark, lang, { r, c, mark }) : say(T.cellEmpty, lang, { r, c })}
              onClick={() => canPlay && onMove?.({ cell: i })}
            >
              {mark === 'X' && <MarkX />}
              {mark === 'O' && <MarkO />}
              {!mark && canPlay && <span className="ttt-ghost">{myMark === 'X' ? <MarkX /> : <MarkO />}</span>}
            </button>
          );
        })}
        {line && (
          <svg className="ttt-winline" viewBox="0 0 300 300" aria-hidden="true">
            <line className="ttt-wl-sh" x1={line.x1 + 4} y1={line.y1 + 7} x2={line.x2 + 4} y2={line.y2 + 7} pathLength="1" />
            <line className="ttt-wl-th" x1={line.x1} y1={line.y1 + 3} x2={line.x2} y2={line.y2 + 3} pathLength="1" />
            <line className="ttt-wl" x1={line.x1} y1={line.y1} x2={line.x2} y2={line.y2} pathLength="1" />
            <line className="ttt-wl-hi" x1={line.x1 - 1.5} y1={line.y1 - 2} x2={line.x2 - 1.5} y2={line.y2 - 2} pathLength="1" />
          </svg>
        )}
      </div>
    </div>
  );
}

// Sounds from what changed in the view (play/feel/sound.js).
function tableSounds(p, n, sound, me) {
  if (n.phase === 'between' && p.phase !== 'between' && n.roundWinner) {
    setTimeout(() => sound(n.roundWinner === me ? 'match' : 'thunk'), 420);
    if (n.roundWinner === me) haptic('line');
  }
  const filled = (v) => (v.board || []).filter(Boolean).length;
  if (filled(n) > filled(p)) { sound('place'); if (n.lastMove?.by === me) haptic('move'); }
}
