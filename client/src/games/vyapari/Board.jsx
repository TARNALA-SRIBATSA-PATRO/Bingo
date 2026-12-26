// Vyapari board. A printed board on a wooden frame (inline SVG) that zooms and pans, with the current
// token kept in view; metal tokens hop square by square; wooden shops and malls sit on the colour
// bands; event cards turn over (Flip3D); title deeds, trades and your squares open in sheets.
// Rules live in games/vyapari; the board validates moves with the same module before sending them.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n';
import meta from './meta.js';
import game, {
  SQUARES, OWNABLE, FINE, MIN_BID_STEP, MALL, rentFor, mortgageValue, unmortgageCost, regionBuilt,
} from '../../../../games/vyapari/index.js';
import { useGameSound, useViewSound } from '../../play/feel/sound';
import { withBuzz } from '../../play/feel/buzz';
import { useReal, Dice3D, Flip3D, TexturePattern, Sheen, hopAlong, liftAndPlace, calm } from '../../play/real';
import { RECTS, squareAt, tokenSpot, Engraved, IconSvg, Token, TokenSvg, Buildings, iconKey, CORNER } from './art.jsx';
import { useStableBox } from '../../play/stableBox.js';
import './Board.css';

const FALLBACK = ['var(--bad)', 'var(--info)', 'var(--ok)', 'var(--brass)', 'color-mix(in srgb, var(--info) 55%, var(--bad))', 'color-mix(in srgb, var(--ok) 55%, var(--info))'];
const colorOf = (p, k) => (typeof p?.color === 'string' && p.color.includes('var(') ? p.color : p?.color?.solid) || FALLBACK[k % FALLBACK.length];
const fill = (s, vars) => String(s).replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
const ZMIN = 1, ZMAX = 3.2;
const clampN = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export default function Board({ view, me, players = [], onMove, disabled = false, deadline, clockSkew = 0 }) {
  useReal();
  const lang = useLang() === 'hi' ? 'hi' : 'en';
  const T = useCallback((k, vars = {}) => fill(meta.text[k]?.[lang] ?? meta.text[k]?.en ?? k, vars), [lang]);
  const sqName = useCallback((i) => { const q = SQUARES[i]; const m = meta.squares[q.key]; return m ? m[lang] || m.en : ''; }, [lang]);
  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  const order = view?.players || [];
  const seatOf = useCallback((pid) => Math.max(0, order.indexOf(pid)), [order]);
  const colorFor = useCallback((pid) => colorOf(byId[pid], seatOf(pid)), [byId, seatOf]);
  const nameOf = useCallback((pid) => (pid == null ? '' : pid === me ? T('you') : byId[pid]?.name || '?'), [me, byId, T]);
  const rawSound = useGameSound();
  const sound = useMemo(() => withBuzz(rawSound), [rawSound]);

  // ---- viewport: square board area, zoom and pan ------------------------------------------------
  const viewRef = useRef(null);
  // The action panel keeps its tallest height so the board above it does not resize between turns.
  const panelRef = useRef(null);
  useStableBox(panelRef, view?.phase === 'over');
  const [S, setS] = useState(0);
  const [cam, setCam] = useState({ z: 1, tx: 0, ty: 0, anim: false });
  const camRef = useRef(cam);
  camRef.current = cam;
  const touched = useRef(0);
  const inited = useRef(false);
  useLayoutEffect(() => {
    const el = viewRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => {
      const w = Math.floor(el.clientWidth);
      if (w > 0) setS(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // Keep the same part of the board in view when the board is resized.
  const prevS = useRef(0);
  useLayoutEffect(() => {
    const old = prevS.current;
    prevS.current = S;
    if (!old || !S || old === S) return;
    const f = S / old;
    setCam((c) => ({ z: c.z, tx: clampN(c.tx * f, S - S * c.z, 0), ty: clampN(c.ty * f, S - S * c.z, 0), anim: false }));
  }, [S]);
  const clampCam = useCallback((c, size = S) => {
    const z = clampN(c.z, ZMIN, ZMAX);
    return { ...c, z, tx: clampN(c.tx, size - size * z, 0), ty: clampN(c.ty, size - size * z, 0) };
  }, [S]);
  // Zoom so square names are at least 12 px, centred on a board point (bx, by).
  const readableZ = clampN((0.78 * 1000) / Math.max(1, S), ZMIN, ZMAX);
  const centreOn = useCallback((bx, by, z = camRef.current.z) => {
    const k = (S * z) / 1000;
    setCam(clampCam({ z, tx: S / 2 - bx * k, ty: S / 2 - by * k, anim: true }));
  }, [S, clampCam]);

  const turnPos = view ? view.pos[view.turn] ?? view.pos[me] ?? 0 : 0;
  useEffect(() => {
    if (!view || S < 50) return;
    if (!inited.current) {
      inited.current = true;
      // Big screens start on the whole board; phones start zoomed in on your token.
      if (S >= 560) setCam({ z: 1, tx: 0, ty: 0, anim: false });
      else { const p = tokenSpot(view.pos[me] ?? 0); centreOn(p[0], p[1], readableZ); }
    }
  }, [S]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep the moving token in view (unless the player panned in the last few seconds).
  const moveSeq = view?.lastMove?.seq ?? 0;
  useEffect(() => {
    if (!view || camRef.current.z <= 1.02) return;
    if (Date.now() - touched.current < 4000) return;
    const to = view.lastMove ? view.lastMove.to : turnPos;
    const p = tokenSpot(to);
    centreOn(p[0], p[1]);
  }, [moveSeq, view?.turn]); // eslint-disable-line react-hooks/exhaustive-deps

  // Pointer handling: one finger pans, two pinch, a tap opens the square under the finger.
  const ptrs = useRef(new Map());
  const gesture = useRef(null);
  const [sheet, setSheet] = useState(null); // { kind: 'deed', sq } | { kind: 'mine' } | { kind: 'trade', ... }
  const toBoard = (clientX, clientY) => {
    const el = viewRef.current;
    const r = el.getBoundingClientRect();
    const c = camRef.current;
    const k = (S * c.z) / 1000;
    return [(clientX - r.left - el.clientLeft - c.tx) / k, (clientY - r.top - el.clientTop - c.ty) / k];
  };
  const onPointerDown = (e) => {
    if (e.button !== undefined && e.button > 0) return;
    viewRef.current.setPointerCapture?.(e.pointerId);
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const c = camRef.current;
    if (ptrs.current.size === 1) gesture.current = { kind: 'pan', x0: e.clientX, y0: e.clientY, c0: c, moved: false };
    else if (ptrs.current.size === 2) {
      const [a, b] = [...ptrs.current.values()];
      const r = viewRef.current.getBoundingClientRect();
      const bl = viewRef.current.clientLeft, bt = viewRef.current.clientTop;
      gesture.current = { kind: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2 - r.left - bl, my: (a.y + b.y) / 2 - r.top - bt, c0: c, moved: true };
    }
  };
  const onPointerMove = (e) => {
    if (!ptrs.current.has(e.pointerId)) return;
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    if (!g) return;
    if (g.kind === 'pan') {
      const dx = e.clientX - g.x0, dy = e.clientY - g.y0;
      if (!g.moved && Math.hypot(dx, dy) < 7) return;
      g.moved = true;
      touched.current = Date.now();
      setCam(clampCam({ z: g.c0.z, tx: g.c0.tx + dx, ty: g.c0.ty + dy, anim: false }));
    } else if (g.kind === 'pinch' && ptrs.current.size >= 2) {
      const [a, b] = [...ptrs.current.values()];
      const z = clampN(g.c0.z * (Math.hypot(a.x - b.x, a.y - b.y) / g.d0), ZMIN, ZMAX);
      const f = z / g.c0.z;
      touched.current = Date.now();
      setCam(clampCam({ z, tx: g.mx - (g.mx - g.c0.tx) * f, ty: g.my - (g.my - g.c0.ty) * f, anim: false }));
    }
  };
  const onPointerUp = (e) => {
    const g = gesture.current;
    ptrs.current.delete(e.pointerId);
    if (g && g.kind === 'pan' && !g.moved && e.type === 'pointerup') {
      const [bx, by] = toBoard(e.clientX, e.clientY);
      const i = squareAt(bx, by);
      if (i >= 0) { sound('tap'); setSheet({ kind: 'deed', sq: i }); }
    }
    if (ptrs.current.size === 0) gesture.current = null;
    else if (g && g.kind === 'pinch') {
      const [p] = [...ptrs.current.values()];
      gesture.current = { kind: 'pan', x0: p.x, y0: p.y, c0: camRef.current, moved: true };
    }
  };
  useEffect(() => {
    const el = viewRef.current;
    if (!el) return undefined;
    const onWheel = (e) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const c = camRef.current;
      const z = clampN(c.z * Math.exp(-e.deltaY * 0.0015), ZMIN, ZMAX);
      const f = z / c.z, mx = e.clientX - r.left - el.clientLeft, my = e.clientY - r.top - el.clientTop;
      touched.current = Date.now();
      setCam(clampCam({ z, tx: mx - (mx - c.tx) * f, ty: my - (my - c.ty) * f, anim: false }));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [clampCam]);
  const zoomToggle = () => {
    touched.current = 0;
    if (cam.z > 1.05) setCam({ z: 1, tx: 0, ty: 0, anim: true });
    else { const p = tokenSpot(view.pos[view.turn] ?? 0); centreOn(p[0], p[1], Math.max(readableZ, 1.6)); }
  };
  const onKeyDownView = (e) => {
    const step = 40;
    const c = camRef.current;
    const map = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (map[e.key]) { e.preventDefault(); setCam(clampCam({ ...c, tx: c.tx + map[e.key][0], ty: c.ty + map[e.key][1], anim: true })); }
    else if (e.key === '+' || e.key === '=') setCam(clampCam({ ...c, z: c.z * 1.25, anim: true }));
    else if (e.key === '-') setCam(clampCam({ ...c, z: c.z / 1.25, anim: true }));
  };
  const scalePx = (S * cam.z) / 1000;
  const showText = scalePx >= 0.75;

  // ---- token hop animation ------------------------------------------------------------------------
  const tokRefs = useRef({});
  const seenMove = useRef(moveSeq);
  const [hopping, setHopping] = useState(false);
  useLayoutEffect(() => {
    const lm = view?.lastMove;
    if (!lm || lm.seq === seenMove.current) return undefined;
    seenMove.current = lm.seq;
    const el = tokRefs.current[lm.by];
    if (!el || calm()) return undefined;
    const [fx, fy] = tokenSpot(lm.to);
    let run;
    const timers = [];
    if (lm.jump || !lm.steps) {
      const [sx, sy] = tokenSpot(lm.from);
      run = liftAndPlace(el, { dx: sx - fx, dy: sy - fy, lift: 40, duration: 520 });
    } else {
      const n = Math.abs(lm.steps);
      const dir = Math.sign(lm.steps);
      const stops = [];
      for (let k = 0; k < n; k++) {
        const [x, y] = tokenSpot((lm.from + dir * k + 36) % 36);
        stops.push({ x: x - fx, y: y - fy });
      }
      const stepMs = n > 8 ? 120 : 150;
      run = hopAlong(el, stops, { hop: 16, stepMs });
      for (let k = 1; k <= n; k++) timers.push(setTimeout(() => sound('tick'), stepMs * k - 30));
    }
    setHopping(true);
    let alive = true;
    run.then(() => { if (alive) setHopping(false); });
    return () => { alive = false; timers.forEach(clearTimeout); setHopping(false); };
  }, [moveSeq]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- card flip ----------------------------------------------------------------------------------
  const [card, setCard] = useState(null); // { deck, id, open }
  const seenCard = useRef(view?.lastCard?.seq ?? 0);
  useEffect(() => {
    const lc = view?.lastCard;
    if (!lc || lc.seq === seenCard.current) return undefined;
    seenCard.current = lc.seq;
    setCard({ deck: lc.deck, id: lc.id, by: lc.by, open: false });
    sound('card');
    const t1 = setTimeout(() => { setCard((c) => (c ? { ...c, open: true } : c)); sound('flip'); }, calm() ? 0 : 260);
    const t2 = setTimeout(() => setCard(null), 3600);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [view?.lastCard?.seq]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- coins: counted up in the chips, with a coin-count sound for your own coins ----------------
  const [shownCoins, setShownCoins] = useState(() => ({ ...(view?.coins || {}) }));
  const coinsKey = view ? order.map((p) => view.coins[p]).join(',') : '';
  useEffect(() => {
    if (!view) return undefined;
    const from = { ...shownCoins };
    const to = { ...view.coins };
    const myDelta = (to[me] ?? 0) - (from[me] ?? to[me] ?? 0);
    if (myDelta) {
      const n = Math.min(6, Math.max(2, Math.ceil(Math.abs(myDelta) / 60)));
      for (let k = 0; k < n; k++) setTimeout(() => sound(k === n - 1 ? 'match' : 'tick'), 60 * k);
    }
    if (calm()) { setShownCoins(to); return undefined; }
    const t0 = performance.now();
    let raf = 0;
    const tick = () => {
      const f = Math.min(1, (performance.now() - t0) / 600);
      const e = 1 - (1 - f) ** 3;
      const cur = {};
      for (const p of order) cur[p] = Math.round((from[p] ?? to[p]) + ((to[p] ?? 0) - (from[p] ?? to[p])) * e);
      setShownCoins(cur);
      if (f < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [coinsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- sounds that follow the table --------------------------------------------------------------
  useViewSound(view, (p, n, s) => {
    const snd = withBuzz(s);
    if (n.rollSeq !== p.rollSeq) snd('dice');
    if (n.manageSeq !== p.manageSeq) snd('thunk');
    if (n.auction && (!p.auction || p.auction.seq !== n.auction.seq)) snd('turn');
    if (n.auction && p.auction && n.auction.high !== p.auction.high) snd('place');
    if (n.tradeSeq !== p.tradeSeq || (n.trade && p.trade && n.trade.round !== p.trade.round)) snd('deal');
    const newly = n.log.filter((e) => e.seq > (p.logSeq || 0));
    for (const e of newly) {
      if (e.k === 'traded' || e.k === 'bought' || e.k === 'won') snd('place');
      if (e.k === 'bankrupt') snd(e.by === me ? 'lose' : 'capture');
      if (e.k === 'detained') snd('foul');
    }
    if (n.phase === 'over' && p.phase !== 'over') snd(n.winner === me ? 'win' : 'lose');
    if (n.phase !== 'over' && n.turn === me && p.turn !== me) snd('turn');
  });

  // ---- clocks -------------------------------------------------------------------------------------
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    if (!view || view.phase === 'over') return undefined;
    const iv = setInterval(() => setNowMs(Date.now()), 500);
    return () => clearInterval(iv);
  }, [view?.phase]); // eslint-disable-line react-hooks/exhaustive-deps

  // Bankruptcy needs a second tap.
  const [sure, setSure] = useState(false);
  useEffect(() => { setSure(false); }, [view?.phase]);
  // An offer waiting for my answer opens itself.
  useEffect(() => {
    if (view?.phase === 'trade' && view.trade?.waiting === me) setSheet({ kind: 'answer' });
    else setSheet((s) => (s && s.kind === 'answer' ? null : s));
  }, [view?.phase, view?.trade?.seq, view?.trade?.round]); // eslint-disable-line react-hooks/exhaustive-deps
  // A trade I am composing is closed if the turn moves on.
  useEffect(() => {
    setSheet((s) => (s && s.kind === 'trade' && !(view?.turn === me && (view.phase === 'roll' || view.phase === 'main' || view.phase === 'trade')) ? null : s));
  }, [view?.turn, view?.phase]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!view) return null;

  const over = view.phase === 'over';
  const live = !over && !disabled && !view.out[me] && !view.gone[me] && order.includes(me);
  const can = (move) => live && game.validate(view, me, move) === null;
  const send = (move) => { if (can(move)) onMove?.(move); };
  const actors = game.actors(view);
  const myAct = live && actors.includes(me);
  const dl = deadline ?? (view.deadline != null ? view.deadline - clockSkew : null);
  const secs = dl && !over ? Math.max(0, Math.ceil((dl - nowMs) / 1000)) : null;
  const minsLeft = view.endsAt != null && !over ? Math.max(0, Math.ceil((view.endsAt - clockSkew - nowMs) / 60000)) : null;

  // Token groups per square.
  const bySq = {};
  for (const pid of order) {
    if (view.out[pid] || view.gone[pid]) continue;
    (bySq[view.pos[pid]] ||= []).push(pid);
  }
  const tokens = [];
  for (const [sq, list] of Object.entries(bySq)) {
    list.forEach((pid, k) => {
      const [x, y] = tokenSpot(Number(sq), k, list.length);
      tokens.push({ pid, x, y, seat: seatOf(pid), turn: pid === view.turn });
    });
  }
  tokens.sort((a, b) => (a.turn - b.turn) || (a.y - b.y));

  // ---- status line --------------------------------------------------------------------------------
  const lastLog = view.log[view.log.length - 1];
  const logLine = (e) => {
    if (!e) return '';
    const key = `ev_${e.k}`;
    if (!meta.text[key]) return '';
    const deck = e.deck ? T(e.deck === 'bazaar' ? 'bazaarDeck' : 'yatraDeck') : '';
    return T(key, { name: nameOf(e.by), to: nameOf(e.to), n: e.amount, sq: e.sq != null ? sqName(e.sq) : '', deck });
  };
  let status;
  if (over) status = view.winner === me ? T('youWin') : T('theyWin', { name: nameOf(view.winner) });
  else if (view.phase === 'auction') status = T('auctionTitle', { sq: sqName(view.auction.sq) });
  else if (view.phase === 'trade') status = view.trade.waiting === me ? T('tradeFrom', { name: nameOf(view.trade.from) }) : T('tradeWaiting', { name: nameOf(view.trade.waiting) });
  else if (view.phase === 'debt') status = view.debt.by === me ? T('yourDebt', { n: view.debt.amount }) : T('theirDebt', { name: nameOf(view.debt.by) });
  else if (view.turn === me) {
    if (view.phase === 'roll') status = view.held[me] != null ? T('yourHeld') : T('yourRoll');
    else if (view.phase === 'buy') status = T('yourBuy', { sq: sqName(view.pending), n: SQUARES[view.pending].price });
    else status = T('yourMain');
  } else if (view.phase === 'buy') status = T('theirBuy', { name: nameOf(view.turn), sq: sqName(view.pending) });
  else status = T('theirTurn', { name: nameOf(view.turn) });

  // ---- actions ------------------------------------------------------------------------------------
  const buttons = [];
  const btn = (key, label, move, cls = '', onClick) => buttons.push(
    <button key={key} type="button" className={`vy-btn rl-key vy-b-${key} ${cls}`} disabled={onClick ? false : !can(move)}
      onClick={onClick || (() => send(move))}>{label}</button>,
  );
  if (live && view.phase === 'roll' && view.turn === me) {
    if (view.held[me] != null) {
      btn('fine', T('payFine', { n: FINE }), { type: 'payFine' });
      btn('roll', T('rollDoubles'), { type: 'roll' }, 'rl-key-brass vy-primary');
    } else btn('roll', T('roll'), { type: 'roll' }, 'rl-key-brass vy-primary');
  }
  if (live && view.phase === 'buy' && view.turn === me) {
    btn('decline', T('decline'), { type: 'decline' });
    btn('buy', T('buy', { n: SQUARES[view.pending].price }), { type: 'buy' }, 'rl-key-brass vy-primary');
  }
  if (live && view.phase === 'main' && view.turn === me) btn('end', T('endTurn'), { type: 'end' }, 'rl-key-brass vy-primary');
  if (live && view.phase === 'debt' && view.debt.by === me) {
    btn('bk', sure ? T('bankruptSure') : T('bankrupt'), null, 'vy-danger', () => { if (sure) send({ type: 'bankrupt' }); else setSure(true); });
    btn('pay', T('pay', { n: view.debt.amount }), { type: 'pay' }, 'rl-key-brass vy-primary');
  }
  let auctionBox = null;
  if (view.phase === 'auction' && view.auction) {
    const a = view.auction;
    const high = a.high || 0;
    const steps = [MIN_BID_STEP, 50, 100].map((d) => high + d);
    const amIn = live && activeIn(view, me) && !a.out.includes(me);
    auctionBox = (
      <div className="vy-auction rl-mat rl-paper rl-card">
        <div className="vy-auc-head">
          <span className="vy-band-dot" style={{ background: bandColor(a.sq) }} />
          <span className="vy-auc-name">{sqName(a.sq)}</span>
          {secs != null ? <span className={`vy-secs${secs <= 3 ? ' low' : ''}`}>{T('secondsLeft', { s: secs })}</span> : null}
        </div>
        <div className="vy-auc-line">{a.bidder ? T('auctionHigh', { n: high, name: nameOf(a.bidder) }) : T('auctionNone', { n: SQUARES[a.sq].price })}</div>
        {amIn && a.bidder !== me ? (
          <div className="vy-row">
            {steps.map((n) => (
              <button key={n} type="button" className="vy-btn rl-key vy-bid" disabled={!can({ type: 'bid', amount: n })} onClick={() => send({ type: 'bid', amount: n })}>{T('bidPlus', { n })}</button>
            ))}
            <button type="button" className="vy-btn rl-key" disabled={!can({ type: 'pass' })} onClick={() => send({ type: 'pass' })}>{T('pass')}</button>
          </div>
        ) : (
          <div className="vy-auc-line vy-muted">{a.bidder === me ? T('auctionYouLead') : live ? T('auctionOut') : ''}</div>
        )}
      </div>
    );
  }
  const canManage = live && view.turn === me && ['roll', 'main', 'buy', 'debt'].includes(view.phase);
  const canTrade = live && view.turn === me && (view.phase === 'roll' || view.phase === 'main') && view.offers < 3;

  // ---- render -------------------------------------------------------------------------------------
  return (
    <div className="vy">
     <div className="vy-grid">
      <MetalDefs order={order} colorFor={colorFor} />
      <div className="vy-stage">
        <div className="vy-view rl-mat rl-wood-dark" ref={viewRef} tabIndex={0} role="group" aria-label={T('boardLabel')}
          onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
          onKeyDown={onKeyDownView}>
          <div className={`vy-pan${cam.anim ? ' anim' : ''}`} style={{ width: S || 1, height: S || 1, transform: `translate(${cam.tx}px, ${cam.ty}px) scale(${cam.z})` }}>
            <svg className="vy-board" viewBox="0 0 1000 1000" width={S || 1} height={S || 1}>
              <defs>
                <TexturePattern id="vy-paper" name="paper" tile={120} base="var(--rl-c-paper)" />
                <TexturePattern id="vy-wood" name="grain" tile={240} base="var(--rl-c-wood)" />
                <pattern id="vy-hatch" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                  <rect width="10" height="10" fill="none" />
                  <line x1="0" y1="0" x2="0" y2="10" className="vy-hatch-line" />
                </pattern>
              </defs>
              <BoardArt view={view} sqName={sqName} showText={showText} colorFor={colorFor} T={T} />
              {tokens.map((t) => (
                <g key={t.pid} style={{ transform: `translate(${t.x}px, ${t.y}px)` }}>
                  <g ref={(e) => { if (e) tokRefs.current[t.pid] = e; }}>
                    <Token kind={view.tokens[t.pid]} seat={t.seat} size={Object.keys(bySq).length && bySq[view.pos[t.pid]].length > 2 ? 30 : 40} active={t.turn && !over} />
                  </g>
                </g>
              ))}
            </svg>
          </div>
          {card ? (
            <div className="vy-cardwrap" aria-live="polite">
              <Flip3D flipped={card.open} className="vy-card3d"
                back={<div className={`vy-cardback rl-mat ${card.deck === 'bazaar' ? 'rl-wood' : 'rl-felt-blue'}`}><IconSvg name={card.deck} size={40} /><span>{T(card.deck === 'bazaar' ? 'bazaarDeck' : 'yatraDeck')}</span></div>}
                front={<div className="vy-cardface rl-mat rl-paper"><div className="vy-card-deck"><IconSvg name={card.deck} size={20} />{T(card.deck === 'bazaar' ? 'bazaarDeck' : 'yatraDeck')}</div><p>{meta.cards[card.id]?.[lang] || meta.cards[card.id]?.en}</p><span className="vy-card-by">{nameOf(card.by)}</span></div>} />
            </div>
          ) : null}

        </div>
      </div>

      <div className="vy-sidecol">
      <div className="vy-players" role="list">
        {order.map((pid) => {
          const st = view.gone[pid] ? T('left') : view.out[pid] ? T('out') : view.away[pid] ? T('away') : view.held[pid] != null ? T('held') : '';
          const isTurn = !over && pid === view.turn;
          return (
            <div key={pid} role="listitem" className={`vy-chip${isTurn ? ' is-turn' : ''}${view.out[pid] || view.gone[pid] ? ' is-out' : ''}${over && pid === view.winner ? ' is-winner' : ''}`}
              style={{ '--vy-pc': colorFor(pid) }}>
              <TokenSvg kind={view.tokens[pid]} seat={seatOf(pid)} size={24} />
              <span className="vy-chip-text">
                <span className="vy-chip-name">{nameOf(pid)}</span>
                <span className="vy-chip-coins">{st || T('coins', { n: shownCoins[pid] ?? view.coins[pid] })}</span>
              </span>
              {isTurn && secs != null && view.phase !== 'auction' && view.phase !== 'trade' ? <span className={`vy-secs${secs <= 5 ? ' low' : ''}`}>{secs}</span> : null}
            </div>
          );
        })}
      </div>

      <div ref={panelRef} className="vy-panel">
        <div className="vy-statusbar">
          <div className="vy-dice" aria-label={view.dice ? `${view.dice[0]} ${view.dice[1]}` : ''}>
            <Dice3D value={view.dice ? view.dice[0] : 3} rollKey={view.rollSeq} size={34} label="" />
            <Dice3D value={view.dice ? view.dice[1] : 4} rollKey={view.rollSeq * 7 + 1} size={34} label="" />
          </div>
          <div className="vy-status" aria-live="polite">
            <div className="vy-status-main">{status}</div>
            <div className="vy-status-sub">
              {minsLeft != null ? <span className="vy-clock">{T('timeLeft', { m: minsLeft })}</span> : null}
              <span className="vy-event">{logLine(lastLog)}</span>
            </div>
          </div>
        </div>
        {auctionBox}
        <div className="vy-row vy-actions">
          <button type="button" className="vy-btn vy-zoom rl-key" onClick={zoomToggle} aria-label={cam.z > 1.05 ? T('fit') : T('zoomIn')}>
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
              {cam.z > 1.05
                ? <path d="M4 9 V4 H9 M15 4 H20 V9 M20 15 V20 H15 M9 20 H4 V15" fill="none" stroke="currentColor" strokeWidth="2.2" />
                : <><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" strokeWidth="2.2" /><path d="M15.5 15.5 L21 21 M7.5 10.5 H13.5 M10.5 7.5 V13.5" stroke="currentColor" strokeWidth="2.2" /></>}
            </svg>
          </button>
          <button type="button" className="vy-btn vy-ghost rl-key vy-b-mine" onClick={() => setSheet({ kind: 'mine' })}>{T('mine')}</button>
          <button type="button" className="vy-btn vy-ghost rl-key vy-b-trade" disabled={!canTrade}
            onClick={() => setSheet({ kind: 'trade', to: order.find((p) => p !== me && activeIn(view, p)), give: [], get: [], giveCoins: 0, getCoins: 0 })}>{T('trade')}</button>
          {buttons}
        </div>
      </div>

      </div>
      {sheet ? (
        <Sheet onClose={() => setSheet(null)} T={T}>
          {sheet.kind === 'deed' ? <Deed i={sheet.sq} view={view} me={me} T={T} sqName={sqName} nameOf={nameOf} lang={lang} can={canManage ? can : () => false} send={send} /> : null}
          {sheet.kind === 'mine' ? <Mine view={view} me={me} T={T} sqName={sqName} lang={lang} can={canManage ? can : () => false} send={send} open={(i) => setSheet({ kind: 'deed', sq: i })} /> : null}
          {sheet.kind === 'trade' ? <TradeEditor sheet={sheet} setSheet={setSheet} view={view} me={me} lang={lang} T={T} sqName={sqName} nameOf={nameOf} colorFor={colorFor} seatOf={seatOf} can={can} send={(m) => { send(m); setSheet(null); }} /> : null}
          {sheet.kind === 'answer' && view.trade ? (
            <TradeAnswer view={view} me={me} T={T} sqName={sqName} nameOf={nameOf} can={can} send={send}
              counter={() => setSheet({ kind: 'trade', counter: true, to: view.trade.from, give: view.trade.get.sq.slice(), get: view.trade.give.sq.slice(), giveCoins: view.trade.get.coins, getCoins: view.trade.give.coins })} />
          ) : null}
        </Sheet>
      ) : null}
      {hopping ? <span className="vy-sr" aria-hidden="true" /> : null}
     </div>
    </div>
  );
}

const activeIn = (v, p) => !v.out[p] && !v.gone[p];
const REGION_VAR = { ne: 'var(--vy-ne)', east: 'var(--vy-east)', central: 'var(--vy-central)', south: 'var(--vy-south)', west: 'var(--vy-west)', north: 'var(--vy-north)' };
function bandColor(i) {
  const q = SQUARES[i];
  if (q.kind === 'city') return REGION_VAR[q.region];
  if (q.kind === 'rail' || q.kind === 'air') return 'var(--vy-transport)';
  return 'var(--vy-util)';
}

function MetalDefs({ order, colorFor }) {
  return (
    <svg width="0" height="0" className="vy-defs" aria-hidden="true" focusable="false">
      <defs>
        {order.map((pid, k) => {
          const c = colorFor(pid);
          return (
            <g key={pid}>
              <linearGradient id={`vy-metal-${k}`} x1="0" y1="0" x2="0.8" y2="1">
                <stop offset="0" style={{ stopColor: `color-mix(in srgb, ${c} 45%, #fff)` }} />
                <stop offset="0.45" style={{ stopColor: `color-mix(in srgb, ${c} 70%, var(--rl-c-metal))` }} />
                <stop offset="1" style={{ stopColor: `color-mix(in srgb, ${c} 55%, #000)` }} />
              </linearGradient>
              <linearGradient id={`vy-metal-edge-${k}`} x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" style={{ stopColor: `color-mix(in srgb, ${c} 30%, #fff)` }} />
                <stop offset="1" style={{ stopColor: `color-mix(in srgb, ${c} 40%, #000)` }} />
              </linearGradient>
            </g>
          );
        })}
      </defs>
    </svg>
  );
}

// Two-line split for square names.
function lines(name, max) {
  if (name.length <= max || !name.includes(' ')) return [name];
  const i = name.indexOf(' ');
  return [name.slice(0, i), name.slice(i + 1)];
}

function BoardArt({ view, sqName, showText, colorFor, T }) {
  return (
    <g>
      <rect x="0" y="0" width="1000" height="1000" fill="url(#vy-paper)" />
      <rect x={CORNER} y={CORNER} width={1000 - 2 * CORNER} height={1000 - 2 * CORNER} className="vy-centre" />
      <Sheen x={0} y={0} width={1000} height={1000} />
      {/* centre: engraved name, card decks */}
      <text x="500" y="470" textAnchor="middle" className="vy-title">{meta.name.en.toUpperCase()}</text>
      <text x="500" y="520" textAnchor="middle" className="vy-title-hi">{meta.name.hi}</text>
      <Deck x={300} y={620} deck="bazaar" label={T('bazaarDeck')} left={view.deckLeft?.bazaar} />
      <Deck x={590} y={250} deck="yatra" label={T('yatraDeck')} left={view.deckLeft?.yatra} />
      {SQUARES.map((q, i) => {
        const r = RECTS[i];
        const owner = view.owner[i];
        const a = r.area;
        const icon = iconKey(q);
        const corner = r.side === 'corner';
        const nm = sqName(i);
        const ln = lines(nm, corner ? 12 : r.side === 'left' || r.side === 'right' ? 11 : 9);
        const isz = corner ? 52 : showText && ln.length > 1 ? 20 : 30;
        const sub = q.price ? (owner != null ? '' : String(q.price)) : q.kind === 'tax' ? String(q.amount) : '';
        const iy = corner ? a.y + 14 : a.y + (showText ? 6 : (a.h - isz) / 2);
        return (
          <g key={i} className="vy-sq">
            <rect x={r.x} y={r.y} width={r.w} height={r.h} className="vy-cell" />
            {r.band ? <rect x={r.band.x} y={r.band.y} width={r.band.w} height={r.band.h} style={{ fill: bandColor(i) }} className="vy-band" /> : null}
            {r.band && q.kind === 'city' ? <rect x={r.band.x} y={r.band.y} width={r.band.w} height={r.band.h} fill="url(#rl-sheen)" /> : null}
            <Engraved name={icon} x={a.x + (a.w - isz) / 2} y={iy} size={isz} />
            {showText ? (
              <text x={a.x + a.w / 2} y={iy + isz + 18} textAnchor="middle" className={`vy-sq-name${corner ? ' corner' : ''}`}>
                {ln.map((l, k) => <tspan key={k} x={a.x + a.w / 2} dy={k ? 17 : 0}>{l}</tspan>)}
              </text>
            ) : null}
            {showText && sub ? <text x={a.x + a.w / 2} y={a.y + a.h - 8} textAnchor="middle" className="vy-sq-price">{sub}</text> : null}
            {owner != null ? (
              <g>
                <circle cx={a.x + a.w - 13} cy={a.y + a.h - 13} r="9" style={{ fill: colorFor(owner) }} className="vy-own" />
                <circle cx={a.x + a.w - 13} cy={a.y + a.h - 13} r="9" fill="url(#rl-dome)" />
              </g>
            ) : null}
            {view.mortgaged[i] ? <rect x={r.x} y={r.y} width={r.w} height={r.h} fill="url(#vy-hatch)" className="vy-mort" /> : null}
            <Buildings i={i} n={view.build[i]} />
          </g>
        );
      })}
      <rect x="1" y="1" width="998" height="998" fill="none" className="vy-outer" />
      <rect x={CORNER} y={CORNER} width={1000 - 2 * CORNER} height={1000 - 2 * CORNER} fill="none" className="vy-inner-line" />
    </g>
  );
}

function Deck({ x, y, deck, label, left }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(-14)`} className="vy-deck">
      <rect x="4" y="8" width="110" height="150" rx="9" className="vy-deck-shadow" />
      {[3, 2, 1].map((k) => <rect key={k} x={-k * 1.6} y={-k * 2} width="110" height="150" rx="9" className="vy-deck-edge" />)}
      <rect x="0" y="0" width="110" height="150" rx="9" className={`vy-deck-top ${deck}`} />
      <rect x="0" y="0" width="110" height="150" rx="9" fill="url(#rl-sheen)" />
      <rect x="8" y="8" width="94" height="134" rx="6" fill="none" className="vy-deck-rule" />
      <Engraved name={deck} x={33} y={38} size={44} className="on-dark" />
      <text x="55" y="112" textAnchor="middle" className="vy-deck-label">{label}</text>
      {left != null ? <text x="55" y="132" textAnchor="middle" className="vy-deck-left">{left}</text> : null}
    </g>
  );
}

function Sheet({ children, onClose, T }) {
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="vy-sheet-wrap" role="dialog" aria-modal="true">
      <div className="vy-scrim" onClick={onClose} />
      <div className="vy-sheet rl-mat rl-wood-dark">
        <div className="vy-sheet-body">{children}</div>
        <button type="button" className="vy-btn rl-key vy-close" onClick={onClose}>{T('close')}</button>
      </div>
    </div>
  );
}

function DeedCard({ i, view, T, sqName, nameOf, lang, compact = false }) {
  const q = SQUARES[i];
  const owner = view?.owner[i];
  return (
    <div className={`vy-deed rl-mat rl-paper rl-card${compact ? ' compact' : ''}`}>
      <div className="vy-deed-head" style={{ background: q.price ? bandColor(i) : 'var(--surface-3)' }}>
        <IconSvg name={iconKey(q)} size={compact ? 18 : 24} />
        <span className="vy-deed-name">{sqName(i)}</span>
        {q.region ? <span className="vy-deed-region">{meta.regions[q.region]?.[lang]}</span> : null}
      </div>
      {!compact ? (
        <div className="vy-deed-body">
          {q.kind === 'city' ? (
            <table className="vy-rent">
              <tbody>
                <tr><td>{T('rentBase')}</td><td>{q.rent[0]}</td></tr>
                <tr><td>{T('rentRegion')}</td><td>{q.rent[0] * 2}</td></tr>
                <tr><td>{T('rentShop1')}</td><td>{q.rent[1]}</td></tr>
                {[2, 3, 4].map((n) => <tr key={n}><td>{T('rentShops', { n })}</td><td>{q.rent[n]}</td></tr>)}
                <tr><td>{T('rentMall')}</td><td>{q.rent[5]}</td></tr>
              </tbody>
            </table>
          ) : null}
          {q.kind === 'rail' || q.kind === 'air' ? <p>{T('transportRent')}</p> : null}
          {q.kind === 'util' ? <p>{T('utilRent')}</p> : null}
          {q.kind === 'tax' ? <p>{T('taxLabel', { n: q.amount })}</p> : null}
          {q.kind === 'start' ? <p>{T('salaryLabel')}</p> : null}
          {q.kind === 'rest' ? <p>{T('restLabel')}</p> : null}
          {q.kind === 'bazaar' || q.kind === 'yatra' ? <p>{T('drawLabel')}</p> : null}
          {q.kind === 'raid' ? <p>{T('raidLabel')}</p> : null}
          {q.kind === 'detention' ? <p>{T('detentionLabel')}</p> : null}
          {q.price ? (
            <div className="vy-deed-foot">
              <span>{T('price', { n: q.price })}</span>
              {q.shop ? <span>{T('shopCost', { n: q.shop })}</span> : null}
              <span>{T('mortgageVal', { n: mortgageValue(i) })}</span>
            </div>
          ) : null}
        </div>
      ) : null}
      {q.price && view ? (
        <div className="vy-deed-owner">
          {owner != null ? T('ownedBy', { name: nameOf(owner) }) : T('unowned')}
          {view.mortgaged[i] ? ` · ${T('mortgaged')}` : ''}
          {view.build[i] ? ` · ${view.build[i] >= MALL ? T('mall') : T('shops', { n: view.build[i] })}` : ''}
          {owner != null && !view.mortgaged[i] ? ` · ${T('rentBase')} ${rentFor(view, i, 7)}` : ''}
        </div>
      ) : null}
    </div>
  );
}

function ManageRow({ i, view, T, can, send }) {
  const b = view.build[i];
  const acts = [
    ['build', b >= 4 ? T('buildMall') : T('build')],
    ['sell', T('sell')],
    ['mortgage', T('mortgage')],
    ['unmortgage', T('unmortgage', { n: unmortgageCost(i) })],
  ].filter(([t]) => can({ type: t, sq: i }));
  if (!acts.length) return null;
  return (
    <div className="vy-row">
      {acts.map(([t, label]) => <button key={t} type="button" className="vy-btn rl-key" onClick={() => send({ type: t, sq: i })}>{label}</button>)}
    </div>
  );
}

function Deed({ i, view, me, T, sqName, nameOf, lang, can, send }) {
  return (
    <div className="vy-deed-wrap">
      <DeedCard i={i} view={view} T={T} sqName={sqName} nameOf={nameOf} lang={lang} />
      {view.owner[i] === me ? <ManageRow i={i} view={view} T={T} can={can} send={send} /> : null}
    </div>
  );
}

function Mine({ view, me, T, sqName, can, send, open }) {
  const mine = OWNABLE.filter((i) => view.owner[i] === me);
  if (!mine.length) return <p className="vy-empty">{T('noSquares')}</p>;
  return (
    <div className="vy-mine">
      <div className="vy-mine-head">{T('coins', { n: view.coins[me] })} · {T('worth', { n: view.worth?.[me] ?? '' })}</div>
      {mine.map((i) => (
        <div key={i} className="vy-mine-item">
          <button type="button" className="vy-mine-open" onClick={() => open(i)} aria-label={T('squareLabel', { sq: sqName(i) })}>
            <span className="vy-band-dot" style={{ background: bandColor(i) }} />
            <span className="vy-mine-name">{sqName(i)}</span>
            <span className="vy-mine-tag">
              {view.mortgaged[i] ? T('mortgaged') : view.build[i] ? (view.build[i] >= MALL ? T('mall') : T('shops', { n: view.build[i] })) : `${T('rentBase')} ${rentFor(view, i, 7)}`}
            </span>
          </button>
          <ManageRow i={i} view={view} T={T} can={can} send={send} />
        </div>
      ))}
    </div>
  );
}

function SidePicker({ title, owner, view, chosen, setChosen, coins, setCoins, max, sqName, T }) {
  const list = OWNABLE.filter((i) => view.owner[i] === owner && !(SQUARES[i].region && regionBuilt(view, SQUARES[i].region)));
  return (
    <div className="vy-side">
      <div className="vy-side-title">{title}</div>
      <div className="vy-side-list">
        {list.length ? list.map((i) => {
          const on = chosen.includes(i);
          return (
            <button key={i} type="button" className={`vy-pick${on ? ' on' : ''}`} aria-pressed={on}
              onClick={() => setChosen(on ? chosen.filter((x) => x !== i) : [...chosen, i])}>
              <span className="vy-band-dot" style={{ background: bandColor(i) }} />
              <span className="vy-pick-name">{sqName(i)}</span>
              {view.mortgaged[i] ? <span className="vy-pick-m">{T('mortgaged')}</span> : null}
            </button>
          );
        }) : <span className="vy-muted">{T('nothing')}</span>}
      </div>
      <div className="vy-coins-step">
        <button type="button" className="vy-btn rl-key" disabled={coins <= 0} onClick={() => setCoins(Math.max(0, coins - 50))}>-50</button>
        <span className="vy-coins-val">{T('coins', { n: coins })}</span>
        <button type="button" className="vy-btn rl-key" disabled={coins + 50 > max} onClick={() => setCoins(Math.min(max, coins + 50))}>+50</button>
      </div>
    </div>
  );
}

function TradeEditor({ sheet, setSheet, view, me, lang, T, sqName, nameOf, colorFor, seatOf, can, send }) {
  const others = view.players.filter((p) => p !== me && activeIn(view, p));
  const to = sheet.to;
  const set = (patch) => setSheet({ ...sheet, ...patch });
  const move = sheet.counter
    ? { type: 'counter', give: { sq: sheet.give, coins: sheet.giveCoins }, get: { sq: sheet.get, coins: sheet.getCoins } }
    : { type: 'offer', to, give: { sq: sheet.give, coins: sheet.giveCoins }, get: { sq: sheet.get, coins: sheet.getCoins } };
  const err = to ? game.validate(view, me, move) : 'bad-partner';
  return (
    <div className="vy-trade">
      <div className="vy-side-title">{T('tradeTitle')}</div>
      <div className="vy-row vy-partners">
        {(sheet.counter ? [to] : others).map((p) => (
          <button key={p} type="button" className={`vy-partner${p === to ? ' on' : ''}`} aria-pressed={p === to} style={{ '--vy-pc': colorFor(p) }}
            onClick={() => !sheet.counter && set({ to: p, get: [], getCoins: 0 })}>
            <TokenSvg kind={view.tokens[p]} seat={seatOf(p)} size={22} />
            <span>{nameOf(p)}</span>
          </button>
        ))}
      </div>
      {to ? (
        <div className="vy-trade-cols">
          <SidePicker title={T('tradeGive')} owner={me} view={view} chosen={sheet.give} setChosen={(v) => set({ give: v })}
            coins={sheet.giveCoins} setCoins={(n) => set({ giveCoins: n })} max={view.coins[me]} sqName={sqName} T={T} />
          <SidePicker title={T('tradeGet')} owner={to} view={view} chosen={sheet.get} setChosen={(v) => set({ get: v })}
            coins={sheet.getCoins} setCoins={(n) => set({ getCoins: n })} max={view.coins[to]} sqName={sqName} T={T} />
        </div>
      ) : null}
      {err && err !== 'trade-empty' && to ? <p className="vy-err">{meta.errors[err]?.[lang] || ''}</p> : null}
      <button type="button" className="vy-btn rl-key rl-key-brass vy-primary vy-wide" disabled={!!err || !can(move)} onClick={() => send(move)}>
        {sheet.counter ? T('tradeCounter') : T('tradeSend')}
      </button>
    </div>
  );
}

function TradeAnswer({ view, me, T, sqName, nameOf, can, send, counter }) {
  const tr = view.trade;
  const side = (s) => (
    <ul className="vy-offer-list">
      {s.sq.map((i) => <li key={i}><span className="vy-band-dot" style={{ background: bandColor(i) }} />{sqName(i)}{view.mortgaged[i] ? ` · ${T('mortgaged')}` : ''}</li>)}
      {s.coins ? <li>{T('coins', { n: s.coins })}</li> : null}
      {!s.sq.length && !s.coins ? <li className="vy-muted">{T('nothing')}</li> : null}
    </ul>
  );
  return (
    <div className="vy-trade">
      <div className="vy-side-title">{T('tradeFrom', { name: nameOf(tr.from) })}</div>
      <div className="vy-trade-cols">
        <div className="vy-side"><div className="vy-side-title">{T('tradeGet')}</div>{side(tr.give)}</div>
        <div className="vy-side"><div className="vy-side-title">{T('tradeGive')}</div>{side(tr.get)}</div>
      </div>
      <div className="vy-row">
        <button type="button" className="vy-btn rl-key" disabled={!can({ type: 'reject' })} onClick={() => send({ type: 'reject' })}>{T('reject')}</button>
        <button type="button" className="vy-btn rl-key" disabled={tr.round >= 4 || tr.waiting !== me} onClick={counter}>{T('counter')}</button>
        <button type="button" className="vy-btn rl-key rl-key-brass vy-primary" disabled={!can({ type: 'accept' })} onClick={() => send({ type: 'accept' })}>{T('accept')}</button>
      </div>
    </div>
  );
}
