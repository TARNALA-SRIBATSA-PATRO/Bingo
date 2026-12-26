import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n';
import meta from './meta.js';
import { useViewSound } from '../../play/feel/sound';
import { useReal, liftAndPlace, hopAlong, knock, Disc } from '../../play/real';
import { haptic } from '../../utils/haptics';
import './Board.css';

const FALLBACK = ['var(--brass)', 'var(--info)'];

function say(entry, lang, vars) {
  const s = (entry && (entry[lang] || entry.en)) || '';
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k]))) : s;
}

function Crown() {
  return (
    <svg className="ck-crown" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 18 L3 7 L8.5 11.5 L12 5 L15.5 11.5 L21 7 L20 18 Z" />
      <path className="ck-crown-band" d="M4.5 18.5H19.5" />
      <circle cx="3" cy="6.5" r="1.4" /><circle cx="12" cy="4.6" r="1.4" /><circle cx="21" cy="6.5" r="1.4" />
    </svg>
  );
}

// A man is a turned disc with real thickness; a king is two of them stacked.
function Man({ color, king }) {
  return (
    <svg className="ck-man" viewBox="0 0 100 100" aria-hidden="true">
      <Disc cx={50} cy={king ? 50 : 45} r={46} depth={9} color={color} />
      {king && <Disc cx={50} cy={36} r={46} depth={9} color={color} />}
    </svg>
  );
}

const sameHead = (p, head) => head.every((v, i) => p[i] === v);

export default function Board({ view, me, players = [], onMove, disabled = false, lastMove }) {
  useViewSound(view, (p, n, sound) => tableSounds(p, n, sound, me));
  const lang = useLang();
  const T = meta.text;
  const [path, setPath] = useState([]);
  const sig = view ? `${view.moves}-${view.turn}-${view.phase}` : '';
  const [hint, setHint] = useState('');
  const hintTimer = useRef(null);
  useEffect(() => { setPath([]); setHint(''); }, [sig]);
  useEffect(() => () => clearTimeout(hintTimer.current), []);
  useReal();
  const boardRef = useRef(null);
  const seen = useRef(null);
  // The moved man is lifted and set down; a multi-jump hops through every landing square.
  useLayoutEffect(() => {
    if (!view) return;
    const lm = view.lastMove || lastMove;
    if (seen.current === null) { seen.current = view.moves; return; }
    if (seen.current === view.moves) return;
    seen.current = view.moves;
    const board = boardRef.current;
    if (!lm?.path || lm.path.length < 2 || !board) return;
    const rowsO = me === view.players?.[1] ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
    const to = lm.path[lm.path.length - 1];
    const el = board.querySelector(`[data-sq="${to}"] .ck-piece`);
    if (!el) return;
    const cs = board.getBoundingClientRect().width / 8;
    const at = (sq) => ({ x: (rowsO.indexOf(sq & 7) - rowsO.indexOf(to & 7)) * cs, y: (rowsO.indexOf(sq >> 3) - rowsO.indexOf(to >> 3)) * cs });
    if (lm.path.length === 2) {
      const a = at(lm.path[0]);
      liftAndPlace(el, { dx: a.x, dy: a.y, lift: cs * 0.28 });
    } else {
      hopAlong(el, lm.path.slice(0, -1).map(at), { hop: cs * 0.24, stepMs: 210 });
    }
  }, [view?.moves]); // eslint-disable-line react-hooks/exhaustive-deps

  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  if (!view || !Array.isArray(view.board)) return null;

  const [id0, id1] = view.players;
  const mySide = me === id1 ? -1 : 1; // the board is turned so your pieces start at the bottom
  const color = (side) => byId[side === 1 ? id0 : id1]?.color || FALLBACK[side === 1 ? 0 : 1];
  const name = (id) => (id === me ? say(T.you, lang) : byId[id]?.name || '');
  const last = view.lastMove || lastMove || null;
  const myTurn = view.phase === 'play' && view.turn === me && !disabled;

  const legal = myTurn ? view.legal.filter((p) => sameHead(p, path)) : [];
  const nextSet = new Set();
  const originSet = new Set();
  if (myTurn) {
    if (!path.length) for (const p of view.legal) originSet.add(p[0]);
    else for (const p of legal) if (p.length > path.length) nextSet.add(p[path.length]);
    // while a partial chain is selected, other own pieces stay selectable
    if (path.length === 1) for (const p of view.legal) originSet.add(p[0]);
  }
  // the server says whether a capture is compulsory (flying kings make distances unreliable)
  const mustJump = view.capture ?? (view.forced && view.legal.length && Math.abs((view.legal[0][1] >> 3) - (view.legal[0][0] >> 3)) === 2);

  const tap = (sq) => {
    if (!myTurn) return;
    const own = Math.sign(view.board[sq]) === mySide;
    if (own && !originSet.has(sq) && path.length <= 1 && path[0] !== sq) {
      setPath([]);
      setHint(mustJump ? 'mustPick' : 'blocked');
      haptic('alert');
      knock(boardRef.current?.querySelector(`[data-sq="${sq}"] .ck-piece`), { dx: 4, dy: 0, duration: 260 });
      clearTimeout(hintTimer.current);
      hintTimer.current = setTimeout(() => setHint(''), 2400);
      return;
    }
    setHint('');
    if (path.length && nextSet.has(sq)) {
      const np = [...path, sq];
      // when every chain through this landing goes the same way, follow it to save taps
      for (;;) {
        const rest = view.legal.filter((p) => p.length > np.length && sameHead(p, np));
        if (view.legal.some((p) => p.length === np.length && sameHead(p, np))) break;
        const nxt = new Set(rest.map((p) => p[np.length]));
        if (nxt.size !== 1) break;
        np.push([...nxt][0]);
      }
      const done = view.legal.find((p) => p.length === np.length && sameHead(p, np));
      if (done) { setPath([]); onMove?.({ type: 'move', path: done }); } else setPath(np);
      return;
    }
    if (path.length === 1 && path[0] === sq) { setPath([]); return; }
    if (path.length <= 1 && originSet.has(sq)) setPath([sq]);
    else setPath([]);
  };

  let status, tone = '';
  if (view.phase === 'over') {
    if (view.left && view.left !== me) status = say(T.opponentLeft, lang, { name: byId[view.left]?.name || '' });
    else if (view.reason === 'timeout') status = say(view.winner === me ? T.youWin : T.forfeit, lang, { name: name(view.players.find((p) => p !== view.winner)) });
    else if (view.draw) status = say(view.reason === 'repetition' ? T.drawRepeat : view.reason === 'quiet' ? T.drawQuiet : T.draw, lang);
    else if (view.winner === me) { status = say(T.youWin, lang); tone = 'good'; }
    else status = say(T.theyWin, lang, { name: name(view.winner) });
  } else if (last?.auto) status = say(T.timedOut, lang, { name: name(last.by) });
  else if (view.turn === me && hint) { status = say(T[hint], lang); tone = 'turn'; }
  else if (view.turn === me) { status = say(path.length > 1 ? T.keepJumping : mustJump ? (view.variant === 'international' ? T.mustJumpMost : T.mustJump) : T.yourTurn, lang); tone = 'turn'; }
  else status = say(byId[view.turn]?.isBot ? T.thinking : T.theirTurn, lang, { name: name(view.turn) });

  const rows = mySide === 1 ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];
  const cols = rows;
  const lastSet = new Set(last ? [last.path[0], last.path[last.path.length - 1]] : []);
  const turnSide = view.turn === id0 ? 1 : -1;
  // The last mover's piece slides in from where it started; captured pieces fade out where they stood.
  const dRow = (sq) => rows.indexOf(sq >> 3);
  const dCol = (sq) => cols.indexOf(sq & 7);
  const lastTo = last ? last.path[last.path.length - 1] : -1;
  const slide = last && last.path.length > 1
    ? { '--ck-mx': dCol(last.path[0]) - dCol(lastTo), '--ck-my': dRow(last.path[0]) - dRow(lastTo) } : null;
  const ghostColor = last ? color(last.by === id0 ? -1 : 1) : null;
  const strip = (id, side) => {
    const c = view.counts?.[id] || { men: 0, kings: 0 };
    return (
      <div className={`ck-side rl-mat rl-wood-dark rl-plaque ${view.phase === 'play' && view.turn === id ? 'is-turn' : ''}`} style={{ '--ck-c': color(side) }}>
        <span className="ck-dot" />
        <span className="ck-name">{name(id)}</span>
        <span className="ck-count">{say(T.pieces, lang, { n: c.men + c.kings })}{c.kings ? ` / ${say(T.kings, lang, { n: c.kings })}` : ''}</span>
      </div>
    );
  };
  const oppId = mySide === 1 ? id1 : id0;
  const meId = mySide === 1 ? id0 : id1;
  void turnSide;

  return (
    <div className="ck" style={{ '--ck-a': color(1), '--ck-b': color(-1) }}>
      {strip(oppId, -mySide)}
      <div className="ck-frame rl-mat rl-wood-dark rl-frame">
      <div ref={boardRef} className="ck-board rl-surface" role="grid" aria-label={say(T.boardLabel, lang)}>
        {view.phase === 'over' && (
          <div className={`ck-result ${tone === 'good' ? 'is-good' : ''}`} aria-hidden="true"><span>{status}</span></div>
        )}
        {rows.map((r) => cols.map((c) => {
          const sq = r * 8 + c;
          const dark = (r + c) % 2 === 1;
          const v = view.board[sq];
          const mineSel = path[0] === sq;
          const isNext = nextSet.has(sq);
          const isOrigin = originSet.has(sq) && !path.length;
          const cls = ['ck-sq', 'rl-mat', dark ? 'rl-wood is-dark' : 'rl-wood-light is-light', lastSet.has(sq) || path.indexOf(sq) > 0 ? 'is-last' : '', path.indexOf(sq) > 0 ? 'is-step' : '', mineSel ? 'is-sel' : '', isNext ? 'is-next' : '', isOrigin ? 'is-origin' : ''].filter(Boolean).join(' ');
          const clickable = dark && (isNext || originSet.has(sq) || mineSel || (myTurn && Math.sign(v) === mySide));
          return (
            <button
              key={sq}
              type="button"
              role="gridcell"
              className={cls}
              data-sq={sq}
              style={{ '--ck-ox': `${(sq * 37) % 256}px`, '--ck-oy': `${(sq * 91) % 256}px` }}
              disabled={!clickable}
              aria-label={`${say(T.square, lang, { r: r + 1, c: c + 1 })}${v ? `, ${say(Math.sign(v) === mySide ? T.own : T.theirs, lang)}${Math.abs(v) === 2 ? ' ' + say(T.king, lang) : ''}` : ''}${isNext ? `, ${say(T.target, lang)}` : ''}`}
              onClick={() => tap(sq)}
            >
              {dark && <i className="ck-grain" aria-hidden="true" />}
              {last && last.caps?.includes(sq) && v === 0 && (
                <span key={`g${view.moves}`} className="ck-piece is-ghost" style={{ '--ck-p': ghostColor, '--ck-gd': `${Math.max(0, last.caps.indexOf(sq)) * 210 + (last.path.length > 2 ? 90 : 120)}ms` }}><Man color={ghostColor} /></span>
              )}
              {v !== 0 && (
                <span className={`ck-piece rl-liftable ${mineSel ? 'is-lifted' : ''} ${Math.abs(v) === 2 ? 'is-king' : ''} ${sq === lastTo && slide ? 'is-slide' : ''}`} style={{ '--ck-p': color(Math.sign(v)) }}>
                  <Man color={color(Math.sign(v))} king={Math.abs(v) === 2} />
                  {Math.abs(v) === 2 && <Crown />}
                </span>
              )}
              {(isNext || path.indexOf(sq) > 0) && <span className={`ck-hint ${isNext ? '' : 'is-step'}`} />}
            </button>
          );
        }))}
      </div>
      </div>
      <div className="ck-foot">
        {strip(meId, mySide)}
        <div className={`ck-status rl-mat rl-wood-dark rl-plaque ${tone ? `is-${tone}` : ''}`} aria-live="polite">
          <span className="ck-status-text">{status}</span>
          {path.length > 0 && (
            <button type="button" className="ck-clear" onClick={() => setPath([])}>{say(T.cancel, lang)}</button>
          )}
        </div>
      </div>
    </div>
  );
}

// Sounds from what changed in the view (play/feel/sound.js).
function tableSounds(p, n, sound, me) {
  const m = n.lastMove;
  if (!m || (n.moves || 0) <= (p.moves || 0)) return;
  sound(m.caps?.length ? 'capture' : 'place');
  if (m.caps?.length) haptic('capture');
  else if (m.by === me) haptic('move');
  if (m.caps?.length > 1) setTimeout(() => sound('match'), 260);
  const from = m.path?.[0];
  const to = m.path?.[m.path.length - 1];
  if (Math.abs(p.board?.[from] || 0) === 1 && Math.abs(n.board?.[to] || 0) === 2) setTimeout(() => sound('goal'), 180);
}
