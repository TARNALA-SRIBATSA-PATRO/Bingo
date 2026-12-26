// Snakes and Ladders board. Draws the 10x10 grid, original inline-SVG snakes and ladders, player
// tokens and a die. Rules live in games/snakes; this only renders the view and sends { type: 'roll' }.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n';
import meta from './meta.js';
import { useGameSound } from '../../play/feel/sound';
import { useReal, Dice3D, Pawn as KitPawn, hopAlong, landSquash, knock } from '../../play/real';
import { haptic } from '../../utils/haptics';
import './Board.css';

// Board units: the board is 100 x 100, each cell 10 x 10.
function cellXY(n) {
  const i = n - 1;
  const r = Math.floor(i / 10);
  const k = i % 10;
  const col = r % 2 === 0 ? k : 9 - k;
  return { x: col * 10 + 5, y: (9 - r) * 10 + 5 };
}

const SNAKE_FILLS = ['var(--bad)', 'var(--info)', 'var(--ok)', 'var(--brass-deep)'];
const SAMPLES = 40;
const DICE_MS = 1000;

// Centerline of a snake from head (cell `from`) to tail (cell `to`): a gentle sine wave.
function snakeLine(from, to, idx) {
  const a = cellXY(from);
  const b = cellXY(to);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const waves = Math.max(1, Math.round(len / 24));
  const amp = Math.min(3, len * 0.09) * (idx % 2 ? -1 : 1);
  const pts = [];
  for (let s = 0; s <= SAMPLES; s++) {
    const t = s / SAMPLES;
    const off = amp * Math.sin(t * waves * 2 * Math.PI) * Math.sin(Math.PI * t);
    pts.push({ x: a.x + dx * t + nx * off, y: a.y + dy * t + ny * off });
  }
  return pts;
}

const f1 = (n) => Math.round(n * 100) / 100;

function snakeShape(from, to, idx) {
  const pts = snakeLine(from, to, idx);
  const left = [];
  const right = [];
  const n = pts.length;
  for (let s = 0; s < n; s++) {
    const p = pts[s];
    const q = pts[Math.min(n - 1, s + 1)];
    const o = pts[Math.max(0, s - 1)];
    const tx = q.x - o.x;
    const ty = q.y - o.y;
    const tl = Math.hypot(tx, ty) || 1;
    const t = s / (n - 1);
    const w = (3.3 * (1 - t) + 0.5 * t) / 2;
    left.push(`${f1(p.x - (ty / tl) * w)} ${f1(p.y + (tx / tl) * w)}`);
    right.push(`${f1(p.x + (ty / tl) * w)} ${f1(p.y - (tx / tl) * w)}`);
  }
  const body = `M${left.join('L')}L${right.reverse().join('L')}Z`;
  const spots = [];
  for (let s = 4; s < n - 5; s += 4) spots.push({ ...pts[s], r: f1((3.3 * (1 - s / (n - 1)) + 0.5) * 0.17) });
  const h = pts[0];
  const h2 = pts[2];
  const ang = (Math.atan2(h.y - h2.y, h.x - h2.x) * 180) / Math.PI;
  return { body, spine: pts.map((p) => `${f1(p.x)},${f1(p.y)}`).join(' '), spots, head: h, ang };
}

function ladderShape(from, to) {
  const a = cellXY(from);
  const b = cellXY(to);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy * 1.7;
  const ny = ux * 1.7;
  const p0 = { x: a.x - ux * 1.5, y: a.y - uy * 1.5 };
  const p1 = { x: b.x + ux * 1.5, y: b.y + uy * 1.5 };
  const rails = [
    [p0.x + nx, p0.y + ny, p1.x + nx, p1.y + ny],
    [p0.x - nx, p0.y - ny, p1.x - nx, p1.y - ny],
  ].map((r) => r.map(f1));
  const rungs = [];
  const total = len + 3;
  const count = Math.max(2, Math.floor(total / 3.4));
  for (let i = 1; i < count; i++) {
    const t = i / count;
    const cx = p0.x + (p1.x - p0.x) * t;
    const cy = p0.y + (p1.y - p0.y) * t;
    rungs.push([cx + nx, cy + ny, cx - nx, cy - ny].map(f1));
  }
  return { rails, rungs };
}

function Pawn({ color }) {
  return (
    <svg viewBox="-6 -12 12 15" className="snl-pawn" aria-hidden="true">
      <g className="snl-limbs">
        <g className="snl-leg snl-leg-l"><path d="M-1.4 1.6 L-2.6 3.1" /></g>
        <g className="snl-leg snl-leg-r"><path d="M1.4 1.6 L2.6 3.1" /></g>
      </g>
      <KitPawn x={0} y={2.4} size={11} color={color} />
      <g className="snl-limbs">
        <g className="snl-arm snl-arm-l"><path d="M-2 -4.2 L-4.2 -7.6" /><circle cx="-4.3" cy="-7.9" r="0.85" /></g>
        <g className="snl-arm snl-arm-r"><path d="M2 -4.2 L4.2 -7.6" /><circle cx="4.3" cy="-7.9" r="0.85" /></g>
      </g>
    </svg>
  );
}

function fill(str, vars) {
  return str.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k])));
}

const STACK = {
  1: [[0, 0]],
  2: [[-1.7, 0], [1.7, 0]],
  3: [[-1.7, -1.3], [1.7, -1.3], [0, 1.6]],
  4: [[-1.7, -1.7], [1.7, -1.7], [-1.7, 1.7], [1.7, 1.7]],
};

const quietMotion = () => {
  if (typeof window === 'undefined') return true;
  if (document.documentElement.classList.contains('lite')) return true;
  return !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
};

export default function Board({ view: liveView, me, players = [], onMove, disabled = false }) {
  // Moves are shown one after another: a view that arrives while a token is still moving waits its turn,
  // so a quick reply from the other player never cuts your own token's walk short.
  const [shown, setShown] = useState(liveView);
  const queue = useRef([]);
  const lastLive = useRef(liveView);
  if (liveView !== lastLive.current) {
    lastLive.current = liveView;
    queue.current.push(liveView);
    if (queue.current.length > 4) queue.current = [liveView]; // far behind (tab was hidden): catch up at once
  }
  const view = shown;
  useReal();
  const lang = useLang();
  const T = meta.text[lang] || meta.text.en;
  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  const nameOf = (id) => (id === me ? T.you : byId[id]?.name || '');
  const colorOf = (id, i) => byId[id]?.color || ['var(--brass)', 'var(--info)', 'var(--bad)', 'var(--ok)'][i % 4];

  const shapes = useMemo(() => ({
    snakes: (view.snakes || []).map(([f, t], i) => ({ key: `s${f}`, fill: SNAKE_FILLS[i % SNAKE_FILLS.length], ...snakeShape(f, t, i) })),
    ladders: (view.ladders || []).map(([f, t]) => ({ key: `l${f}`, ...ladderShape(f, t) })),
  }), [view.snakes, view.ladders]);

  // Animation of the last move. Tokens are always drawn at the square they are walking to; the die tumbles
  // (the token waits on its start square), then hopAlong hops it square by square. A ladder is climbed in slow
  // steps, a snake is slid down along its body and ends with a landing squash. 'walk' draws the mover on the
  // last stepped square, 'jump' on the ladder top or snake tail.
  const lm = view.lastMove;
  const [phase, setPhase] = useState({ seq: lm ? lm.seq : 0, name: 'idle' });
  let ph = phase;
  if (lm && lm.seq !== phase.seq) {
    ph = { seq: lm.seq, name: quietMotion() || !lm.steps?.length ? 'idle' : 'walk' };
    setPhase(ph);
  }
  const [rolling, setRolling] = useState(false);
  const busy = ph.name !== 'idle' || rolling;
  useEffect(() => {
    if (!busy && queue.current.length) setShown(queue.current.shift());
  });
  const settled = ph.name === 'idle';
  const sound = useGameSound();
  const boardRef = useRef(null);
  const bulgeRef = useRef(null);
  const hopRefs = useRef({});
  const snakesRef = useRef(view.snakes);
  snakesRef.current = view.snakes;
  const lmRef = useRef(lm);
  lmRef.current = lm;
  const soundRef = useRef(sound);
  const meRef = useRef(me);
  meRef.current = me;
  soundRef.current = sound;
  const seenSeq = useRef(lm ? lm.seq : 0);
  useEffect(() => {
    if (!lm || lm.seq <= seenSeq.current) return undefined;
    seenSeq.current = lm.seq;
    sound('dice');
    if (quietMotion()) { if (lm.jump) sound(lm.jump.kind === 'ladder' ? 'ladder' : 'snake'); return undefined; }
    setRolling(true);
    const t = setTimeout(() => setRolling(false), DICE_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lm?.seq]);
  useLayoutEffect(() => {
    const m = lmRef.current;
    if (!m || ph.seq !== m.seq || ph.name === 'idle') return undefined;
    const el = hopRefs.current[m.by];
    const boardW = boardRef.current?.clientWidth || 300;
    const px = (u) => (u / 100) * boardW;
    const last = cellXY(m.steps[m.steps.length - 1]);
    let alive = true;
    const timers = [];
    let hold = null;
    const done = () => { if (alive) setPhase({ seq: m.seq, name: 'idle' }); };
    if (!el) { done(); return undefined; }
    // Clear anything left from an earlier, interrupted move, so the token is never stuck off its square or hidden.
    el.getAnimations?.().forEach((a) => a.cancel());
    if (ph.name === 'walk') {
      const start = m.from > 0 ? cellXY(m.from) : null;
      const stops = [...(start ? [start] : []), ...m.steps.slice(0, -1).map(cellXY)];
      const off = stops.map((p) => ({ x: px(p.x - last.x), y: px(p.y - last.y) }));
      const first = off[0];
      // wait on the start square while the die tumbles
      hold = el.animate(first ? [{ transform: `translate(${first.x}px, ${first.y}px)` }, { transform: `translate(${first.x}px, ${first.y}px)` }] : [{ opacity: 0 }, { opacity: 0 }], { duration: DICE_MS, fill: 'forwards' });
      (async () => {
        await hold.finished.catch(() => {});
        if (!alive) return;
        const stepMs = 170;
        if (off.length) {
          off.forEach((_, i) => timers.push(setTimeout(() => alive && soundRef.current('place'), stepMs * (i + 1) - 50)));
          const run = hopAlong(el, off, { hop: px(2.6), stepMs });
          hold.cancel();
          if (!start) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160 });
          await run;
        } else {
          hold.cancel();
          await landSquash(el);
        }
        if (!alive) return;
        if (m.jump) setPhase({ seq: m.seq, name: 'jump' }); else done();
      })();
    } else {
      const to = cellXY(m.jump.to);
      const jumpSound = m.jump.kind === 'ladder' ? 'ladder' : 'snake';
      soundRef.current(jumpSound);
      if (m.by === meRef.current) haptic(m.jump.kind === 'ladder' ? 'mark' : 'line');
      (async () => {
        if (m.jump.kind === 'ladder') {
          // Climb hand over hand: arms come out at the foot, one bob per rung, arms go away at the top.
          const dist = Math.hypot(to.x - last.x, to.y - last.y);
          const n = Math.max(3, ladderShape(m.jump.from, m.jump.to).rungs.length + 1);
          const total = Math.min(1800, Math.max(1200, 1100 + dist * 9));
          const stepMs = total / n;
          const pts = Array.from({ length: n }, (_, i) => ({ x: px((last.x - to.x) * (1 - i / n)), y: px((last.y - to.y) * (1 - i / n)) }));
          const tok = el.parentElement;
          tok?.style.setProperty('--rung', `${Math.round(stepMs * 2)}ms`);
          tok?.classList.add('climbing');
          for (let i = 1; i <= n; i++) {
            timers.push(setTimeout(() => {
              if (!alive) return;
              soundRef.current(i === n ? 'place' : 'tick');
              if (m.by === meRef.current) haptic('mark');
            }, stepMs * i - 30));
          }
          await hopAlong(el, pts, { hop: px(0.9), stepMs });
          tok?.classList.remove('climbing');
          await landSquash(el);
        } else {
          // Swallow: the head opens, the token is gulped, a bulge runs down the body, the token pops out at the tail.
          const idx = Math.max(0, (snakesRef.current || []).findIndex(([f]) => f === m.jump.from));
          const body = snakeLine(m.jump.from, m.jump.to, idx); // the same curve as the drawn snake
          let len = 0;
          for (let i = 1; i < body.length; i++) len += Math.hypot(body[i].x - body[i - 1].x, body[i].y - body[i - 1].y);
          const OPEN = 220, GULP = 230, OUT = 300;
          const travel = Math.min(1000, Math.max(600, 520 + len * 7));
          const total = OPEN + GULP + travel + OUT;
          const h = body[0], h2 = body[2];
          const hl = Math.hypot(h.x - h2.x, h.y - h2.y) || 1;
          const tip = { x: h.x + ((h.x - h2.x) / hl) * 2.4, y: h.y + ((h.y - h2.y) / hl) * 2.4 };
          const at = (p) => `translate(${px(p.x - to.x)}px, ${px(p.y - to.y)}px)`;
          boardRef.current?.style.setProperty('--snl-swallow', `${Math.round(total)}ms`);
          const gulp = el.animate([
            { offset: 0, transform: `${at(h)} scale(1)`, opacity: 1 },
            { offset: OPEN / total, transform: `${at(h)} scale(1.08, 0.94)`, opacity: 1 },
            { offset: (OPEN + GULP) / total, transform: `${at(tip)} scale(0.2)`, opacity: 0 },
            { offset: (OPEN + GULP + travel) / total, transform: 'scale(0.2)', opacity: 0 },
            { offset: (OPEN + GULP + travel + OUT * 0.55) / total, transform: `translateY(${-px(2)}px) scale(1.12, 0.9)`, opacity: 1 },
            { offset: 1, transform: 'none', opacity: 1 },
          ], { duration: total, easing: 'ease-in-out' });
          const bulge = bulgeRef.current;
          if (bulge) {
            bulge.style.setProperty('--snake', SNAKE_FILLS[idx % SNAKE_FILLS.length]);
            const pts = body.filter((_, i) => i % 2 === 0);
            bulge.animate(pts.map((p, i, arr) => {
              const t = i / (arr.length - 1);
              return { offset: t, transform: `translate(${px(p.x)}px, ${px(p.y)}px) translate(-50%, -50%) scale(${1 - 0.35 * t})`, opacity: t < 0.06 || t > 0.94 ? 0 : 1 };
            }), { duration: travel, delay: OPEN + GULP * 0.6, easing: 'cubic-bezier(0.4, 0, 0.7, 1)' });
          }
          timers.push(setTimeout(() => { if (alive) { soundRef.current('drop'); if (m.by === meRef.current) haptic('mark'); } }, OPEN + GULP * 0.7));
          timers.push(setTimeout(() => {
            if (!alive) return;
            soundRef.current('place');
            if (m.by === meRef.current) haptic('mark');
            knock(boardRef.current, { dx: 0, dy: 3, duration: 220 });
          }, OPEN + GULP + travel + OUT * 0.5));
          await gulp.finished.catch(() => {});
        }
        done();
      })();
    }
    return () => {
      alive = false;
      timers.forEach(clearTimeout);
      hold?.cancel();
      el.parentElement?.classList.remove('climbing');
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ph.seq, ph.name]);

  // Turn clock.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (view.phase !== 'play' || !view.deadline) return undefined;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [view.phase, view.deadline]);
  const turnMs = (view.turnTime || 10) * 1000;
  const remain = view.deadline ? Math.max(0, Math.min(turnMs, view.deadline - now)) : 0;

  // One tap per roll: blocked until the view moves on.
  const [sent, setSent] = useState(false);
  useEffect(() => { setSent(false); }, [view.seq, view.turn, view.phase]);

  const over = view.phase === 'over';
  const myTurn = !over && view.turn === me;
  const canRoll = myTurn && !disabled && !sent && settled && !rolling;
  const roll = () => {
    if (!canRoll) return;
    setSent(true);
    onMove?.({ type: 'roll' });
  };

  // Token placement, with offsets for tokens sharing a cell.
  const order = view.players || [];
  const cellOf = (id) => {
    if (ph.name === 'walk' && lm && lm.by === id && lm.jump) return lm.steps[lm.steps.length - 1];
    return view.positions?.[id] || 0;
  };
  const onBoard = order.filter((id) => !(view.left || []).includes(id) && (cellOf(id) > 0 || (ph.name === 'walk' && lm?.by === id)));
  const groups = {};
  for (const id of onBoard) (groups[cellOf(id) || 1] ||= []).push(id);
  const tokens = [];
  for (const [cell, ids] of Object.entries(groups)) {
    const c = cellXY(Number(cell));
    const offs = STACK[Math.min(ids.length, 4)];
    ids.forEach((id, k) => tokens.push({ id, x: c.x + offs[k][0], y: c.y + offs[k][1], moving: ph.name !== 'idle' && lm?.by === id }));
  }
  tokens.sort((a, b) => (a.id < b.id ? -1 : 1));

  // Status lines.
  const shownDie = rolling ? null : view.lastRoll;
  // One die only, big enough to read at a glance (larger on a desktop screen).
  const dieSize = typeof window !== 'undefined' && window.innerWidth >= 1000 && window.innerHeight >= 640 ? 60 : 46;
  let head;
  if (over) head = view.winner === me ? T.youWon : fill(T.won, { name: nameOf(view.winner) });
  else if (myTurn) head = T.yourTurn;
  else head = fill(T.theirTurn, { name: nameOf(view.turn) });
  let sub = '';
  if (lm && !rolling) {
    const parts = [fill(T.rolled, { name: nameOf(lm.by), n: lm.roll })];
    if (settled) {
      if (lm.lostTurn) parts.push(T.lost);
      else if (lm.blocked) parts.push(T.blocked);
      else if (lm.jump) parts.push(fill(lm.jump.kind === 'ladder' ? T.ladder : T.snake, { cell: lm.jump.to }));
      else if (lm.extra) parts.push(T.extra);
      if (lm.auto) parts.push(T.auto);
    }
    sub = parts.join(T.sep || '. ');
  }

  const cells = [];
  for (let row = 0; row < 10; row++) {
    for (let col = 0; col < 10; col++) {
      const r = 9 - row;
      const n = r * 10 + (r % 2 === 0 ? col : 9 - col) + 1;
            cells.push(
        <div key={n} className={`snl-cell t${row % 4}${(row + col) % 2 ? ' alt' : ''}${n === 100 ? ' goal' : ''}`}>
          <span className="snl-num">{n}</span>
        </div>,
      );
    }
  }

  return (
    <div className={`snl${myTurn ? ' is-my-turn' : ''}`}>
      <ol className="snl-players" aria-label={meta.name[lang] || meta.name.en}>
        {order.map((id, i) => {
          const gone = (view.left || []).includes(id);
          const pos = view.positions?.[id] || 0;
          return (
            <li key={id} className={`snl-chip${view.turn === id && !over ? ' on' : ''}${gone ? ' gone' : ''}${view.winner === id ? ' win' : ''}`}>
              <span className="snl-chip-dot" style={{ background: colorOf(id, i) }} />
              <span className="snl-chip-name">{nameOf(id)}</span>
              <span className="snl-chip-pos" title={gone ? T.left : pos > 0 ? undefined : T.start}>{gone ? T.left : pos}</span>
            </li>
          );
        })}
      </ol>

      <div className="snl-stage">
        <div ref={boardRef} className={`snl-board rl-mat rl-wood rl-drop${over ? ' over' : ''}`} role="img" aria-label={T.board}>
          <div className="snl-grid rl-overlay" style={{ '--rl-ov-tex': 'var(--rl-tex-paper)' }}>{cells}</div>
          <svg className="snl-art" viewBox="0 0 100 100" aria-hidden="true">
            <defs>
              <radialGradient id="snl-shade" cx="0.35" cy="0.3" r="0.85">
                <stop offset="0" stopColor="#fff" stopOpacity="0.55" />
                <stop offset="0.45" stopColor="#fff" stopOpacity="0" />
                <stop offset="1" stopColor="#000" stopOpacity="0.45" />
              </radialGradient>
              <linearGradient id="snl-sheen" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#fff" stopOpacity="0.35" />
                <stop offset="0.5" stopColor="#fff" stopOpacity="0" />
                <stop offset="1" stopColor="#000" stopOpacity="0.3" />
              </linearGradient>
            </defs>
            <path className="snl-goal-star" transform="translate(1.2 1.6) scale(0.8)" d="M5 1.8 L5.9 3.9 L8.2 4.1 L6.4 5.6 L7 7.8 L5 6.6 L3 7.8 L3.6 5.6 L1.8 4.1 L4.1 3.9Z" />
            <g className="snl-start-flag" transform="translate(0 90)"><path d="M2.5 9 V3 M2.5 3 H7.5 L6.4 4.6 L7.5 6.2 H2.5" /></g>
            {shapes.ladders.map((l) => (
              <g key={l.key} className={`snl-ladder${ph.name === 'jump' && lm?.jump?.kind === 'ladder' && `l${lm.jump.from}` === l.key ? ' active' : ''}`}>
                {l.rails.map((r, i) => <line key={`sh${i}`} x1={r[0] + 0.35} y1={r[1] + 0.45} x2={r[2] + 0.35} y2={r[3] + 0.45} className="snl-rail-shadow" />)}
                {l.rungs.map((r, i) => <line key={`rs${i}`} x1={r[0] + 0.25} y1={r[1] + 0.4} x2={r[2] + 0.25} y2={r[3] + 0.4} className="snl-rung-shadow" />)}
                {l.rungs.map((r, i) => <line key={`ru${i}`} x1={r[0] + 0.15} y1={r[1] + 0.3} x2={r[2] + 0.15} y2={r[3] + 0.3} className="snl-rung-under" />)}
                {l.rungs.map((r, i) => <line key={`r${i}`} x1={r[0]} y1={r[1]} x2={r[2]} y2={r[3]} className="snl-rung" />)}
                {l.rails.map((r, i) => <line key={`l${i}`} x1={r[0]} y1={r[1]} x2={r[2]} y2={r[3]} className="snl-rail" />)}
                {l.rails.map((r, i) => <line key={`h${i}`} x1={r[0] - 0.2} y1={r[1] - 0.2} x2={r[2] - 0.2} y2={r[3] - 0.2} className="snl-rail-hi" />)}
              </g>
            ))}
            {shapes.snakes.map((s) => (
              <g key={s.key} className={`snl-snake${ph.name === 'jump' && lm?.jump?.kind === 'snake' && `s${lm.jump.from}` === s.key ? ' active' : ''}`} style={{ '--snake': s.fill }}>
                <path d={s.body} className="snl-snake-shadow" transform="translate(0.4 0.5)" />
                <path d={s.body} className="snl-snake-body" />
                <polyline points={s.spine} className="snl-snake-bands" />
                <path d={s.body} fill="url(#snl-sheen)" />
                <polyline points={s.spine} className="snl-snake-belly" />
                <polyline points={s.spine} className="snl-snake-hilite" transform="translate(-0.5 -0.55)" />
                <path d={s.body} fill="none" stroke="url(#rl-rim)" strokeWidth="0.45" />
                {s.spots.map((p, i) => <circle key={i} cx={f1(p.x)} cy={f1(p.y)} r={p.r} className="snl-snake-spot" />)}
                <g transform={`translate(${f1(s.head.x)} ${f1(s.head.y)}) rotate(${f1(s.ang)})`}>
                  <path d="M3.4 0 L5.2 -0.8 M3.4 0 L5.2 0.8 M2.6 0 L3.4 0" className="snl-snake-tongue" />
                  <path d="M-1.6 -1.7 Q2.6 -2.3 3.8 0 Q2.6 2.3 -1.6 1.7 Q-2.6 0 -1.6 -1.7Z" className="snl-snake-head" />
                  <path d="M-1.6 -1.7 Q2.6 -2.3 3.8 0 Q2.6 2.3 -1.6 1.7 Q-2.6 0 -1.6 -1.7Z" fill="url(#snl-sheen)" />
                  <path d="M1.4 0 L4.3 -1.9 Q3.6 0 4.3 1.9 Z" className="snl-snake-mouth" />
                  <circle cx="0.8" cy="-0.95" r="0.55" className="snl-snake-eye" />
                  <circle cx="0.8" cy="0.95" r="0.55" className="snl-snake-eye" />
                  <circle cx="1" cy="-0.95" r="0.25" className="snl-snake-pupil" />
                  <circle cx="1" cy="0.95" r="0.25" className="snl-snake-pupil" />
                </g>
              </g>
            ))}
          </svg>
          <span ref={bulgeRef} className="snl-bulge" aria-hidden="true" />
          {tokens.map((tk) => {
            const i = order.indexOf(tk.id);
            return (
              <span
                key={tk.id}
                className={`snl-token${tk.moving ? ' moving' : ''}${view.turn === tk.id && !over ? ' turn' : ''}`}
                style={{ left: `${tk.x}%`, top: `${tk.y}%` }}
                role="img"
                aria-label={`${nameOf(tk.id)}: ${fill(T.cell, { cell: view.positions?.[tk.id] })}`}
              >
                <span className="snl-hopper" ref={(e) => { if (e) hopRefs.current[tk.id] = e; }} style={{ '--tok': colorOf(tk.id, i) }}><Pawn color={colorOf(tk.id, i)} /></span>
              </span>
            );
          })}
        </div>
      </div>

      <div className="snl-bar">
        <button type="button" className={`snl-die${canRoll ? ' ready' : ''}`} onClick={roll} disabled={!canRoll} aria-label={T.roll}><Dice3D value={view.lastRoll || 1} rollKey={lm?.seq} size={dieSize} color={`color-mix(in srgb, ${myTurn ? 'var(--brass)' : 'var(--rl-c-paper)'} 40%, var(--rl-c-paper))`} label={fill(T.die, { n: view.lastRoll || '-' })} /></button>
        <div className="snl-status" aria-live="polite">
          <strong className="snl-head">
            <span className="snl-head-text">{head}</span>
            {!over && view.deadline ? <span className="snl-secs">{fill(T.secs, { s: Math.ceil(remain / 1000) })}</span> : null}
          </strong>
          <span className="snl-sub">{sub}</span>
        </div>
        <button type="button" className="snl-roll rl-key rl-key-brass" onClick={roll} disabled={!canRoll} data-primary={canRoll ? '' : undefined}>
          {rolling ? T.rolling : T.roll}
        </button>
        {!over && view.deadline ? (
          <span className="snl-clock" aria-hidden="true"><span style={{ transform: `scaleX(${remain / turnMs})` }} /></span>
        ) : null}
      </div>
    </div>
  );
}
