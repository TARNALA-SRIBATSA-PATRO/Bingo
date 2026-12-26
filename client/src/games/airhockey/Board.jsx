import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n/index.js';
import meta from './meta.js';
import { useGameSound } from '../../play/feel/sound';
import { useReal, Sphere, Disc, TexturePattern } from '../../play/real';
import { PAUSE_EVENT, RESUME_EVENT } from '../../play/immersive.js';
import {
  W, H, GOAL, PR, MR, DT, G0, G1, newWorld, step, clampMallet,
  kick, SPOT_Y, KEEP_Y, KEEP_MIN, KEEP_MAX, SHOT_X_MIN, SHOT_X_MAX,
} from '../../../../games/airhockey/physics.js';
import { aiTarget } from '../../../../games/airhockey/bot.js';
import { idleCheck } from '../../../../games/airhockey/live.js';
import './Board.css';

const DT_MS = DT * 1000;
const MAX_STEPS_PER_FRAME = 24; // never catch up more than 0.1 s at once
const GOAL_HOLD_MS = 1100;
const JITTER_PX = 14; // finger wobble on lift-off, ignored
const PULL_FULL = 0.5; // a pull this long (table widths) is full power
const MIN_PULL = 0.06;
const RAIL = 0.05;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const calmMotion = () => {
  try { return document.documentElement.classList.contains('lite') || window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
};
// The local room puts the bot level in the URL (?d=); the board only needs it for live play.
const levelFromUrl = () => {
  try { const d = new URLSearchParams(window.location.search).get('d'); return ['easy', 'medium', 'hard'].includes(d) ? d : 'medium'; } catch { return 'medium'; }
};

// The table seen from above in seat-0 coordinates: your goal at the bottom (y = H).
const TableArt = memo(function TableArt({ uid }) {
  return (
    <g>
      <defs>
        <TexturePattern id={`${uid}-wood`} name="grain" tile={0.3} base="var(--rl-c-wood-dark)" />
        <pattern id={`${uid}-air`} width={0.05} height={0.05} patternUnits="userSpaceOnUse">
          <circle cx={0.025} cy={0.025} r={0.0035} fill="rgba(0, 0, 0, 0.14)" />
        </pattern>
      </defs>
      <rect x={-RAIL} y={-RAIL} width={W + RAIL * 2} height={H + RAIL * 2} rx={0.06} fill={`url(#${uid}-wood)`} />
      <rect x={-RAIL} y={-RAIL} width={W + RAIL * 2} height={H + RAIL * 2} rx={0.06} fill="none" stroke="url(#rl-rim)" strokeWidth={0.02} />
      <rect x={0} y={0} width={W} height={H} rx={0.03} className="ah-surface" />
      <rect x={0} y={0} width={W} height={H} rx={0.03} fill={`url(#${uid}-air)`} />
      <rect x={0} y={0} width={W} height={H} rx={0.03} fill="url(#rl-sheen)" opacity="0.45" />
      <line x1={0} y1={H / 2} x2={W} y2={H / 2} className="ah-line is-mid" />
      <circle cx={W / 2} cy={H / 2} r={0.15} className="ah-line is-mid" />
      <circle cx={W / 2} cy={H / 2} r={0.015} className="ah-dot" />
      <path d={`M${G0 - 0.04} 0 A ${GOAL / 2 + 0.04} ${GOAL / 2 + 0.04} 0 0 0 ${G1 + 0.04} 0`} className="ah-line is-top" />
      <path d={`M${G0 - 0.04} ${H} A ${GOAL / 2 + 0.04} ${GOAL / 2 + 0.04} 0 0 1 ${G1 + 0.04} ${H}`} className="ah-line is-bottom" />
      <rect x={G0} y={-RAIL} width={GOAL} height={RAIL + 0.006} rx={0.01} className="ah-slot" />
      <rect x={G0} y={H - 0.006} width={GOAL} height={RAIL + 0.006} rx={0.01} className="ah-slot" />
    </g>
  );
});

function Mallet({ x, y, color, ghost = false }) {
  return (
    <g className={ghost ? 'ah-mallet is-ghost' : 'ah-mallet'}>
      <Sphere cx={x} cy={y} r={MR} color={color} />
      <circle cx={x} cy={y} r={MR * 0.62} fill="none" stroke="rgba(0, 0, 0, 0.25)" strokeWidth={0.006} />
      <Sphere cx={x} cy={y - 0.004} r={MR * 0.4} color={color} shadow={false} />
    </g>
  );
}
const Puck = ({ x, y }) => <Disc cx={x} cy={y} r={PR} depth={0.008} color="color-mix(in srgb, var(--bad) 70%, #000)" />;

export default function Board({ view, me, players = [], onMove, disabled = false }) {
  useReal();
  const lang = useLang() === 'hi' ? 'hi' : 'en';
  const tx = useCallback((key, vars) => {
    let s = meta.text[key]?.[lang] ?? meta.text[key]?.en ?? key;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
    return s;
  }, [lang]);
  const uid = useMemo(() => `ah${Math.random().toString(36).slice(2, 8)}`, []);
  const sound = useGameSound();
  const order = view?.players || [];
  const info = (id) => players.find((p) => p.id === id) || { id, name: id, color: 'var(--ink-3)' };
  const live = view?.mode === 'live';
  const friend = live && view?.versus === 'friend';
  const nameOf = (id) => (id === me ? tx('you') : friend && id === order[1] ? tx('friend') : info(id).name);
  const colorOf = (id) => info(id).color || 'var(--ink-3)';
  const bottomId = order.includes(me) ? me : order[0];
  const topId = order.find((p) => p !== bottomId);

  // ---- size: as large as fits, turned sideways on wide screens -------------------------------
  const stageRef = useRef(null);
  const [box, setBox] = useState({ w: 300, h: 480 });
  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;
    const measure = () => { const r = el.getBoundingClientRect(); if (r.width > 0 && r.height > 0) setBox({ w: r.width, h: r.height }); };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const PADX = RAIL + 0.02, PADY = RAIL + 0.03;
  const tw = W + PADX * 2, th = H + PADY * 2;
  const wide = box.w > box.h * 1.15;
  const vbW = wide ? th : tw, vbH = wide ? tw : th;
  const scale = Math.min(box.w / vbW, box.h / vbH);
  const svgW = Math.max(10, Math.floor(vbW * scale)), svgH = Math.max(10, Math.floor(vbH * scale));
  const viewBox = wide ? `0 0 ${th} ${tw}` : `${-PADX} ${-PADY} ${tw} ${th}`;
  // wide: your goal on the left. Table (x, y) -> screen (H - y + PADY, x + PADX)
  const tableTransform = wide ? `matrix(0 1 -1 0 ${H + PADY} ${PADX})` : undefined;
  const tableRef = useRef(null);
  const toTable = useCallback((e) => {
    const g = tableRef.current;
    const m = g?.getScreenCTM();
    if (!m) return null;
    const pt = g.ownerSVGElement.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    const p = pt.matrixTransform(m.inverse());
    return [p.x, p.y];
  }, []);

  // ================================ LIVE (one device) ============================================
  const level = useMemo(levelFromUrl, []);
  const [, setFrame] = useState(0);
  const L = useRef(null);
  if (!L.current) L.current = { world: newWorld(view?.serve ?? 0), mem: {}, idle: {}, target: [null, null], ptr: new Map(), paused: false, hold: 0, reported: 0, flash: null, lastHit: 0, lastWall: 0 };
  const pointRef = useRef(view?.point ?? 0);
  pointRef.current = view?.point ?? 0;
  const moveRef = useRef(onMove);
  moveRef.current = onMove;
  const livePlaying = live && view?.phase === 'play' && !disabled;

  useEffect(() => {
    if (!live) return undefined;
    const lv = L.current;
    const bump = () => setFrame((f) => f + 1);
    const onVis = () => { if (document.hidden) lv.paused = true; else { lv.paused = false; lv.hold = performance.now() + 600; } bump(); };
    const onPause = () => { lv.paused = true; bump(); };
    const onResume = () => { lv.paused = false; lv.hold = performance.now() + 600; bump(); };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener(PAUSE_EVENT, onPause);
    window.addEventListener(RESUME_EVENT, onResume);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener(PAUSE_EVENT, onPause);
      window.removeEventListener(RESUME_EVENT, onResume);
    };
  }, [live]);

  useEffect(() => {
    if (!livePlaying) return undefined;
    const lv = L.current;
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    const loop = (now) => {
      raf = requestAnimationFrame(loop);
      if (lv.paused || now < lv.hold) { last = now; acc = 0; return; }
      acc += Math.min(100, now - last);
      last = now;
      let n = 0;
      while (acc >= DT_MS && n < MAX_STEPS_PER_FRAME) {
        acc -= DT_MS; n++;
        const w = lv.world;
        let t1 = lv.target[1], s1;
        if (!friend) { const a = aiTarget(w, 1, level, lv.mem); t1 = a.target; s1 = a.speed; }
        const ev = step(w, [lv.target[0], t1], [undefined, s1]);
        if (ev.hit >= 0 && now - lv.lastHit > 90) { lv.lastHit = now; sound('strike'); }
        else if (ev.wall && now - lv.lastWall > 120) { lv.lastWall = now; sound('tap'); }
        if (ev.goal >= 0) {
          const scorer = order[1 - ev.goal];
          const nGoal = pointRef.current + 1;
          if (lv.reported < nGoal) {
            lv.reported = nGoal;
            moveRef.current?.({ type: 'goal', n: nGoal, scorer });
          }
          sound(friend || scorer === me ? 'goal' : 'miss');
          lv.flash = { scorer, key: nGoal };
          lv.hold = now + GOAL_HOLD_MS;
          lv.world = newWorld(ev.goal);
          lv.mem = {};
          lv.idle = {};
          lv.target = [null, null];
          acc = 0;
          break;
        }
        const again = idleCheck(w, lv.idle);
        if (again >= 0) { lv.world = newWorld(again); lv.hold = now + 500; break; }
      }
      if (n) setFrame((f) => (f + 1) % 1e9);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
    // players, me, friend and level are fixed for one match
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [livePlaying, friend, level]);
  const flashKey = L.current.flash?.key;
  useEffect(() => {
    if (!flashKey) return undefined;
    const t = setTimeout(() => { L.current.flash = null; setFrame((f) => f + 1); }, GOAL_HOLD_MS + 300);
    return () => clearTimeout(t);
  }, [flashKey]);

  const liveDown = (e) => {
    if (!livePlaying || e.button > 0) return;
    const p = toTable(e);
    if (!p) return;
    e.preventDefault();
    const seat = friend && p[1] < H / 2 ? 1 : 0;
    for (const s of L.current.ptr.values()) if (s === seat) return; // one finger per half
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
    L.current.ptr.set(e.pointerId, seat);
    L.current.target[seat] = clampMallet(seat, p[0], p[1]);
  };
  const liveMove = (e) => {
    const seat = L.current.ptr.get(e.pointerId);
    if (seat === undefined) return;
    const p = toTable(e);
    if (p) L.current.target[seat] = clampMallet(seat, p[0], p[1]);
  };
  const liveUp = (e) => {
    const seat = L.current.ptr.get(e.pointerId);
    if (seat === undefined) return;
    L.current.ptr.delete(e.pointerId);
    L.current.target[seat] = null; // the mallet stays where it was let go
  };
  const liveKey = (e) => {
    if (!livePlaying) return;
    const st = 0.04;
    const m = L.current.world.m[0];
    const c = L.current.target[0] || [m.x, m.y];
    let n = null;
    if (e.key === 'ArrowLeft') n = [c[0] - st, c[1]];
    else if (e.key === 'ArrowRight') n = [c[0] + st, c[1]];
    else if (e.key === 'ArrowUp') n = [c[0], c[1] - st];
    else if (e.key === 'ArrowDown') n = [c[0], c[1] + st];
    if (n) { e.preventDefault(); L.current.target[0] = clampMallet(0, n[0], n[1]); }
  };

  // ================================ SHOOTOUT (rooms) =============================================
  const cur = !live ? view?.cur : null;
  const kicks = (!live && view?.kicks) || [];
  const lastKick = kicks.length ? kicks[kicks.length - 1] : null;
  const iShoot = !!cur && cur.shooter === me && !cur.shotIn;
  const iKeep = !!cur && cur.keeper === me && !cur.guardIn;
  const [spotX, setSpotX] = useState(0.5);
  const [guardX, setGuardX] = useState(0.5); // in my screen frame
  const [aim, setAim] = useState(null); // finger while pulling back
  const aimRef = useRef(null);
  const [sent, setSent] = useState(false);
  useEffect(() => { setSent(false); setAim(null); aimRef.current = null; setSpotX(0.5); setGuardX(0.5); }, [kicks.length]);
  useEffect(() => {
    if (!sent) return undefined;
    const t = setTimeout(() => setSent(false), 5000); // a refused pick can be made again
    return () => clearTimeout(t);
  }, [sent]);

  // replay of the last kick with the same physics the server ran
  const [replay, setReplay] = useState(null); // { k, i, frames, done }
  const seenKick = useRef(lastKick ? lastKick.n : 0);
  useEffect(() => {
    if (!lastKick || lastKick.n === seenKick.current) return undefined;
    seenKick.current = lastKick.n;
    const k = lastKick;
    const fr = kick(k.shot.x, k.shot.angle, k.shot.power, k.guard, { frames: true }).frames;
    const done = () => {
      setReplay({ k, i: fr.length - 1, frames: fr, done: true });
      if (k.goal) sound(k.keeper === me ? 'miss' : 'goal');
      else sound(k.saved ? 'thunk' : 'miss');
    };
    sound('strike');
    if (calmMotion()) { done(); return undefined; }
    const fms = 4 * DT_MS;
    const t0 = performance.now();
    let raf = 0;
    const tick = (now) => {
      const i = Math.min(fr.length - 1, Math.floor((now - t0) / fms));
      if (i < fr.length - 1) { setReplay({ k, i, frames: fr, done: false }); raf = requestAnimationFrame(tick); } else done();
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastKick?.n]);
  useEffect(() => { if (cur) setReplay(null); }, [cur?.shooter, kicks.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // The shooter's frame attacks the top goal. When I keep goal it is turned half round so the goal
  // I defend is at the bottom.
  const frameKick = replay ? replay.k : cur;
  const flip = !!frameKick && frameKick.keeper === me;
  const fromShot = (x, y) => (flip ? [W - x, H - y] : [x, y]);
  const puckPos = [spotX, SPOT_Y];

  const shotOf = (px, py) => {
    const dx = puckPos[0] - px, dy = puckPos[1] - py; // the puck goes opposite to the pull
    const len = Math.hypot(dx, dy);
    let a = Math.atan2(dy, dx) * 180 / Math.PI;
    if (a < 0) a += 360;
    if (a < 90) a = 350; else if (a < 190) a = 190; else if (a > 350) a = 350;
    return { angle: Math.round(a * 100) / 100, power: Math.round(clamp(len / PULL_FULL, 0.15, 1) * 1000) / 1000, len };
  };
  const shootDown = (e) => {
    if (!iShoot || sent || disabled || e.button > 0) return;
    const p = toTable(e);
    if (!p) return;
    e.preventDefault();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
    const near = Math.hypot(p[0] - puckPos[0], p[1] - puckPos[1]) < 0.16;
    aimRef.current = near ? { kind: 'aim', id: e.pointerId, px: p[0], py: p[1], cx: e.clientX, cy: e.clientY } : { kind: 'spot', id: e.pointerId };
    if (near) setAim({ px: p[0], py: p[1] });
    else setSpotX(clamp(p[0], SHOT_X_MIN, SHOT_X_MAX));
  };
  const shootMove = (e) => {
    const d = aimRef.current;
    if (!d || d.id !== e.pointerId) return;
    const p = toTable(e);
    if (!p) return;
    if (d.kind === 'spot') { setSpotX(clamp(p[0], SHOT_X_MIN, SHOT_X_MAX)); return; }
    aimRef.current = { ...d, px: p[0], py: p[1], cx: e.clientX, cy: e.clientY };
    setAim({ px: p[0], py: p[1] });
  };
  const shootUp = (e) => {
    const d = aimRef.current;
    if (!d || d.id !== e.pointerId) return;
    aimRef.current = null;
    setAim(null);
    if (d.kind !== 'aim') return;
    let px = d.px, py = d.py;
    if (Math.hypot(e.clientX - d.cx, e.clientY - d.cy) >= JITTER_PX) { const p = toTable(e); if (p) { px = p[0]; py = p[1]; } }
    const s = shotOf(px, py);
    if (s.len < MIN_PULL || !iShoot || sent) return;
    setSent(true);
    onMove?.({ type: 'shoot', x: Math.round(spotX * 10000) / 10000, angle: s.angle, power: s.power });
  };
  const keepDown = (e) => {
    if (!iKeep || sent || disabled || e.button > 0) return;
    const p = toTable(e);
    if (!p) return;
    e.preventDefault();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
    aimRef.current = { kind: 'keep', id: e.pointerId };
    setGuardX(clamp(p[0], KEEP_MIN, KEEP_MAX));
  };
  const keepMove = (e) => {
    const d = aimRef.current;
    if (!d || d.id !== e.pointerId || d.kind !== 'keep') return;
    const p = toTable(e);
    if (p) setGuardX(clamp(p[0], KEEP_MIN, KEEP_MAX));
  };
  const confirmKeep = () => {
    if (!iKeep || sent) return;
    setSent(true);
    onMove?.({ type: 'guard', x: Math.round(clamp(W - guardX, KEEP_MIN, KEEP_MAX) * 10000) / 10000 });
  };
  const pickKey = (e) => {
    const left = e.key === 'ArrowLeft', right = e.key === 'ArrowRight', go = e.key === 'Enter' || e.key === ' ';
    if (!(left || right || go) || sent) return;
    if (iShoot) {
      e.preventDefault();
      if (go) { setSent(true); onMove?.({ type: 'shoot', x: Math.round(spotX * 10000) / 10000, angle: 270, power: 0.85 }); } else setSpotX((x) => clamp(x + (left ? -0.02 : 0.02), SHOT_X_MIN, SHOT_X_MAX));
    } else if (iKeep) {
      e.preventDefault();
      if (go) confirmKeep(); else setGuardX((x) => clamp(x + (left ? -0.02 : 0.02), KEEP_MIN, KEEP_MAX));
    }
  };

  // ---- end of game sound -----------------------------------------------------------------------
  const over = view?.phase === 'over';
  const playedEnd = useRef(over);
  useEffect(() => {
    if (!over || playedEnd.current) return undefined;
    playedEnd.current = true;
    const t = setTimeout(() => {
      if (view.draw) sound('draw');
      else if (friend || view.winner === me) sound('win');
      else if (order.includes(me)) sound('lose');
    }, live ? 300 : 1800);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over]);

  // ---- what to draw ----------------------------------------------------------------------------
  let puck = null, mallets = [], guide = null, pull = null, spotLine = false, crease = false;
  const lv = L.current;
  if (live) {
    const w = lv.world;
    puck = { x: w.puck.x, y: w.puck.y };
    mallets = [{ key: 'b', x: w.m[0].x, y: w.m[0].y, color: colorOf(order[0]) }, { key: 't', x: w.m[1].x, y: w.m[1].y, color: colorOf(order[1]) }];
  } else if (replay) {
    const f = replay.frames[replay.i];
    const [px, py] = fromShot(f[0] / 10000, f[1] / 10000);
    const [kx, ky] = fromShot(f[2] / 10000, f[3] / 10000);
    puck = { x: px, y: py };
    mallets = [{ key: 'k', x: kx, y: ky, color: colorOf(replay.k.keeper) }];
  } else if (cur) {
    if (cur.shooter === me) {
      puck = { x: cur.shot ? cur.shot.x : spotX, y: SPOT_Y };
      spotLine = iShoot && !sent;
      if (aim) {
        const s = shotOf(aim.px, aim.py);
        const r = s.angle * Math.PI / 180;
        const len = 0.15 + s.power * 0.6;
        pull = { x1: puckPos[0], y1: puckPos[1], x2: aim.px, y2: aim.py };
        guide = { x2: puckPos[0] + Math.cos(r) * len, y2: puckPos[1] + Math.sin(r) * len, weak: s.len < MIN_PULL, power: s.power };
      }
      // the keeper waits on the far crease, their spot unknown
      mallets = [{ key: 'k', x: 0.5, y: KEEP_Y, color: colorOf(cur.keeper), ghost: true }];
    } else if (cur.keeper === me) {
      mallets = [{ key: 'k', x: cur.guard ? W - cur.guard.x : guardX, y: H - KEEP_Y, color: colorOf(me) }];
      crease = iKeep && !sent;
      puck = { x: 0.5, y: H - SPOT_Y };
    } else {
      puck = { x: 0.5, y: SPOT_Y };
      mallets = [{ key: 'k', x: 0.5, y: KEEP_Y, color: colorOf(cur.keeper), ghost: true }];
    }
  }

  // ---- words -----------------------------------------------------------------------------------
  let status = '', banner = null, flashText = null;
  if (view) {
    if (over) {
      if (view.leftBy) banner = tx('opponentLeft', { name: nameOf(view.leftBy) });
      else if (view.draw) banner = tx('draw');
      else if (view.winner === me && !friend) banner = tx('youWin');
      else banner = tx('theyWin', { name: nameOf(view.winner) });
    } else if (live) {
      status = friend ? tx('friendHint') : tx('liveHint');
      if (lv.flash) flashText = tx('goalFor', { name: nameOf(lv.flash.scorer) });
    } else if (replay && !cur) {
      if (replay.done) flashText = replay.k.goal ? tx('goal') : replay.k.saved ? tx('saved') : tx('missed');
      if (replay.k.auto?.length) status = tx('timedOut', { name: replay.k.auto.map(nameOf).join(', ') });
    } else if (cur) {
      if (iShoot && !sent) status = aim ? tx('aiming') : tx('yourShot');
      else if (iKeep && !sent) status = tx('yourKeep');
      else if (cur.shotIn && cur.guardIn) status = tx('picksIn');
      else {
        const waitId = !cur.shotIn ? cur.shooter : cur.keeper;
        if (waitId !== me) status = tx('waitingFor', { name: nameOf(waitId) });
      }
    }
  }
  const n = view?.kicksEach || 5;
  const kickNo = Math.floor(kicks.length / 2) + 1;
  const kickLine = !live && view && !over ? (kickNo > n ? tx('sudden') : tx('kickOf', { n: kickNo, total: n })) : '';

  const chip = (id, pos) => {
    if (!id) return null;
    const mine = kicks.filter((k) => k.shooter === id);
    const dots = live ? null : Array.from({ length: Math.max(n, mine.length) }, (_, i) => {
      const k = mine[i];
      return <span key={i} className={`ah-kick${k ? (k.goal ? ' is-goal' : ' is-miss') : ''}`} aria-hidden="true" />;
    });
    const turn = !live && cur && ((cur.shooter === id && !cur.shotIn) || (cur.keeper === id && !cur.guardIn));
    return (
      <div className={`ah-chip ah-${pos} rl-mat rl-wood-dark rl-bevel${turn ? ' is-turn' : ''}`} style={{ '--pc': colorOf(id) }}>
        <span className="ah-chip-dot" aria-hidden="true" />
        <span className="ah-chip-name">{nameOf(id)}</span>
        {dots && <span className="ah-kicks">{dots}</span>}
        <span className="ah-chip-score" aria-label={tx('score')}>{view?.score?.[id] ?? 0}</span>
      </div>
    );
  };

  const endPick = () => { aimRef.current = null; setAim(null); };
  const handlers = live
    ? { onPointerDown: liveDown, onPointerMove: liveMove, onPointerUp: liveUp, onPointerCancel: liveUp, onKeyDown: liveKey }
    : iKeep
      ? { onPointerDown: keepDown, onPointerMove: keepMove, onPointerUp: endPick, onPointerCancel: endPick, onKeyDown: pickKey }
      : { onPointerDown: shootDown, onPointerMove: shootMove, onPointerUp: shootUp, onPointerCancel: endPick, onKeyDown: pickKey };
  const interactive = livePlaying || ((iShoot || iKeep) && !sent && !disabled);

  return (
    <div className={`ah-board${wide ? ' is-wide' : ''}`}>
      {chip(topId, 'top')}
      <div className="ah-meta">
        <span>{live ? tx('firstTo', { n: view?.goals || 5 }) : kickLine}</span>
        {view?.fallback && <span className="ah-note">{tx('fallback')}</span>}
      </div>
      <div className="ah-stage" ref={stageRef}>
        <div className="ah-wrap" style={{ width: svgW, height: svgH }}>
          <svg
            className={`ah-svg${interactive ? ' can-play' : ''}`}
            width={svgW}
            height={svgH}
            viewBox={viewBox}
            role="img"
            aria-label={tx('tableLabel')}
            tabIndex={interactive ? 0 : -1}
            {...handlers}
          >
            <g ref={tableRef} transform={tableTransform}>
              <TableArt uid={uid} />
              {spotLine && <line x1={SHOT_X_MIN} y1={SPOT_Y} x2={SHOT_X_MAX} y2={SPOT_Y} className="ah-spotline" />}
              {crease && <line x1={KEEP_MIN} y1={H - KEEP_Y} x2={KEEP_MAX} y2={H - KEEP_Y} className="ah-spotline" />}
              {puck && <Puck x={puck.x} y={puck.y} />}
              {mallets.map((m) => <Mallet key={m.key} x={m.x} y={m.y} color={m.color} ghost={m.ghost} />)}
              {iShoot && !sent && !aim && puck && <circle cx={puck.x} cy={puck.y} r={PR * 2.2} className="ah-halo" />}
              {pull && (
                <g pointerEvents="none" className={`ah-guide${guide.weak ? ' is-weak' : ''}`}>
                  <line {...pull} className="ah-pull" />
                  <circle cx={pull.x2} cy={pull.y2} r={0.014} className="ah-grip" />
                  <line x1={pull.x1} y1={pull.y1} x2={guide.x2} y2={guide.y2} className="ah-aim" style={{ '--p': guide.power }} />
                </g>
              )}
            </g>
          </svg>
          {flashText && <div key={`${flashText}${lv.flash?.key || lastKick?.n || 0}`} className="ah-flash" role="status">{flashText}</div>}
          {live && lv.paused && !over && <div className="ah-flash is-dim" role="status">{tx('paused')}</div>}
          {banner && <div className="ah-card rl-mat rl-paper" role="status">{banner}</div>}
        </div>
      </div>
      <div className="ah-foot">
        <div className="ah-status" aria-live="polite">{status}</div>
        {iKeep && !sent && <button type="button" className="btn btn-accent ah-confirm" onClick={confirmKeep}>{tx('confirm')}</button>}
      </div>
      {chip(bottomId, 'bottom')}
    </div>
  );
}
