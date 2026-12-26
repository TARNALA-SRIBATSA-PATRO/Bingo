import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n';
import meta from './meta.js';
import { useViewSound } from '../../play/feel/sound';
import { useReal, Disc, dropIn } from '../../play/real';
import { haptic } from '../../utils/haptics';
import './Board.css';

const FALLBACK = ['var(--brass)', 'var(--info)'];

function say(entry, lang, vars) {
  const s = (entry && (entry[lang] || entry.en)) || '';
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k]))) : s;
}

export default function Board({ view, me, players = [], onMove, disabled = false, lastMove }) {
  useViewSound(view, (p, n, sound) => tableSounds(p, n, sound, me));
  useReal();
  const boardRef = useRef(null);
  const seen = useRef(null);
  // The disc just placed is set down from a short height.
  useLayoutEffect(() => {
    if (!view) return;
    const first = seen.current === null;
    if (seen.current === view.moves) return;
    seen.current = view.moves;
    if (!first) dropIn(boardRef.current?.querySelector('.rv-disc.is-new'), { from: -30, duration: 360 });
  }, [view?.moves]); // eslint-disable-line react-hooks/exhaustive-deps
  const lang = useLang();
  const [hint, setHint] = useState(false);
  const hintTimer = useRef(null);
  useEffect(() => { setHint(false); }, [view?.moves]);
  useEffect(() => () => clearTimeout(hintTimer.current), []);
  const T = meta.text;
  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  if (!view || !Array.isArray(view.board)) return null;

  const [id0, id1] = view.players;
  const colorOf = (disc) => byId[disc === 1 ? id0 : id1]?.color || FALLBACK[disc - 1];
  const name = (id) => (id === me ? say(T.you, lang) : byId[id]?.name || '');
  const myDisc = me === id1 ? 2 : 1;
  const last = view.lastMove || lastMove || null;
  const myTurn = view.phase === 'play' && view.turn === me && !disabled;
  const legal = new Set(view.legal || []);
  const flipped = new Set(last?.flips || []);
  // flips ripple outward from the placed disc, 40 ms a ring
  const ring = (i) => Math.max(Math.abs((i >> 3) - (last.cell >> 3)), Math.abs((i & 7) - (last.cell & 7)));

  let status, tone = '';
  if (view.phase === 'over') {
    if (view.left && view.left !== me) status = say(T.opponentLeft, lang, { name: byId[view.left]?.name || '' });
    else if (view.reason === 'timeout') status = view.winner === me ? say(T.youWin, lang) : say(T.forfeit, lang, { name: name(view.players.find((p) => p !== view.winner)) });
    else if (view.draw) status = say(T.draw, lang);
    else if (view.winner === me) { status = say(T.youWin, lang); tone = 'good'; }
    else status = say(T.theyWin, lang, { name: name(view.winner) });
    // a finished board always says the final count, so the result explains itself
    if (view.reason === 'full') {
      const mine = view.counts?.[me === id1 ? id1 : id0] ?? 0, theirs = view.counts?.[me === id1 ? id0 : id1] ?? 0;
      status = `${status} · ${say(T.final, lang, { a: mine, b: theirs })}`;
    }
  } else if (view.passed) {
    status = view.passed === me ? say(T.youPassed, lang) : say(T.theyPassed, lang, { name: name(view.passed) });
  } else if (last?.auto) status = say(T.timedOut, lang, { name: name(last.by) });
  else if (view.turn === me) { status = say(hint ? T.noTrap : T.yourTurn, lang); tone = 'turn'; }
  else status = say(byId[view.turn]?.isBot ? T.thinking : T.theirTurn, lang, { name: name(view.turn) });

  const refuse = () => {
    if (!myTurn) return;
    setHint(true);
    haptic('alert');
    clearTimeout(hintTimer.current);
    hintTimer.current = setTimeout(() => setHint(false), 2400);
  };

  const strip = (id, disc) => (
    <div className={`rv-side rl-mat rl-wood-dark rl-plaque ${view.phase === 'play' && view.turn === id ? 'is-turn' : ''}`} style={{ '--rv-c': colorOf(disc) }}>
      <span className="rv-dot" />
      <span className="rv-name">{name(id)}</span>
      <span className="rv-stack" aria-hidden="true">
        {Array.from({ length: Math.min(8, Math.max(1, Math.ceil((view.counts?.[id] ?? 0) / 4))) }, (_, k) => <i key={k} style={{ bottom: `${k * 2}px` }} />)}
      </span>
      <span className="rv-count">{say(T.discs, lang, { n: view.counts?.[id] ?? 0 })}</span>
    </div>
  );
  const oppId = myDisc === 1 ? id1 : id0;
  const oppDisc = 3 - myDisc;

  return (
    <div className="rv">
      {strip(oppId, oppDisc)}
      <div className="rv-frame rl-mat rl-wood rl-frame">
      <div ref={boardRef} className={`rv-board rl-mat rl-felt rl-surface ${myTurn ? 'is-live' : ''}`} role="grid" aria-label={say(T.boardLabel, lang)}>
        {view.phase === 'over' && (
          <div className={`rv-result ${tone === 'good' ? 'is-good' : ''}`} aria-hidden="true"><span>{status}</span></div>
        )}
        {view.board.map((v, i) => {
          const r = i >> 3, c = i & 7;
          const canPlace = myTurn && legal.has(i);
          const isLast = last && last.cell === i;
          const cls = ['rv-cell', canPlace ? 'is-hint' : '', isLast ? 'is-last' : ''].filter(Boolean).join(' ');
          return (
            <button
              key={i}
              type="button"
              role="gridcell"
              className={cls}
              disabled={!canPlace && !(myTurn && !v)}
              tabIndex={canPlace ? 0 : -1}
              aria-label={`${say(T.square, lang, { r: r + 1, c: c + 1 })}, ${v ? say(v === myDisc ? T.own : T.theirs, lang) : canPlace ? say(T.legal, lang) : say(T.empty, lang)}`}
              onClick={() => (canPlace ? onMove?.({ cell: i }) : refuse())}
            >
              {v !== 0 && (
                <span
                  key={flipped.has(i) ? `f${view.moves}` : 's'}
                  className={`rv-disc ${flipped.has(i) ? 'is-flip' : ''} ${isLast ? 'is-new' : ''}`}
                  style={flipped.has(i) ? { '--rv-d': `${(ring(i) - 1) * 40}ms` } : undefined}
                >
                  <svg className="rv-face rv-front" viewBox="0 0 100 100" aria-hidden="true"><Disc cx={50} cy={46} r={46} depth={8} color={colorOf(v)} /></svg>
                  {flipped.has(i) && <svg className="rv-face rv-back" viewBox="0 0 100 100" aria-hidden="true"><Disc cx={50} cy={46} r={46} depth={8} color={colorOf(3 - v)} /></svg>}
                </span>
              )}
              {canPlace && <span className="rv-hint" />}
            </button>
          );
        })}
      </div>
      </div>
      <div className="rv-foot">
        {strip(me === id0 || me === id1 ? me : id0, myDisc)}
        <div className={`rv-status rl-mat rl-wood-dark rl-plaque ${tone ? `is-${tone}` : ''}`} aria-live="polite">{status}</div>
      </div>
    </div>
  );
}

// Sounds from what changed in the view (play/feel/sound.js).
const changed = (a, b) => JSON.stringify(a || null) !== JSON.stringify(b || null);
function tableSounds(p, n, sound, me) {
  const m = n.lastMove;
  if (!m || (n.moves || 0) <= (p.moves || 0) || !changed(m, p.lastMove)) return;
  sound('place');
  const k = Math.min(6, m.flips?.length || 0);
  for (let i = 0; i < k; i++) setTimeout(() => sound('flip'), 120 + i * 70);
  // a corner or a big swing is the moment that decides games
  const corner = [0, 7, 56, 63].includes(m.cell);
  if (corner || (m.flips?.length || 0) >= 5) { setTimeout(() => sound(corner ? 'goal' : 'match'), 560); haptic('capture'); }
  else if (m.by === me) haptic('move');
}
