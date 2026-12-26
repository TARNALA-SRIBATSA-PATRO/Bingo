import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n';
import meta from './meta.js';
import { useViewSound, useGameSound } from '../../play/feel/sound';
import { useReal, liftAndPlace, knock } from '../../play/real';
import { haptic } from '../../utils/haptics';
import { START_FEN, fromFEN, makeMove, findUci, pieceChar, inCheck, sqName } from '../../../../games/chess/core.js';
import './Board.css';

function say(entry, lang, vars) {
  const s = (entry && (entry[lang] || entry.en)) || '';
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k]))) : s;
}

const FILES = 'abcdefgh';
const FR = 12; // wooden frame width around the squares, px
const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const ORDER = { q: 0, r: 1, b: 2, n: 3, p: 4 };

// Original flat piece set, drawn on a 100 x 100 grid. `cut` paths are the contrasting details.
const BASE = 'M24 76h52a3 3 0 0 1 3 3v6h-58v-6a3 3 0 0 1 3-3z';
const SHAPES = {
  p: { body: 'M50 16a12 12 0 1 1 0 24a12 12 0 1 1 0-24z M39 44h22l7 29h-36z', cut: '' },
  r: { body: 'M27 16h10v8h7v-8h12v8h7v-8h10v19l-7 7v31h-32v-31l-7-7z', cut: 'M34 42h32' },
  n: { body: 'M30 73c0-12 6-20 15-27l-11 2-6 7-8-4 4-11c4-9 11-16 19-18l3-8c8 3 14 9 18 16c6 11 9 25 9 43z', cut: 'M48 31a2.6 2.6 0 1 0 .1 0z' },
  b: { body: 'M50 9a6 6 0 1 1 0 12a6 6 0 1 1 0-12z M50 22c12 9 18 19 18 29c0 10-7 16-18 16s-18-6-18-16c0-10 6-20 18-29z M35 67h30v8h-30z', cut: 'M57 33l-11 13' },
  q: { body: 'M20 30a5 5 0 1 1 0 .1z M80 30a5 5 0 1 1 0 .1z M50 14a5 5 0 1 1 0 .1z M21 36l11 32h36l11-32-14 13-2-21-8 19-5-23-5 23-8-19-2 21z M31 68h38v8h-38z', cut: 'M34 62h32' },
  k: { body: 'M46 6h8v8h8v8h-8v9h-8v-9h-8v-8h8z M30 66c-7-14-4-29 8-31c6-1 10 3 12 8c2-5 6-9 12-8c12 2 15 17 8 31z M30 66h40v10h-40z', cut: 'M50 44v20' },
};

const Piece = memo(function Piece({ code, className = '', style }) {
  const t = code.toLowerCase();
  const white = code !== t;
  const s = SHAPES[t];
  if (!s) return null;
  const d = `${s.body} ${BASE}`;
  return (
    <svg className={`cz-pc ${white ? 'is-w' : 'is-b'} ${className}`} style={style} viewBox="0 0 100 100" aria-hidden="true">
      <ellipse className="cz-pc-sh" cx="54" cy="87" rx="38" ry="9" fill="url(#rl-contact)" />
      <path className="cz-pc-body" d={d} fill={white ? 'url(#cz-gw)' : 'url(#cz-gb)'} />
      <path className="cz-pc-gloss" d={d} fill="url(#cz-gloss)" />
      <path className="cz-pc-gloss" d={d} fill="url(#rl-sheen)" />
      {white ? <path className="cz-pc-tooth" d={d} fill="url(#rl-pat-paper)" /> : <ellipse className="cz-pc-spec" cx="39" cy="31" rx="7.5" ry="3.2" transform="rotate(-32 39 31)" fill="url(#rl-spec)" />}
      <path className="cz-pc-rim" d={d} fill="none" stroke="url(#rl-rim)" />
      {s.cut && <path className="cz-pc-cut" d={s.cut} />}
    </svg>
  );
});

// One set of gradients for every piece on the board (referenced by id from all the piece svgs).
function PieceDefs() {
  const st = (o, c) => <stop offset={o} style={{ stopColor: c }} />;
  return (
    <svg className="cz-defs" width="0" height="0" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="cz-gw" x1="0.15" y1="0" x2="0.85" y2="1">
          {st(0, 'color-mix(in srgb, var(--ink) 84%, var(--brass))')}{st(0.55, 'color-mix(in srgb, var(--ink) 66%, var(--brass))')}{st(1, 'color-mix(in srgb, var(--ink-2) 50%, var(--brass-deep))')}
        </linearGradient>
        <linearGradient id="cz-gb" x1="0.15" y1="0" x2="0.85" y2="1">
          {st(0, 'color-mix(in srgb, var(--ink-2) 34%, var(--edge))')}{st(0.5, 'color-mix(in srgb, var(--ink-2) 12%, var(--edge))')}{st(1, 'var(--edge)')}
        </linearGradient>
        <linearGradient id="cz-gloss" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.22" stopColor="#fff" stopOpacity="0.42" />
          <stop offset="0.42" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.8" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.22" />
        </linearGradient>
      </defs>
    </svg>
  );
}

// The clock face ticks on its own so a running clock never re-renders the board.
function Clock({ read, running }) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!running) return undefined;
    const id = setInterval(() => tick((n) => n + 1), 100);
    return () => clearInterval(id);
  }, [running]);
  const ms = read();
  const low = ms != null && ms < 10000;
  return (
    <span className={`cz-clock rl-recess ${running ? 'is-running' : ''} ${low ? 'is-low' : ''}`} role="timer" aria-live="off">
      {fmtClock(ms)}
    </span>
  );
}

function fmtClock(ms) {
  if (ms == null || !Number.isFinite(ms)) return '--:--';
  const v = Math.max(0, ms);
  if (v < 10000) return `0:0${Math.floor(v / 1000)}.${Math.floor((v % 1000) / 100)}`;
  const s = Math.ceil(v / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// Every position of a finished game, rebuilt from the move list (index = moves played).
function replay(uci) {
  const pos = fromFEN(START_FEN);
  const snap = (lastMove) => {
    const board = new Array(64).fill('');
    for (let r = 7; r >= 0; r--) for (let f = 0; f < 8; f++) board[(7 - r) * 8 + f] = pieceChar(pos.b[r * 16 + f]);
    return { board, lastMove, check: inCheck(pos) ? sqName(pos.king[pos.side]) : null };
  };
  const out = [snap(null)];
  for (const u of uci) {
    const m = findUci(pos, u);
    if (!m) break;
    makeMove(pos, m);
    out.push(snap({ from: u.slice(0, 2), to: u.slice(2, 4) }));
  }
  return out;
}

const idxOf = (sq) => (8 - Number(sq[1])) * 8 + FILES.indexOf(sq[0]);

// Squares a piece could reach on an empty board (premoves are checked for legality when the turn comes).
function reach(code, from, white) {
  const t = code.toLowerCase();
  const f = FILES.indexOf(from[0]), r = Number(from[1]);
  const out = [];
  const add = (df, dr) => { const nf = f + df, nr = r + dr; if (nf >= 0 && nf < 8 && nr >= 1 && nr <= 8) out.push(FILES[nf] + nr); };
  const ray = (df, dr) => { for (let k = 1; k < 8; k++) add(df * k, dr * k); };
  if (t === 'p') {
    const d = white ? 1 : -1;
    add(0, d); add(-1, d); add(1, d);
    if ((white && r === 2) || (!white && r === 7)) add(0, 2 * d);
  } else if (t === 'n') for (const [a, b] of [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]]) add(a, b);
  else if (t === 'k') {
    for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) if (a || b) add(a, b);
    if (f === 4 && (r === 1 || r === 8)) { add(2, 0); add(-2, 0); }
  } else {
    if (t !== 'b') { ray(1, 0); ray(-1, 0); ray(0, 1); ray(0, -1); }
    if (t !== 'r') { ray(1, 1); ray(1, -1); ray(-1, 1); ray(-1, -1); }
  }
  return out;
}

export default function Board({ view, me, players = [], onMove, disabled = false }) {
  useViewSound(view, (p, n, sound) => tableSounds(p, n, sound, me));
  useReal();
  const sound = useGameSound();
  const lang = useLang();
  const T = meta.text;
  const t = (k, vars) => say(T[k], lang, vars);

  const stageRef = useRef(null);
  const boardRef = useRef(null);
  const dragRef = useRef(null);
  const droppedRef = useRef(null);
  const listRef = useRef(null);
  const [side, setSide] = useState(0);
  const [sel, setSel] = useState(null);
  const [drag, setDrag] = useState(null);
  const [promo, setPromo] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [capt, setCapt] = useState(null);
  const [pre, setPre] = useState(null);       // queued premove { from, to }
  const [preSel, setPreSel] = useState(null); // piece picked for a premove
  const [turned, setTurned] = useState(false); // the player flipped the board by hand
  const [captDir, setCaptDir] = useState(1);
  const prevBoard = useRef(null);
  const [ply, setPly] = useState(null);     // position shown after the game; null = the final one
  const [hint, setHint] = useState('');     // why a tap did nothing
  const hintTimer = useRef(null);
  const over = view?.phase === 'over';
  const history = useMemo(() => (over && view.uci?.length ? replay(view.uci) : null), [over, view?.uci?.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!over) setPly(null); }, [over]);
  useEffect(() => () => clearTimeout(hintTimer.current), []);

  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  const fen = view?.fen;
  const myColor = view?.colors?.[me] || null;
  const flipped = (myColor === 'b') !== turned;
  const playing = view?.phase === 'play';
  const canAct = !!(playing && view.turn === me && !disabled && myColor);
  const legal = canAct && view.legal ? view.legal : {};

  // Board side = the largest multiple of 8 that fits the stage (width and height).
  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;
    const fit = () => {
      const r = el.getBoundingClientRect();
      // Two player bars and their gaps share the height with the board.
      const bar = el.querySelector('.cz-player')?.offsetHeight || 40;
      setSide(Math.max(160, Math.floor(Math.min(r.width - 14 - FR * 2, r.height - (bar * 2 + 30) - FR * 2) / 8) * 8));
    };
    fit();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null;
    ro?.observe(el);
    window.addEventListener('resize', fit);
    return () => { ro?.disconnect(); window.removeEventListener('resize', fit); };
  }, []);

  // A new position clears any selection, pending promotion and confirmation.
  useEffect(() => { setSel(null); setPromo(null); setDrag(null); setPreSel(null); setHint(''); dragRef.current = null; }, [fen]);
  useEffect(() => { if (!playing) { setConfirm(null); setPre(null); setPreSel(null); } }, [playing]);

  // A queued premove is played the moment the turn comes back, if it is legal then; otherwise dropped.
  useEffect(() => {
    if (!pre) return;
    if (!playing || !myColor) { setPre(null); return; }
    if (view.turn !== me || disabled) return;
    const m = pre;
    setPre(null);
    setPreSel(null);
    if (!view.legal?.[m.from]?.includes(m.to)) return;
    const p = (view.board[idxOf(m.from)] || '').toLowerCase();
    onMove?.(p === 'p' && (m.to[1] === '8' || m.to[1] === '1') ? { type: 'move', from: m.from, to: m.to, promo: 'q' } : { type: 'move', from: m.from, to: m.to });
  }, [fen, view?.turn]); // eslint-disable-line react-hooks/exhaustive-deps

  // The moved piece is lifted, carried on an arc and set down (knights fly higher).
  useLayoutEffect(() => {
    const board = boardRef.current;
    const lm = view?.lastMove;
    if (!board || !lm?.from || !lm?.to || droppedRef.current === lm.from + lm.to) return;
    const el = board.querySelector('.cz-pc.is-anim');
    if (!el) return;
    const cs = board.getBoundingClientRect().width / 8;
    const pos = (sq) => { const f = FILES.indexOf(sq[0]), r = Number(sq[1]); return flipped ? { col: 7 - f, row: r - 1 } : { col: f, row: 8 - r }; };
    const a = pos(lm.from), b = pos(lm.to);
    const knight = /n/i.test(view.board[idxOf(lm.to)] || '');
    liftAndPlace(el, { dx: (a.col - b.col) * cs, dy: (a.row - b.row) * cs, lift: cs * (knight ? 0.62 : 0.3) });
  }, [fen]); // eslint-disable-line react-hooks/exhaustive-deps

  // A capture leaves a short fading ghost of the taken piece on the square.
  useEffect(() => {
    const b = view?.board;
    if (!b) return undefined;
    const prev = prevBoard.current;
    prevBoard.current = b;
    const lm = view.lastMove;
    if (!prev || prev === b || !lm || !/x/.test(lm.san || '')) return undefined;
    const code = prev[idxOf(lm.to)];
    if (!code) return undefined;
    // the taken piece lifts off toward the tray of whoever took it (bottom player's tray is below the board)
    const takerWhite = code === code.toLowerCase();
    setCaptDir((myColor ? takerWhite === (myColor === 'w') : takerWhite) ? 1 : -1);
    setCapt({ sq: lm.to, code });
    const id = setTimeout(() => setCapt(null), 320);
    return () => clearTimeout(id);
  }, [fen]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const el = listRef.current;
    if (el) { el.scrollLeft = el.scrollWidth; el.scrollTop = el.scrollHeight; }
  }, [view?.moves?.length]);

  // While reviewing, keep the current move in sight (only the list scrolls, never the page).
  useEffect(() => {
    const el = listRef.current;
    const cur = el?.querySelector('[aria-current="step"]');
    if (!cur) return;
    const a = el.getBoundingClientRect(), b = cur.getBoundingClientRect();
    el.scrollLeft += b.left + b.width / 2 - (a.left + a.width / 2);
    el.scrollTop += b.top + b.height / 2 - (a.top + a.height / 2);
  }, [ply]);

  if (!view || !Array.isArray(view.board) || view.board.length !== 64) return null;

  const cell = side / 8;
  const last_ = history ? history.length - 1 : 0;
  const at = history && ply !== null ? history[Math.min(ply, last_)] : null; // reviewing an earlier position
  const board = at ? at.board : view.board;
  const shownPly = at ? Math.min(ply, last_) : last_;
  const goPly = (i) => {
    const n = Math.max(0, Math.min(last_, i));
    if (n !== shownPly) sound(/x/.test(view.moves[n - 1] || '') && n > shownPly ? 'capture' : 'place');
    setPly(n === last_ ? null : n);
  };
  const sqAt = (row, col) => (flipped ? FILES[7 - col] + (row + 1) : FILES[col] + (8 - row));
  const posOf = (sq) => {
    const f = FILES.indexOf(sq[0]), r = Number(sq[1]);
    return flipped ? { col: 7 - f, row: r - 1 } : { col: f, row: 8 - r };
  };
  const pieceAt = (sq) => board[idxOf(sq)] || '';
  const mine = (code) => !!code && myColor && (myColor === 'w' ? code === code.toUpperCase() : code === code.toLowerCase());

  const squareFromPoint = (x, y) => {
    const r = boardRef.current?.getBoundingClientRect();
    if (!r) return null;
    const col = Math.floor(((x - r.left) / r.width) * 8), row = Math.floor(((y - r.top) / r.height) * 8);
    if (col < 0 || col > 7 || row < 0 || row > 7) return null;
    return sqAt(row, col);
  };

  const tryMove = (from, to) => {
    if (!legal[from]?.includes(to)) return false;
    const p = pieceAt(from).toLowerCase();
    if (p === 'p' && (to[1] === '8' || to[1] === '1')) { setPromo({ from, to }); return true; }
    onMove?.({ type: 'move', from, to });
    return true;
  };

  const canPre = !!(playing && myColor && !disabled && view.turn !== me);
  const preTargets = preSel ? reach(pieceAt(preSel), preSel, myColor === 'w') : [];

  const explain = (key, sq) => {
    setHint(key);
    haptic('alert');
    knock(boardRef.current?.querySelector(`[data-sq="${sq}"] .cz-pc`), { dx: 4, dy: 0, duration: 260 });
    clearTimeout(hintTimer.current);
    hintTimer.current = setTimeout(() => setHint(''), 2400);
  };

  const onPointerDown = (e) => {
    if (e.button !== undefined && e.button !== 0) {
      // right click clears a premove, as in most chess apps
      if (pre || preSel) { setPre(null); setPreSel(null); }
      return;
    }
    if (canPre && !promo) {
      const sq = squareFromPoint(e.clientX, e.clientY);
      if (!sq) return;
      if (preSel && sq !== preSel && preTargets.includes(sq)) { setPre({ from: preSel, to: sq }); setPreSel(null); return; }
      if (mine(pieceAt(sq)) && sq !== preSel) { setPreSel(sq); setPre(null); return; }
      setPreSel(null); setPre(null);
      return;
    }
    if (!canAct || promo) return;
    const sq = squareFromPoint(e.clientX, e.clientY);
    if (!sq) return;
    if (mine(pieceAt(sq)) && !legal[sq]?.length) {
      explain(view.check ? 'stuckCheck' : 'stuck', sq);
      setSel(null);
      return;
    }
    if (sel && sel !== sq && view.check && !legal[sel]?.includes(sq) && !mine(pieceAt(sq))) explain('stuckCheck', view.check);
    if (sel && sel !== sq && legal[sel]?.includes(sq)) {
      droppedRef.current = null;
      tryMove(sel, sq);
      setSel(null);
      return;
    }
    if (mine(pieceAt(sq)) && legal[sq]?.length) {
      setSel(sq);
      // wasSel: a tap (no drag) on the piece already picked puts it down again
      dragRef.current = { from: sq, x0: e.clientX, y0: e.clientY, moved: false, id: e.pointerId, wasSel: sel === sq };
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
    } else setSel(null);
  };

  const onPointerMove = (e) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 6) return;
    d.moved = true;
    const r = boardRef.current.getBoundingClientRect();
    setDrag({ from: d.from, x: e.clientX - r.left, y: e.clientY - r.top, over: squareFromPoint(e.clientX, e.clientY) });
  };

  const onPointerUp = (e) => {
    const d = dragRef.current;
    dragRef.current = null;
    if (!d || d.id !== e.pointerId) return;
    if (d.moved) {
      const sq = squareFromPoint(e.clientX, e.clientY);
      setDrag(null);
      if (sq && sq !== d.from && legal[d.from]?.includes(sq)) {
        droppedRef.current = d.from + sq;
        tryMove(d.from, sq);
        if (!(pieceAt(d.from).toLowerCase() === 'p' && (sq[1] === '8' || sq[1] === '1'))) setSel(null);
      }
    } else if (d.wasSel) setSel(null);
  };

  const onPointerCancel = () => { dragRef.current = null; setDrag(null); };

  const onKeySquare = (e, sq) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    if (!canAct) return;
    if (sel && legal[sel]?.includes(sq)) { tryMove(sel, sq); setSel(null); }
    else if (mine(pieceAt(sq)) && legal[sq]?.length) setSel(sq);
    else setSel(null);
  };

  // Players: me at the bottom (White at the bottom for spectators).
  const bottomId = myColor ? me : view.white;
  const topId = bottomId === view.white ? view.black : view.white;
  const colorOf = (id) => view.colors?.[id];
  const nameOf = (id) => (id === me ? t('you') : byId[id]?.name || (colorOf(id) === 'w' ? t('white') : t('black')));

  const clock = view.clock || {};
  const remaining = (id) => {
    const base = clock.remaining?.[id];
    if (base == null) return null;
    if (playing && clock.running === id && Number.isFinite(clock.since)) return base - (Date.now() - clock.since);
    return base;
  };

  const capturedBy = (id) => (colorOf(id) === 'w' ? view.captured?.w : view.captured?.b) || [];
  const material = (id) => capturedBy(id).reduce((s, p) => s + (VALUE[p] || 0), 0);

  const last = at ? at.lastMove : view.lastMove;
  const animate = !at && last && droppedRef.current !== last.from + last.to;
  let animStyle = null;
  if (animate && last.from && last.to) {
    const a = posOf(last.from), b = posOf(last.to);
    animStyle = { '--fx': `${(a.col - b.col) * 100}%`, '--fy': `${(a.row - b.row) * 100}%` };
  }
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
    status = hint ? t(hint) : view.check ? `${t('yourMove')} · ${t('check')}` : t('yourMove');
    tone = view.check || hint ? 'bad' : 'turn';
  } else {
    status = byId[view.turn]?.isBot ? t('thinking', { name: nameOf(view.turn) }) : t('theirTurnName', { name: nameOf(view.turn) });
    if (view.check) status += ` · ${t('check')}`;
  }

  const oppId = myColor ? topId : null;
  const incomingOffer = playing && myColor && view.drawOffer === oppId;
  const myOffer = playing && myColor && view.drawOffer === me;
  const offersLeft = view.drawOffersLeft?.[me] ?? 1;

  const playerBar = (id, pos) => {
    const running = playing && clock.running === id;
    const caps = capturedBy(id).slice().sort((a, b) => ORDER[a] - ORDER[b]);
    const diff = material(id) - material(id === view.white ? view.black : view.white);
    const color = byId[id]?.color;
    return (
      <div className={`cz-player rl-mat rl-wood-dark rl-bevel cz-player-${pos} ${running ? 'is-running' : ''}`}>
        <span className="cz-chip" style={color ? { '--cz-chip': color } : undefined}>
          <span className={`cz-dot is-${colorOf(id) || 'w'}`} aria-hidden="true" />
          <span className="cz-name">{nameOf(id)}</span>
        </span>
        <span className="cz-caps rl-mat rl-felt rl-recess" aria-label={caps.map((p) => say(T.pieces?.[p], lang)).join(', ')}>
          {caps.map((p, i) => <Piece key={i} code={colorOf(id) === 'w' ? p : p.toUpperCase()} className="cz-cap" />)}
          {diff > 0 && <span className="cz-diff">+{diff}</span>}
        </span>
        <Clock read={() => remaining(id)} running={running} />
        <span className={`cz-plunger rl-key rl-key-brass ${running ? 'is-down' : ''}`} aria-hidden="true" />
      </div>
    );
  };

  // SAN list as numbered pairs.
  const pairs = [];
  const moves = view.moves || [];
  for (let i = 0; i < moves.length; i += 2) pairs.push([i / 2 + 1, moves[i], moves[i + 1]]);

  const squares = [];
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const sq = sqAt(row, col);
      const code = pieceAt(sq);
      const dark = (row + col) % 2 === 1;
      const isTarget = targets.includes(sq);
      const cls = [
        'cz-sq', 'rl-mat', dark ? 'rl-wood is-dark' : 'rl-wood-light is-light',
        last && (last.from === sq || last.to === sq) ? 'is-last' : '',
        sel === sq || preSel === sq ? 'is-sel' : '',
        pre && (pre.from === sq || pre.to === sq) ? 'is-pre' : '',
        preSel && preTargets.includes(sq) ? 'is-pretarget' : '',
        isTarget ? (code ? 'is-capture' : 'is-target') : '',
        (at ? at.check : view.check) === sq ? 'is-check' : '',
        drag && drag.over === sq && isTarget ? 'is-over' : '',
      ].filter(Boolean).join(' ');
      const hidden = drag && drag.from === sq;
      const anim = animate && last.to === sq && code;
      squares.push(
        <div
          key={sq}
          data-sq={sq}
          className={cls}
          style={{ '--cz-ox': `${(row * 8 + col) * 37 % 256}px`, '--cz-oy': `${(row * 8 + col) * 91 % 256}px` }}
          role="gridcell"
          tabIndex={canAct && (mine(code) || isTarget) ? 0 : -1}
          aria-label={code ? t('square', { sq, piece: say(T.pieces?.[code.toLowerCase()], lang) }) : t('empty', { sq })}
          onKeyDown={(e) => onKeySquare(e, sq)}
        >
          {dark && <i className="cz-grain" aria-hidden="true" />}
          {capt && capt.sq === sq && <Piece code={capt.code} className="is-cap" style={{ '--cz-td': captDir }} />}
          {code && (
            <Piece
              key={anim ? `${last.from}-${last.to}-${moves.length}` : 'still'}
              code={code}
              className={`${hidden ? 'is-ghost' : ''} ${anim ? 'is-anim' : ''}`}
              style={anim ? animStyle : undefined}
            />
          )}
        </div>,
      );
    }
  }

  const promoColor = myColor === 'w' ? (p) => p.toUpperCase() : (p) => p;

  return (
    <div className="cz">
      <div className="cz-status" aria-live="polite">
        <span className={`cz-turn rl-mat rl-wood-dark rl-plaque ${tone ? `is-${tone}` : ''}`}>{status}</span>
      </div>

      <div className="cz-stage" ref={stageRef}>
        <PieceDefs />
        <div className="cz-col" style={{ width: side + FR * 2 }}>
        {playerBar(topId, 'top')}
        <div className="cz-frame rl-mat rl-wood-dark rl-frame" style={{ '--rl-frame': `${FR}px` }}>
        <div className="cz-labels" aria-hidden="true">
          {Array.from({ length: 8 }, (_, i) => <span key={`r${i}`} className="cz-lab cz-lab-r" style={{ top: FR + (i + 0.5) * cell }}>{flipped ? i + 1 : 8 - i}</span>)}
          {Array.from({ length: 8 }, (_, i) => <span key={`f${i}`} className="cz-lab cz-lab-f" style={{ left: FR + (i + 0.5) * cell }}>{flipped ? FILES[7 - i] : FILES[i]}</span>)}
        </div>
        <div
          className={`cz-board rl-surface ${canAct ? 'is-live' : ''}`}
          ref={boardRef}
          style={{ width: side, height: side }}
          role="grid"
          aria-label={t('boardLabel')}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerCancel}
        >
          {squares}
          {view.phase === 'over' && !at && (
            <div className={`cz-result ${tone === 'good' ? 'is-good' : ''}`} aria-hidden="true"><span>{status}</span></div>
          )}
          {drag && (
            <Piece
              code={pieceAt(drag.from)}
              className="cz-drag"
              style={{ width: cell * 1.15, height: cell * 1.15, transform: `translate(${drag.x - cell * 0.575}px, ${drag.y - cell * 0.85}px)` }}
            />
          )}
          {promo && (
            <div className="cz-promo" role="dialog" aria-label={t('promoteTo')} onPointerDown={(e) => e.stopPropagation()}>
              <div className="cz-promo-card">
                <span className="cz-promo-title">{t('promoteTo')}</span>
                <div className="cz-promo-row">
                  {['q', 'r', 'b', 'n'].map((p) => (
                    <button
                      key={p}
                      type="button"
                      className="cz-promo-btn"
                      aria-label={say(T.pieces?.[p], lang)}
                      onClick={() => { const m = promo; setPromo(null); setSel(null); onMove?.({ type: 'move', from: m.from, to: m.to, promo: p }); }}
                    >
                      <Piece code={promoColor(p)} />
                    </button>
                  ))}
                </div>
                <button type="button" className="cz-btn cz-btn-ghost" onClick={() => { setPromo(null); setSel(null); }}>{t('cancel')}</button>
              </div>
            </div>
          )}
        </div>
        </div>
        {playerBar(bottomId, 'bottom')}
        </div>
      </div>

      <div className="cz-moves" ref={listRef} aria-label={t('moves')}>
        {pairs.length === 0 && <span className="cz-moves-empty">{t('moves')}</span>}
        {pairs.map(([n, w, b], i) => (
          <span key={n} className={`cz-pair ${i === pairs.length - 1 ? 'is-latest' : ''}`}>
            <span className="cz-num">{n}.</span>
            {history ? (
              <>
                <button type="button" className="cz-san" aria-current={shownPly === i * 2 + 1 ? 'step' : undefined} onClick={() => goPly(i * 2 + 1)}>{w}</button>
                {b ? <button type="button" className="cz-san" aria-current={shownPly === i * 2 + 2 ? 'step' : undefined} onClick={() => goPly(i * 2 + 2)}>{b}</button> : null}
              </>
            ) : <>{w}{b ? <span className="cz-black">{b}</span> : null}</>}
          </span>
        ))}
      </div>

      {!(myColor && playing) && (
        <div className="cz-actions">
          {history ? (
            <span className="cz-review" role="group" aria-label={t('review')}>
              {[['first', 0, 'M7 5v14M18 6l-8 6 8 6'], ['prev', shownPly - 1, 'M15 6l-8 6 8 6'], ['next', shownPly + 1, 'M9 6l8 6-8 6'], ['end', last_, 'M17 5v14M6 6l8 6-8 6']].map(([k, to, d]) => (
                <button key={k} type="button" className="cz-btn cz-btn-icon" aria-label={t(k)} title={t(k)} disabled={to < shownPly ? shownPly === 0 : to > shownPly ? shownPly === last_ : true} onClick={() => goPly(to)}>
                  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d={d} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </button>
              ))}
            </span>
          ) : <span className="cz-note" />}
          <button type="button" className="cz-btn" aria-pressed={turned} onClick={() => setTurned((v) => !v)}>{t('flip')}</button>
        </div>
      )}
      {myColor && playing && (
        <div className="cz-actions">
          {incomingOffer ? (
            <>
              <span className="cz-note">{t('theyOffer')}</span>
              <button type="button" className="cz-btn" onClick={() => onMove?.({ type: 'decline-draw' })}>{t('decline')}</button>
              <button type="button" className="cz-btn cz-btn-primary" onClick={() => onMove?.({ type: 'accept-draw' })}>{t('accept')}</button>
            </>
          ) : confirm ? (
            <>
              <span className="cz-note">{t(confirm === 'resign' ? 'confirmResign' : 'confirmDraw')}</span>
              <button type="button" className="cz-btn" onClick={() => setConfirm(null)}>{t('cancel')}</button>
              <button
                type="button"
                className={`cz-btn ${confirm === 'resign' ? 'cz-btn-bad' : 'cz-btn-primary'}`}
                onClick={() => { const c = confirm; setConfirm(null); onMove?.({ type: c === 'resign' ? 'resign' : 'offer-draw' }); }}
              >
                {t('yes')}
              </button>
            </>
          ) : (
            <>
              {pre ? <span className="cz-note">{t('premoveSet', { from: pre.from, to: pre.to })}</span>
                : myOffer ? <span className="cz-note">{t('drawOffered')}</span>
                : view.drawDeclined && view.drawDeclined !== me ? <span className="cz-note">{t('declined')}</span>
                  : <span className="cz-note" />}
              <button type="button" className="cz-btn cz-btn-icon" aria-label={t('flip')} title={t('flip')} aria-pressed={turned} onClick={() => setTurned((v) => !v)}>
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M7 4v13M7 17l-3-3M7 17l3-3M17 20V7M17 7l-3 3M17 7l3 3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </button>
              <button type="button" className="cz-btn" disabled={!!myOffer || offersLeft <= 0 || disabled} onClick={() => setConfirm('draw')}>{t('offerDraw')}</button>
              <button type="button" className="cz-btn cz-btn-bad" disabled={disabled} onClick={() => setConfirm('resign')}>{t('resign')}</button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

// Sounds from what changed in the view (play/feel/sound.js).
function tableSounds(p, n, sound, me) {
  if ((n.moves?.length || 0) <= (p.moves?.length || 0)) return;
  const san = n.lastMove?.san || '';
  if (san.startsWith('O-O')) { sound('place'); setTimeout(() => sound('place'), 140); }
  else sound(san.includes('x') ? 'capture' : 'place');
  if (/[+#]/.test(san)) { setTimeout(() => sound('check'), 160); haptic('alert'); }
  else if (san.includes('x')) haptic('capture');
  else if (n.lastMove?.by === me) haptic('move');
}
