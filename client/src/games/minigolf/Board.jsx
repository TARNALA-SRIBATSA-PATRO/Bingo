import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n/index.js';
import meta from './meta.js';
import { useGameSound } from '../../play/feel/sound';
import { useReal, Sphere, Pit, Sheen, TexturePattern } from '../../play/real';
import { HOLES } from '../../../../games/minigolf/course.js';
import { simulate, BALL_R, CUP_R } from '../../../../games/minigolf/physics.js';
import './Board.css';

const TOAST_MS = 2600;
const JITTER_PX = 14; // finger wobble on lift-off, ignored
const MIN_POWER = 0.03;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const calmMotion = () => {
  try { return document.documentElement.classList.contains('lite') || window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
};
const polyPoints = (pts) => pts.map((p) => p.join(',')).join(' ');

// Course art for one hole: grass around, the green inside a timber rail, slopes, sand, water, cup.
const HoleArt = memo(function HoleArt({ hole, uid, vb }) {
  const h = hole;
  return (
    <g>
      <defs>
        <TexturePattern id={`${uid}-grass`} name="fibre" tile={0.2} base="color-mix(in srgb, var(--ok) 30%, var(--edge))" />
        <TexturePattern id={`${uid}-green`} name="fibre" tile={0.14} base="color-mix(in srgb, var(--ok) 46%, var(--surface-2))" />
        <TexturePattern id={`${uid}-water`} name="water" tile={0.3} base="var(--rl-c-water)" />
        <TexturePattern id={`${uid}-sand`} name="speck" tile={0.12} base="color-mix(in srgb, var(--brass) 55%, var(--ink))" />
        <TexturePattern id={`${uid}-wood`} name="grain" tile={0.3} base="var(--rl-c-wood)" />
      </defs>
      <rect x={vb.x} y={vb.y} width={vb.w} height={vb.h} fill={`url(#${uid}-grass)`} />
      <polygon points={polyPoints(h.outline)} className="mg-rail-shadow" transform="translate(0.008 0.012)" />
      <polygon points={polyPoints(h.outline)} fill={`url(#${uid}-green)`} />
      <polygon points={polyPoints(h.outline)} fill="url(#rl-sheen)" opacity="0.5" />
      {h.ramps.map((r, i) => {
        // depth shading: light on the high side, shade on the low side, chevrons pointing downhill
        const down = r.ay > 0 ? 'down' : 'up';
        const n = Math.max(2, Math.round(r.w / 0.12));
        return (
          <g key={`r${i}`}>
            <rect x={r.x} y={r.y} width={r.w} height={r.h} className={`mg-ramp is-${down}`} />
            {Array.from({ length: n }, (_, k) => {
              const cx = r.x + (k + 0.5) * r.w / n, cy = r.y + r.h / 2, s = 0.03 * (r.ay > 0 ? 1 : -1);
              return <path key={k} d={`M${cx - 0.03} ${cy - s} L${cx} ${cy} L${cx + 0.03} ${cy - s}`} className="mg-chevron" />;
            })}
          </g>
        );
      })}
      {h.sand.map((r, i) => <rect key={`s${i}`} x={r.x} y={r.y} width={r.w} height={r.h} rx={0.05} fill={`url(#${uid}-sand)`} className="mg-sand" />)}
      {h.water.map((r, i) => (
        <g key={`w${i}`}>
          <rect x={r.x} y={r.y} width={r.w} height={r.h} rx={0.02} fill={`url(#${uid}-water)`} />
          <rect x={r.x} y={r.y} width={r.w} height={r.h} rx={0.02} className="mg-water-edge" />
        </g>
      ))}
      {/* tee mat and cup */}
      <rect x={h.tee[0] - 0.05} y={h.tee[1] - 0.035} width={0.1} height={0.07} rx={0.01} className="mg-tee" />
      <circle cx={h.cup[0]} cy={h.cup[1]} r={CUP_R + 0.01} className="mg-cup-lip" />
      <Pit cx={h.cup[0]} cy={h.cup[1]} r={CUP_R} fill="color-mix(in srgb, var(--edge) 70%, #000)" />
      <line x1={h.cup[0]} y1={h.cup[1]} x2={h.cup[0] + 0.05} y2={h.cup[1] + 0.07} className="mg-pin-shadow" />
      <circle cx={h.cup[0]} cy={h.cup[1]} r={0.006} className="mg-pin" />
      {/* timber rail and walls */}
      <polygon points={polyPoints(h.outline)} fill="none" stroke={`url(#${uid}-wood)`} strokeWidth={0.026} strokeLinejoin="round" />
      <polygon points={polyPoints(h.outline)} fill="none" stroke="url(#rl-rim)" strokeWidth={0.026} strokeLinejoin="round" opacity="0.6" />
      {h.walls.map((w, i) => (
        <g key={`wl${i}`}>
          <line x1={w[0] + 0.006} y1={w[1] + 0.01} x2={w[2] + 0.006} y2={w[3] + 0.01} className="mg-wall-shadow" />
          <line x1={w[0]} y1={w[1]} x2={w[2]} y2={w[3]} stroke={`url(#${uid}-wood)`} strokeWidth={0.024} strokeLinecap="round" />
        </g>
      ))}
      {h.posts.map(([x, y, r], i) => <Sphere key={`p${i}`} cx={x} cy={y} r={r} color="var(--rl-c-wood-dark)" />)}
    </g>
  );
});

// The windmill seen from above: a round tower with sails turning over the lanes.
function Mill({ mill, angle }) {
  const arms = [];
  for (let k = 0; k < mill.arms; k++) {
    const a = angle + k * 360 / mill.arms;
    arms.push(
      <g key={k} transform={`rotate(${a} ${mill.cx} ${mill.cy})`}>
        <rect x={mill.cx + mill.hub * 0.6} y={mill.cy - 0.03} width={mill.len - mill.hub * 0.6} height={0.06} rx={0.008} className="mg-sail" />
        <line x1={mill.cx + mill.hub} y1={mill.cy} x2={mill.cx + mill.len} y2={mill.cy} className="mg-spar" />
      </g>,
    );
  }
  return (
    <g className="mg-mill" pointerEvents="none">
      <ellipse cx={mill.cx + 0.02} cy={mill.cy + 0.03} rx={mill.len * 0.95} ry={mill.len * 0.8} fill="url(#rl-contact)" opacity="0.5" />
      {arms}
      <circle cx={mill.cx} cy={mill.cy} r={mill.hub} className="mg-hub" />
      <circle cx={mill.cx} cy={mill.cy} r={mill.hub} fill="url(#rl-dome)" />
    </g>
  );
}

export default function Board({ view, me, players = [], onMove, disabled = false, clockSkew = 0 }) {
  useReal();
  const lang = useLang() === 'hi' ? 'hi' : 'en';
  const tx = useCallback((key, vars) => {
    let s = meta.text[key]?.[lang] ?? meta.text[key]?.en ?? key;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
    return s;
  }, [lang]);
  const uid = useMemo(() => `mg${Math.random().toString(36).slice(2, 8)}`, []);
  const sound = useGameSound();
  const info = (id) => players.find((p) => p.id === id) || { id, name: id, color: 'var(--ink-3)' };
  const nameOf = (id) => (id === me ? tx('you') : info(id).name);
  const holeIdx = view?.hole ?? 0;
  const hole = HOLES[holeIdx] || HOLES[0];
  // crop the view to the hole with a margin of grass
  const vb = useMemo(() => {
    const xs = hole.outline.map((p) => p[0]), ys = hole.outline.map((p) => p[1]);
    const m = 0.06;
    const x = Math.min(...xs) - m, y = Math.min(...ys) - m;
    return { x, y, w: Math.max(...xs) + m - x, h: Math.max(...ys) + m - y };
  }, [hole]);

  // ---- size: as large as fits ----------------------------------------------------------------
  const stageRef = useRef(null);
  const [box, setBox] = useState({ w: 300, h: 400 });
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
  const scale = Math.min(box.w / vb.w, box.h / vb.h);
  const svgW = Math.max(10, Math.floor(vb.w * scale)), svgH = Math.max(10, Math.floor(vb.h * scale));

  // ---- windmill clock ------------------------------------------------------------------------
  const [millAngle, setMillAngle] = useState(0);
  const animRef = useRef(null); // { t0, mill } while a putt is replaying
  useEffect(() => {
    if (!hole.mill || !view) return undefined;
    const period = view.millPeriod || hole.mill.periodMs;
    let raf = 0;
    const tick = () => {
      let a;
      const an = animRef.current;
      if (an) a = an.mill + 360 * (performance.now() - an.t0) / period;
      else {
        const t = Math.max(0, Date.now() + (clockSkew || 0) - (view.clock0 || 0));
        a = (view.millBase || 0) + 360 * (t % period) / period;
      }
      setMillAngle(a % 360);
      if (!calmMotion()) raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [hole, view?.clock0, view?.millBase, view?.millPeriod, clockSkew]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- putt animation (replayed with the same physics as the server) ------------------------
  const shot = view?.lastShot || null;
  const seen = useRef(shot ? shot.n : 0);
  const [anim, setAnim] = useState(null); // { id, x, y }
  const [toast, setToast] = useState(null);
  const [splash, setSplash] = useState(null);
  useEffect(() => {
    if (!shot || shot.n === seen.current) return undefined;
    seen.current = shot.n;
    const msgs = [];
    if (shot.auto) msgs.push(tx('timedOut', { name: nameOf(shot.by) }));
    for (const e of shot.events || []) {
      if (e.type === 'water') msgs.push(tx('water'));
      else if (e.type === 'holed') msgs.push(e.strokes === 1 ? tx('holeInOne', { name: nameOf(shot.by) }) : tx('holed', { name: nameOf(shot.by), n: e.strokes }));
      else if (e.type === 'pickup') msgs.push(tx('pickup', { name: nameOf(shot.by) }));
    }
    const finish = () => {
      if (shot.water) sound('splash');
      if (shot.holed) sound(shot.strokes === 1 ? 'win' : 'drop');
      if (msgs.length) setToast({ text: msgs.join('. '), key: shot.n, bad: !!shot.water });
    };
    sound('tap');
    const h = HOLES[shot.hole];
    if (calmMotion() || !h) { finish(); return undefined; }
    const sim = simulate(h, shot.from[0], shot.from[1], shot.angle, shot.power, shot.mill || 0, { frames: true });
    const fr = sim.frames;
    const fms = sim.frameMs;
    const total = (fr.length - 1) * fms;
    animRef.current = { t0: performance.now(), mill: shot.mill || 0 };
    let raf = 0;
    const t0 = performance.now();
    const tick = (now) => {
      const t = clamp(now - t0, 0, total);
      const i = Math.min(fr.length - 1, Math.floor(t / fms));
      const j = Math.min(fr.length - 1, i + 1);
      const u = clamp((t - i * fms) / fms, 0, 1);
      const x = (fr[i][0] + (fr[j][0] - fr[i][0]) * u) / 10000, y = (fr[i][1] + (fr[j][1] - fr[i][1]) * u) / 10000;
      setAnim({ id: shot.by, x, y, hole: shot.hole });
      if (t < total) raf = requestAnimationFrame(tick);
      else {
        animRef.current = null;
        setAnim(null);
        if (sim.water) { setSplash({ x: sim.water[0], y: sim.water[1], key: shot.n }); setTimeout(() => setSplash(null), 700); }
        finish();
      }
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); animRef.current = null; setAnim(null); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shot?.n]);
  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), TOAST_MS);
    return () => clearTimeout(t);
  }, [toast]);

  // ---- my putt: pull back like a slingshot ----------------------------------------------------
  const myTurn = !!view && view.phase === 'play' && view.turn === me;
  const [sent, setSent] = useState(false);
  const animating = !!anim;
  const canPutt = myTurn && !disabled && !animating && !sent;
  const [drag, setDrag] = useState(null); // { sx, sy, px, py } in course units
  const dragRef = useRef(null);
  const svgRef = useRef(null);
  useEffect(() => { setSent(false); setDrag(null); dragRef.current = null; }, [view?.lastShot?.n, view?.turn, view?.hole]);
  useEffect(() => {
    if (!sent) return undefined;
    const t = setTimeout(() => setSent(false), 4000);
    return () => clearTimeout(t);
  }, [sent]);
  const myBall = view?.balls?.[me];
  const maxPull = Math.min(vb.w, vb.h) * 0.42;
  const toCourse = (e) => {
    const svg = svgRef.current;
    const m = svg?.getScreenCTM();
    if (!m) return null;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    const p = pt.matrixTransform(m.inverse());
    return [p.x, p.y];
  };
  const aimOf = (d) => {
    const dx = d.sx - d.px, dy = d.sy - d.py; // the ball goes opposite to the pull
    const len = Math.hypot(dx, dy);
    let a = Math.atan2(dy, dx) * 180 / Math.PI;
    if (a < 0) a += 360;
    return { angle: Math.round(a * 100) / 100, power: Math.round(clamp(len / maxPull, 0, 1) * 1000) / 1000 };
  };
  const onDown = (e) => {
    if (!canPutt || e.button > 0) return;
    const p = toCourse(e);
    if (!p) return;
    e.preventDefault();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
    dragRef.current = { id: e.pointerId, sx: p[0], sy: p[1], px: p[0], py: p[1], cx: e.clientX, cy: e.clientY };
    setDrag(dragRef.current);
  };
  const onMoveP = (e) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    const p = toCourse(e);
    if (!p) return;
    dragRef.current = { ...d, px: p[0], py: p[1], cx: e.clientX, cy: e.clientY };
    setDrag(dragRef.current);
  };
  const onUp = (e) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    dragRef.current = null;
    setDrag(null);
    let use = d;
    if (Math.hypot(e.clientX - d.cx, e.clientY - d.cy) >= JITTER_PX) { const p = toCourse(e); if (p) use = { ...d, px: p[0], py: p[1] }; }
    const a = aimOf(use);
    if (!canPutt || a.power < MIN_POWER) return;
    setSent(true);
    onMove?.({ type: 'putt', angle: a.angle, power: Math.max(0.02, a.power) });
  };
  // keyboard: arrows aim and set power, Enter putts
  const [keyAim, setKeyAim] = useState(null);
  const onKey = (e) => {
    if (!canPutt || !myBall) return;
    const cur = keyAim || { angle: (Math.atan2(hole.cup[1] - myBall.y, hole.cup[0] - myBall.x) * 180 / Math.PI + 360) % 360, power: 0.4 };
    const st = e.shiftKey ? 0.2 : 2;
    let n = null;
    if (e.key === 'ArrowLeft') n = { ...cur, angle: (cur.angle - st + 360) % 360 };
    else if (e.key === 'ArrowRight') n = { ...cur, angle: (cur.angle + st) % 360 };
    else if (e.key === 'ArrowUp') n = { ...cur, power: clamp(cur.power + 0.03, 0.03, 1) };
    else if (e.key === 'ArrowDown') n = { ...cur, power: clamp(cur.power - 0.03, 0.03, 1) };
    else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setSent(true); setKeyAim(null);
      onMove?.({ type: 'putt', angle: Math.round(cur.angle * 100) / 100, power: Math.round(cur.power * 1000) / 1000 });
      return;
    }
    if (n) { e.preventDefault(); setKeyAim(n); }
  };
  useEffect(() => { setKeyAim(null); }, [view?.turn, view?.lastShot?.n]);

  let guide = null;
  const aim = drag ? aimOf(drag) : keyAim;
  if (aim && canPutt && myBall) {
    const r = aim.angle * Math.PI / 180;
    const len = 0.05 + aim.power * 0.38;
    guide = { x2: myBall.x + Math.cos(r) * len, y2: myBall.y + Math.sin(r) * len, weak: aim.power < MIN_POWER, power: aim.power };
  }

  // ---- status ---------------------------------------------------------------------------------
  const order = view?.players || [];
  let status = '';
  let banner = null;
  if (view) {
    if (view.phase === 'over') {
      const totals = view.totals || {};
      const live = order.filter((p) => !(view.left || []).includes(p));
      const best = live.length ? Math.min(...live.map((p) => totals[p])) : 0;
      const winners = live.filter((p) => totals[p] === best);
      if (live.length === 1 && order.length > 1 && (view.left || []).length) banner = tx('opponentLeft', { name: info(view.left[view.left.length - 1]).name });
      else if (order.length === 1) banner = tx('done');
      else banner = winners.length > 1 ? tx('tie') : winners[0] === me ? tx('youWin') : tx('theyWin', { name: info(winners[0]).name });
    } else if (view.phase === 'between' && !animating) banner = tx('nextHole');
    if (animating) status = tx('rolling');
    else if (view.phase === 'play' && view.turn) {
      if (myTurn) status = drag ? tx('aiming') : tx('yourPutt');
      else status = info(view.turn).isBot ? tx('thinking', { name: info(view.turn).name }) : tx('theirPutt', { name: nameOf(view.turn) });
    }
  }
  const showCard = !!view && (view.phase === 'over' || (view.phase === 'between' && !animating));

  const balls = order.map((id) => {
    const b = view?.balls?.[id];
    if (!b) return null;
    if (anim && anim.id === id && anim.hole === holeIdx) return { id, x: anim.x, y: anim.y, moving: true };
    if (b.done) return null;
    return { id, x: b.x, y: b.y };
  }).filter(Boolean);
  // the player to move is drawn last (on top)
  balls.sort((a, b) => (a.id === view?.turn) - (b.id === view?.turn));

  return (
    <div className="mg-board">
      <div className="mg-head">
        <span className="mg-hole rl-mat rl-wood-dark rl-bevel"><b>{tx('hole', { n: holeIdx + 1, total: view?.holes || 9 })}</b> <span>{hole.name[lang] || hole.name.en}</span></span>
        <span className="mg-par">{tx('par', { n: hole.par })}</span>
      </div>
      <ul className="mg-players" aria-label={tx('scorecard')}>
        {order.map((id) => {
          const p = info(id);
          const b = view?.balls?.[id];
          const gone = (view?.left || []).includes(id);
          return (
            <li key={id} className={`mg-chip rl-mat rl-wood-dark rl-bevel${view?.turn === id ? ' is-turn' : ''}${gone ? ' is-gone' : ''}`} style={{ '--pc': p.color || 'var(--ink-3)' }}>
              <span className="mg-chip-dot" aria-hidden="true" />
              <span className="mg-chip-name">{nameOf(id)}</span>
              <span className="mg-chip-num" title={tx('strokes', { n: b?.strokes ?? 0 })}>{b?.strokes ?? 0}</span>
              <span className="mg-chip-total">{tx('total', { n: view?.totals?.[id] ?? 0 })}</span>
            </li>
          );
        })}
      </ul>
      <div className="mg-stage" ref={stageRef}>
        <div className="mg-wrap" style={{ width: svgW, height: svgH }}>
          <svg
            ref={svgRef}
            className={`mg-svg${canPutt ? ' can-aim' : ''}`}
            width={svgW}
            height={svgH}
            viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
            role="img"
            aria-label={tx('courseLabel')}
            tabIndex={canPutt ? 0 : -1}
            onKeyDown={onKey}
            onPointerDown={onDown}
            onPointerMove={onMoveP}
            onPointerUp={onUp}
            onPointerCancel={() => { dragRef.current = null; setDrag(null); }}
          >
            <HoleArt hole={hole} uid={uid} vb={vb} />
            {splash && <circle key={splash.key} cx={splash.x} cy={splash.y} r={0.05} className="mg-splash" />}
            {balls.map((b) => (
              <g key={b.id} className={`mg-ball${b.id === view?.turn ? ' is-turn' : ''}`}>
                {b.id === view?.turn && !b.moving && canPutt && <circle cx={b.x} cy={b.y} r={BALL_R * 2} className="mg-halo" />}
                <Sphere cx={b.x} cy={b.y} r={BALL_R} color={info(b.id).color || 'var(--ink)'} />
              </g>
            ))}
            {hole.mill && <Mill mill={hole.mill} angle={millAngle} />}
            {guide && (
              <g className={`mg-guide${guide.weak ? ' is-weak' : ''}`} pointerEvents="none">
                {drag && <line x1={drag.sx} y1={drag.sy} x2={drag.px} y2={drag.py} className="mg-pull" />}
                {drag && <circle cx={drag.px} cy={drag.py} r={0.012} className="mg-grip" />}
                <line x1={myBall.x} y1={myBall.y} x2={guide.x2} y2={guide.y2} className="mg-aim" style={{ '--p': guide.power }} />
                <circle cx={guide.x2} cy={guide.y2} r={0.01} className="mg-aim-tip" />
              </g>
            )}
          </svg>
          {toast && <div key={toast.key} className={`mg-toast${toast.bad ? ' is-bad' : ''}`} role="status">{toast.text}</div>}
          {showCard && (
            <div className="mg-card rl-mat rl-paper" role="status">
              {banner && <div className="mg-card-title">{banner}</div>}
              <table>
                <thead><tr><th />{(view.pars || []).slice(0, view.holes).map((p, i) => <th key={i}>{i + 1}</th>)}<th>{tx('total', { n: '' }).trim()}</th></tr></thead>
                <tbody>
                  {order.map((id) => (
                    <tr key={id}><th>{nameOf(id)}</th>{Array.from({ length: view.holes }, (_, i) => <td key={i}>{view.scores?.[id]?.[i] ?? ''}</td>)}<td><b>{view.totals?.[id] ?? 0}</b></td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
      <div className="mg-status" aria-live="polite">{status}</div>
    </div>
  );
}
