import { useEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n';
import CardFace from '../cards/CardFace.jsx';
import Fly, { FlipIn, tilt, stackEdge, useDealing } from '../cards/Fly.jsx';
import { useReal } from '../../play/real';
import { classifyGroup, solveHand, isWild, canDeclare, MAX_POINTS, FIRST_DROP, MIDDLE_DROP } from '../../../../games/rummy/index.js';
import { sortCards, rankOf, suitOf } from '../../../../games/cards/deck.js';
import { useStableBox } from '../../play/stableBox.js';
import meta from './meta.js';
import { useViewSound, useDealSound } from '../../play/feel/sound';
import './Board.css';

function say(entry, lang, vars) {
  const s = (entry && (entry[lang] || entry.en)) || '';
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k]))) : s;
}

const FALLBACK = ['var(--brass)', 'var(--info)', 'var(--ok)', 'var(--bad)', 'var(--ink-2)', 'var(--brass-deep)'];

// ---- Hand layout: groups of { k, c } (k a stable key so duplicate cards stay distinct). ----
let keySeq = 0;
const mk = (c) => ({ k: `${c}#${++keySeq}`, c });

function autoGroups(hand, by, wildRank) {
  const wild = hand.filter((c) => isWild(c, wildRank));
  const rest = sortCards(hand.filter((c) => !isWild(c, wildRank)), { by });
  const groups = [];
  if (by === 'suit') {
    for (const s of ['S', 'H', 'C', 'D']) {
      const g = rest.filter((c) => suitOf(c) === s);
      if (g.length) groups.push(g.map(mk));
    }
  } else if (rest.length) groups.push(rest.map(mk));
  if (wild.length) groups.push(wild.map(mk));
  return groups;
}

// Best arrangement the solver finds: melds first, then loose cards; with 14 cards the card whose
// removal leaves the fewest points sits alone at the end (the natural discard or finish card).
function bestGroups(hand, wildRank) {
  if (!hand.length || !wildRank) return null;
  let rest = hand;
  let spare = null;
  const memo = new Map();
  if (hand.length === 14) {
    let best = Infinity;
    for (const c of new Set(hand)) {
      const i = hand.indexOf(c);
      const r = hand.slice(0, i).concat(hand.slice(i + 1));
      const v = solveHand(r, wildRank, memo).best;
      // Never set a joker aside: it is worth more inside a group.
      if (v < best && !isWild(c, wildRank)) { best = v; spare = c; rest = r; }
    }
  }
  const sol = solveHand(rest, wildRank, memo);
  // Prefer a declarable shape, else the shape with the fewest loose points (more sequences on ties).
  let k = 4;
  if (sol.val[4] >= 1e9) {
    k = 0;
    for (let j = 1; j < 4; j++) if (sol.val[j] <= sol.val[k]) k = j;
  }
  const a = sol.arrange(k);
  if (!a) return null;
  const out = a.groups.map((g) => g.map(mk));
  if (a.loose.length) out.push(sortCards(a.loose, { by: 'suit' }).map(mk));
  if (spare) out.push([mk(spare)]);
  return out;
}

// Keep the player's arrangement; drop cards that left the hand, add new ones in a group of their own.
function reconcile(groups, hand, wildRank) {
  if (!groups) return { groups: autoGroups(hand, 'suit', wildRank), added: [] };
  const left = new Map();
  for (const c of hand) left.set(c, (left.get(c) || 0) + 1);
  const out = [];
  for (const g of groups) {
    const keep = [];
    for (const it of g) {
      const n = left.get(it.c) || 0;
      if (n > 0) { keep.push(it); left.set(it.c, n - 1); }
    }
    if (keep.length) out.push(keep);
  }
  const added = [];
  for (const c of hand) {
    const n = left.get(c) || 0;
    if (n > 0) { added.push(mk(c)); left.set(c, n - 1); }
  }
  if (added.length) out.push(added);
  return { groups: out, added: added.map((a) => a.k) };
}

function useWidth(ref) {
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return w;
}

// True on a short (landscape phone) screen.
function useShort() {
  const q = '(max-height: 460px)';
  const [s, setS] = useState(() => typeof matchMedia !== 'undefined' && matchMedia(q).matches);
  useEffect(() => {
    if (typeof matchMedia === 'undefined') return undefined;
    const m = matchMedia(q);
    const f = () => setS(m.matches);
    f();
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, []);
  return s;
}

function Mini({ cards, wildRank }) {
  return (
    <span className="rm-mini">
      {cards.map((c, i) => <CardFace key={`${c}-${i}`} card={c} wild={c !== 'JK' && isWild(c, wildRank)} />)}
    </span>
  );
}

export default function Board({ view, me, players = [], onMove, disabled = false }) {
  const lang = useLang();
  const T = meta.text;
  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  const handRef = useRef(null);
  const width = useWidth(handRef);
  useViewSound(view, tableSounds);
  useDealSound(view, (x) => !x.lastAction);
  useReal();
  const bottomRef = useRef(null);
  useStableBox(bottomRef, view?.deal);
  const dealing = useDealing(view?.deal);
  const short = useShort();

  const hand = view && Array.isArray(view.hand) ? view.hand : null;
  const handKey = hand ? hand.slice().sort().join(',') + `|${view.deal}` : '';
  const [lay, setLay] = useState({ key: null, deal: null, groups: null, added: [] });
  const [sel, setSel] = useState([]);
  const [sortNext, setSortNext] = useState('rank');
  const [confirm, setConfirm] = useState(null);
  const [drag, setDrag] = useState(null);
  const dragRef = useRef(null);

  // Derived-state reconcile when the hand changes.
  if (hand && lay.key !== handKey) {
    const fresh = lay.deal !== view.deal;
    const r = reconcile(fresh ? null : lay.groups, hand, view.wildRank);
    setLay({ key: handKey, deal: view.deal, groups: r.groups, added: fresh ? [] : r.added });
    if (sel.length) setSel(sel.filter((k) => r.groups.some((g) => g.some((it) => it.k === k))));
    if (confirm) setConfirm(null);
  }

  const groups = lay.groups || [];
  const items = groups.flat();
  const selItems = items.filter((it) => sel.includes(it.k));

  const wildRank = view?.wildRank;
  const myTurn = !!view && view.phase === 'play' && view.turn === me && !disabled && view.status?.[me] === 'in';
  const drawStep = myTurn && view.step === 'draw';
  const discardStep = myTurn && view.step === 'discard';

  // Points the hand would score now (13 cards) or after the best discard (14 cards).
  const handInfo = useMemo(() => {
    if (!hand || !hand.length || !wildRank) return null;
    if (hand.length === 13) return { pts: Math.min(MAX_POINTS, solveHand(hand, wildRank).best), ready: false };
    if (hand.length === 14) {
      let best = Infinity;
      const memo = new Map();
      for (const c of new Set(hand)) {
        const i = hand.indexOf(c);
        const rest = hand.slice(0, i).concat(hand.slice(i + 1));
        const v = solveHand(rest, wildRank, memo).best;
        if (v < best) best = v;
      }
      return { pts: Math.min(MAX_POINTS, best), ready: best === 0 };
    }
    return null;
  }, [handKey, wildRank]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!view || !Array.isArray(view.seats)) return null;

  const name = (id) => (id === me ? say(T.you, lang) : byId[id]?.name || '');
  const colorOf = (id) => byId[id]?.color || FALLBACK[Math.max(0, view.players.indexOf(id)) % FALLBACK.length];
  const seats = view.seats;
  const meIdx = seats.indexOf(me);
  const others = meIdx >= 0 ? seats.slice(meIdx + 1).concat(seats.slice(0, meIdx)) : seats.slice();

  // ---- Status line ----
  const la = view.lastAction;
  let status = '';
  let tone = '';
  if (view.phase === 'play') {
    if (drawStep) { status = say(T.yourDraw, lang); tone = 'turn'; }
    else if (discardStep) { status = say(T.yourDiscard, lang); tone = 'turn'; }
    else if (la && la.by !== me && la.type === 'declare' && !la.valid) status = say(T.actWrong, lang, { name: name(la.by) });
    else if (la && la.type === 'drop' && la.by !== me) status = say(T.actDrop, lang, { name: name(la.by), pts: la.points });
    else if (la && la.type === 'left') status = say(T.actLeft, lang, { name: name(la.by) });
    else if (la && la.auto && la.by !== me) status = say(T.actTimeout, lang, { name: name(la.by) });
    else status = say(byId[view.turn]?.isBot ? T.thinking : T.theirTurn, lang, { name: name(view.turn) });
  }

  // ---- Moves ----
  const send = (m) => { if (onMove) onMove(m); };
  const clearSel = () => setSel([]);
  const openBlocked = !!view.openBlocked;
  // The last thing an opponent did, so a bot's move can still be read on your own turn.
  const shortCard = (c) => (c === 'JK' ? say(T.joker, lang) : say(T.cardName, lang, { rank: rankOf(c), suit: say(meta.suits[suitOf(c)], lang) }));
  let lastLine = '';
  if (view.phase === 'play' && la && la.by !== me) {
    if (la.type === 'draw') lastLine = la.card ? say(T.actTook, lang, { name: name(la.by), card: shortCard(la.card) }) : say(T.actDrewStock, lang, { name: name(la.by) });
    else if (la.type === 'discard') lastLine = say(T.actThrew, lang, { name: name(la.by), card: shortCard(la.card) });
  }
  const doDiscard = (card) => { send({ type: 'discard', card }); clearSel(); };
  const doDeclare = (finishKey) => {
    const gs = groups.map((g) => g.filter((it) => it.k !== finishKey).map((it) => it.c)).filter((g) => g.length);
    const fin = items.find((it) => it.k === finishKey);
    if (!fin) return;
    send({ type: 'declare', groups: gs });
    clearSel();
  };
  const doGroup = () => {
    if (selItems.length < 2) return;
    const ks = new Set(sel);
    const rest = groups.map((g) => g.filter((it) => !ks.has(it.k))).filter((g) => g.length);
    // Keep the order the cards had in the hand.
    setLay({ ...lay, groups: [...rest, items.filter((it) => ks.has(it.k))] });
    clearSel();
  };
  const doAuto = () => {
    if (!hand) return;
    const g = bestGroups(hand, wildRank);
    if (g) setLay({ ...lay, groups: g, added: [] });
    clearSel();
  };
  const doSort = () => {
    if (hand) setLay({ ...lay, groups: autoGroups(hand, sortNext, wildRank), added: [] });
    setSortNext(sortNext === 'suit' ? 'rank' : 'suit');
    clearSel();
  };
  const toggle = (k) => setSel((s) => (s.includes(k) ? s.filter((x) => x !== k) : [...s, k]));

  // ---- Drag to rearrange (pointer events; a short press without movement is a tap) ----
  const onDown = (e, it) => {
    if (e.button !== undefined && e.button !== 0) return;
    dragRef.current = { k: it.k, c: it.c, x0: e.clientX, y0: e.clientY, active: false, id: e.pointerId };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  };
  const onMoveP = (e) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = e.clientX - d.x0, dy = e.clientY - d.y0;
    if (!d.active && dx * dx + dy * dy > 64) d.active = true;
    if (d.active) setDrag({ k: d.k, c: d.c, x: e.clientX, y: e.clientY });
  };
  const onUp = (e) => {
    const d = dragRef.current;
    dragRef.current = null;
    if (!d) return;
    if (!d.active) { toggle(d.k); return; }
    setDrag(null);
    const el = document.elementFromPoint(e.clientX, e.clientY);
    if (!el) return;
    if (el.closest('.rm-pile-open') && discardStep) {
      if (!(view.mustKeep === d.c && hand.filter((c) => c === d.c).length < 2)) doDiscard(d.c);
      return;
    }
    const without = groups.map((g) => g.filter((it) => it.k !== d.k));
    const moving = items.find((it) => it.k === d.k);
    const cardEl = el.closest('[data-k]');
    if (cardEl && cardEl.dataset.k !== d.k) {
      const tk = cardEl.dataset.k;
      const r = cardEl.getBoundingClientRect();
      const after = e.clientX > r.left + Math.min(r.width, 40) / 2 + (r.width > 60 ? r.width / 4 : 0);
      const ng = without.map((g) => {
        const i = g.findIndex((it) => it.k === tk);
        if (i < 0) return g;
        const c = g.slice();
        c.splice(after ? i + 1 : i, 0, moving);
        return c;
      });
      setLay({ ...lay, groups: ng.filter((g) => g.length) });
      return;
    }
    const segEl = el.closest('[data-g]');
    if (segEl) {
      const gi = Number(segEl.dataset.g);
      const ng = without.map((g, i) => (i === gi ? [...g, moving] : g));
      setLay({ ...lay, groups: ng.filter((g) => g.length) });
      return;
    }
    if (el.closest('.rm-hand')) setLay({ ...lay, groups: [...without.filter((g) => g.length), [moving]] });
  };

  // ---- Hand rows ----
  const n = items.length;
  const W = Math.max(0, width);
  const gapPx = 8;
  const cw = short ? 40 : W <= 340 ? 46 : Math.max(46, Math.min(84, Math.floor(W / 6.4)));
  const oneRowStep = n > 1 ? (W - cw - gapPx * (groups.length - 1)) / (n - 1) : cw;
  const rowsCount = short || oneRowStep >= Math.min(cw * 0.62, 44) || n <= 7 ? 1 : 2;
  // Two rows on narrow screens: whole groups fill the first row up to about half the cards; a group
  // is only split when it is too long for a row on its own.
  const segRows = [];
  if (rowsCount === 1) segRows.push(groups.map((g, gi) => ({ gi, items: g })));
  else {
    const cap = Math.ceil(n / 2) + 1;
    const r1 = [], r2 = [];
    let count = 0;
    groups.forEach((g, gi) => {
      if (r2.length === 0 && count + g.length <= cap) { r1.push({ gi, items: g }); count += g.length; }
      else if (r2.length === 0 && r1.length === 0) {
        r1.push({ gi, items: g.slice(0, cap) });
        r2.push({ gi, items: g.slice(cap), cont: true });
        count += g.length;
      } else r2.push({ gi, items: g });
    });
    segRows.push(r1);
    if (r2.length) segRows.push(r2);
  }
  // Cards overlap inside a group; group gaps stay fixed.
  const stepFor = (row) => {
    const cnt = row.reduce((a, sg) => a + sg.items.length, 0);
    const inner = cnt - row.length;
    const avail = W - gapPx * (row.length - 1) - row.length * cw;
    const st = inner > 0 ? avail / inner : cw;
    return Math.max(18, Math.min(cw + 2, st));
  };

  const groupKind = (gi) => {
    const g = groups[gi];
    if (!g || g.length < 3) return null;
    return classifyGroup(g.map((it) => it.c), wildRank) || 'loose';
  };

  const cardName = (c) => {
    if (c === 'JK') return say(T.joker, lang);
    return say(T.cardName, lang, { rank: rankOf(c), suit: say(meta.suits[suitOf(c)], lang) });
  };

  const dropPts = view.hasDrawn?.[me] ? (view.dropMiddle || MIDDLE_DROP) : (view.dropFirst || FIRST_DROP);
  const isPool = view.pool > 0;
  // Would the 13 cards left after this finish card make a valid hand? (The server checks the same.)
  const declareOk = (finishKey) => {
    const rest = items.filter((it) => it.k !== finishKey).map((it) => it.c);
    return rest.length === 13 && canDeclare(rest, wildRank);
  };
  const one = selItems.length === 1 ? selItems[0] : null;
  const oneLocked = one && view.mustKeep === one.c && hand && hand.filter((c) => c === one.c).length < 2;

  // ---- Deal end panel ----
  const showEnd = view.phase === 'between' || view.phase === 'over';
  let endTitle = '';
  if (showEnd) {
    if (view.phase === 'over') {
      const w = view.winners || [];
      if (view.draw) endTitle = say(T.tie, lang);
      else if (w.includes(me)) endTitle = say(T.youWin, lang);
      else endTitle = say(T.theyWin, lang, { name: w.map(name).join(', ') });
    } else if (!view.dealWinner) endTitle = say(T.dealVoid, lang);
    else endTitle = view.dealWinner === me ? say(T.youWonDeal, lang) : say(T.dealWonBy, lang, { name: name(view.dealWinner) });
  }

  return (
    <div className="rm" onPointerMove={onMoveP} onPointerUp={onUp} onPointerCancel={() => { dragRef.current = null; setDrag(null); }}>
      {/* Opponents */}
      <div className="rm-opps" style={{ '--rm-cols': Math.max(1, others.length) }}>
        {others.map((p) => {
          const st = view.status?.[p];
          const isTurn = view.phase === 'play' && view.turn === p;
          return (
            <div key={p} className={`rm-opp rl-mat rl-wood-dark rl-bevel ${isTurn ? 'is-turn' : ''} ${st !== 'in' ? 'is-out' : ''}`} style={{ '--pc': colorOf(p) }}>
              <span className="rm-opp-dot rl-disc" aria-hidden="true">{(byId[p]?.name || '?').slice(0, 1).toUpperCase()}</span>
              <span className="rm-opp-main">
                <span className="rm-opp-name">{name(p)}</span>
                <span className="rm-opp-sub">
                  {st === 'dropped' ? say(T.dropped, lang)
                    : st === 'wrong' ? say(T.wrongShow, lang)
                      : st === 'left' || view.left?.[p] ? say(T.leftShort, lang)
                        : <span className="rm-opp-count" title={say(T.cards, lang, { n: view.counts?.[p] ?? 0 })} aria-label={say(T.cards, lang, { n: view.counts?.[p] ?? 0 })}><span className="rm-mini-back" aria-hidden="true" />{view.counts?.[p] ?? 0}</span>}
                  {view.deal > 1 || isPool ? <span className="rm-opp-total">{say(T.ptsShort, lang, { n: view.totals?.[p] ?? 0 })}</span> : null}
                </span>
              </span>
            </div>
          );
        })}
      </div>

      {/* Status */}
      <div className="rm-status" aria-live="polite">
        {isPool
          ? <span className="rm-deal">{say(T.poolDeal, lang, { n: view.deal, limit: view.pool })}</span>
          : view.deals > 1 && <span className="rm-deal">{say(T.deal, lang, { n: view.deal, total: view.deals })}</span>}
        {status && <span className={`rm-turn ${tone ? `is-${tone} rl-mat rl-brass rl-plaque` : ''}`}>{status}</span>}
      </div>

      {!short && <p className="rm-last" aria-live="polite">{drawStep && openBlocked ? say(T.openJoker, lang) : lastLine}</p>}

      {/* Table centre */}
      <div className="rm-table rl-mat rl-wood rl-frame">
       <div className="rm-felt rl-mat rl-felt rl-surface">
        <button
          type="button"
          className={`rm-pile rm-pile-stock ${drawStep ? 'is-live' : ''}`}
          disabled={!drawStep || (!view.stockCount && view.discardCount <= 1)}
          onClick={() => send({ type: 'draw', from: 'stock' })}
          aria-label={`${say(T.drawStock, lang)}, ${view.stockCount}`}
        >
          <span className="rm-pile-stack">
            <CardFace faceDown style={{ '--cf-sh': stackEdge(view.stockCount) }} />
            <span className="rm-wild" aria-label={say(T.wildIs, lang, { rank: wildRank })}>
              <CardFace card={view.wildCard} className="rm-wild-card" wild />
            </span>
          </span>
          <span className="rm-pile-label rl-mat rl-brass rl-plaque">{say(T.stock, lang)} <b>{view.stockCount}</b></span>
        </button>
        <button
          type="button"
          className={`rm-pile rm-pile-open ${drawStep && view.discardTop && !openBlocked ? 'is-live' : ''} ${drag && discardStep ? 'is-target' : ''}`}
          disabled={!drawStep || !view.discardTop || openBlocked}
          onClick={() => send({ type: 'draw', from: 'discard' })}
          aria-label={`${say(T.drawOpen, lang)}${view.discardTop ? `, ${cardName(view.discardTop)}` : ''}`}
        >
          <span className="rm-pile-stack">
            {view.discardTop && view.discardCount > 1 ? <span className="rm-under u1" style={{ '--r': `${tilt(`u1${view.discardCount}`, 7) - 6}deg` }} /> : null}
            {view.discardTop && view.discardCount > 2 ? <span className="rm-under u2" style={{ '--r': `${tilt(`u2${view.discardCount}`, 7) + 6}deg` }} /> : null}
            {view.discardTop
              ? <span className="rm-top" key={`${view.discardTop}-${view.discardCount}`} style={{ '--r': `${tilt(view.discardTop + view.discardCount, 5)}deg` }}><Fly dx={0} dy={110}><CardFace card={view.discardTop} wild={view.discardTop !== 'JK' && isWild(view.discardTop, wildRank)} /></Fly></span>
              : <span className="rm-pile-empty" />}
          </span>
          <span className="rm-pile-label">{say(T.openPile, lang)}</span>
        </button>
       </div>
      </div>

      {/* My hand */}
      <div ref={bottomRef} className="rm-handwrap">
        {hand && handInfo && view.phase === 'play' && view.status?.[me] === 'in' && (
          <div className={`rm-pts ${handInfo.ready ? 'is-ready' : ''}`}>
            {handInfo.ready ? say(T.canDeclare, lang) : say(T.handPoints, lang, { pts: handInfo.pts })}
          </div>
        )}
        <div className={`rm-hand rows-${rowsCount}`} ref={handRef} style={{ '--cw': `${cw}px` }} aria-label={say(T.handLabel, lang)}>
          {hand && W > 0 && segRows.map((row, ri) => {
            const step = stepFor(row);
            return (
              <div className="rm-row" key={ri}>
                {row.map((seg) => {
                  const kind = !seg.cont ? groupKind(seg.gi) : null;
                  const segW = cw + (seg.items.length - 1) * step;
                  return (
                    <div className={`rm-seg ${kind ? `is-${kind}` : ''}`} key={`${seg.gi}-${seg.cont ? 'c' : 'a'}`} data-g={seg.gi} style={{ width: segW }}>
                      <div className="rm-seg-cards">
                        {seg.items.map((it, i) => {
                          const sn = seg.items.length;
                          const sm = (sn - 1) / 2;
                          const sd = i - sm;
                          const rot = Math.max(-5, Math.min(5, sd * 1.7));
                          const dy = (sd * sd - sm * sm) * 0.18;
                          const isSel = sel.includes(it.k);
                          const isNew = lay.added.includes(it.k);
                          const keep = view.mustKeep === it.c && isNew;
                          return (
                            <button
                              type="button"
                              key={it.k}
                              data-k={it.k}
                              className={`rm-card ${isSel ? 'is-sel' : ''} ${isNew ? 'is-new' : ''} ${drag?.k === it.k ? 'is-dragging' : ''}`}
                              style={{ left: i * step, zIndex: i + 1, '--i': i, '--rot': `${rot.toFixed(2)}deg`, '--dy': `${dy.toFixed(1)}px` }}
                              aria-pressed={isSel}
                              aria-label={cardName(it.c)}
                              title={keep ? say(T.pickedKeep, lang) : undefined}
                              onPointerDown={(e) => onDown(e, it)}
                              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(it.k); } }}
                            >
                              {isNew && lay.deal === view.deal && hand.length > 1
                                ? <FlipIn><CardFace card={it.c} wild={it.c !== 'JK' && isWild(it.c, wildRank)} /></FlipIn>
                                : dealing
                                  ? <FlipIn delay={items.findIndex((x) => x.k === it.k) * 38 + 320}><CardFace card={it.c} wild={it.c !== 'JK' && isWild(it.c, wildRank)} /></FlipIn>
                                  : <CardFace card={it.c} wild={it.c !== 'JK' && isWild(it.c, wildRank)} />}
                              {isNew && <span className="rm-new-dot" aria-hidden="true" />}
                            </button>
                          );
                        })}
                      </div>
                      {kind && <span className="rm-seg-label">{say(T[kind], lang)}</span>}
                      <span className="rm-tray rl-mat rl-wood-dark" aria-hidden="true" />
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>

      {/* Actions */}
      {hand && view.phase === 'play' && view.status?.[me] === 'in' && (
        <div className="rm-actions">
          <button type="button" className="rm-btn rl-key" onClick={doSort}>{say(sortNext === 'suit' ? T.sortSuit : T.sortRank, lang)}</button>
          {selItems.length < 2 && <button type="button" className="rm-btn rl-key" onClick={doAuto}>{say(T.autoGroup, lang)}</button>}
          {selItems.length >= 2 && <button type="button" className="rm-btn rl-key" onClick={doGroup}>{say(T.group, lang)}</button>}
          {drawStep && selItems.length < 2 && (
            <button type="button" className="rm-btn rl-key is-quiet" onClick={() => setConfirm('drop')}>{say(T.drop, lang, { pts: dropPts })}</button>
          )}
          {discardStep && one && (
            <>
              <button type="button" className="rm-btn rl-key rl-key-brass is-main" disabled={!!oneLocked} onClick={() => doDiscard(one.c)}>{say(T.discard, lang)}</button>
              <button type="button" className="rm-btn rl-key is-declare" onClick={() => setConfirm({ declare: one.k })}>{say(T.declare, lang)}</button>
            </>
          )}
        </div>
      )}

      {confirm && (
        <div className="rm-confirm rl-mat rl-wood-dark rl-bevel rl-float" role="dialog" aria-modal="false">
          <p>{confirm === 'drop' ? say(T.confirmDrop, lang, { pts: dropPts }) : say(declareOk(confirm.declare) ? T.confirmDeclare : T.confirmDeclareBad, lang)}</p>
          <div className="rm-confirm-row">
            <button type="button" className="rm-btn rl-key" onClick={() => setConfirm(null)}>{say(T.no, lang)}</button>
            <button
              type="button"
              className="rm-btn rl-key rl-key-brass is-main"
              onClick={() => {
                const c = confirm;
                setConfirm(null);
                if (c === 'drop') send({ type: 'drop' });
                else doDeclare(c.declare);
              }}
            >{say(T.yes, lang)}</button>
          </div>
        </div>
      )}

      {showEnd && (
        <div className="rm-end rl-mat rl-paper" role="dialog" aria-label={endTitle}>
          <div className="rm-end-head">
            <strong className={view.phase === 'over' && (view.winners || []).includes(me) ? 'is-good' : ''}>{endTitle}</strong>
            <span className="rm-end-sub">{view.phase === 'over' ? say(isPool ? T.lastLeft : T.lowWins, lang) : say(T.nextDeal, lang)}</span>
            <span className="rm-end-sub">{view.dealWinner ? say(view.declaredBy === view.dealWinner ? T.whyDeclared : T.whyLast, lang, { name: name(view.dealWinner) }) : ''}</span>
          </div>
          <div className="rm-end-list">
            {seats.map((p) => {
              const rv = view.reveal?.[p];
              const st = view.status?.[p];
              return (
                <div className="rm-end-row rl-mat rl-paper" key={p} style={{ '--pc': colorOf(p) }}>
                  <div className="rm-end-who">
                    <span className="rm-opp-dot" aria-hidden="true">{(byId[p]?.name || '?').slice(0, 1).toUpperCase()}</span>
                    <span className="rm-end-name">{name(p)}</span>
                    <span className="rm-end-tag">
                      {p === view.dealWinner && view.declaredBy === p ? say(T.validShow, lang)
                        : (view.knocked || []).includes(p) ? say(T.knockedOut, lang)
                          : st === 'dropped' ? say(T.dropped, lang) : st === 'wrong' ? say(T.wrongShow, lang) : st === 'left' ? say(T.leftShort, lang) : ''}
                    </span>
                    <span className="rm-end-pts"><small>{say(T.pointsCol, lang)}</small> {view.dealPoints?.[p] ?? 0}</span>
                    {(view.deals > 1 || isPool) && <span className="rm-end-pts"><small>{say(T.totalCol, lang)}</small> {view.totals?.[p] ?? 0}</span>}
                  </div>
                  {rv && (
                    <div className="rm-end-cards">
                      {(rv.groups || []).map((g, i) => <Mini key={i} cards={g} wildRank={wildRank} />)}
                      {rv.loose && rv.loose.length > 0 && <span className="rm-end-loose"><Mini cards={rv.loose} wildRank={wildRank} /></span>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {drag && (
        <div className="rm-ghost" style={{ left: drag.x, top: drag.y, '--cw': `${cw}px` }} aria-hidden="true">
          <CardFace card={drag.c} />
        </div>
      )}
    </div>
  );
}

// Sounds from what changed on the table (play/feel/sound.js).
function tableSounds(p, n, sound) {
  if (n.deal !== p.deal) { sound('deal'); return; }
  const a = n.lastAction;
  if (!a) return;
  const same = p.lastAction && JSON.stringify(p.lastAction) === JSON.stringify(a)
    && p.discardCount === n.discardCount && p.stockCount === n.stockCount;
  if (same) return;
  if (a.type === 'draw') sound('pick');
  else if (a.type === 'discard') sound('card');
  else if (a.type === 'declare') sound(a.valid ? 'goal' : 'foul');
  else if (a.type === 'drop') sound('thunk');
}
