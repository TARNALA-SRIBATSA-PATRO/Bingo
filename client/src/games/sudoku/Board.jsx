// Sudoku Duel board: your grid with box borders, a 1-9 pad (the phone keyboard never opens),
// a pencil-notes toggle, a countdown, your mistakes, and every opponent's progress bar.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n/index.js';
import meta from './meta.js';
import { useViewSound } from '../../play/feel/sound';
import './Board.css';

function fill(str, vars) {
  return String(str).replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k])));
}

// Remaining time that does not trust the local clock to match the server's: the game length
// (deadline - startedAt) is clock-free; the local clock is used only when it roughly agrees.
function useCountdown(key, startedAt, deadline, active) {
  const ref = useRef({ key: null, end: 0 });
  const total = Math.max(1, (deadline || 0) - (startedAt || 0));
  if (ref.current.key !== key) {
    const now = Date.now();
    const naive = (deadline || 0) - now;
    const left = naive < -1000 || naive > total + 1000 ? total : Math.min(total, Math.max(0, naive));
    ref.current = { key, end: now + left };
  }
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return undefined;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [active, key]);
  return Math.max(0, ref.current.end - now);
}

const fmt = (ms) => {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

const Icon = {
  pencil: <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 17l1-4 9-9 3 3-9 9z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /><path d="M11.5 5.5l3 3" stroke="currentColor" strokeWidth="1.8" /></svg>,
  erase: <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M8 16h9M3.5 12.5l7-8 5.5 5-5 5.5H6.5z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" /></svg>,
  bulb: <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7.5 14.5h5M8 17h4M10 3a5 5 0 00-3 9c.6.5 1 1.2 1 2h4c0-.8.4-1.5 1-2a5 5 0 00-3-9z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>,
  clock: <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7" fill="none" stroke="currentColor" strokeWidth="1.8" /><path d="M10 6v4.5l3 1.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>,
};

export default function Board({ view, me, players = [], onMove, disabled }) {
  useViewSound(view, (p, n, s) => tableSounds(p, n, s, me));
  const lang = useLang();
  const tx = meta.text[lang] || meta.text.en;
  const [sel, setSel] = useState(null);
  const [noteMode, setNoteMode] = useState(false);
  const [notes, setNotes] = useState({}); // idx -> bitmask
  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);

  const gameKey = `${view?.startedAt}-${view?.size}`;
  const lastKey = useRef(gameKey);
  // Pencil notes are private and local; they survive a reload or reconnect for this game.
  const notesKey = `sd-notes:${gameKey}:${me || ''}`;
  const loadNotes = () => { try { return JSON.parse(sessionStorage.getItem(notesKey) || '{}') || {}; } catch { return {}; } };
  if (lastKey.current !== gameKey) {
    lastKey.current = gameKey;
    setSel(null);
    setNotes(loadNotes());
    setNoteMode(false);
  }
  const notesLoaded = useRef(false);
  if (!notesLoaded.current) { notesLoaded.current = true; const n0 = loadNotes(); if (Object.keys(n0).length) setNotes(n0); }
  useEffect(() => {
    try { sessionStorage.setItem(notesKey, JSON.stringify(notes)); } catch { /* storage full or off */ }
  }, [notesKey, notes]);

  const n = view?.n || 9;
  const mine = view?.mine || null;
  const myStatus = view?.status?.[me];
  const playing = view?.phase === 'play' && myStatus === 'playing' && !!mine;
  const canAct = playing && !disabled;
  const wrongSet = useMemo(() => new Set(mine?.wrong || []), [mine]);
  const left = useCountdown(gameKey, view?.startedAt, view?.deadline, view?.phase === 'play');

  const cellEditable = (idx) => {
    if (!mine || view.givens[idx]) return false;
    return !mine.grid[idx] || wrongSet.has(idx);
  };

  const pressDigit = (d) => {
    if (!canAct || sel === null || d < 1 || d > n) return;
    if (!cellEditable(sel)) return;
    if (noteMode) {
      if (mine.grid[sel] && !wrongSet.has(sel)) return;
      setNotes((o) => ({ ...o, [sel]: (o[sel] || 0) ^ (1 << (d - 1)) }));
      return;
    }
    if (mine.grid[sel] === d && wrongSet.has(sel)) return; // the engine would reject a repeat of a wrong digit
    onMove?.({ type: 'place', r: Math.floor(sel / n), c: sel % n, d });
    setNotes((o) => { if (!o[sel]) return o; const x = { ...o }; delete x[sel]; return x; });
  };
  const hintsLeft = mine?.hintsLeft || 0;
  const pressHint = () => {
    if (!canAct || sel === null || hintsLeft <= 0 || !cellEditable(sel)) return;
    onMove?.({ type: 'hint', r: Math.floor(sel / n), c: sel % n });
    setNotes((o) => { if (!o[sel]) return o; const x = { ...o }; delete x[sel]; return x; });
  };
  const pressErase = () => {
    if (!canAct || sel === null) return;
    if (noteMode || !mine.grid[sel]) {
      setNotes((o) => { if (!o[sel]) return o; const x = { ...o }; delete x[sel]; return x; });
      return;
    }
    if (wrongSet.has(sel)) onMove?.({ type: 'clear', r: Math.floor(sel / n), c: sel % n });
  };

  const handlers = useRef({});
  handlers.current = { pressDigit, pressErase, pressHint, n, sel };
  useEffect(() => {
    const onKey = (e) => {
      const el = e.target;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const h = handlers.current;
      if (/^[1-9]$/.test(e.key)) h.pressDigit(Number(e.key));
      else if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') h.pressErase();
      else if (e.key === 'n' || e.key === 'N') setNoteMode((v) => !v);
      else if (e.key === 'h' || e.key === 'H') h.pressHint();
      else if (e.key.startsWith('Arrow')) {
        const s = h.sel === null ? 0 : h.sel;
        const r = Math.floor(s / h.n), c = s % h.n;
        const dr = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
        const dc = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
        setSel(Math.min(h.n - 1, Math.max(0, r + dr)) * h.n + Math.min(h.n - 1, Math.max(0, c + dc)));
      } else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!view) return null;

  const selDigit = sel !== null && mine ? (view.givens[sel] || (wrongSet.has(sel) ? 0 : mine.grid[sel])) : 0;
  const selR = sel === null ? -1 : Math.floor(sel / n);
  const selC = sel === null ? -1 : sel % n;
  const selB = sel === null ? -1 : Math.floor(selR / view.bh) * (n / view.bw) + Math.floor(selC / view.bw);

  // Accepted digits (givens and locked entries) by cell, for auto-removing pencil notes and for
  // pointing at the digit a wrong entry clashes with.
  const fixed = (i) => view.givens[i] || (mine && !wrongSet.has(i) ? mine.grid[i] : 0);
  const boxOf = (r, c) => Math.floor(r / view.bh) * (n / view.bw) + Math.floor(c / view.bw);
  const peerUsed = new Array(n * n).fill(0); // bitmask of accepted digits seen by each cell
  const rowM = new Array(n).fill(0), colM = new Array(n).fill(0), boxM = new Array(n).fill(0);
  for (let i = 0; i < n * n; i += 1) {
    const d = fixed(i);
    if (!d) continue;
    const r = Math.floor(i / n), c = i % n, bit = 1 << (d - 1);
    rowM[r] |= bit; colM[c] |= bit; boxM[boxOf(r, c)] |= bit;
  }
  for (let i = 0; i < n * n; i += 1) { const r = Math.floor(i / n), c = i % n; peerUsed[i] = rowM[r] | colM[c] | boxM[boxOf(r, c)]; }
  const conflict = new Set();
  for (const w of wrongSet) {
    const d = mine ? mine.grid[w] : 0;
    if (!d) continue;
    const wr = Math.floor(w / n), wc = w % n, wb = boxOf(wr, wc);
    for (let j = 0; j < n * n; j += 1) {
      if (j === w || fixed(j) !== d) continue;
      const r = Math.floor(j / n), c = j % n;
      if (r === wr || c === wc || boxOf(r, c) === wb) conflict.add(j);
    }
  }
  const hintedSet = new Set(mine?.hinted || []);

  const cells = [];
  for (let i = 0; i < n * n; i += 1) {
    const r = Math.floor(i / n), c = i % n;
    const given = view.givens[i];
    const val = given || (mine ? mine.grid[i] : 0);
    const wrong = wrongSet.has(i);
    const box = Math.floor(r / view.bh) * (n / view.bw) + Math.floor(c / view.bw);
    const cls = ['sd-cell'];
    if (given) cls.push('is-given');
    else if (val && !wrong) cls.push('is-mine');
    if (wrong) cls.push('is-wrong');
    if (conflict.has(i)) cls.push('is-conflict');
    if (hintedSet.has(i) && !given) cls.push('is-hinted');
    if (sel === i) cls.push('is-sel');
    else if (sel !== null && (r === selR || c === selC || box === selB)) cls.push('is-peer');
    if (selDigit && val === selDigit && !wrong && sel !== i) cls.push('is-same');
    if ((Math.floor(r / view.bh) + Math.floor(c / view.bw)) % 2) cls.push('bx-alt');
    if ((c + 1) % view.bw === 0 && c < n - 1) cls.push('bx-r');
    if (c === n - 1) cls.push('last-c');
    if (r === n - 1) cls.push('last-r');
    if ((r + 1) % view.bh === 0 && r < n - 1) cls.push('bx-b');
    // Notes auto-clear: a digit already placed in the row, column or box is not shown.
    const mask = !val ? (notes[i] || 0) & ~peerUsed[i] : 0;
    cells.push(
      <button
        key={i}
        type="button"
        className={cls.join(' ')}
        onClick={() => setSel(i)}
        aria-label={`${fill(tx.cellLabel, { r: r + 1, c: c + 1 })}, ${val || tx.empty}`}
        aria-pressed={sel === i}
      >
        {val ? <span className="sd-digit">{val}</span> : mask ? (
          <span className="sd-notes" style={{ '--nc': 3 }}>
            {Array.from({ length: n }, (_, k) => <i key={k}>{mask & (1 << k) ? k + 1 : ''}</i>)}
          </span>
        ) : null}
      </button>,
    );
  }

  const pad = [];
  for (let d = 1; d <= n; d += 1) {
    const used = mine ? mine.grid.filter((x, i) => x === d && !wrongSet.has(i)).length : 0;
    pad.push(
      <button key={d} type="button" className={`sd-key${used >= n ? ' is-spent' : ''}`} onClick={() => pressDigit(d)} disabled={!canAct} aria-label={fill(tx.digit, { d })}>
        {d}
        {used < n && <small aria-hidden="true">{n - used}</small>}
      </button>,
    );
  }

  const others = view.players.filter((id) => id !== me);
  const rows = [me, ...others].filter((id) => id && view.players.includes(id));
  const bannerText = (() => {
    const r = view.result;
    if (view.phase === 'over' && r) {
      if (r.draw) return tx.draw;
      if (me && r.winners.includes(me)) return view.status[me] === 'done' ? tx.youWon : tx.youWonTime;
      if (me && view.players.includes(me)) return myStatus === 'out' ? fill(tx.youOut, { max: view.maxMistakes }) : tx.youLost;
      return '';
    }
    if (myStatus === 'out') return fill(tx.youOut, { max: view.maxMistakes });
    if (!mine) return tx.watching;
    return '';
  })();
  const myMistakes = mine ? mine.mistakes : 0;

  return (
    <div className="sd-board" style={{ '--n': n }}>
      <div className="sd-top">
        <span className="sd-level">{tx.level[view.difficulty]}</span>
        <span className="sd-timer" aria-label={tx.time}>{Icon.clock}<b>{view.phase === 'play' ? fmt(left) : '0:00'}</b></span>
        <span className={`sd-miss${myMistakes ? ' has' : ''}`} aria-label={fill(tx.mistakes, { n: myMistakes, max: view.maxMistakes })}>
          {Array.from({ length: view.maxMistakes }, (_, k) => <i key={k} className={k < myMistakes ? 'on' : ''} />)}
        </span>
      </div>

      <div className="sd-racers">
        {rows.map((id) => {
          const p = byId[id] || { name: id, color: 'var(--brass)' };
          const st = view.status[id];
          const pct = view.progress[id] || 0;
          return (
            <div key={id} className={`sd-racer st-${st}${id === me ? ' me' : ''}`} style={{ '--pc': p.color }}>
              <div className="sd-rname">
                <span className="sd-dot" />
                <span className="sd-rn">{id === me ? tx.you : p.name}</span>
                <span className="sd-rp">{st === 'out' ? tx.out : st === 'left' ? tx.left : `${pct}%`}</span>
              </div>
              <div className="sd-bar"><span style={{ width: `${pct}%` }} /></div>
              <div className="sd-rm">{fill(tx.mistakesShort, { n: view.mistakes[id] || 0, max: view.maxMistakes })}</div>
            </div>
          );
        })}
      </div>

      <div className="sd-gridwrap">
        {/* Over the grid, not above it, so the grid keeps its size when the message appears. */}
        {bannerText ? <div className="sd-banner" role="status">{bannerText}</div> : null}
        <div className="sd-grid" role="group" aria-label={tx.grid} style={{ gridTemplateColumns: `repeat(${n}, 1fr)` }}>
          {cells}
        </div>
      </div>

      <div className="sd-tools">
        <button type="button" className={`sd-tool${noteMode ? ' on' : ''}`} onClick={() => setNoteMode((v) => !v)} aria-pressed={noteMode}>
          {Icon.pencil}<span>{noteMode ? tx.notesOn : tx.notes}</span>
        </button>
        <button type="button" className="sd-tool" onClick={pressErase} disabled={!canAct || sel === null}>
          {Icon.erase}<span>{tx.erase}</span>
        </button>
        {mine && view.hints > 0 ? (
          <button type="button" className="sd-tool" onClick={pressHint} disabled={!canAct || sel === null || hintsLeft <= 0 || !cellEditable(sel)} aria-label={fill(tx.hintLabel, { n: hintsLeft })}>
            {Icon.bulb}<span>{fill(tx.hint, { n: hintsLeft })}</span>
          </button>
        ) : null}
      </div>
      <div className={`sd-pad n${n}`}>{pad}</div>
    </div>
  );
}

// Sounds from what changed in the view (play/feel/sound.js).
function tableSounds(p, n, sound) {
  if (!p.mine || !n.mine) return;
  if ((n.mine.mistakes || 0) > (p.mine.mistakes || 0)) { sound('foul'); return; }
  const filled = (g) => (g || []).filter(Boolean).length;
  if (filled(n.mine.grid) > filled(p.mine.grid)) sound('place');
}
