// Mine Sweep board: your field of raised tiles, a dig/flag switch and everyone's progress.
import { useEffect, useRef, useState } from 'react';
import { useLang } from '../../i18n';
import { useReal, knock } from '../../play/real';
import { useViewSound } from '../../play/feel/sound';
import { useCountdown, clockText, fill } from '../wordsearch/clock.js';
import meta from './meta.js';
import ZoomBoard, { ZOOM_TEXT } from '../../play/ZoomBoard';
import './Board.css';

const HOLD_MS = 380;

// Alone there is no time limit: the clock counts up from the start (from first sight when the device
// clock disagrees with the server's), and stops when the game ends.
function useElapsed(key, startedAt, active) {
  const ref = useRef({ key: null, start: 0 });
  if (ref.current.key !== key) {
    const age = Date.now() - (startedAt || 0);
    ref.current = { key, start: age > -2000 && age < 86400000 ? Date.now() - Math.max(0, age) : Date.now() };
  }
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return undefined;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [active, key]);
  return Math.max(0, now - ref.current.start);
}
const SLOP = 12;

const FlagIcon = () => (
  <svg viewBox="0 0 20 20" aria-hidden="true">
    <path d="M6 17V3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    <path className="ms-pennant" d="M7 3l9 3.5L7 10z" />
    <path d="M3 17h7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
);
const MineIcon = () => (
  <svg viewBox="0 0 20 20" aria-hidden="true">
    <path d="M10 2v16M2 10h16M4.5 4.5l11 11M15.5 4.5l-11 11" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    <circle cx="10" cy="10" r="5" fill="currentColor" />
    <circle cx="8.3" cy="8.3" r="1.4" className="ms-glint" />
  </svg>
);
const DigIcon = () => (
  <svg viewBox="0 0 20 20" aria-hidden="true">
    <path d="M4 16l7-7M9 4c3-1 6 1 7 4M9 4l7 4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
  </svg>
);

function sounds(p, n, sound, me) {
  if (!p.mine || !n.mine) return;
  const count = (v, f) => v.mine.cells.filter(f).length;
  if ((n.lives[me] ?? 0) < (p.lives[me] ?? 0)) { sound('explosion'); return; }
  if (count(n, (c) => c >= 0 && c <= 8) > count(p, (c) => c >= 0 && c <= 8)) sound('place');
  else if (count(n, (c) => c === -2) !== count(p, (c) => c === -2)) sound('tap');
}

export default function Board({ view, me, players = [], onMove, disabled }) {
  useReal();
  useViewSound(view, (p, n, s) => sounds(p, n, s, me));
  const lang = useLang();
  const T = meta.text[lang] || meta.text.en;
  const ZT = ZOOM_TEXT[lang] || ZOOM_TEXT.en;
  const zoomRef = useRef(null);
  const [zoom, setZoom] = useState({ enabled: false, zoomed: false });
  const [flagMode, setFlagMode] = useState(false);
  const press = useRef(null);
  const gridRef = useRef(null);
  const key = `${view?.startedAt}-${view?.w}`;
  const left = useCountdown(key, view?.startedAt, view?.deadline, view?.phase === 'play');
  const untimed = !!view && !view.deadline && view.players.length === 1;
  const elapsed = useElapsed(key, view?.startedAt, untimed && view?.phase === 'play');
  const livesNow = view?.lives?.[me];
  const prevLives = useRef(livesNow);
  useEffect(() => {
    if (prevLives.current !== undefined && livesNow < prevLives.current) knock(gridRef.current, { dx: 6, dy: 4 });
    prevLives.current = livesNow;
  }, [livesNow]);
  useEffect(() => () => clearTimeout(press.current?.timer), []);

  if (!view) return null;
  const { w, h, mine } = view;
  const cells = mine ? mine.cells : new Array(w * h).fill(-1);
  const canAct = view.phase === 'play' && view.status[me] === 'playing' && !!mine && !disabled;

  const flag = (i) => { if (canAct && mine.started && (cells[i] === -1 || cells[i] === -2)) onMove?.({ type: 'flag', i }); };
  const act = (i) => {
    if (!canAct) return;
    const c = cells[i];
    if (c === -1) { if (flagMode && mine.started) flag(i); else onMove?.({ type: 'open', i }); }
    else if (c === -2) flag(i);
    else if (c >= 1 && c <= 8) {
      // Chord only when the flags around the number add up, so a plain tap never shows an error.
      const x = i % w;
      const y = Math.floor(i / w);
      let marked = 0;
      let closed = 0;
      for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
        const nx = x + dx;
        const ny = y + dy;
        if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const v = cells[ny * w + nx];
        if (v === -2 || v === 9) marked += 1;
        else if (v === -1) closed += 1;
      }
      if (marked === c && closed) onMove?.({ type: 'chord', i });
    }
  };

  const index = (e) => {
    const el = e.target.closest?.('[data-i]');
    return el ? Number(el.dataset.i) : null;
  };
  const release = () => { clearTimeout(press.current?.timer); };
  const down = (e) => {
    release();
    const i = index(e);
    if (i === null || e.button > 0) return;
    const p = { i, x: e.clientX, y: e.clientY, done: false, timer: 0 };
    p.timer = setTimeout(() => { p.done = true; flag(i); navigator.vibrate?.(20); }, HOLD_MS);
    press.current = p;
  };
  const moved = (e) => {
    const p = press.current;
    if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > SLOP) { release(); p.done = true; }
  };
  const click = (e) => {
    const i = index(e);
    release();
    const p = press.current;
    press.current = null;
    // e.detail is 0 for keyboard clicks, which never follow a held press.
    if (i === null || (p?.done && e.detail !== 0)) return;
    act(i);
  };
  const menu = (e) => {
    e.preventDefault();
    const i = index(e);
    if (i === null) return;
    const p = press.current;
    if (p?.done) return; // the hold already flagged it
    release();
    if (p) p.done = true;
    flag(i);
  };

  const flags = cells.filter((c) => c === -2 || c === 9).length;
  const byId = Object.fromEntries(players.map((p) => [p.id, p]));
  const order = [me, ...view.players.filter((id) => id !== me)].filter((id) => view.players.includes(id));
  const banner = view.status[me] === 'out' ? (view.players.length > 1 ? T.youOut : T.soloOut) : view.status[me] === 'done' ? T.youWon : mine && !mine.started && view.phase === 'play' ? T.start : '';

  return (
    <div className="ms">
      <div className="ms-top rl-mat rl-wood-dark rl-bevel">
        <span className="ms-stat" aria-label={`${T.mines}: ${view.mines - flags}`}><MineIcon /><b>{view.mines - flags}</b></span>
        <span className="ms-stat ms-lives" aria-label={fill(T.lives, { n: view.lives[me] ?? 0, max: view.maxLives })}>
          {Array.from({ length: view.maxLives }, (_, k) => <i key={k} className={k < (view.lives[me] ?? 0) ? 'on' : ''} />)}
        </span>
        <span className="ms-stat" aria-label={T.time}><b>{untimed ? clockText(elapsed) : view.phase === 'play' ? clockText(left) : '0:00'}</b></span>
      </div>

      <ul className={`ms-racers n${order.length}`}>
        {order.map((id) => {
          const p = byId[id];
          const st = view.status[id];
          return (
            <li key={id} className={`ms-racer st-${st}`} style={{ '--pc': p?.color?.solid || p?.color || 'var(--brass)' }}>
              <span className="ms-rn">{id === me ? T.you : p?.name}</span>
              <span className="ms-rp">{st === 'out' ? T.out : st === 'left' ? T.left : st === 'done' ? T.done : `${view.progress[id]}%`}</span>
              <span className="ms-bar"><span style={{ width: `${view.progress[id]}%` }} /></span>
            </li>
          );
        })}
      </ul>

      <div className="ms-wrap">
        {/* A tap opens a cell at once, so a double-tap would open one first: zoom is pinch or the button. */}
        <ZoomBoard ref={zoomRef} cols={w} doubleTap={false} onState={setZoom}>
        <div
          ref={gridRef}
          className={`ms-grid rl-mat rl-stone${flagMode ? ' is-flagging' : ''}`}
          role="group"
          aria-label={T.field}
          style={{ '--w': w, '--h': h }}
          onPointerDown={down}
          onPointerMove={moved}
          onPointerCancel={release}
          onPointerLeave={release}
          onClick={click}
          onContextMenu={menu}
        >
          {cells.map((c, i) => {
            const closed = c === -1 || c === -2 || c === 10 || c === 11;
            const label = c === -1 ? T.hidden : c === -2 ? T.flagged : c === 9 || c === 10 ? T.mine : c === 0 ? T.empty : String(c);
            return (
              <button
                key={i}
                type="button"
                data-i={i}
                className={`ms-cell${closed ? ' is-closed' : ' is-open'}${c === 9 ? ' is-boom' : ''}${c === 11 ? ' is-wrong' : ''}${c >= 1 && c <= 8 ? ` n${c}` : ''}`}
                aria-label={`${fill(T.cell, { r: Math.floor(i / w) + 1, c: (i % w) + 1 })}, ${label}`}
              >
                {c >= 1 && c <= 8 ? <span>{c}</span> : c === -2 || c === 11 ? <FlagIcon /> : c === 9 || c === 10 ? <MineIcon /> : null}
              </button>
            );
          })}
        </div>
        </ZoomBoard>
      </div>

      <p className="ms-banner" role="status">{banner}</p>

      <div className={`ms-modes${zoom.enabled ? ' has-zoom' : ''}`} role="group">
        <button type="button" className={`ms-mode rl-key${!flagMode ? ' is-on' : ''}`} aria-pressed={!flagMode} onClick={() => setFlagMode(false)}><DigIcon />{T.dig}</button>
        <button type="button" className={`ms-mode ms-mode-flag rl-key${flagMode ? ' is-on' : ''}`} aria-pressed={flagMode} onClick={() => setFlagMode(true)}><FlagIcon />{T.flag}</button>
        {zoom.enabled && (
          <button type="button" className={`ms-mode ms-zoom rl-key${zoom.zoomed ? ' is-on' : ''}`} aria-pressed={zoom.zoomed} aria-label={zoom.zoomed ? ZT.reset : ZT.zoomIn} title={zoom.zoomed ? ZT.reset : ZT.zoomIn} onClick={() => zoomRef.current?.toggle()}>
            <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="10.5" cy="10.5" r="6" /><path d="M15 15l5 5M7.5 10.5h6" />{!zoom.zoomed && <path d="M10.5 7.5v6" />}</svg>
          </button>
        )}
      </div>
    </div>
  );
}
