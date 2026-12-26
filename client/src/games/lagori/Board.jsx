import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n/index.js';
import { simulate, spotError, quantizePos, speedOf } from '../../../../games/lagori/index.js';
import meta from './meta.js';
import { useGameSound, useViewSound } from '../../play/feel/sound';
import { useReal, Sphere, TexturePattern } from '../../play/real';
import './Board.css';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const fmt = (s, vars) => s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] == null ? m : String(vars[k])));
const calm = () =>
  typeof window !== 'undefined' &&
  (document.documentElement.classList.contains('lite') || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
const M = 0.6; // margin around the court in the drawing (m): the wall
const STONE_C = ['var(--bad)', 'var(--brass)', 'var(--info)', 'var(--ok)', 'var(--bad)', 'var(--brass)', 'var(--info)'];
const TEAM_C = ['var(--brass)', 'var(--info)'];
const PULL_FULL = 5; // metres of pull for full power

// Seen from above with a little lean, so the stack shows its layers.
function Stack({ x, y, n, total, shake }) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const r = 0.36 - (i / Math.max(1, total)) * 0.13;
    const cy = y - i * 0.075;
    out.push(
      <g key={i}>
        <ellipse cx={x} cy={cy + 0.03} rx={r} ry={r * 0.55} className="lg-stone-edge" />
        <ellipse cx={x} cy={cy} rx={r} ry={r * 0.55} style={{ fill: STONE_C[i % STONE_C.length] }} className="lg-stone" />
        <ellipse cx={x} cy={cy} rx={r} ry={r * 0.55} fill="url(#lg-stonetex)" opacity="0.55" />
        <ellipse cx={x - r * 0.25} cy={cy - r * 0.18} rx={r * 0.45} ry={r * 0.18} className="lg-stone-lit" />
      </g>,
    );
  }
  return (
    <g className={shake ? 'lg-stack lg-shake' : 'lg-stack'} key={shake || 's'}>
      <ellipse cx={x + 0.08} cy={y + 0.12} rx={0.45} ry={0.24} fill="url(#rl-contact)" />
      {n === 0 && <ellipse cx={x} cy={y} rx={0.36} ry={0.2} className="lg-stack-base" />}
      {out}
    </g>
  );
}

// A player from above: shadow, shoulders in their colour, head; a ring in the team colour.
function Person({ x, y, color, team, hit, active, label, run }) {
  return (
    <g className={`lg-person${hit ? ' lg-hit' : ''}${active ? ' lg-active' : ''}${run ? ' lg-run' : ''}`} style={{ transform: `translate(${x}px, ${y}px)` }} aria-label={label}>
      <ellipse cx={0.1} cy={0.14} rx={0.46} ry={0.3} fill="url(#rl-contact)" />
      <circle r={0.5} className="lg-ring" style={{ stroke: TEAM_C[team] }} />
      <circle cx={-0.36} cy={0.1} r={0.09} className="lg-hand" />
      <circle cx={0.36} cy={0.1} r={0.09} className="lg-hand" />
      <ellipse rx={0.34} ry={0.19} style={{ fill: color }} className="lg-shoulders" />
      <ellipse rx={0.34} ry={0.19} fill="url(#rl-sheen)" />
      <ellipse cy={-0.02} rx={0.13} ry={0.14} className="lg-head" />
      <ellipse cx={-0.03} cy={-0.06} rx={0.07} ry={0.05} fill="url(#rl-spec)" />
    </g>
  );
}

export default function Board({ view, me, players = [], onMove, disabled = false, deadline: deadlineProp }) {
  useReal();
  const lang = useLang();
  const txt = meta.text[lang] || meta.text.en;
  const svgRef = useRef(null);
  const [drag, setDrag] = useState(null);
  const dragRef = useRef(null);
  const [aim, setAim] = useState({ angle: 0, power: 0.6, touched: false });
  const [now, setNow] = useState(() => Date.now());
  const [anim, setAnim] = useState(null); // { n, t }
  const [doneN, setDoneN] = useState(null);
  const [hint, setHint] = useState(null);
  const seen = useRef(null);
  const sound = useGameSound();

  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  const colorOf = useCallback((id) => byId[id]?.color || 'var(--ink-2)', [byId]);
  const nameOf = (id) => (id === me ? txt.you : byId[id]?.name || '?');

  const g = view?.geo;
  const myTurn = !!view && !disabled && view.actor === me && ['knock', 'hit', 'place'].includes(view.phase);
  const throwing = myTurn && view.phase !== 'place';
  const placing = myTurn && view.phase === 'place';
  const origin = !view ? null : view.phase === 'knock' ? view.pos?.[view.actor] || { x: 6, y: g.throwY } : view.origin;
  const lim = view?.phase === 'knock' ? g?.knockAngle || 60 : 180;

  useEffect(() => { setAim((a) => ({ ...a, angle: 0, touched: false })); setHint(null); dragRef.current = null; setDrag(null); }, [view?.phase, view?.actor]);

  useEffect(() => {
    if (!view || !['knock', 'hit', 'place'].includes(view.phase)) return undefined;
    const id = setInterval(() => setNow(Date.now()), 250);
    setNow(Date.now());
    return () => clearInterval(id);
  }, [view?.phase, view?.deadline]); // eslint-disable-line react-hooks/exhaustive-deps

  // Ball animation: a throw the first time it appears, at its real pace (a little faster).
  const lt = view?.lastThrow || null;
  const ltRef = useRef(lt);
  ltRef.current = lt;
  const ltN = lt?.n ?? null;
  useEffect(() => {
    const l = ltRef.current;
    if (!l) { if (seen.current === null) seen.current = new Set(); return undefined; }
    if (seen.current === null) { seen.current = new Set([l.n]); setDoneN(l.n); return undefined; }
    if (seen.current.has(l.n)) return undefined;
    seen.current.add(l.n);
    sound('strike');
    const land = () => {
      if (l.hitId) sound('foul');
      else if (l.k > 0) sound('capture');
      else sound('thunk');
    };
    const T = l.path[l.path.length - 1]?.[2] || 0;
    if (calm() || T <= 0) { land(); setAnim(null); setDoneN(l.n); return undefined; }
    const t0 = performance.now();
    let raf = 0;
    let knocked = false;
    const kAt = (l.events.find((e) => e.k) || {}).t;
    const tick = (tm) => {
      const t = ((tm - t0) / 1000) / 0.75;
      if (kAt != null && !knocked && t >= kAt) { knocked = true; sound('capture'); }
      setAnim({ n: l.n, t: Math.min(t, T) });
      if (t < T) raf = requestAnimationFrame(tick);
      else { if (!l.k) land(); else if (l.hitId) sound('foul'); setAnim(null); setDoneN(l.n); }
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); setAnim(null); setDoneN(l.n); };
  }, [ltN]); // eslint-disable-line react-hooks/exhaustive-deps

  useViewSound(view, (p, v, play) => {
    if (v.lastPlace && v.lastPlace.n !== p.lastPlace?.n && v.round === p.round) play('place');
    if (p.phase !== 'over' && v.phase === 'over') {
      const mine = v.team?.[me];
      if (mine != null && (v.winners || []).includes(me)) play('win');
    } else if (v.roundEnd === 'lagori' && p.roundEnd !== 'lagori') play('goal');
    else if (v.actor === me && p.actor !== me) play('turn');
  });

  // Pointer -> court metres through the svg's own transform, so the point is exactly under the finger.
  const toCourt = (e) => {
    const svg = svgRef.current;
    const m = svg?.getScreenCTM();
    if (!m) return null;
    const p = svg.createSVGPoint();
    p.x = e.clientX; p.y = e.clientY;
    const q = p.matrixTransform(m.inverse());
    return { x: q.x, y: q.y };
  };
  const aimFrom = (d, x, y) => {
    let dx = d.x - x, dy = d.y - y; // pull back: throw the other way
    const len = Math.hypot(dx, dy);
    let angle = (Math.atan2(dx, -dy) * 180) / Math.PI;
    angle = clamp(angle, -lim, lim);
    return { angle, power: clamp(0.15 + 0.85 * (len / PULL_FULL), 0.15, 1), len };
  };
  const send = (a) => {
    if (!throwing) return;
    onMove?.({ type: 'throw', angle: Math.round(a.angle * 10) / 10, power: Math.round(a.power * 100) / 100 });
  };
  const onDown = (e) => {
    if (!myTurn || e.button > 0) return;
    const p = toCourt(e);
    if (!p) return;
    e.preventDefault();
    if (placing) {
      const x = quantizePos(p.x), y = quantizePos(p.y);
      const others = Object.entries(view.pos || {}).filter(([id]) => id !== me && view.team[id] === view.attack).map(([, q]) => q);
      if (spotError(x, y, view.origin, others)) { setHint({ x, y, at: Date.now() }); sound('tap'); return; }
      setHint(null);
      onMove?.({ type: 'place', x, y });
      return;
    }
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
    dragRef.current = { id: e.pointerId, x: p.x, y: p.y, cx: p.x, cy: p.y };
    setDrag(dragRef.current);
  };
  const onMoveP = (e) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    const p = toCourt(e);
    if (!p) return;
    dragRef.current = { ...d, cx: p.x, cy: p.y };
    setDrag(dragRef.current);
    const a = aimFrom(d, p.x, p.y);
    if (a.len > 0.25) setAim({ angle: a.angle, power: a.power, touched: true });
  };
  const onUp = (e) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    const p = toCourt(e) || { x: d.cx, y: d.cy };
    // throw what the player was looking at: a finger wobbles as it lifts
    const near = Math.hypot(p.x - d.cx, p.y - d.cy) < 0.35;
    const a = aimFrom(d, near ? d.cx : p.x, near ? d.cy : p.y);
    dragRef.current = null;
    setDrag(null);
    if (a.len > 0.6) { setAim({ angle: a.angle, power: a.power, touched: true }); send(a); }
  };
  const onCancel = () => { dragRef.current = null; setDrag(null); };
  const onKey = (e) => {
    if (!throwing) return;
    let { angle, power } = aim;
    const step = e.shiftKey ? 5 : 1.5;
    if (e.key === 'ArrowLeft') angle -= step;
    else if (e.key === 'ArrowRight') angle += step;
    else if (e.key === 'ArrowUp') power += 0.05;
    else if (e.key === 'ArrowDown') power -= 0.05;
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); send(aim); return; }
    else return;
    e.preventDefault();
    setAim({ angle: clamp(angle, -lim, lim), power: clamp(power, 0.15, 1), touched: true });
  };

  // Aim guide: the first 4 m of the throw in still air (no hand shake), to the first contact.
  const guide = useMemo(() => {
    if (!throwing || !aim.touched || !origin) return null;
    const targets = view.phase === 'hit' ? Object.entries(view.pos || {}).filter(([id]) => view.team[id] === view.attack).map(([id, q]) => ({ id, x: q.x, y: q.y })) : [];
    const sim = simulate(origin.x, origin.y, aim.angle, speedOf(aim.power), { stack: view.phase === 'knock', players: targets });
    const out = [[origin.x, origin.y]];
    let left = 4;
    for (let i = 1; i < sim.path.length && left > 0; i++) {
      const [ax, ay] = out[out.length - 1], [bx, by] = sim.path[i];
      const d = Math.hypot(bx - ax, by - ay);
      if (d >= left) { out.push([ax + ((bx - ax) * left) / d, ay + ((by - ay) * left) / d]); break; }
      out.push([bx, by]);
      left -= d;
    }
    return out.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ');
  }, [throwing, aim, origin?.x, origin?.y, view?.phase, view?.pos]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!view || !g) return null;

  const deadline = deadlineProp ?? view.deadline;
  const live = ['knock', 'hit', 'place'].includes(view.phase);
  const secsLeft = live && deadline ? Math.max(0, Math.ceil((deadline - now) / 1000)) : null;
  const timeFrac = secsLeft != null && view.turnMs ? clamp((deadline - now) / view.turnMs, 0, 1) : 0;

  const flying = anim && lt && anim.n === lt.n ? anim : null;
  let ballAt = null;
  if (flying) {
    const P = lt.path;
    let i = 0;
    while (i < P.length - 2 && P[i + 1][2] < flying.t) i++;
    const a = P[i], b = P[Math.min(P.length - 1, i + 1)];
    const f = b[2] > a[2] ? clamp((flying.t - a[2]) / (b[2] - a[2]), 0, 1) : 1;
    ballAt = { x: a[0] + (b[0] - a[0]) * f, y: a[1] + (b[1] - a[1]) * f };
  } else if (view.phase === 'knock' && origin) {
    ballAt = { x: origin.x + 0.3, y: origin.y - 0.25 };
  } else if (view.ball) {
    ballAt = { x: view.ball.x, y: view.ball.y };
  }
  // While a knock is in flight the stack still shows whole until the ball reaches it.
  const knockT = lt && lt.k ? (lt.events.find((e) => e.k) || {}).t : null;
  const preKnock = flying && knockT != null && flying.t < knockT;
  const standing = preKnock ? view.standing + lt.k : view.standing;
  const scatter = preKnock ? [] : view.scatter || [];
  const hitShown = lt && lt.hitId && doneN === lt.n && !flying && (view.phase === 'watch' || view.phase === 'over') ? lt.hitId : null;
  const att = view.attack, def = 1 - att;
  const activeIds = view.players.filter((id) => view.active?.[id] !== false);
  const defenders = activeIds.filter((id) => view.team[id] === def);

  // Defenders: the thrower at the ball, the rest out wide; behind the stack while the attackers knock.
  const defPos = {};
  defenders.forEach((id, k) => {
    if (view.phase === 'knock' || (view.phase === 'watch' && view.after === 'knock')) defPos[id] = { x: k % 2 ? 8 : 4, y: 2.6 };
    else if (view.phase === 'hit' && view.actor === id && view.origin) defPos[id] = { x: view.origin.x, y: view.origin.y + 0.45 };
    else defPos[id] = { x: k % 2 ? g.W - 0.9 : 0.9, y: g.D - 0.9 - k * 0.2 };
  });

  // Status
  let status;
  const vEnd = view.roundEnd;
  if (view.phase === 'over') status = view.draw ? txt.draw : (view.winners || []).includes(me) ? txt.youWin : txt.over;
  else if (flying) status = txt.rolling;
  else if (view.phase === 'watch' && vEnd) status = vEnd === 'lagori' ? txt.lagori : vEnd === 'hit' ? fmt(txt.hit, { name: nameOf(lt?.hitId) }) : txt.standing;
  else if (view.phase === 'watch' && lt) status = lt.kind === 'knock' ? (lt.k ? fmt(txt.knocked, { n: lt.k }) : txt.missed) : txt.dodged;
  else if (myTurn) status = view.phase === 'knock' ? txt.yourKnock : view.phase === 'hit' ? txt.yourHit : txt.yourPlace;
  else if (view.phase === 'knock') status = fmt(txt.knocking, { name: nameOf(view.actor) });
  else if (view.phase === 'hit') status = fmt(txt.hitting, { name: nameOf(view.actor) });
  else if (view.phase === 'place') status = fmt(txt.placing, { name: nameOf(view.actor) });
  else status = txt.rolling;
  if (hint && placing && now - hint.at < 2500) status = txt.badSpot;

  const [hmin, hmax] = g.hide;
  const vb = `${-M} ${-M} ${g.W + 2 * M} ${g.D + 2 * M}`;
  const winner = view.phase === 'over' && (view.winners || []).includes(me);
  const stackY = g.stack.y;

  return (
    <div className={`lg${myTurn ? ' lg-myturn' : ''}`}>
      <div className="lg-top">
        {[0, 1].map((t) => (
          <div key={t} className={`lg-team${t === att ? ' lg-att' : ''}`} style={{ '--team': TEAM_C[t] }}>
            <span className="lg-team-tag">{t === att ? txt.attack : txt.defend}</span>
            <span className="lg-team-names">
              {view.players.filter((id) => view.team[id] === t).map((id) => (
                <span key={id} className={`lg-tname${view.active?.[id] === false ? ' lg-gone' : ''}${view.actor === id && live ? ' lg-now' : ''}`}>
                  <i className="lg-dot" style={{ background: colorOf(id) }} />{nameOf(id)}
                </span>
              ))}
            </span>
            <b className="lg-score">{view.scores[t]}</b>
          </div>
        ))}
      </div>

      <div
        className={`lg-field${drag ? ' lg-dragging' : ''}`}
        tabIndex={throwing ? 0 : -1}
        aria-label={txt.fieldLabel}
        onPointerDown={onDown}
        onPointerMove={onMoveP}
        onPointerUp={onUp}
        onPointerCancel={onCancel}
        onLostPointerCapture={onCancel}
        onKeyDown={onKey}
      >
        <svg ref={svgRef} className="lg-court" viewBox={vb} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <defs>
            <TexturePattern id="lg-floor" name="stone" tile={3} base="color-mix(in srgb, var(--brass) 34%, var(--surface-2))" />
            <TexturePattern id="lg-wall" name="grain" tile={2.5} base="var(--rl-c-wood-dark)" />
            <TexturePattern id="lg-stonetex" name="stone" tile={0.8} />
            <TexturePattern id="lg-cloth" name="fibre" tile={0.4} base="color-mix(in srgb, var(--bad) 55%, var(--brass))" />
          </defs>
          <rect x={-M} y={-M} width={g.W + 2 * M} height={g.D + 2 * M} rx={0.3} fill="url(#lg-wall)" />
          <rect x={-M} y={-M} width={g.W + 2 * M} height={g.D + 2 * M} rx={0.3} fill="url(#rl-sheen)" />
          <rect x={0} y={0} width={g.W} height={g.D} fill="url(#lg-floor)" className="lg-floor" />
          <rect x={0} y={0} width={g.W} height={g.D} className="lg-floor-shade" />
          {/* chalk: the circle around the stack and the throw line */}
          <circle cx={g.stack.x} cy={stackY} r={g.chalkR} className="lg-chalk" />
          <line x1={1} y1={g.throwY} x2={g.W - 1} y2={g.throwY} className="lg-chalk" />
          {placing && (
            <g className="lg-ring-zone">
              <path
                d={`M${g.stack.x - hmax},${stackY} a${hmax},${hmax} 0 1 0 ${2 * hmax},0 a${hmax},${hmax} 0 1 0 ${-2 * hmax},0 Z M${g.stack.x - hmin},${stackY} a${hmin},${hmin} 0 1 1 ${2 * hmin},0 a${hmin},${hmin} 0 1 1 ${-2 * hmin},0 Z`}
                fillRule="evenodd"
                className="lg-zone"
              />
              {view.origin && <circle cx={view.origin.x} cy={view.origin.y} r={g.hideFromBall} className="lg-nozone" />}
            </g>
          )}
          {/* obstacles: the neem tree, the well, the water pots */}
          {g.obstacles.map((o) => (
            <g key={o.id} className={`lg-ob lg-ob-${o.id}`}>
              <ellipse cx={o.x + o.r * 0.25} cy={o.y + o.r * 0.35} rx={o.r * 1.15} ry={o.r * 0.9} fill="url(#rl-contact)" />
              {o.id === 'well' ? (
                <>
                  <circle cx={o.x} cy={o.y} r={o.r} className="lg-well-rim" />
                  <circle cx={o.x} cy={o.y} r={o.r} fill="url(#lg-stonetex)" opacity="0.6" />
                  <circle cx={o.x} cy={o.y} r={o.r * 0.68} className="lg-well-water" />
                  <circle cx={o.x} cy={o.y} r={o.r} fill="url(#rl-sheen)" />
                </>
              ) : o.id === 'tree' ? (
                <>
                  <circle cx={o.x} cy={o.y} r={o.r} className="lg-trunk" />
                  <circle cx={o.x} cy={o.y} r={o.r} fill="url(#rl-dome)" />
                </>
              ) : (
                <>
                  {[[-0.16, 0.08], [0.17, 0.1], [0, -0.14]].map(([dx, dy], i) => (
                    <g key={i}>
                      <circle cx={o.x + dx} cy={o.y + dy} r={o.r * 0.55} className="lg-pot" />
                      <circle cx={o.x + dx} cy={o.y + dy} r={o.r * 0.55} fill="url(#rl-dome)" />
                      <circle cx={o.x + dx} cy={o.y + dy} r={o.r * 0.2} className="lg-pot-mouth" />
                    </g>
                  ))}
                </>
              )}
            </g>
          ))}
          {scatter.map((s) => (
            <g key={`${view.round}-${s.i}`} className="lg-scatter" style={{ '--fx': `${g.stack.x - s.x}px`, '--fy': `${stackY - s.y}px` }}>
              <g transform={`rotate(${s.r} ${s.x} ${s.y})`}>
                <ellipse cx={s.x} cy={s.y + 0.03} rx={0.26} ry={0.17} className="lg-stone-edge" />
                <ellipse cx={s.x} cy={s.y} rx={0.26} ry={0.17} style={{ fill: STONE_C[s.i % STONE_C.length] }} className="lg-stone" />
                <ellipse cx={s.x} cy={s.y} rx={0.26} ry={0.17} fill="url(#lg-stonetex)" opacity="0.55" />
              </g>
            </g>
          ))}
          <Stack x={g.stack.x} y={stackY} n={standing} total={g.stones} shake={!preKnock && lt?.k && doneN === lt?.n ? lt.n : 0} />
          {/* the tree's canopy throws shade over everything under it */}
          {g.obstacles.filter((o) => o.id === 'tree').map((o) => <circle key="canopy" cx={o.x + 0.4} cy={o.y + 0.5} r={2.1} className="lg-canopy" />)}
          {Object.entries(view.pos || {}).map(([id, p]) => (
            <Person key={id} x={p.x} y={p.y} color={colorOf(id)} team={view.team[id]} hit={hitShown === id}
              active={view.actor === id && live} label={nameOf(id)} run={view.phase !== 'knock'} />
          ))}
          {defenders.map((id) => (
            <Person key={id} x={defPos[id].x} y={defPos[id].y} color={colorOf(id)} team={def} active={view.actor === id && live} label={nameOf(id)} run />
          ))}
          {guide && <polyline className="lg-guide" points={guide} />}
          {flying && (() => {
            const P = lt.path;
            const pts = [];
            for (const p of P) { if (p[2] > flying.t) break; pts.push(`${p[0]},${p[1]}`); }
            pts.push(`${ballAt.x},${ballAt.y}`);
            return <polyline className="lg-trail" points={pts.join(' ')} />;
          })()}
          {ballAt && <Sphere cx={ballAt.x} cy={ballAt.y} r={0.2} color="color-mix(in srgb, var(--bad) 55%, var(--brass))" className="lg-ball" />}
          {hitShown && view.pos?.[hitShown] && <circle cx={view.pos[hitShown].x} cy={view.pos[hitShown].y} r={0.6} className="lg-burst" />}
          {drag && <line x1={drag.x} y1={drag.y} x2={drag.cx} y2={drag.cy} className="lg-pull" />}
          {drag && <circle cx={drag.x} cy={drag.y} r={0.18} className="lg-pull-dot" />}
          {hint && placing && <circle key={hint.at} cx={hint.x} cy={hint.y} r={0.35} className="lg-bad" />}
        </svg>
        {secsLeft != null && (
          <div className="lg-timer" role="timer" aria-label={fmt(txt.seconds, { s: secsLeft })}>
            <span style={{ transform: `scaleX(${timeFrac})` }} className={secsLeft <= 3 ? 'lg-timer-low' : ''} />
          </div>
        )}
        <div className="lg-hud">
          <span className="lg-chip">{fmt(txt.round, { r: view.round, n: view.rounds })}</span>
          {view.phase === 'knock' || (view.phase === 'watch' && view.after === 'knock')
            ? <span className="lg-chip">{fmt(txt.throws, { n: view.throwsLeft })}</span>
            : view.toPlace > 0 && view.phase !== 'over' ? <span className="lg-chip">{fmt(txt.toPlace, { n: view.toPlace })}</span> : null}
        </div>
        {throwing && aim.touched && (
          <div className="lg-power" aria-hidden="true">
            <span>{txt.power}</span>
            <i><b style={{ transform: `scaleX(${aim.power})` }} /></i>
          </div>
        )}
        {winner && <div className="lg-cele" aria-hidden="true"><span>{txt.youWin}</span></div>}
      </div>

      <p className="lg-status" aria-live="polite">{status}</p>
    </div>
  );
}

