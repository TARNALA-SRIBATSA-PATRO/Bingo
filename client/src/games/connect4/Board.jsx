import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n';
import meta from './meta.js';
import { useViewSound } from '../../play/feel/sound';
import { useReal, dropIn, knock } from '../../play/real';
import { haptic } from '../../utils/haptics';
import './Board.css';

const FALLBACK = ['var(--brass)', 'var(--info)'];

function say(entry, lang, vars) {
  const s = (entry && (entry[lang] || entry.en)) || '';
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k]))) : s;
}

// One column. Memoised on a signature string so a re-render of the room (the timer ticks every second)
// leaves the 42 cells alone; only the column whose discs changed is redrawn.
const Column = memo(function Column({ c, sig, cells, colors, lastRow, winRows, can, aim, label, drop }) {
  const win = winRows ? winRows.split(',') : [];
  // The newest disc falls from above the frame (dropIn squashes and bounces on landing); the frame thuds.
  const newRef = useRef(null);
  useLayoutEffect(() => {
    const el = newRef.current;
    if (!el || lastRow < 0) return undefined;
    const cell = el.offsetHeight / 0.86 || 40;
    const ms = 340 + (lastRow + 1) * 45;
    dropIn(el, { from: -(lastRow + 1.1) * cell, duration: ms });
    const t = setTimeout(() => knock(el.closest('.c4-board'), { dx: 0, dy: 2.5, duration: 200 }), ms * 0.58);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);
  return (
    <button type="button" data-col={c} className={`c4-col${can ? ' is-open' : ''}${aim ? ' is-aim' : ''}`} disabled={!can} aria-label={label} onClick={(e) => can && e.detail === 0 && drop(c)}>
      <span className="c4-ghost-slot"><i className="c4-ghost" /></span>
      <span className="c4-well">
        {cells.map((who, r) => (
          <span key={r} className={`c4-cell${win.includes(String(r)) ? ' is-win' : ''}`}>
            {who && (
              <i ref={lastRow === r ? newRef : null} className={`c4-disc${lastRow === r ? ' is-new' : ''}`} style={{ '--p': colors[who], '--fall': r + 1 }}>
                {lastRow === r && <b className="c4-last" />}
              </i>
            )}
          </span>
        ))}
      </span>
    </button>
  );
}, (a, b) => a.c === b.c && a.sig === b.sig && a.can === b.can && a.aim === b.aim && a.label === b.label);

export default function Board({ view, me, players = [], onMove, disabled = false, lastMove }) {
  useViewSound(view, (p, n, sound) => tableSounds(p, n, sound, me));
  useReal();
  const lang = useLang();
  const T = meta.text;
  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);

  const moveRef = useRef(onMove);
  moveRef.current = onMove;
  const drop = useMemo(() => (col) => moveRef.current?.({ type: 'drop', col }), []);
  // Press, slide across the columns, let go: the disc drops where the finger ends up.
  const [aim, setAim] = useState(null);

  if (!view || !Array.isArray(view.grid) || !view.grid.length) return null;

  const { grid, phase, turn } = view;
  const rows = grid.length;
  const cols = grid[0].length;
  const order = view.players || [];
  const colorOf = (id) => byId[id]?.color || FALLBACK[Math.max(0, order.indexOf(id))] || FALLBACK[0];
  const name = (id) => (id === me ? say(T.you, lang) : byId[id]?.name || '');
  const last = view.lastMove || lastMove || null;
  const myTurn = phase === 'play' && turn === me && !disabled;
  const win = new Set(view.winCells || []);

  let status, tone = '';
  if (phase === 'over') {
    if (view.left && view.left !== me) status = say(T.opponentLeft, lang, { name: byId[view.left]?.name || '' });
    else if (view.draw) status = say(T.drawMatch, lang);
    else if (view.winner === me) { status = say(T.youWin, lang); tone = 'good'; }
    else status = say(T.theyWin, lang, { name: name(view.winner) });
  } else if (phase === 'between') {
    if (!view.roundWinner) status = say(T.drawRound, lang);
    else if (view.roundWinner === me) { status = say(T.youWinRound, lang); tone = 'good'; }
    else status = say(T.theyWinRound, lang, { name: name(view.roundWinner) });
  } else if (last?.auto) {
    status = say(T.timedOut, lang, { name: name(last.by) });
  } else if (turn === me) {
    status = say(T.yourTurn, lang); tone = 'turn';
  } else {
    status = say(byId[turn]?.isBot ? T.thinking : T.theirTurn, lang, { name: name(turn) });
  }

  const style = {
    '--c4-cols': cols,
    '--c4-rows': rows,
    '--c4-me': colorOf(me),
    '--c4-turn': turn ? colorOf(turn) : 'var(--ink-3)',
  };

  const colAt = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (e.clientY < r.top - 60 || e.clientY > r.bottom + 40) return null; // dragged away: cancel
    const el = [...e.currentTarget.querySelectorAll('.c4-col')].find((k) => { const b = k.getBoundingClientRect(); return e.clientX >= b.left && e.clientX < b.right; });
    return el ? Number(el.dataset.col) : null;
  };
  const aimStart = (e) => {
    if (!myTurn || (e.pointerType === 'mouse' && e.button !== 0)) return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* optional */ }
    setAim(colAt(e));
  };
  const aimMove = (e) => { if (aim !== null || e.buttons) setAim(myTurn ? colAt(e) : null); };
  const aimEnd = (e) => {
    const c = colAt(e);
    const pressed = aim !== null;
    setAim(null);
    if (!pressed || !myTurn || c === null) return;
    if (grid.some((row) => !row[c])) drop(c);
    else { haptic('alert'); knock(e.currentTarget, { dx: 4, dy: 0, duration: 240 }); }
  };

  const freeIn = (c) => grid.reduce((n, row) => n + (row[c] ? 0 : 1), 0);

  return (
    <div className="c4" style={style}>
      <div className="c4-status">
        <span className="c4-round">{say(T.round, lang, { n: view.round, total: view.rounds })}</span>
        <span className="c4-score" aria-hidden="true">
          {order.map((id, i) => (
            <span key={id} className="c4-score-item">
              {i > 0 && <span className="c4-score-sep">-</span>}
              <i className="c4-chip" style={{ '--p': colorOf(id) }}><b>{view.scores?.[id] ?? 0}</b></i>
            </span>
          ))}
        </span>
      </div>
      {/* The room shell already says whose turn it is while playing. */}
      {(phase !== 'play' || last?.auto) && <div className={`c4-turn${tone ? ` is-${tone}` : ''}`} role="status" aria-live="polite">
        {phase === 'play' && <i className="c4-dot" style={{ '--p': 'var(--c4-turn)' }} />}
        <span className="c4-turn-text">{status}</span>
      </div>}

      <div className="c4-stand">
      {(phase === 'over' || phase === 'between') && (
        <div className={`c4-result ${tone === 'good' ? 'is-good' : ''}`} aria-hidden="true"><span>{status}</span></div>
      )}
      <div className="c4-board rl-mat rl-plastic rl-bevel-lg rl-edge rl-drop" role="group" aria-label={say(T.boardLabel, lang)}
        onPointerDown={aimStart} onPointerMove={aimMove} onPointerUp={aimEnd} onPointerCancel={() => setAim(null)}>
        {Array.from({ length: cols }, (_, c) => {
          const free = freeIn(c);
          const can = myTurn && free > 0;
          const cells = grid.map((row) => row[c]);
          const colors = {};
          cells.forEach((w) => { if (w) colors[w] = colorOf(w); });
          const lastRow = last && last.col === c ? last.row : -1;
          const winRows = grid.map((_, r) => (win.has(r * cols + c) ? r : -1)).filter((r) => r >= 0).join(',');
          const sig = cells.map((w) => (w ? w + colors[w] : '')).join('|') + '#' + lastRow + '#' + winRows;
          return (
            <Column key={c} c={c} sig={sig} cells={cells} colors={colors} lastRow={lastRow} winRows={winRows} can={can} aim={can && aim === c}
              label={say(free ? T.column : T.columnFull, lang, { c: c + 1, free })} drop={drop} />
          );
        })}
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
  if (n.lastMove && n.round === p.round && changed(n.lastMove, p.lastMove)) { sound('drop'); if (n.lastMove.by === me) haptic('move'); }
}
