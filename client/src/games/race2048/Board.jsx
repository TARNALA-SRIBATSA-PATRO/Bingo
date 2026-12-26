// Number Merge Race board: your own 4x4 board with transform-based tile slides and merge pops,
// swipe + arrow/WASD input, opponents as mini boards in a strip, and a timer bar.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n/index.js';
import { slide, DIRS } from '../../../../games/race2048/index.js';
import meta from './meta.js';
import { useViewSound } from '../../play/feel/sound';
import './Board.css';

const fill = (str, vars) => String(str).replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k])));
const lvl = (v) => (v ? Math.min(12, Math.log2(v)) : 0);
const ANIM_MS = 130;
let tileSeq = 1;

function freshTiles(grid) {
  const t = [];
  grid.forEach((v, i) => { if (v) t.push({ id: tileSeq++, v, x: i & 3, y: i >> 2, fresh: false, pop: false, dying: false }); });
  return t;
}

// Keeps animated tile objects in step with the authoritative grid.
function useTiles(grid, moves, sentDir) {
  const [tiles, setTiles] = useState(() => freshTiles(grid));
  const prev = useRef({ grid, moves });
  useEffect(() => {
    const p = prev.current;
    if (p.moves === moves && p.grid.every((v, i) => v === grid[i])) return undefined;
    prev.current = { grid, moves };
    if (moves !== p.moves + 1) { setTiles(freshTiles(grid)); return undefined; }
    const order = [sentDir.current, ...DIRS].filter(Boolean);
    let hit = null;
    for (const d of order) {
      const r = slide(p.grid, d);
      if (!r.moved) continue;
      let diff = 0;
      let ok = true;
      for (let i = 0; i < 16; i++) {
        if (r.grid[i] !== grid[i]) { diff++; if (r.grid[i] !== 0) ok = false; }
      }
      if (ok && diff === 1) { hit = r; break; }
    }
    if (!hit) { setTiles(freshTiles(grid)); return undefined; }
    // Map previous cells to their live tiles.
    let timer = 0;
    setTiles((cur) => {
      const at = {};
      cur.filter((t) => !t.dying).forEach((t) => { at[t.y * 4 + t.x] = t; });
      const next = [];
      const mergedAt = {};
      for (const m of hit.moves) {
        const t = at[m.from];
        if (!t) continue;
        const x = m.to & 3;
        const y = m.to >> 2;
        if (m.merged) {
          next.push({ ...t, x, y, dying: true, pop: false, fresh: false });
          mergedAt[m.to] = true;
        } else {
          next.push({ ...t, x, y, pop: false, fresh: false, dying: false });
        }
      }
      // The surviving tile of each merge becomes a new doubled tile; the spawn is a new tile.
      for (let i = 0; i < 16; i++) {
        if (mergedAt[i]) {
          next.push({ id: tileSeq++, v: hit.grid[i], x: i & 3, y: i >> 2, fresh: false, pop: true, dying: false });
        } else if (hit.grid[i] === 0 && grid[i]) {
          next.push({ id: tileSeq++, v: grid[i], x: i & 3, y: i >> 2, fresh: true, pop: false, dying: false });
        }
      }
      return next;
    });
    timer = setTimeout(() => setTiles((cur) => cur.filter((t) => !t.dying)), ANIM_MS + 20);
    return () => clearTimeout(timer);
  }, [grid, moves, sentDir]);
  return tiles;
}

// Time left without trusting the local clock too much (see Math Duel): fall back to the match length.
function useTimeLeft(startedAt, endsAt, durationMs, active) {
  const base = useRef({ key: null, end: 0 });
  if (base.current.key !== startedAt) {
    const now = Date.now();
    const naive = endsAt - now;
    const left = naive < -1000 || naive > durationMs + 1000 ? durationMs : Math.min(durationMs, Math.max(0, naive));
    base.current = { key: startedAt, end: now + left };
  }
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return undefined;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [active]);
  return Math.max(0, base.current.end - now);
}

const fmt = (ms) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

function Mini({ b, player, mine, t }) {
  return (
    <div className={`nm-mini${mine ? ' is-me' : ''}${b.out || b.left ? ' is-out' : ''}`} style={{ '--pc': player.color }}>
      <div className="nm-mini-head">
        <span className="nm-mini-name">{player.name}</span>
        <span className="nm-mini-score">{b.score}</span>
      </div>
      <div className="nm-mini-grid" aria-hidden="true">
        {b.grid.map((v, i) => <i key={i} className={`nm-c l${lvl(v)}`} />)}
      </div>
      <div className="nm-mini-foot">{b.left ? t.left : b.out ? t.out : `${t.best} ${b.best}`}</div>
    </div>
  );
}

export default function Board({ view, me, players, onMove, disabled }) {
  useViewSound(view, (p, n, s) => tableSounds(p, n, s, me));
  const lang = useLang();
  const t = meta.text[lang] || meta.text.en;
  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  const mainId = view.boards[me] ? me : view.players[0];
  const mb = view.boards[mainId];
  const playing = !!view.boards[me] && me === mainId;
  const live = !view.over && playing && !mb.out && !mb.left && !disabled;
  const sentDir = useRef(null);
  const tiles = useTiles(mb.grid, mb.moves, sentDir);
  const left = useTimeLeft(view.startedAt, view.endsAt, view.durationMs, !view.over);

  // A swipe that moves nothing is ignored quietly, as in classic 2048 (no error toast). The local
  // grid is only trusted when no move is still on its way to the server.
  const inFlight = useRef({ at: -1, time: 0 });
  const send = useCallback((dir) => {
    if (!live) return;
    const settled = inFlight.current.at !== mb.moves || Date.now() - inFlight.current.time > 1500;
    if (settled && !slide(mb.grid, dir).moved) return;
    sentDir.current = dir;
    inFlight.current = { at: mb.moves, time: Date.now() };
    onMove({ type: 'slide', dir });
  }, [live, onMove, mb.grid, mb.moves]);

  useEffect(() => {
    const keys = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', w: 'up', s: 'down', a: 'left', d: 'right', W: 'up', S: 'down', A: 'left', D: 'right' };
    const onKey = (e) => {
      const tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || e.ctrlKey || e.metaKey || e.altKey) return;
      const d = keys[e.key];
      if (!d) return;
      e.preventDefault();
      send(d);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [send]);

  // Swipe: fire as soon as the finger has travelled far enough (like a real 2048), not on lift.
  // The pointer is captured, so a swipe that ends outside the board still counts, and each
  // gesture sends exactly one move.
  const start = useRef(null);
  const dirOf = (dx, dy) => (Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
  const onDown = (e) => {
    if (e.button > 0) return;
    start.current = { x: e.clientX, y: e.clientY, id: e.pointerId, done: false };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
  };
  const onMoveP = (e) => {
    const s = start.current;
    if (!s || s.done || s.id !== e.pointerId) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 18) return;
    s.done = true;
    send(dirOf(dx, dy));
  };
  const onUp = (e) => {
    const s = start.current;
    start.current = null;
    if (!s || s.done || s.id !== e.pointerId) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 12) return;
    send(dirOf(dx, dy));
  };

  const others = view.players.filter((id) => id !== mainId);
  const pct = Math.max(0, Math.min(100, (left / view.durationMs) * 100));
  const mainPlayer = byId[mainId] || { name: '', color: 'var(--brass)' };
  let banner = null;
  if (view.over) {
    const w = view.winners;
    const nm = (id) => (byId[id] ? byId[id].name : '');
    const why = view.reason === 'target' ? fill(t.reachedTarget, { name: nm(w[0]), n: view.opts.target })
      : view.reason === 'blocked' ? t.allBlocked : view.reason === 'left' ? t.leftWin : t.timeUp;
    const head = w.length !== 1 ? t.draw : w[0] === me ? t.won : fill(t.lost, { name: nm(w[0]) });
    banner = <div className="nm-banner"><b>{head}</b><span>{why}</span></div>;
  } else if (playing && mb.out) {
    banner = <div className="nm-banner out"><b>{t.boardOut}</b><span>{t.boardOutHint}</span></div>;
  }

  return (
    <div className="nm-root">
      <div className="nm-time" role="timer" aria-label={t.timeLeft}>
        <div className="nm-time-bar"><i style={{ transform: `scaleX(${pct / 100})` }} className={pct < 20 ? 'low' : ''} /><span className={`nm-time-knob${pct < 20 ? ' low' : ''}`} style={{ left: `${pct}%` }} aria-hidden="true" /></div>
        <span className="nm-time-text">{fmt(left)}</span>
        <span className="nm-target">{fill(t.target, { n: view.opts.target })}</span>
      </div>
      {others.length > 0 && (
        <div className="nm-strip" style={{ '--n': others.length }}>
          {others.map((id) => byId[id] && <Mini key={id} b={view.boards[id]} player={byId[id]} t={t} mine={false} />)}
        </div>
      )}
      <div className="nm-me" style={{ '--pc': mainPlayer.color }}>
        <div className="nm-stat">{playing ? <b>{t.you}</b> : <><small>{t.watching}</small><b>{mainPlayer.name}</b></>}</div>
        <div className="nm-stat r"><small>{t.score}</small><b className="nm-num">{mb.score}</b></div>
        <div className="nm-stat r"><small>{t.best}</small><b className="nm-num">{mb.best}</b></div>
      </div>
      <div className="nm-stage">
        <div className="nm-board" role="application" aria-label={t.board} onPointerDown={onDown} onPointerMove={onMoveP} onPointerUp={onUp} onPointerCancel={() => { start.current = null; }} onDragStart={(e) => e.preventDefault()}>
          <div className="nm-bg" aria-hidden="true">{Array.from({ length: 16 }, (_, i) => <i key={i} />)}</div>
          {tiles.map((tl) => (
            <div key={tl.id} className={`nm-tile${tl.dying ? ' dying' : ''}`} style={{ transform: `translate(${tl.x * 100}%, ${tl.y * 100}%)` }}>
              <div className={`nm-face l${lvl(tl.v)}${tl.fresh ? ' fresh' : ''}${tl.pop ? ' pop' : ''}${tl.v >= 1000 ? ' sm' : ''}`}>{tl.v}</div>
            </div>
          ))}
          {banner}
        </div>
      </div>
      <p className="nm-hint">{t.swipeHint}</p>
    </div>
  );
}

// Sounds from what changed in the view (play/feel/sound.js).
function tableSounds(p, n, sound, me) {
  const a = p.boards?.[me];
  const b = n.boards?.[me];
  if (!a || !b) return;
  const top = (g) => Math.max(0, ...(g || []).map(Number).filter(Number.isFinite));
  if (top(b.grid) >= 256 && top(b.grid) > top(a.grid)) sound('goal');
  else if (b.score > a.score) sound('pick');
}
