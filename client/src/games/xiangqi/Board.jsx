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

const FILES = 'abcdefghi';
const FR = 10; // wooden frame width around the playing surface, px
const VALUE = { r: 9, c: 4.5, n: 4, b: 2, a: 2, p: 1, k: 0 };
const ORDER = { r: 0, c: 1, n: 2, b: 3, a: 4, p: 5 };
// Engraved characters: Red uses the traditional red-side forms, Black the black-side forms.
const CHARS = {
  red: { k: '帥', a: '仕', b: '相', n: '傌', r: '俥', c: '炮', p: '兵' },
  black: { k: '將', a: '士', b: '象', n: '馬', r: '車', c: '砲', p: '卒' },
};
// Beginner labels: one Latin letter per piece (Elephant, Horse, Soldier avoid clashes).
const LETTERS = { k: 'K', a: 'A', b: 'E', n: 'H', r: 'R', c: 'C', p: 'S' };
const LABEL_KEY = 'khelo_xiangqi_labels';

function readLabels() {
  try { return localStorage.getItem(LABEL_KEY) === 'symbols' ? 'symbols' : 'chars'; } catch { return 'chars'; }
}

const isRed = (code) => !!code && code !== code.toLowerCase();

const Piece = memo(function Piece({ code, labels, className = '', style }) {
  const t = code.toLowerCase();
  const red = isRed(code);
  const glyph = labels === 'symbols' ? LETTERS[t] : (red ? CHARS.red : CHARS.black)[t];
  if (!glyph) return null;
  return (
    <span className={`xq-pc ${red ? 'is-r' : 'is-b'} ${labels === 'symbols' ? 'is-latin' : ''} ${className}`} style={style} aria-hidden="true">
      <span className="xq-pc-face rl-mat rl-wood-light">
        <span className="xq-pc-ring" />
        <span className="xq-pc-ch">{glyph}</span>
      </span>
    </span>
  );
});

// Board lines in a 9 x 10 viewBox: points sit at the centres of unit cells.
const BoardLines = memo(function BoardLines({ flipped, riverLeft, riverRight }) {
  const h = [], v = [];
  for (let r = 0; r < 10; r++) h.push(<line key={`h${r}`} x1="0.5" y1={r + 0.5} x2="8.5" y2={r + 0.5} />);
  for (let f = 0; f < 9; f++) {
    if (f === 0 || f === 8) v.push(<line key={`v${f}`} x1={f + 0.5} y1="0.5" x2={f + 0.5} y2="9.5" />);
    else {
      v.push(<line key={`v${f}a`} x1={f + 0.5} y1="0.5" x2={f + 0.5} y2="4.5" />);
      v.push(<line key={`v${f}b`} x1={f + 0.5} y1="5.5" x2={f + 0.5} y2="9.5" />);
    }
  }
  // Position marks for cannons and soldiers (rows counted from the top of the drawing).
  const marks = [];
  const pts = [[1, 2], [7, 2], [1, 7], [7, 7], [0, 3], [2, 3], [4, 3], [6, 3], [8, 3], [0, 6], [2, 6], [4, 6], [6, 6], [8, 6]];
  const g = 0.08, l = 0.17;
  for (const [c, r] of pts) {
    const x = c + 0.5, y = r + 0.5;
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      if ((c === 0 && sx < 0) || (c === 8 && sx > 0)) continue;
      const ox = x + sx * g, oy = y + sy * g;
      marks.push(<polyline key={`${c}-${r}-${sx}-${sy}`} points={`${ox + sx * l},${oy} ${ox},${oy} ${ox},${oy + sy * l}`} />);
    }
  }
  return (
    <svg className="xq-lines" viewBox="0 0 9 10" preserveAspectRatio="none" aria-hidden="true">
      <rect className="xq-border" x="0.38" y="0.38" width="8.24" height="9.24" />
      <g className="xq-grid">{h}{v}</g>
      <g className="xq-grid">
        <line x1="3.5" y1="0.5" x2="5.5" y2="2.5" /><line x1="5.5" y1="0.5" x2="3.5" y2="2.5" />
        <line x1="3.5" y1="7.5" x2="5.5" y2="9.5" /><line x1="5.5" y1="7.5" x2="3.5" y2="9.5" />
      </g>
      <g className="xq-marks">{marks}</g>
      <text className="xq-river" x="2.5" y="5.02" textAnchor="middle" dominantBaseline="central">{flipped ? riverRight : riverLeft}</text>
      <text className="xq-river" x="6.5" y="5.02" textAnchor="middle" dominantBaseline="central">{flipped ? riverLeft : riverRight}</text>
    </svg>
  );
});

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
    <span className={`xq-clock rl-recess ${running ? 'is-running' : ''} ${low ? 'is-low' : ''}`} role="timer" aria-live="off">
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

// view.board index: row 0 = rank 9 (Black's back rank), left to right a..i.
const idxOf = (sq) => (9 - Number(sq[1])) * 9 + FILES.indexOf(sq[0]);

export default function Board({ view, me, players = [], onMove, disabled = false }) {
  useViewSound(view, (p, n, s) => tableSounds(p, n, withBuzz(s)));
  useReal();
  const lang = useLang();
  const T = meta.text;
  const t = (k, vars) => say(T[k], lang, vars);

  const stageRef = useRef(null);
  const boardRef = useRef(null);
  const dragRef = useRef(null);
  const droppedRef = useRef(null);
  const listRef = useRef(null);
  const prevBoard = useRef(null);
  const [cell, setCell] = useState(32);
  const [sel, setSel] = useState(null);
  const [drag, setDrag] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [capt, setCapt] = useState(null);
  const [labels, setLabels] = useState(readLabels);

  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  const fen = view?.fen;
  const myColor = view?.colors?.[me] || null;
  const flipped = myColor === 'b';
  const playing = view?.phase === 'play';
  const canAct = !!(playing && view.turn === me && !disabled && myColor);
  const legal = canAct && view.legal ? view.legal : {};

  // Cell = the largest whole pixel size that fits 9 x 10 points in the stage.
  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;
    const fit = () => {
      const r = el.getBoundingClientRect();
      const bar = el.querySelector('.xq-player')?.offsetHeight || 40;
      const w = (r.width - 8 - FR * 2) / 9;
      const h = (r.height - (bar * 2 + 18) - FR * 2) / 10;
      setCell(Math.max(18, Math.floor(Math.min(w, h))));
    };
    fit();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null;
    ro?.observe(el);
    window.addEventListener('resize', fit);
    return () => { ro?.disconnect(); window.removeEventListener('resize', fit); };
  }, []);

  useEffect(() => { setSel(null); setDrag(null); dragRef.current = null; }, [fen]);
  useEffect(() => { if (!playing) setConfirm(null); }, [playing]);

  const posOf = (sq) => {
    const f = FILES.indexOf(sq[0]), r = Number(sq[1]);
    return flipped ? { col: 8 - f, row: r } : { col: f, row: 9 - r };
  };

  // The moved disc is lifted, carried on an arc and set down.
  useLayoutEffect(() => {
    const board = boardRef.current;
    const lm = view?.lastMove;
    if (!board || !lm?.from || !lm?.to || droppedRef.current === lm.from + lm.to) return;
    const el = board.querySelector('.xq-pc.is-anim');
    if (!el) return;
    const cs = board.getBoundingClientRect().width / 9;
    const a = posOf(lm.from), b = posOf(lm.to);
    liftAndPlace(el, { dx: (a.col - b.col) * cs, dy: (a.row - b.row) * cs, lift: cs * 0.32 });
  }, [fen]); // eslint-disable-line react-hooks/exhaustive-deps

  // A capture leaves a short fading ghost of the taken disc on its point.
  useEffect(() => {
    const b = view?.board;
    if (!b) return undefined;
    const prev = prevBoard.current;
    prevBoard.current = b;
    const lm = view.lastMove;
    if (!prev || prev === b || !lm || !lm.capture) return undefined;
    const code = prev[idxOf(lm.to)];
    if (!code) return undefined;
    setCapt({ sq: lm.to, code });
    const id = setTimeout(() => setCapt(null), 320);
    return () => clearTimeout(id);
  }, [fen]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const el = listRef.current;
    if (el) { el.scrollLeft = el.scrollWidth; el.scrollTop = el.scrollHeight; }
  }, [view?.moves?.length]);

  if (!view || !Array.isArray(view.board) || view.board.length !== 90) return null;

  const board = view.board;
  const sqAt = (row, col) => (flipped ? FILES[8 - col] + row : FILES[col] + (9 - row));
  const pieceAt = (sq) => board[idxOf(sq)] || '';
  const mine = (code) => !!code && !!myColor && (myColor === 'r' ? isRed(code) : !isRed(code));

  const pointFromXY = (x, y) => {
    const r = boardRef.current?.getBoundingClientRect();
    if (!r) return null;
    const col = Math.floor(((x - r.left) / r.width) * 9), row = Math.floor(((y - r.top) / r.height) * 10);
    if (col < 0 || col > 8 || row < 0 || row > 9) return null;
    return sqAt(row, col);
  };

  const tryMove = (from, to) => {
    if (!legal[from]?.includes(to)) return false;
    onMove?.({ type: 'move', from, to });
    return true;
  };

  const onPointerDown = (e) => {
    if (!canAct || (e.button !== undefined && e.button !== 0)) return;
    const sq = pointFromXY(e.clientX, e.clientY);
    if (!sq) return;
    if (sel && sel !== sq && legal[sel]?.includes(sq)) {
      droppedRef.current = null;
      tryMove(sel, sq);
      setSel(null);
      return;
    }
    if (mine(pieceAt(sq)) && legal[sq]?.length) {
      setSel(sq);
      dragRef.current = { from: sq, x0: e.clientX, y0: e.clientY, moved: false, id: e.pointerId };
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
    } else setSel(null);
  };

  const onPointerMove = (e) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 6) return;
    d.moved = true;
    const r = boardRef.current.getBoundingClientRect();
    setDrag({ from: d.from, x: e.clientX - r.left, y: e.clientY - r.top, over: pointFromXY(e.clientX, e.clientY) });
  };

  const onPointerUp = (e) => {
    const d = dragRef.current;
    dragRef.current = null;
    if (!d || d.id !== e.pointerId) return;
    if (d.moved) {
      const sq = pointFromXY(e.clientX, e.clientY);
      setDrag(null);
      if (sq && sq !== d.from && legal[d.from]?.includes(sq)) {
        droppedRef.current = d.from + sq;
        tryMove(d.from, sq);
        setSel(null);
      }
    }
  };

  const onPointerCancel = () => { dragRef.current = null; setDrag(null); };

  const onKeyPoint = (e, sq) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    if (!canAct) return;
    if (sel && legal[sel]?.includes(sq)) { tryMove(sel, sq); setSel(null); }
    else if (mine(pieceAt(sq)) && legal[sq]?.length) setSel(sq);
    else setSel(null);
  };

  const toggleLabels = () => {
    const next = labels === 'chars' ? 'symbols' : 'chars';
    setLabels(next);
    try { localStorage.setItem(LABEL_KEY, next); } catch { /* private mode */ }
  };

  // Me at the bottom (Red at the bottom for spectators).
  const bottomId = myColor ? me : view.red;
  const topId = bottomId === view.red ? view.black : view.red;
  const colorOf = (id) => view.colors?.[id];
  const nameOf = (id) => (id === me ? t('you') : byId[id]?.name || (colorOf(id) === 'r' ? t('red') : t('black')));

  const clock = view.clock || {};
  const remaining = (id) => {
    const base = clock.remaining?.[id];
    if (base == null) return null;
    if (playing && clock.running === id && Number.isFinite(clock.since)) return base - (Date.now() - clock.since);
    return base;
  };

  const capturedBy = (id) => (colorOf(id) === 'r' ? view.captured?.r : view.captured?.b) || [];
  const material = (id) => capturedBy(id).reduce((s, p) => s + (VALUE[p] || 0), 0);

  const last = view.lastMove;
  const moves = view.moves || [];
  const animate = last && droppedRef.current !== last.from + last.to;
  const targets = sel ? legal[sel] || [] : [];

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

  const playerBar = (id, pos) => {
    const running = playing && clock.running === id;
    const caps = capturedBy(id).slice().sort((a, b) => ORDER[a] - ORDER[b]);
    const diff = Math.round(material(id) - material(id === view.red ? view.black : view.red));
    const color = byId[id]?.color;
    return (
      <div className={`xq-player rl-mat rl-wood-dark rl-bevel xq-player-${pos} ${running ? 'is-running' : ''}`}>
        <span className="xq-chip" style={color ? { '--xq-chip': color } : undefined}>
          <span className={`xq-dot is-${colorOf(id) || 'r'}`} aria-hidden="true" />
          <span className="xq-name">{nameOf(id)}</span>
        </span>
        <span className="xq-caps rl-mat rl-felt rl-recess" aria-label={caps.map((p) => say(T.pieces?.[p], lang)).join(', ')}>
          {caps.map((p, i) => <Piece key={i} code={colorOf(id) === 'r' ? p : p.toUpperCase()} labels={labels} className="xq-cap" />)}
          {diff > 0 && <span className="xq-diff">+{diff}</span>}
        </span>
        <Clock read={() => remaining(id)} running={running} />
      </div>
    );
  };

  const points = [];
  for (let row = 0; row < 10; row++) {
    for (let col = 0; col < 9; col++) {
      const sq = sqAt(row, col);
      const code = pieceAt(sq);
      const isTarget = targets.includes(sq);
      const cls = [
        'xq-pt',
        last && (last.from === sq || last.to === sq) ? 'is-last' : '',
        sel === sq ? 'is-sel' : '',
        isTarget ? (code ? 'is-capture' : 'is-target') : '',
        view.check === sq ? 'is-check' : '',
        drag && drag.over === sq && isTarget ? 'is-over' : '',
      ].filter(Boolean).join(' ');
      const hidden = drag && drag.from === sq;
      const anim = animate && last.to === sq && code;
      points.push(
        <div
          key={sq}
          className={cls}
          role="gridcell"
          tabIndex={canAct && (mine(code) || isTarget) ? 0 : -1}
          aria-label={code ? t('square', { sq, piece: say(T.pieces?.[code.toLowerCase()], lang) }) : t('empty', { sq })}
          onKeyDown={(e) => onKeyPoint(e, sq)}
        >
          {capt && capt.sq === sq && <Piece code={capt.code} labels={labels} className="is-cap" />}
          {code && (
            <Piece
              key={anim ? `${last.from}-${last.to}-${moves.length}` : 'still'}
              code={code}
              labels={labels}
              className={`${hidden ? 'is-ghost' : ''} ${anim ? 'is-anim' : ''}`}
            />
          )}
        </div>,
      );
    }
  }

  const pairs = [];
  for (let i = 0; i < moves.length; i += 2) pairs.push([i / 2 + 1, moves[i], moves[i + 1]]);
  const bw = cell * 9, bh = cell * 10;
  const otherLabel = labels === 'chars' ? 'symbols' : 'chars';

  return (
    <div className={`xq ${labels === 'symbols' ? 'is-latin' : ''}`}>
      <div className="xq-status" aria-live="polite">
        <span className={`xq-turn rl-mat rl-wood-dark rl-plaque ${tone ? `is-${tone}` : ''}`}>{status}</span>
        <button
          type="button"
          className="xq-labels-btn rl-mat rl-wood-dark rl-bevel"
          onClick={toggleLabels}
          aria-label={`${t('labels')}: ${t(otherLabel === 'symbols' ? 'labelsSymbols' : 'labelsChars')}`}
          title={`${t('labels')}: ${t(otherLabel === 'symbols' ? 'labelsSymbols' : 'labelsChars')}`}
        >
          <Piece code="K" labels={otherLabel} className="xq-labels-pc" />
        </button>
      </div>

      <div className="xq-stage" ref={stageRef}>
        <div className="xq-col" style={{ width: bw + FR * 2 }}>
          {playerBar(topId, 'top')}
          <ZoomBoard cols={9} className="xq-zoom">
          <div className="xq-frame rl-mat rl-wood-dark rl-frame" style={{ '--rl-frame': `${FR}px` }}>
            <div
              className={`xq-board rl-mat rl-wood-light rl-surface ${canAct ? 'is-live' : ''}`}
              ref={boardRef}
              style={{ width: bw, height: bh, '--xq-cell': `${cell}px` }}
              role="grid"
              aria-label={t('boardLabel')}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerCancel}
            >
              <BoardLines flipped={flipped} riverLeft="楚 河" riverRight="漢 界" />
              {points}
              {view.phase === 'over' && (
                <div className={`xq-result ${tone === 'good' ? 'is-good' : ''}`} aria-hidden="true"><span>{status}</span></div>
              )}
              {drag && (
                <Piece
                  code={pieceAt(drag.from)}
                  labels={labels}
                  className="xq-drag"
                  style={{ width: cell * 1.05, height: cell * 1.05, transform: `translate(${drag.x - cell * 0.525}px, ${drag.y - cell * 0.8}px)` }}
                />
              )}
            </div>
          </div>
          </ZoomBoard>
          {playerBar(bottomId, 'bottom')}
        </div>
      </div>

      <div className="xq-moves" ref={listRef} aria-label={t('moves')}>
        {pairs.length === 0 && <span className="xq-moves-empty">{t('moves')}</span>}
        {pairs.map(([n, r, b], i) => (
          <span key={n} className={`xq-pair ${i === pairs.length - 1 ? 'is-latest' : ''}`}>
            <span className="xq-num">{n}.</span>{r}{b ? <span className="xq-black">{b}</span> : null}
          </span>
        ))}
      </div>

      {myColor && playing && (
        <div className="xq-actions">
          {incomingOffer ? (
            <>
              <span className="xq-note">{t('theyOffer')}</span>
              <button type="button" className="xq-btn" onClick={() => onMove?.({ type: 'decline-draw' })}>{t('decline')}</button>
              <button type="button" className="xq-btn xq-btn-primary" onClick={() => onMove?.({ type: 'accept-draw' })}>{t('accept')}</button>
            </>
          ) : confirm ? (
            <>
              <span className="xq-note">{t(confirm === 'resign' ? 'confirmResign' : 'confirmDraw')}</span>
              <button type="button" className="xq-btn" onClick={() => setConfirm(null)}>{t('cancel')}</button>
              <button
                type="button"
                className={`xq-btn ${confirm === 'resign' ? 'xq-btn-bad' : 'xq-btn-primary'}`}
                onClick={() => { const c = confirm; setConfirm(null); onMove?.({ type: c === 'resign' ? 'resign' : 'offer-draw' }); }}
              >
                {t('yes')}
              </button>
            </>
          ) : (
            <>
              {myOffer ? <span className="xq-note">{t('drawOffered')}</span>
                : view.drawDeclined && view.drawDeclined !== me ? <span className="xq-note">{t('declined')}</span>
                  : <span className="xq-note" />}
              <button type="button" className="xq-btn" disabled={!!myOffer || offersLeft <= 0 || disabled} onClick={() => setConfirm('draw')}>{t('offerDraw')}</button>
              <button type="button" className="xq-btn xq-btn-bad" disabled={disabled} onClick={() => setConfirm('resign')}>{t('resign')}</button>
            </>
          )}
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
