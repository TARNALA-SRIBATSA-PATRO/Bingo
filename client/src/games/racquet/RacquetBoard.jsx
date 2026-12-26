// Shared board for Badminton and Table Tennis (rules: games/racquet/engine.js).
// The court is drawn on a canvas each frame from the latest view. Every flight is animated from
// the moment this phone first sees it; a swipe sends its offset from that moment, so the server
// judges the timing the same whatever the network delay (games/racquet/RESEARCH.md).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n/index.js';
import { useViewSound, useGameSound } from '../../play/feel/sound';
import { useReal } from '../../play/real';
import Confetti from '../../components/Confetti.jsx';
import { layout, flightAt, contactOf, COURT, ease } from './geometry.js';
import { paintScene } from './paint.js';
import './RacquetBoard.css';

const fill = (s, o) => String(s || '').replace(/\{(\w+)\}/g, (_, k) => (o[k] ?? ''));
const calmNow = () => typeof document !== 'undefined' &&
  (document.documentElement.classList.contains('lite') || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
const colorOf = (p) => (p && typeof p.color === 'object' ? p.color.solid : p?.color) || 'var(--brass)';

// Resolves CSS colour expressions (tokens, color-mix) to values a canvas accepts.
function makePalette(el) {
  const probe = document.createElement('i');
  probe.style.display = 'none';
  el.appendChild(probe);
  const cache = new Map();
  const col = (expr) => {
    if (cache.has(expr)) return cache.get(expr);
    probe.style.color = '';
    probe.style.color = expr;
    const v = getComputedStyle(probe).color || '#888';
    cache.set(expr, v);
    return v;
  };
  return { col, dispose: () => probe.remove() };
}

function timingLabel(t, offset, ball) {
  const e = offset - ball.T;
  if (Math.abs(e) > ball.W) return e < 0 ? t.early : t.late;
  const q = 1 - Math.abs(e) / ball.W;
  if (q > 0.8) return t.perfect;
  if (q > 0.45) return t.good;
  return e < 0 ? t.early : t.late;
}

// Turns a gesture into the move fields for this game.
function strokeFor(kind, g) {
  const p = Math.max(0, Math.min(1, g.power));
  if (g.tap) return { tap: true, ax: g.ax, depth: 0.5, power: 0.3 };
  if (kind === 'tabletennis') {
    if (g.down) return { down: true, ax: g.ax, depth: 0.7, power: Math.min(0.6, p) };
    return { ax: g.ax, depth: 0.6, power: p };
  }
  if (p < 0.45) return { ax: g.ax, depth: 0.9, power: p };   // clear / lift
  if (p < 0.75) return { ax: g.ax, depth: 0.35, power: p };  // drive
  return { ax: g.ax, depth: 0.5, power: p };                 // smash off a high shuttle
}

export default function RacquetBoard({ kind, meta, view, me, players, onMove, disabled }) {
  useReal();
  const lang = useLang();
  const t = (meta.text && (meta.text[lang] || meta.text.en)) || {};
  const sound = useGameSound();
  const byId = useMemo(() => Object.fromEntries((players || []).map((p) => [p.id, p])), [players]);
  const seat = view.players.includes(me) ? me : null;
  const mine = seat || view.players[0];
  const opp = view.players[0] === mine ? view.players[1] : view.players[0];
  const flip = view.players[1] === mine;
  const ball = view.ball;

  // Local flight clock: when this phone first saw each hit.
  const clock = useRef({ n: -1, start: 0 });
  if (ball && clock.current.n !== ball.n) clock.current = { n: ball.n, start: performance.now() };
  // Test hook (off unless a test sets window.__rqProbe): the flight this phone is timing.
  if (typeof window !== 'undefined' && window.__rqProbe && ball) window.__rqProbe = { n: ball.n, start: clock.current.start, T: ball.T, W: ball.W, mine: ball.recv === me && view.phase === 'rally', fault: ball.fault };
  const sent = useRef({ n: -1, serveAt: -1 });
  const [flash, setFlash] = useState(null); // { text, key }
  const swing = useRef({}); // playerId -> performance.now() of their last stroke
  if (ball && swing.current.n !== ball.n) swing.current = { ...swing.current, n: ball.n, [ball.by]: performance.now() };

  const stageRef = useRef(null);
  const canvasRef = useRef(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  const myTurnServe = !disabled && seat && view.phase === 'serve' && view.server === seat;
  const myTurnHit = !disabled && seat && view.phase === 'rally' && ball && ball.recv === seat;

  useViewSound(view, (p, n, play) => {
    if (n.ball && (!p.ball || p.ball.n !== n.ball.n)) play(n.ball.shot === 'smash' ? 'strike' : kind === 'badminton' ? 'tap' : 'place');
    if (n.point && (!p.point || p.point.n !== n.point.n)) {
      // Net cord, then the point sting; a won game (not the match: the room shell plays that) chimes.
      if (n.point.reason === 'net') play('thunk');
      play(n.point.winner === seat ? 'goal' : 'miss');
      if (n.gameWon && n.phase !== 'over') setTimeout(() => play('trick'), 450);
    }
  });

  // ---- sending strokes ---------------------------------------------------------------------
  const send = useCallback((g) => {
    const v = viewRef.current;
    if (disabled || !seat) return;
    if (v.phase === 'serve' && v.server === seat) {
      if (sent.current.serveAt === v.points) return;
      sent.current.serveAt = v.points;
      onMove({ type: 'hit', offset: 0, ...strokeFor(kind, g) });
      return;
    }
    const b = v.ball;
    if (v.phase !== 'rally' || !b || b.recv !== seat || sent.current.n === b.n) return;
    const offset = Math.max(0, Math.round(performance.now() - clock.current.start));
    sent.current.n = b.n;
    setFlash({ text: timingLabel(t, offset, b), key: b.n });
    onMove({ type: 'hit', offset, ...strokeFor(kind, g) });
  }, [disabled, seat, onMove, kind, t]);

  // Nobody swiped: once the window has passed, say so at once (a ball going out is then won).
  useEffect(() => {
    if (!myTurnHit) return undefined;
    const b = ball;
    const due = clock.current.start + b.T + b.W + 40 - performance.now();
    const id = setTimeout(() => {
      if (sent.current.n === b.n) return;
      sent.current.n = b.n;
      onMove({ type: 'leave', offset: Math.round(performance.now() - clock.current.start) });
    }, Math.max(0, due));
    return () => clearTimeout(id);
  }, [myTurnHit, ball, onMove]);

  // ---- pointer: swipe fires as soon as it passes the threshold; a short touch is a tap --------
  const gest = useRef(null);
  const onDown = (e) => {
    if (e.button > 0) return;
    gest.current = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId, done: false, vmax: 0, lx: e.clientX, ly: e.clientY, lt: performance.now() };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
  };
  const fire = (s, dx, dy) => {
    s.done = true;
    const down = dy > 0 && Math.abs(dy) > Math.abs(dx) * 0.6;
    const ang = Math.atan2(dx, down ? dy : -dy);
    const ax = Math.max(-1, Math.min(1, ang / (Math.PI / 3))) * (flip ? 1 : 1);
    const power = Math.max(0, Math.min(1, (s.vmax - 0.35) / 1.6));
    send({ ax, power, down });
  };
  const onMoveP = (e) => {
    const s = gest.current;
    if (!s || s.done || s.id !== e.pointerId) return;
    const now = performance.now();
    const dt = Math.max(1, now - s.lt);
    s.vmax = Math.max(s.vmax, Math.hypot(e.clientX - s.lx, e.clientY - s.ly) / dt);
    s.lx = e.clientX; s.ly = e.clientY; s.lt = now;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (Math.hypot(dx, dy) < 26) return;
    fire(s, dx, dy);
  };
  const onUp = (e) => {
    const s = gest.current;
    gest.current = null;
    if (!s || s.done || s.id !== e.pointerId) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (Math.hypot(dx, dy) >= 14) { fire(s, dx, dy); return; }
    // Tap: aim by where it landed across the court.
    const r = stageRef.current?.getBoundingClientRect();
    const ax = r ? Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / (r.width * 0.3))) : 0;
    send({ tap: true, ax, power: 0.3 });
  };

  useEffect(() => {
    const onKey = (e) => {
      const tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || e.ctrlKey || e.metaKey || e.altKey) return;
      const map = { ArrowUp: { ax: 0, power: 0.55 }, ArrowLeft: { ax: -0.8, power: 0.55 }, ArrowRight: { ax: 0.8, power: 0.55 }, ArrowDown: kind === 'tabletennis' ? { ax: 0, power: 0.4, down: true } : { ax: 0, power: 0.3 }, ' ': { tap: true, ax: 0, power: 0.3 }, Enter: { ax: 0, power: 0.9 } };
      const g = map[e.key];
      if (!g) return;
      e.preventDefault();
      send(g);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [send, kind]);

  // ---- drawing -------------------------------------------------------------------------------
  const lastBounce = useRef(-1);
  const lastLand = useRef(-1);
  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return undefined;
    const pal = makePalette(stage);
    let geo = null;
    let raf = 0;
    let dpr = 1;
    const resize = () => {
      const r = stage.getBoundingClientRect();
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.max(1, Math.round(r.width * dpr));
      canvas.height = Math.max(1, Math.round(r.height * dpr));
      geo = layout(kind, r.width, r.height);
    };
    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(stage);
    const trail = [];
    const frame = () => {
      raf = requestAnimationFrame(frame);
      if (document.hidden || !geo) return;
      const ctx = canvas.getContext('2d');
      const v = viewRef.current;
      const now = performance.now();
      const calm = calmNow();
      const b = v.ball;
      let shuttle = null;
      let s = 0;
      if (b) {
        const dur = b.fault === 'net' ? b.T * 0.5 : b.T;
        s = (now - clock.current.start) / dur;
        // Keep the ball at the contact once the receiver has answered (the next flight takes over).
        const f = flightAt(kind, b, Math.min(s, v.phase === 'rally' ? 1.25 : 1.6));
        shuttle = f;
        if (kind === 'tabletennis' && f.bounced && lastBounce.current !== b.n) { lastBounce.current = b.n; sound('tap'); }
        // Nobody returned it: the shuttle or ball lands on the floor.
        if (s > 1.08 && v.phase !== 'rally' && b.fault !== 'net' && lastLand.current !== b.n) { lastLand.current = b.n; sound('drop'); }
      }
      // Players: the receiver runs to the contact point, the hitter recovers.
      const posOf = (id) => {
        const base = v.pos?.[id] || { x: 0, y: 0.6 };
        if (!b || v.phase === 'serve') return base;
        if (id === b.recv && b.fault !== 'net') {
          const c = contactOf(kind, b);
          const u = ease(Math.min(1, Math.max(0, s) * 1.3));
          return { x: base.x + (c.x - base.x) * u, y: (kind === 'tabletennis' ? base.y : base.y + (c.depth - base.y) * u) };
        }
        if (id === b.by) {
          const u = ease(Math.min(1, Math.max(0, s) * 1.8));
          return { x: b.from.x + (base.x - b.from.x) * u, y: b.from.y + (base.y - b.from.y) * u };
        }
        return base;
      };
      if (shuttle && !calm) {
        trail.push(shuttle);
        if (trail.length > 7) trail.shift();
      } else trail.length = 0;
      const ring = b && v.phase === 'rally' && b.recv === mine && b.fault !== 'net' && s <= 1.2 ? { s, ball: b, within: Math.abs(now - clock.current.start - b.T) <= b.W } : null;
      paintScene(ctx, {
        kind, geo, dpr, col: pal.col, calm, now, flip, mine, opp, view: v, shuttle, trail, ring,
        me: { id: mine, pos: posOf(mine), color: colorOf(byId[mine]), swingAt: swing.current[mine] || 0 },
        them: { id: opp, pos: posOf(opp), color: colorOf(byId[opp]), swingAt: swing.current[opp] || 0 },
        cfg: COURT[kind],
      });
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); ro?.disconnect(); pal.dispose(); };
  }, [kind, flip, mine, opp, byId, sound]);

  // ---- copy ----------------------------------------------------------------------------------
  const nm = (id) => (id === seat ? t.you : byId[id]?.name || '');
  let status = '';
  let tone = '';
  if (view.phase === 'serve') {
    status = myTurnServe ? t.serve : fill(t.theyServe, { name: nm(view.server) });
    tone = myTurnServe ? 'go' : '';
  } else if (view.phase === 'rally' && ball) {
    if (myTurnHit) { status = ball.fault ? t.incomingOut : t.incoming; tone = 'go'; }
    else status = fill(t.waiting, { name: nm(ball.recv) });
  } else if (view.phase === 'point' && view.point) {
    status = `${fill(view.gameWon ? t.gameWon : t.point, { name: nm(view.gameWon || view.point.winner) })}, ${t.reason?.[view.point.reason] || ''}`;
  }
  const shotName = ball ? t.shot?.[ball.shot] : '';
  const pts = view.opts.points;
  const sa = view.score[mine], sb = view.score[opp];
  const tag = view.phase !== 'over' && sa >= pts - 1 && sb >= pts - 1 && sa === sb ? t.deuce
    : view.phase !== 'over' && (Math.max(sa, sb) >= pts - 1 && Math.abs(sa - sb) >= 1) ? t.gamePoint : '';
  const won = view.phase === 'over' && seat && view.winners?.[0] === seat;
  let overText = '';
  if (view.phase === 'over') {
    const w = view.winners?.[0];
    overText = view.endedBy === 'left' ? fill(t.leftWin, { name: nm(view.left) })
      : view.endedBy === 'idle' ? fill(t.idleWin, { name: nm(w === mine ? opp : mine) })
        : (w === seat ? t.won : fill(t.lost, { name: nm(w) }));
  }

  const Side = ({ id, top }) => (
    <div className={`rq-side${top ? ' is-top' : ''}${view.server === id && view.phase !== 'over' ? ' is-serving' : ''}`} style={{ '--pc': colorOf(byId[id]) }}>
      <span className="rq-dot" aria-hidden="true" />
      <span className="rq-name">{nm(id)}</span>
      {view.opts.games > 1 ? <span className="rq-games" aria-label={`${t.games} ${view.games[id]}`}>{view.games[id]}</span> : null}
      <b className="rq-pts">{view.score[id]}</b>
    </div>
  );

  return (
    <div className={`rq-root rq-${kind}`}>
      <div className="rq-board-head">
        <Side id={opp} top />
        <div className="rq-mid">
          {view.opts.games > 1 ? <small>{fill(t.game, { n: view.gameNo })}</small> : null}
          {tag ? <small className="rq-tag">{tag}</small> : null}
        </div>
        <Side id={mine} />
      </div>
      <div
        className={`rq-stage${myTurnHit || myTurnServe ? ' is-live' : ''}`}
        ref={stageRef}
        role="application"
        aria-label={t.court}
        tabIndex={0}
        onPointerDown={onDown}
        onPointerMove={onMoveP}
        onPointerUp={onUp}
        onPointerCancel={() => { gest.current = null; }}
        onDragStart={(e) => e.preventDefault()}
      >
        <canvas ref={canvasRef} className="rq-canvas" aria-hidden="true" />
        {ball && view.phase === 'rally' && shotName ? <span key={ball.n} className="rq-shot">{shotName}</span> : null}
        {flash ? <span key={`f${flash.key}`} className="rq-flash">{flash.text}</span> : null}
        {view.phase === 'over' ? (
          <div className="rq-over rl-pop" role="status">
            <b>{t.over}</b>
            <span>{overText}</span>
            <span className="rq-final">{(view.gameScores || []).map((g, i) => `${g[mine]}-${g[opp]}`).join('  ')}</span>
          </div>
        ) : null}
        {won ? <Confetti /> : null}
      </div>
      <p className={`rq-status${tone ? ` is-${tone}` : ''}`} aria-live="polite">{status}</p>
    </div>
  );
}
