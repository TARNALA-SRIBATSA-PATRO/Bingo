import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n';
import meta from './meta.js';
import { useViewSound } from '../../play/feel/sound';
import { withBuzz } from '../../play/feel/buzz';
import { useReal, liftAndPlace } from '../../play/real';
import ZoomBoard from '../../play/ZoomBoard';
import './Board.css';

function say(entry, lang, vars) {
  const s = (entry && (entry[lang] || entry.en)) || '';
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k]))) : s;
}

const RANKS = 'abcdefghi';
const RANK_KANJI = '一二三四五六七八九';
const HAND_ORDER = ['R', 'B', 'G', 'S', 'N', 'L', 'P'];
const KANJI = { P: '歩', L: '香', N: '桂', S: '銀', G: '金', B: '角', R: '飛', K: '玉', '+P': 'と', '+L': '杏', '+N': '圭', '+S': '全', '+B': '馬', '+R': '龍' };
// Piece sizes: the king is the largest, pawns the smallest (as in a real set).
const SCALE = { K: 1, R: 0.98, B: 0.98, G: 0.95, S: 0.95, N: 0.93, L: 0.92, P: 0.89 };
const H = 1.1; // squares are a little taller than wide
const FR = 12; // frame width, px
const LS_KEY = 'khelo_shogi_labels';

// Movement marks for the letters set: [dx, dy, kind] with dy < 0 forward; s = one step, r = any distance.
const ORTH = [[0, -1], [0, 1], [-1, 0], [1, 0]];
const DIAG = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
const GOLD = [[0, -1], [-1, -1], [1, -1], [-1, 0], [1, 0], [0, 1]];
const MARKS = {
  P: [[0, -1, 's']],
  L: [[0, -1, 'r']],
  N: [[-1, -2, 's'], [1, -2, 's']],
  S: [[0, -1, 's'], [-1, -1, 's'], [1, -1, 's'], [-1, 1, 's'], [1, 1, 's']],
  G: GOLD.map(([x, y]) => [x, y, 's']),
  B: DIAG.map(([x, y]) => [x, y, 'r']),
  R: ORTH.map(([x, y]) => [x, y, 'r']),
  K: [...ORTH, ...DIAG].map(([x, y]) => [x, y, 's']),
  '+B': [...DIAG.map(([x, y]) => [x, y, 'r']), ...ORTH.map(([x, y]) => [x, y, 's'])],
  '+R': [...ORTH.map(([x, y]) => [x, y, 'r']), ...DIAG.map(([x, y]) => [x, y, 's'])],
};
['+P', '+L', '+N', '+S'].forEach((k) => { MARKS[k] = MARKS.G; });

const PENT = 'M50 3 L84 19 L92 97 L8 97 L16 19 Z';

function markEls(code) {
  const out = [];
  (MARKS[code] || []).forEach(([dx, dy, kind], i) => {
    if (dy === -2) { out.push(<circle key={i} className="sg-mk" cx={50 + dx * 13} cy={17} r={4} />); return; }
    const cx = 50 + dx * 30, cy = 58 + dy * 31;
    if (kind === 's') out.push(<circle key={i} className="sg-mk" cx={cx} cy={cy} r={4.2} />);
    else {
      const x0 = 50 + dx * 21, y0 = 58 + dy * 22;
      out.push(<line key={i} className="sg-mk-r" x1={x0} y1={y0} x2={cx + dx * 4} y2={cy + dy * 4} />);
    }
  });
  return out;
}

// A wooden pentagon piece. `code`: 'P', '+B', lower case for Gote. `up`: points up the screen.
export const Piece = memo(function Piece({ code, up = true, latin = false, className = '', style }) {
  const base = code.toUpperCase();
  const promoted = base.startsWith('+');
  const plain = promoted ? base.slice(1) : base;
  const k = (SCALE[plain] || 0.9);
  const tf = `translate(50 50) scale(${k}) ${up ? '' : 'rotate(180)'} translate(-50 -50)`;
  return (
    <svg className={`sg-pc ${promoted ? 'is-prom' : ''} ${latin ? 'is-latin' : ''} ${className}`} style={style} viewBox="0 0 100 100" aria-hidden="true">
      <g transform={tf}>
        <ellipse className="sg-pc-sh" cx="53" cy={up ? 95 : 5} rx="40" ry="6" fill="url(#rl-contact)" />
        <path className="sg-pc-body" d={PENT} fill="url(#sg-wood)" />
        <path className="sg-pc-grain" d={PENT} fill="url(#rl-pat-grain)" />
        <path className="sg-pc-gloss" d={PENT} fill="url(#sg-gloss)" />
        <path className="sg-pc-rim" d={PENT} fill="none" stroke="url(#rl-rim)" />
        {latin ? (
          <>
            {markEls(base)}
            <text className="sg-pc-tx sg-pc-lat" x="50" y="60" textAnchor="middle" dominantBaseline="central">{plain}</text>
          </>
        ) : (
          <text className="sg-pc-tx" x="50" y="60" textAnchor="middle" dominantBaseline="central">{KANJI[base]}</text>
        )}
      </g>
    </svg>
  );
});

function PieceDefs() {
  const st = (o, c) => <stop offset={o} style={{ stopColor: c }} />;
  return (
    <svg className="sg-defs" width="0" height="0" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="sg-wood" x1="0.1" y1="0" x2="0.9" y2="1">
          {st(0, 'color-mix(in srgb, var(--rl-c-wood-light) 70%, #fff)')}
          {st(0.6, 'var(--rl-c-wood-light)')}
          {st(1, 'color-mix(in srgb, var(--rl-c-wood-light) 72%, var(--rl-c-wood))')}
        </linearGradient>
        <linearGradient id="sg-gloss" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.25" stopColor="#fff" stopOpacity="0.32" />
          <stop offset="0.45" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.18" />
        </linearGradient>
      </defs>
    </svg>
  );
}

function fmtClock(ms) {
  if (ms == null || !Number.isFinite(ms)) return '--:--';
  const v = Math.max(0, ms);
  if (v < 10000) return `0:0${Math.floor(v / 1000)}.${Math.floor((v % 1000) / 100)}`;
  const s = Math.ceil(v / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// The clock face ticks on its own so a running clock never re-renders the board.
function Clock({ read, running, byoLabel }) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!running) return undefined;
    const id = setInterval(() => tick((n) => n + 1), 100);
    return () => clearInterval(id);
  }, [running]);
  const { ms, byo } = read();
  const low = ms != null && ms < 10000;
  return (
    <span className={`sg-clock rl-recess ${running ? 'is-running' : ''} ${low ? 'is-low' : ''}`} role="timer" aria-live="off" title={byo ? byoLabel : undefined}>
      {byo && <span className="sg-byo" aria-hidden="true" />}
      {fmtClock(ms)}
    </span>
  );
}

const sqIndex = (sq) => RANKS.indexOf(sq[1]) * 9 + (9 - Number(sq[0]));
const sqName = (row, col) => `${9 - col}${RANKS[row]}`;

function readLabels() {
  try { return localStorage.getItem(LS_KEY) === 'letters'; } catch { return false; }
}

export default function Board({ view, me, players = [], onMove, disabled = false }) {
  useViewSound(view, (p, n, s) => tableSounds(p, n, withBuzz(s)));
  useReal();
  const lang = useLang();
  const T = meta.text;
  const t = (k, vars) => say(T[k], lang, vars);
  const pieceName = (code) => say(T.pieces?.[code.toUpperCase()], lang);

  const rootRef = useRef(null);
  const stageRef = useRef(null);
  const boardRef = useRef(null);
  const dragRef = useRef(null);
  const droppedRef = useRef(null);
  const listRef = useRef(null);
  const [cellW, setCellW] = useState(30);
  const [sel, setSel] = useState(null); // '7g' or 'P*'
  const [drag, setDrag] = useState(null);
  const [promo, setPromo] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [latin, setLatin] = useState(readLabels);

  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  const sfen = view?.sfen;
  const myColor = view?.colors?.[me] || null;
  const flipped = myColor === 'g';
  const playing = view?.phase === 'play';
  const canAct = !!(playing && view.turn === me && !disabled && myColor);
  const legal = canAct && view.legal ? view.legal : {};

  // Cell size: the board (plus frame) fills the stage, squares slightly taller than wide.
  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;
    const fit = () => {
      const r = el.getBoundingClientRect();
      const w = (r.width - FR * 2 - 18) / 9;
      const h = (r.height - FR * 2 - 4) / (9 * H);
      setCellW(Math.max(16, Math.floor(Math.min(w, h))));
    };
    fit();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null;
    ro?.observe(el);
    window.addEventListener('resize', fit);
    return () => { ro?.disconnect(); window.removeEventListener('resize', fit); };
  }, []);

  useEffect(() => { setSel(null); setPromo(null); setDrag(null); dragRef.current = null; }, [sfen]);
  useEffect(() => { if (!playing) setConfirm(null); }, [playing]);
  useEffect(() => { try { localStorage.setItem(LS_KEY, latin ? 'letters' : 'kanji'); } catch { /* private mode */ } }, [latin]);

  const posOf = (sq) => {
    const i = sqIndex(sq), row = Math.floor(i / 9), col = i % 9;
    return flipped ? { row: 8 - row, col: 8 - col } : { row, col };
  };

  // The moved piece is lifted and set down; a dropped piece comes down from above.
  useLayoutEffect(() => {
    const board = boardRef.current;
    const lm = view?.lastMove;
    if (!board || !lm?.to) return;
    const key = (lm.from || lm.drop) + lm.to;
    if (droppedRef.current === key) return;
    const el = board.querySelector('.sg-pc.is-anim');
    if (!el) return;
    const ch = cellW * H;
    if (lm.from) {
      const a = posOf(lm.from), b = posOf(lm.to);
      liftAndPlace(el, { dx: (a.col - b.col) * cellW, dy: (a.row - b.row) * ch, lift: cellW * (/N/i.test(view.board[sqIndex(lm.to)] || '') ? 0.6 : 0.3) });
    } else {
      liftAndPlace(el, { dx: 0, dy: -ch * 0.7, lift: cellW * 0.2 });
    }
  }, [sfen]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const el = listRef.current;
    if (el) { el.scrollLeft = el.scrollWidth; el.scrollTop = el.scrollHeight; }
  }, [view?.moves?.length]);

  if (!view || !Array.isArray(view.board) || view.board.length !== 81) return null;

  const board = view.board;
  const pieceAt = (sq) => board[sqIndex(sq)] || '';
  const isMine = (code) => !!code && !!myColor && (myColor === 's' ? code === code.toUpperCase() : code === code.toLowerCase());
  const sqAt = (row, col) => (flipped ? sqName(8 - row, 8 - col) : sqName(row, col));
  const myHandKey = myColor === 'g' ? 'g' : 's';

  const squareFromPoint = (x, y) => {
    const r = boardRef.current?.getBoundingClientRect();
    if (!r) return null;
    const col = Math.floor(((x - r.left) / r.width) * 9), row = Math.floor(((y - r.top) / r.height) * 9);
    if (col < 0 || col > 8 || row < 0 || row > 8) return null;
    return sqAt(row, col);
  };

  const send = (from, to, promote) => {
    if (from.endsWith('*')) onMove?.({ type: 'drop', piece: from[0], to });
    else onMove?.(promote === undefined ? { type: 'move', from, to } : { type: 'move', from, to, promote });
  };
  const tryMove = (from, to) => {
    if (!legal[from]?.includes(to)) return false;
    const p = view.promo?.[from + to];
    if (p === 'choose') { setPromo({ from, to }); return true; }
    send(from, to, p === 'must' ? true : undefined);
    return true;
  };

  const rootXY = (e) => {
    const r = rootRef.current.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const startDrag = (e, from) => {
    dragRef.current = { from, x0: e.clientX, y0: e.clientY, moved: false, id: e.pointerId };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
  };

  const onBoardDown = (e) => {
    if (!canAct || promo || (e.button !== undefined && e.button !== 0)) return;
    const sq = squareFromPoint(e.clientX, e.clientY);
    if (!sq) return;
    if (sel && sel !== sq && legal[sel]?.includes(sq)) {
      droppedRef.current = null;
      tryMove(sel, sq);
      setSel(null);
      return;
    }
    if (isMine(pieceAt(sq)) && legal[sq]?.length) { setSel(sq); startDrag(e, sq); }
    else setSel(null);
  };

  const onHandDown = (e, p) => {
    if (!canAct || promo || (e.button !== undefined && e.button !== 0)) return;
    const key = `${p}*`;
    if (!legal[key]?.length) return;
    setSel(sel === key ? null : key);
    startDrag(e, key);
  };

  const onMoveP = (e) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 6) return;
    d.moved = true;
    setDrag({ from: d.from, ...rootXY(e), over: squareFromPoint(e.clientX, e.clientY) });
  };

  const onUpP = (e) => {
    const d = dragRef.current;
    dragRef.current = null;
    if (!d || d.id !== e.pointerId || !d.moved) return;
    const sq = squareFromPoint(e.clientX, e.clientY);
    setDrag(null);
    if (sq && sq !== d.from && legal[d.from]?.includes(sq)) {
      droppedRef.current = d.from + sq;
      tryMove(d.from, sq);
      if (view.promo?.[d.from + sq] !== 'choose') setSel(null);
    }
  };
  const onCancelP = () => { dragRef.current = null; setDrag(null); };

  const onKeySquare = (e, sq) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    if (!canAct) return;
    if (sel && legal[sel]?.includes(sq)) { tryMove(sel, sq); setSel(null); }
    else if (isMine(pieceAt(sq)) && legal[sq]?.length) setSel(sq);
    else setSel(null);
  };

  // Players: me at the bottom (Sente at the bottom for spectators).
  const bottomId = myColor ? me : view.sente;
  const topId = bottomId === view.sente ? view.gote : view.sente;
  const colorOf = (id) => view.colors?.[id];
  const nameOf = (id) => (id === me ? t('you') : byId[id]?.name || (colorOf(id) === 's' ? t('sente') : t('gote')));

  const clock = view.clock || {};
  const byo = Number(clock.byo) || 0;
  const remaining = (id) => {
    const base = clock.remaining?.[id];
    if (base == null) return { ms: null, byo: false };
    let left = base;
    if (playing && clock.running === id && Number.isFinite(clock.since)) left = base - (Date.now() - clock.since);
    if (byo && left <= 0) return { ms: Math.max(0, left + byo), byo: true };
    return { ms: left, byo: false };
  };

  const last = view.lastMove;
  const lastKey = last ? (last.from || last.drop) + last.to : '';
  const animate = last && droppedRef.current !== lastKey;
  const targets = sel ? legal[sel] || [] : [];

  // Status line.
  let status, tone = '';
  if (!playing) {
    const reason = say(T.reasons?.[view.reason], lang);
    let res;
    if (view.draw) res = t('drawResult');
    else if (view.winner === me) { res = t('youWin'); tone = 'good'; }
    else res = t('theyWin', { name: nameOf(view.winner) });
    status = reason ? `${res} · ${reason}` : res;
  } else if (view.turn === me) {
    status = view.check ? `${t('yourMove')} · ${t('check')}` : t('yourMove');
    tone = view.check ? 'bad' : 'turn';
  } else {
    status = byId[view.turn]?.isBot ? t('thinking', { name: nameOf(view.turn) }) : t('theirTurnName', { name: nameOf(view.turn) });
    if (view.check) status += ` · ${t('check')}`;
  }

  const oppId = myColor ? topId : null;
  const incomingOffer = playing && myColor && view.drawOffer === oppId;
  const myOffer = playing && myColor && view.drawOffer === me;
  const offersLeft = view.drawOffersLeft?.[me] ?? 1;

  const handTray = (id) => {
    const key = colorOf(id) === 'g' ? 'g' : 's';
    const hand = view.hands?.[key] || {};
    const mineTray = myColor && key === myHandKey;
    const types = HAND_ORDER.filter((p) => hand[p]);
    return (
      <div className="sg-hand rl-mat rl-wood rl-recess" role="group" aria-label={types.length ? t('hand') : t('handEmpty')}>
        {types.map((p) => {
          const key2 = `${p}*`;
          const live = mineTray && canAct && legal[key2]?.length;
          return (
            <button
              key={p}
              type="button"
              data-p={p}
              className={`sg-hand-pc ${sel === key2 ? 'is-sel' : ''} ${live ? 'is-live' : ''}`}
              aria-label={t('inHand', { piece: pieceName(p), n: hand[p] })}
              aria-pressed={sel === key2}
              disabled={!live}
              onPointerDown={(e) => onHandDown(e, p)}
              onPointerMove={onMoveP}
              onPointerUp={onUpP}
              onPointerCancel={onCancelP}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSel(sel === key2 ? null : key2); } }}
            >
              <Piece code={key === 's' ? p : p.toLowerCase()} up={key === myHandKey || (!myColor && key === 's')} latin={latin} className={drag?.from === key2 && hand[p] === 1 ? 'is-ghost' : ''} />
              {hand[p] > 1 && <span className="sg-count">{hand[p]}</span>}
            </button>
          );
        })}
      </div>
    );
  };

  const playerBar = (id, pos) => {
    const running = playing && clock.running === id;
    const color = byId[id]?.color;
    return (
      <div className={`sg-player sg-player-${pos} ${running ? 'is-running' : ''}`}>
        <div className="sg-who rl-mat rl-wood-dark rl-bevel" style={color ? { '--sg-chip': color } : undefined}>
          <span className="sg-name"><span className={`sg-dot is-${colorOf(id) || 's'}`} aria-hidden="true" />{nameOf(id)}</span>
          <Clock read={() => remaining(id)} running={running} byoLabel={t('byo')} />
        </div>
        {handTray(id)}
      </div>
    );
  };

  const ch = cellW * H;
  const W = cellW * 9, Hh = ch * 9;
  const squares = [];
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      const sq = sqAt(row, col);
      const code = pieceAt(sq);
      const isTarget = targets.includes(sq);
      const cls = [
        'sg-sq',
        last && (last.from === sq || last.to === sq) ? 'is-last' : '',
        sel === sq ? 'is-sel' : '',
        isTarget ? (code ? 'is-capture' : 'is-target') : '',
        view.check === sq ? 'is-check' : '',
        drag && drag.over === sq && isTarget ? 'is-over' : '',
      ].filter(Boolean).join(' ');
      const hidden = drag && drag.from === sq;
      const anim = animate && last.to === sq && code;
      const sente = code && code === code.toUpperCase();
      squares.push(
        <div
          key={sq}
          className={cls}
          role="gridcell"
          tabIndex={canAct && (isMine(code) || isTarget) ? 0 : -1}
          aria-label={code ? t('square', { sq, piece: pieceName(code) }) : t('empty', { sq })}
          onKeyDown={(e) => onKeySquare(e, sq)}
        >
          {code && (
            <Piece
              key={anim ? `${lastKey}-${view.moves.length}` : 'still'}
              code={code}
              up={flipped ? !sente : sente}
              latin={latin}
              className={`${hidden ? 'is-ghost' : ''} ${anim ? 'is-anim' : ''}`}
            />
          )}
        </div>,
      );
    }
  }

  // Grid lines and the four star points, drawn once over the wood.
  const lines = [];
  for (let i = 1; i < 9; i++) {
    lines.push(<line key={`v${i}`} x1={i * cellW} y1={0} x2={i * cellW} y2={Hh} />);
    lines.push(<line key={`h${i}`} x1={0} y1={i * ch} x2={W} y2={i * ch} />);
  }
  const stars = [[3, 3], [3, 6], [6, 3], [6, 6]].map(([a, b]) => <circle key={`${a}${b}`} className="sg-star" cx={a * cellW} cy={b * ch} r={Math.max(2, cellW * 0.07)} />);

  const dragCode = drag ? (drag.from.endsWith('*') ? (myHandKey === 's' ? drag.from[0] : drag.from[0].toLowerCase()) : pieceAt(drag.from)) : '';
  const promoBase = promo ? (promo.from.endsWith('*') ? '' : pieceAt(promo.from)) : '';

  const pairs = view.moves || [];

  return (
    <div className="sg" ref={rootRef} style={{ '--sg-w': `${cellW * 9 + FR * 2}px` }}>
      <PieceDefs />
      <div className="sg-status" aria-live="polite">
        <span className={`sg-turn rl-mat rl-wood-dark rl-plaque ${tone ? `is-${tone}` : ''}`}>{status}</span>
        <button type="button" className="sg-labels" aria-label={t('labels')} aria-pressed={latin} onClick={() => setLatin((v) => !v)}>
          {latin ? t('letters') : t('kanji')}
        </button>
      </div>

      {playerBar(topId, 'top')}

      <div className="sg-stage" ref={stageRef}>
        <ZoomBoard cols={9} className="sg-zoom">
        <div className="sg-frame rl-mat rl-wood-dark rl-frame" style={{ '--rl-frame': `${FR}px`, padding: FR }}>
          <div className="sg-files" aria-hidden="true" style={{ width: W }}>
            {Array.from({ length: 9 }, (_, i) => <span key={i}>{flipped ? i + 1 : 9 - i}</span>)}
          </div>
          <div className="sg-ranks" aria-hidden="true" style={{ height: Hh }}>
            {Array.from({ length: 9 }, (_, i) => <span key={i}>{latin ? RANKS[flipped ? 8 - i : i] : RANK_KANJI[flipped ? 8 - i : i]}</span>)}
          </div>
          <div
            className={`sg-board rl-mat rl-wood-light rl-surface ${canAct ? 'is-live' : ''}`}
            ref={boardRef}
            style={{ width: W, height: Hh, '--sg-cw': `${cellW}px` }}
            role="grid"
            aria-label={t('boardLabel')}
            onPointerDown={onBoardDown}
            onPointerMove={onMoveP}
            onPointerUp={onUpP}
            onPointerCancel={onCancelP}
          >
            <svg className="sg-lines" width={W} height={Hh} aria-hidden="true">{lines}{stars}</svg>
            {squares}
            {view.phase === 'over' && (
              <div className={`sg-result ${tone === 'good' ? 'is-good' : ''}`} aria-hidden="true"><span>{status}</span></div>
            )}
          </div>
        </div>
        </ZoomBoard>
      </div>

      {playerBar(bottomId, 'bottom')}

      <div className="sg-moves" ref={listRef} aria-label={t('moves')}>
        {pairs.length === 0 && <span className="sg-moves-empty">{t('moves')}</span>}
        {pairs.map((m, i) => (
          <span key={i} className={`sg-mv ${i === pairs.length - 1 ? 'is-latest' : ''}`}><span className="sg-num">{i + 1}.</span>{m}</span>
        ))}
      </div>

      {myColor && playing && (
        <div className="sg-actions">
          {incomingOffer ? (
            <>
              <span className="sg-note">{t('theyOffer')}</span>
              <button type="button" className="sg-btn" onClick={() => onMove?.({ type: 'decline-draw' })}>{t('decline')}</button>
              <button type="button" className="sg-btn sg-btn-primary" onClick={() => onMove?.({ type: 'accept-draw' })}>{t('accept')}</button>
            </>
          ) : confirm ? (
            <>
              <span className="sg-note">{t(confirm === 'resign' ? 'confirmResign' : confirm === 'declare' ? 'confirmDeclare' : 'confirmDraw')}</span>
              <button type="button" className="sg-btn" onClick={() => setConfirm(null)}>{t('cancel')}</button>
              <button
                type="button"
                className={`sg-btn ${confirm === 'resign' ? 'sg-btn-bad' : 'sg-btn-primary'}`}
                onClick={() => { const c = confirm; setConfirm(null); onMove?.({ type: c === 'resign' ? 'resign' : c === 'declare' ? 'declare' : 'offer-draw' }); }}
              >
                {t('yes')}
              </button>
            </>
          ) : (
            <>
              {myOffer ? <span className="sg-note">{t('drawOffered')}</span>
                : view.drawDeclined && view.drawDeclined !== me ? <span className="sg-note">{t('declined')}</span>
                  : <span className="sg-note" />}
              {view.canDeclare && canAct && <button type="button" className="sg-btn sg-btn-primary" onClick={() => setConfirm('declare')}>{t('declare')}</button>}
              <button type="button" className="sg-btn" disabled={!!myOffer || offersLeft <= 0 || disabled} onClick={() => setConfirm('draw')}>{t('offerDraw')}</button>
              <button type="button" className="sg-btn sg-btn-bad" disabled={disabled} onClick={() => setConfirm('resign')}>{t('resign')}</button>
            </>
          )}
        </div>
      )}

      {drag && dragCode && (
        <Piece
          code={dragCode}
          up
          latin={latin}
          className="sg-drag"
          style={{ width: cellW * 1.2, height: cellW * 1.2, transform: `translate(${drag.x - cellW * 0.6}px, ${drag.y - cellW * 0.95}px)` }}
        />
      )}

      {promo && (
        <div className="sg-promo" role="dialog" aria-label={t('promoteQ')}>
          <div className="sg-promo-card">
            <span className="sg-promo-title">{t('promoteQ')}</span>
            <div className="sg-promo-row">
              {[true, false].map((yes) => {
                const plain = promoBase.toUpperCase();
                const c = yes ? `+${plain}` : plain;
                return (
                  <button
                    key={String(yes)}
                    type="button"
                    className={`sg-promo-btn ${yes ? 'is-yes' : ''}`}
                    onClick={() => { const m = promo; setPromo(null); setSel(null); send(m.from, m.to, yes); }}
                  >
                    <Piece code={c} latin={latin} />
                    <span>{t(yes ? 'promote' : 'keep')}</span>
                  </button>
                );
              })}
            </div>
            <button type="button" className="sg-btn sg-btn-ghost" onClick={() => { setPromo(null); setSel(null); }}>{t('cancel')}</button>
          </div>
        </div>
      )}
    </div>
  );
}

// Sounds from what changed in the view (play/feel/sound.js).
function tableSounds(p, n, sound) {
  if ((n.moves?.length || 0) <= (p.moves?.length || 0)) return;
  sound(n.lastMove?.capture ? 'capture' : 'place');
  if (n.check) setTimeout(() => sound('check'), 160);
}
