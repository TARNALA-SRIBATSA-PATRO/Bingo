// Shared solitaire table (Klondike, FreeCell; later Spider, Pyramid, TriPeaks). See
// games/solitaire/README.md. One component draws the felt, the piles and every card from the
// pure geometry in layout.js, and handles:
//   tap      a card or column: the best legal move for it (home first, then a column, then a cell);
//            the exact card is tried first, then its neighbours, so a thin overlap still works
//   (a quick second tap on the same pile is ignored, so a habitual double-tap never sends the
//   card that the first tap uncovered)
//   drag     pointer capture; the card stays exactly under the finger and drops on the pile under
//            the finger (or the pile the card overlaps most), else springs back
//   stock    tap to turn cards
// plus undo, hint, auto-finish once the game says it is solved, the deal, weighted card motion,
// turn-over flips, a win celebration, sounds, and the race strip with everyone's progress.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n';
import CardFace from '../cards/CardFace.jsx';
import { stackEdge } from '../cards/Fly.jsx';
import { useReal, calm, spring } from '../../play/real';
import { useViewSound, useGameSound } from '../../play/feel/sound';
import { haptic } from '../../utils/haptics';
import { findTarget, face, MAX_DEAL } from '../../../../games/solitaire/core.js';
import { makeLayout, zoneAt, overlapOrder } from './layout.js';
import { say, cardName, clock } from './text.js';
import './solitaire.css';

const DRAG_SLOP = 6;
const DOUBLE_MS = 340;

function useBox(ref) {
  const [box, setBox] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const read = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    read();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return box;
}

function useNow(on) {
  const [, setT] = useState(0);
  useEffect(() => {
    if (!on) return undefined;
    const i = setInterval(() => setT((x) => x + 1), 1000);
    return () => clearInterval(i);
  }, [on]);
  return Date.now();
}

// Stacking: later cards in a pile lie on top; tableau cards above the top-row piles.
const zOf = (c) => c.z + (c.pile[0] === 't' ? 10 : 2);
const tf = (x, y) => `translate(${Math.round(x)}px, ${Math.round(y)}px)`;

// Icons drawn inline (no emoji).
const Icon = {
  undo: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 7H4V2" /><path d="M4.5 7A8 8 0 1 1 4 13" /></svg>,
  hint: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18h6M10 21h4" /><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z" /></svg>,
  finish: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l4 4 10-10" /></svg>,
  stop: <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" /></svg>,
  recycle: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.6" /><path d="M20 3.5v5.1h-5.1" /><path d="M20 12a8 8 0 0 1-13.7 5.6L4 15.4" /><path d="M4 20.5v-5.1h5.1" /></svg>,
};

// Optional props for other layouts:
//   tapMove(board, pileId, opts, picked) -> { move } | { pick: pileId } | null   what a tap does
//   covered(board, pileId) -> bool       a card that another lies on: dimmed, not draggable
//   stuck(board, opts) -> bool           no move left (a line of news says so)
//   extraStat(view) -> { k, v } | null   one more figure in the top row
//   footNote                             text under the table when there is no other news
export default function SolitaireTable({ view, me, players = [], onMove, disabled = false, desc, spec, hint, text: T, label, clockSkew = 0, deadline = null, wasteFan = 1, slotMark, tapMove, covered, stuck, extraStat, footNote, onRestart }) {
  const lang = useLang();
  useReal();
  const sound = useGameSound();
  const feltRef = useRef(null);
  const box = useBox(feltRef);
  const mine = view?.mine || null;
  const opts = view?.opts || {};
  const board = useMemo(() => (mine ? { piles: mine.piles, x: { recycles: mine.info?.recycles || 0 } } : null), [mine]);
  const [picked, setPicked] = useState(null);
  useEffect(() => { setPicked(null); }, [mine?.seq]);
  const L = useMemo(() => (board && box.w > 0 && box.h > 0 ? makeLayout(desc, box.w, box.h, board, { wasteFan }) : null), [board, box.w, box.h, desc, wasteFan]);
  const cardEls = useRef(new Map());
  const prevPos = useRef(new Map());
  const pending = useRef(null); // { seq, pos: Map(key -> {x, y}) } cards left where they were dropped
  const drag = useRef(null);
  const press = useRef(null);
  const lastTap = useRef({ pile: null, t: -1e9, x: -99, y: -99 });
  const [dragKeys, setDragKeys] = useState(null);
  const [dropTo, setDropTo] = useState(null);
  const [hintOn, setHintOn] = useState(null);
  const [note, setNote] = useState('');
  const [stopArm, setStopArm] = useState(false);
  const [flipping, setFlipping] = useState(() => new Set());
  const [celebrate, setCelebrate] = useState(false);
  const live = !!(mine && !mine.done && !view.over && !disabled && onMove);
  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  const nameOf = (id) => (id === me ? say(T.you, lang) : byId[id]?.name || '');
  const colorOf = (id) => byId[id]?.color || 'var(--brass)';
  const ids = useMemo(() => (spec ? spec.pileIds(opts) : []), [spec, opts]);
  const [panelShut, setPanelShut] = useState(null); // seq whose "no moves" panel was closed
  const [flash, setFlash] = useState(null); // the pile a card just went home to
  const [dealAsk, setDealAsk] = useState(null); // text in the "play a deal number" box

  // ---- sounds ---------------------------------------------------------------------------------
  useViewSound(view, (p, n, play) => {
    const a = p.mine, b = n.mine;
    if (!a || !b || a.seq === b.seq || !b.last) return;
    const ops = b.last.ops || [];
    // A finished Spider run or a Pyramid pair chimes; a dealt row sounds like a deal.
    const home = b.last.type === 'undo' ? null : ops.filter((o) => o.k === 'mv' && o.t[0] === 'f').pop();
    const big = !!home && home.t === 'f0' && (home.n === 13 || home.f[0] === 'p' || home.f === 'w');
    if (big) setTimeout(() => play('match'), 90);
    if (home) { setFlash({ pile: home.t, seq: b.seq }); haptic(big ? 'capture' : 'move'); }
    if (b.done === 'clear' && a.done !== 'clear') haptic('line');
    if (b.last.type === 'draw') play(ops.some((o) => o.k === 'rc') ? 'flip' : ops.filter((o) => o.k === 'dl').length > 1 ? 'deal' : 'pick');
    else if (b.last.type === 'auto') play('deal');
    else if (b.last.type === 'undo') play('tap');
    else if (b.last.type === 'move') {
      play(ops.some((o) => o.k === 'mv' && o.t[0] === 'f') ? 'place' : 'card');
      if (ops.some((o) => o.k === 'fl')) setTimeout(() => play('flip'), 120);
    }
  });

  const send = useCallback((move) => {
    if (!live) return false;
    setHintOn(null);
    setNote('');
    onMove(move);
    return true;
  }, [live, onMove]);

  // ---- motion: FLIP every card from where it was drawn last time ------------------------------
  const dealt = useRef(false);
  const flipTimer = useRef(null);
  useEffect(() => () => clearTimeout(flipTimer.current), []);
  useLayoutEffect(() => {
    if (!L) return;
    const still = calm();
    const last = mine?.last;
    const auto = last && last.type === 'auto';
    const autoOrder = auto ? L.cards.filter((c) => c.pile[0] === 'f').map((c) => c.key) : [];
    const stockP = L.piles.s || null;
    const inDeal = (c) => c.pile[0] === 't' || c.pile[0] === 'p';
    const dealing = !dealt.current && mine && mine.moves === 0 && !still;
    const turned = new Set();
    L.cards.forEach((c) => {
      const el = cardEls.current.get(c.key);
      if (!el) return;
      let pos = { x: c.x, y: c.y };
      if (drag.current && drag.current.keys.includes(c.key)) return;
      const held = pending.current && pending.current.pos.get(c.key);
      if (held && pending.current.seq === mine?.seq) { el.style.transform = tf(held.x, held.y); return; }
      // Inline z-index is owned here (an animation lifts a card, then puts it back on its own z).
      const z = String(zOf(c));
      el.dataset.z = z;
      el.style.zIndex = z;
      el.style.transform = tf(pos.x, pos.y);
      const prev = held || prevPos.current.get(c.key);
      if (still) return;
      if (dealing && inDeal(c)) {
        const from = stockP || { x: L.w / 2 - L.cardW / 2, y: -L.cardH };
        const n = Number(c.pile.slice(1));
        const i = c.pile[0] === 'p' ? n * 1.6 : c.index * 8 + n;
        el.animate([{ transform: tf(from.x, from.y), opacity: 0.4 }, { transform: tf(pos.x, pos.y), opacity: 1 }], { duration: 380, delay: i * 26, easing: 'cubic-bezier(0.25, 0.8, 0.3, 1)', fill: 'backwards' });
        if (c.up) turned.add(c.key);
        return;
      }
      if (prev && (Math.abs(prev.x - pos.x) > 0.5 || Math.abs(prev.y - pos.y) > 0.5)) {
        const s = spring(260, 24);
        const k = autoOrder.indexOf(c.key);
        const delay = k >= 0 ? k * 55 : 0;
        el.style.zIndex = String(800 + c.z);
        const a = el.animate([{ transform: tf(prev.x, prev.y) + ' scale(1.04)' }, { transform: tf(pos.x, pos.y) }], { duration: Math.min(560, s.duration), delay, easing: s.easing, fill: 'backwards' });
        const settle = () => { if (!el.classList.contains('is-dragging')) el.style.zIndex = el.dataset.z || ''; };
        a.finished.then(settle, settle);
      } else if (!prev && c.up && prevPos.current.size) {
        // A card that just turned face up, or came off the stock.
        if (c.pile === 'w' && stockP) {
          el.animate([{ transform: tf(stockP.x, stockP.y) + ' scaleX(0.1)' }, { transform: tf(pos.x, pos.y) }], { duration: 300, easing: 'cubic-bezier(0.25, 0.8, 0.3, 1)' });
        } else {
          el.animate([{ transform: tf(pos.x, pos.y) + ' scaleX(0.05)' }, { transform: tf(pos.x, pos.y) }], { duration: 260, easing: 'cubic-bezier(0.3, 0.9, 0.4, 1)' });
        }
      }
    });
    if (dealing) {
      dealt.current = true;
      sound('deal');
      if (turned.size) {
        // Not tied to this effect's cleanup: the next view (a racer's move, the clock) re-runs the
        // effect, and the dealt cards must still turn face up.
        setFlipping(new Set(turned));
        clearTimeout(flipTimer.current);
        flipTimer.current = setTimeout(() => setFlipping(new Set()), 26 * 60 + 420);
      }
    } else if (mine) dealt.current = true;
    if (pending.current && pending.current.seq !== mine?.seq) pending.current = null;
    const m = new Map();
    for (const c of L.cards) m.set(c.key, { x: c.x, y: c.y });
    prevPos.current = m;
    return undefined;
  }, [L, mine?.seq]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- auto-finish once solved ------------------------------------------------------------------
  useEffect(() => {
    if (!live || !mine?.canAuto) return undefined;
    const t = setTimeout(() => send({ type: 'auto' }), 450);
    return () => clearTimeout(t);
  }, [live, mine?.canAuto, mine?.seq, send]);

  // ---- celebration --------------------------------------------------------------------------
  const wasDone = useRef(mine?.done);
  useEffect(() => {
    if (mine?.done === 'clear' && wasDone.current !== 'clear') setCelebrate(true);
    wasDone.current = mine?.done;
  }, [mine?.done]);

  useEffect(() => { if (!stopArm) return undefined; const t = setTimeout(() => setStopArm(false), 3000); return () => clearTimeout(t); }, [stopArm]);
  useEffect(() => { if (!hintOn) return undefined; const t = setTimeout(() => setHintOn(null), 2200); return () => clearTimeout(t); }, [hintOn]);
  useEffect(() => { if (!note) return undefined; const t = setTimeout(() => setNote(''), 2600); return () => clearTimeout(t); }, [note]);

  // ---- moves from taps ------------------------------------------------------------------------
  const legal = (m) => board && !spec.check(board, m, opts);

  const shake = (key) => {
    const el = key && cardEls.current.get(key);
    if (el && !calm()) el.animate([{ translate: '0 0' }, { translate: '-5px 0' }, { translate: '5px 0' }, { translate: '-3px 0' }, { translate: '0 0' }], { duration: 300 });
    sound('miss');
    haptic('move');
  };

  const tapPile = (pile, index, at = { x: -99, y: -99 }) => {
    if (!live || !board) return;
    const p = board.piles[pile];
    if (!p) return;
    if (pile === 's') {
      const e = spec.check(board, { type: 'draw' }, opts);
      if (!e) { send({ type: 'draw' }); return; }
      sound('miss');
      if (T.refused?.[e]) setNote(say(T.refused[e], lang));
      return;
    }
    if (tapMove) {
      const r = tapMove(board, pile, opts, picked);
      if (r?.move) { lastTap.current = { pile, t: performance.now(), x: at.x, y: at.y }; send(r.move); }
      else if (r && 'pick' in r) { setPicked(r.pick); if (r.pick) sound('tap'); }
      else { setPicked(null); shake(L?.cards.find((c) => c.pile === pile && c.index === p.c.length - 1)?.key); setNote(say(T.cantMove, lang)); }
      return;
    }
    const topCard = p.c.length > p.d ? p.c[p.c.length - 1] : null;
    if (!topCard) return;
    const mv = columnMove(pile, index);
    if (mv) { lastTap.current = { pile, t: performance.now(), x: at.x, y: at.y }; send(mv); return; }
    const first = pile[0] === 't' ? Math.max(p.d, Math.min(p.c.length - 1, index ?? p.c.length - 1)) : p.c.length - 1;
    shake(L?.cards.find((c) => c.pile === pile && c.index === first)?.key);
    setNote(say(T.cantMove, lang));
  };

  // The move a tap on this pile makes: for a column the tapped card first, then the cards nearest
  // to it.
  const columnMove = (pile, index) => {
    const p = board.piles[pile];
    if (!p || p.c.length <= p.d) return null;
    if (pile[0] !== 't') return findTarget(spec, board, pile, 1, opts);
    const first = Math.max(p.d, Math.min(p.c.length - 1, index ?? p.c.length - 1));
    const order = [];
    for (let i = p.d; i < p.c.length; i++) order.push(i);
    order.sort((a, b) => Math.abs(a - first) - Math.abs(b - first) || b - a);
    for (const i of order) {
      const mv = findTarget(spec, board, pile, p.c.length - i, opts);
      if (mv) return mv;
    }
    return null;
  };

  // Small cards: a tap just beside a card that can move counts for it, as if every card had a
  // 48 px wide target. Only used when the pile actually under the finger has nothing to do.
  const snapTap = (pile, index, pt) => {
    if (!L || pile === 's' || L.cardW >= 48) return [pile, index];
    const acts = (id, i) => (tapMove ? !!tapMove(board, id, opts, picked) : !!columnMove(id, i));
    if (acts(pile, index)) return [pile, index];
    const slop = (48 - L.cardW) / 2 + L.gap;
    let best = null, bestD = slop;
    for (const id of ids) {
      const p = L.piles[id];
      if (!p || id === pile || id === 's' || !acts(id, null)) continue;
      const bottom = p.kind === 'tableau' ? p.bottom : p.y + L.cardH;
      const d = Math.hypot(Math.max(p.x - pt.x, 0, pt.x - p.x - L.cardW), Math.max(p.y - pt.y, 0, pt.y - bottom));
      if (d < bestD) { best = id; bestD = d; }
    }
    return best ? [best, null] : [pile, index];
  };

  // ---- pointer: tap or drag ---------------------------------------------------------------------
  const local = (e) => {
    const r = feltRef.current.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const onPointerDown = (e) => {
    if (!L || !live || (e.button !== undefined && e.button !== 0)) return;
    const pt = local(e);
    const cardEl = e.target.closest?.('[data-key]');
    let pile = null, index = null;
    if (cardEl) {
      const c = L.cards.find((x) => x.key === cardEl.dataset.key);
      if (c) { pile = c.pile; index = c.index; }
    }
    if (!pile) pile = zoneAt(L, pt.x, pt.y, ids);
    if (!pile) return;
    press.current = { id: e.pointerId, x: pt.x, y: pt.y, pile, index };
    try { feltRef.current.setPointerCapture(e.pointerId); } catch {}
  };

  const startDrag = (pt) => {
    const pr = press.current;
    const p = board.piles[pr.pile];
    if (!p || pr.pile === 's' || pr.index === null || pr.index < p.d || !p.c[pr.index] || covered?.(board, pr.pile)) return false;
    let idx = pr.index;
    if (pr.pile[0] !== 't') idx = p.c.length - 1;
    const keys = L.cards.filter((c) => c.pile === pr.pile && c.index >= idx).sort((a, b) => a.index - b.index);
    if (!keys.length) return false;
    const base = keys[0];
    drag.current = { pile: pr.pile, idx, n: p.c.length - idx, keys: keys.map((k) => k.key), rel: keys.map((k) => ({ x: k.x - base.x, y: k.y - base.y })), ox: pt.x - base.x, oy: pt.y - base.y, x: base.x, y: base.y };
    setDragKeys(drag.current.keys);
    keys.forEach((k, i) => { const el = cardEls.current.get(k.key); if (el) { el.style.zIndex = String(1000 + i); el.classList.add('is-dragging'); } });
    return true;
  };

  const moveDrag = (pt) => {
    const d = drag.current;
    d.x = pt.x - d.ox; d.y = pt.y - d.oy;
    d.keys.forEach((k, i) => { const el = cardEls.current.get(k); if (el) el.style.transform = tf(d.x + d.rel[i].x, d.y + d.rel[i].y); });
    const to = dropTries(d, pt)[0] || null;
    if (to !== d.to) { d.to = to; setDropTo(to); }
  };

  // Where a drop would go: the pile under the finger first, then the piles the cards overlap
  // most. Over its own pile the cards go back.
  const dropTries = (d, pt) => {
    const tries = [];
    const under = zoneAt(L, pt.x, pt.y, ids);
    if (under) tries.push(under);
    for (const id of overlapOrder(L, { x: d.x, y: d.y }, ids)) if (!tries.includes(id)) tries.push(id);
    const out = [];
    for (const to of tries) {
      if (to === d.pile) break;
      if (legal({ type: 'move', from: d.pile, to, n: d.n })) out.push(to);
    }
    // Let go just beside a pile that fits: snap to the nearest one.
    if (!out.length && under !== d.pile) {
      const cx = d.x + L.cardW / 2, cy = d.y + L.cardH / 2;
      let best = null, bestD = L.cardW * 1.25;
      for (const id of ids) {
        const p = L.piles[id];
        if (!p || id === d.pile || !legal({ type: 'move', from: d.pile, to: id, n: d.n })) continue;
        const low = (p.kind === 'tableau' ? Math.max(p.y, p.bottom - L.cardH) : p.y) + L.cardH / 2;
        const gapY = Math.max(p.y + L.cardH / 2 - cy, 0, cy - low);
        const dist = Math.hypot(p.x + L.cardW / 2 - cx, gapY);
        if (dist < bestD) { best = id; bestD = dist; }
      }
      if (best) out.push(best);
    }
    return out.slice(0, 1);
  };

  const endDrag = (pt) => {
    const d = drag.current;
    drag.current = null;
    setDragKeys(null);
    setDropTo(null);
    const to = dropTries(d, pt)[0];
    // Until the new view places them, dropped cards stay on top where they were let go.
    d.keys.forEach((k, i) => { const el = cardEls.current.get(k); if (el) { el.style.zIndex = to ? String(900 + i) : el.dataset.z || ''; el.classList.remove('is-dragging'); } });
    if (to) {
      const pos = new Map();
      d.keys.forEach((k, i) => pos.set(k, { x: d.x + d.rel[i].x, y: d.y + d.rel[i].y }));
      pending.current = { seq: mine.seq, pos };
      send({ type: 'move', from: d.pile, to, n: d.n });
      // If no new view comes (an error), let the cards fly back.
      setTimeout(() => { if (pending.current && pending.current.pos === pos) { pending.current = null; flyBack(d); } }, 1600);
      return;
    }
    flyBack(d);
  };

  const flyBack = (d) => {
    d.keys.forEach((k, i) => {
      const el = cardEls.current.get(k);
      const c = L.cards.find((x) => x.key === k);
      if (!el || !c) return;
      el.style.transform = tf(c.x, c.y);
      const z = String(zOf(c));
      if (calm()) { el.style.zIndex = z; return; }
      el.style.zIndex = String(900 + i);
      const s = spring(240, 20);
      const a = el.animate([{ transform: tf(d.x + d.rel[i].x, d.y + d.rel[i].y) }, { transform: tf(c.x, c.y) }], { duration: Math.min(520, s.duration), easing: s.easing });
      const settle = () => { el.style.zIndex = el.dataset.z || z; };
      a.finished.then(settle, settle);
    });
  };

  const onPointerMove = (e) => {
    const pr = press.current;
    if (!pr || pr.id !== e.pointerId) return;
    const pt = local(e);
    if (!drag.current) {
      if (Math.hypot(pt.x - pr.x, pt.y - pr.y) < DRAG_SLOP) return;
      if (!startDrag(pt)) { press.current = null; return; }
    }
    e.preventDefault();
    moveDrag(pt);
  };

  const onPointerUp = (e) => {
    const pr = press.current;
    if (!pr || pr.id !== e.pointerId) return;
    press.current = null;
    try { feltRef.current.releasePointerCapture(e.pointerId); } catch {}
    const pt = local(e);
    if (drag.current) { endDrag(pt); return; }
    // The second half of a double-tap after a tap that already moved a card: same pile, or the
    // same spot (the card is still flying away from under the finger).
    const last = lastTap.current;
    if (pr.pile !== 's' && performance.now() - last.t < DOUBLE_MS && (last.pile === pr.pile || Math.hypot(pt.x - last.x, pt.y - last.y) < 32)) return;
    tapPile(...snapTap(pr.pile, pr.index, pt), pt);
  };

  const onPointerCancel = () => {
    press.current = null;
    if (drag.current) {
      const d = drag.current;
      drag.current = null;
      setDragKeys(null);
      setDropTo(null);
      d.keys.forEach((k) => { const el = cardEls.current.get(k); if (el) { el.classList.remove('is-dragging'); el.style.zIndex = el.dataset.z || ''; } });
      flyBack(d);
    }
  };

  // ---- hint, undo, stop -------------------------------------------------------------------------
  const showHint = () => {
    if (!live) return;
    const m = hint ? hint(view) : null;
    if (!m) { setNote(say(T.noHint, lang)); sound('miss'); return; }
    if (m.type === 'draw') { setHintOn({ from: 's' }); setNote(say(T.hintDraw, lang)); return; }
    if (m.type === 'auto') { send(m); return; }
    setHintOn({ from: m.from, to: m.to, idx: board.piles[m.from].c.length - (m.n || 1) });
    sound('tap');
  };

  // ---- render -------------------------------------------------------------------------------------
  const now = useNow(!view?.over);
  const serverNow = now + (clockSkew || 0);
  const solo = !!view?.solo;
  const endsLocal = deadline || (view?.endsAt ? view.endsAt - (clockSkew || 0) : null);
  const elapsed = mine?.at !== null && mine?.at !== undefined ? mine.at : Math.max(0, serverNow - (view?.startedAt || serverNow));
  const timeText = endsLocal && !view.over ? clock(endsLocal - now) : clock(elapsed);
  const timeLabel = endsLocal && !view.over ? say(T.timeLeft, lang) : say(T.time, lang);
  const total = view?.total || 52;
  const others = view ? view.players.filter((id) => id !== me) : [];

  const statusOf = (pr) => (pr.done === 'clear' ? say(T.statusCleared, lang) : pr.done === 'resign' ? say(T.statusStopped, lang) : pr.done === 'left' ? say(T.statusLeft, lang) : '');

  const slotLabel = (id) => {
    const p = board?.piles[id];
    if (!p) return id;
    if (id === 's') return p.c.length ? say(T.stock, lang, { n: p.c.length }) : mine?.info?.canRecycle ? say(T.stockEmpty, lang) : say(T.stockDone, lang);
    const topCard = p.c.length > p.d ? p.c[p.c.length - 1] : null;
    const what = topCard ? say(T.topCard, lang, { card: cardName(topCard, lang, T) }) : say(T.emptyPile, lang);
    if (id === 'w') return `${say(T.waste, lang)}, ${what}`;
    const n = Number(id.slice(1)) + 1;
    const name = id[0] === 'f' ? say(T.foundation, lang, { n }) : id[0] === 'c' ? say(T.cell, lang, { n }) : say(T.column, lang, { n });
    return `${name}, ${what}`;
  };

  const isStuck = live && !!board && !!stuck?.(board, opts);
  const extra = view && mine ? extraStat?.(view) : null;
  const showStuck = isStuck && panelShut !== mine.seq && dealAsk === null;
  const dealNumber = Number(dealAsk);
  const dealOk = Number.isInteger(dealNumber) && dealNumber >= 1 && dealNumber <= MAX_DEAL;
  const tip = L && L.tiny && !L.wide && box.h > box.w && mine && mine.moves < 3 ? say(T.rotateTip, lang) : '';
  const news = note || (isStuck ? (showStuck ? '' : say(T.stuck, lang)) : footNote || tip || (view?.deal && !onRestart ? say(T.deal, lang, { n: view.deal }) : ''));
  const style = L ? { '--card-w': `${L.cardW}px`, '--card-h': `${L.cardH}px` } : undefined;
  const dragging = new Set(dragKeys || []);

  return (
    <div className={`sol${L?.wide ? ' is-wide' : ''}`} role="group" aria-label={label}>
      <div className="sol-hud">
        <div className="sol-stats" aria-live="off">
          <span className="sol-stat"><span className="sol-stat-k">{say(T.score, lang)}</span><strong key={mine?.score} className="sol-bump">{mine ? mine.score : '-'}</strong></span>
          <span className="sol-stat"><span className="sol-stat-k">{say(T.moves, lang)}</span><strong>{mine ? mine.moves : '-'}</strong></span>
          <span className={`sol-stat${endsLocal && endsLocal - now < 60000 && !view.over ? ' is-low' : ''}`}><span className="sol-stat-k">{timeLabel}</span><strong>{timeText}</strong></span>
          {extra && <span className="sol-stat"><span className="sol-stat-k">{extra.k}</span><strong>{extra.v}</strong></span>}
          {mine && <span className="sol-stat sol-home" aria-label={say(T.home, lang, { n: mine.found, total })}><span className="sol-stat-k">{say(T.homeLabel, lang)}</span><strong>{say(T.homeShort, lang, { n: mine.found, total })}</strong></span>}
        </div>
        {!solo && others.length > 0 && (
          <ul className="sol-race" aria-label={say(T.race, lang)}>
            {others.map((id) => {
              const pr = view.progress[id] || {};
              return (
                <li key={id} className={`sol-racer rl-mat rl-wood-dark${pr.done ? ` is-${pr.done}` : ''}`} style={{ '--pc': colorOf(id) }}>
                  <span className="sol-racer-dot" aria-hidden="true" />
                  <span className="sol-racer-name">{nameOf(id)}</span>
                  <span className="sol-racer-bar" aria-hidden="true"><span style={{ width: `${Math.round(((pr.found || 0) / total) * 100)}%` }} /></span>
                  <span className="sol-racer-n" aria-label={say(T.home, lang, { n: pr.found || 0, total })}>{say(T.homeShort, lang, { n: pr.found || 0, total })}</span>
                  <span className="sol-racer-score">{statusOf(pr) || pr.score || 0}</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="sol-table rl-mat rl-wood rl-frame">
        <div
          ref={feltRef}
          className={`sol-felt rl-mat rl-felt rl-surface${L?.tiny ? ' is-tiny' : ''}`}
          style={style}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerCancel}
          onLostPointerCapture={onPointerCancel}
        >
          {L && ids.map((id) => {
            const p = L.piles[id];
            if (!p || (p.kind === 'spot' && !p.n)) return null;
            const isHint = hintOn && (hintOn.from === id || hintOn.to === id);
            return (
              <button
                key={id}
                type="button"
                className={`sol-slot is-${id[0]}${id === 's' && !p.n ? (mine?.info?.canRecycle ? ' can-recycle' : ' is-done') : ''}${isHint ? ' is-hint' : ''}`}
                style={{ transform: tf(p.x, p.y), width: L.cardW, height: L.cardH }}
                data-pile={id}
                aria-label={slotLabel(id)}
                tabIndex={live && !(p.kind === 'spot' && covered?.(board, id)) ? 0 : -1}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tapPile(id, null); } }}
              >
                {id === 's' ? Icon.recycle : slotMark ? slotMark(id) : null}
              </button>
            );
          })}
          {L && dropTo && L.piles[dropTo] && (() => {
            const p = L.piles[dropTo];
            const tb = p.kind === 'tableau';
            const top = tb && p.n ? Math.max(p.y, p.bottom - L.cardH) : p.y;
            return <div className="sol-drop" style={{ transform: tf(p.x, top), width: L.cardW, height: L.cardH }} aria-hidden="true" />;
          })()}
          {L && L.piles.s && board.piles.s.c.length > 0 && (
            <div className="sol-stock" style={{ transform: tf(L.piles.s.x, L.piles.s.y), zIndex: 1 }} data-key="stock" aria-hidden="true">
              <CardFace faceDown style={{ '--cf-sh': stackEdge(board.piles.s.c.length) }} />
            </div>
          )}
          {L && L.cards.filter((c) => c.pile !== 's').map((c) => {
            const back = !c.up || flipping.has(c.key);
            const hinted = hintOn && ((hintOn.from === c.pile && c.index >= (hintOn.idx ?? 99)) || (L.piles[c.pile]?.kind === 'spot' && hintOn.to === c.pile));
            const dim = covered?.(board, c.pile) && c.up;
            return (
              <div
                key={c.key}
                ref={(el) => { if (el) cardEls.current.set(c.key, el); else cardEls.current.delete(c.key); }}
                className={`sol-card${hinted ? ' is-hint' : ''}${picked === c.pile && c.index === (board.piles[c.pile]?.c.length || 0) - 1 ? ' is-picked' : ''}${dragging.has(c.key) ? ' is-dragging' : ''}`}
                data-key={c.key}
                data-z={zOf(c)}
                style={{ zIndex: dragging.has(c.key) ? 1000 + dragKeys.indexOf(c.key) : zOf(c) }}
                aria-hidden="true"
              >
                {back ? <CardFace faceDown /> : <CardFace card={face(c.card)} dim={!!dim} />}
              </div>
            );
          })}
          {flash && L && L.piles[flash.pile] && (
            <div key={flash.seq} className="sol-flash" style={{ transform: tf(L.piles[flash.pile].x, L.piles[flash.pile].y), width: L.cardW, height: L.cardH }} onAnimationEnd={() => setFlash(null)} aria-hidden="true"><i /></div>
          )}
          {celebrate && L && <Celebration L={L} T={T} lang={lang} mine={mine} onDone={() => setCelebrate(false)} />}
        </div>
        {showStuck && (
          <div className="sol-panel rl-mat rl-wood-dark rl-frame" role="alertdialog" aria-label={say(T.noMovesTitle, lang)}>
            <strong>{say(T.noMovesTitle, lang)}</strong>
            <span>{say(T.stuck, lang)}</span>
            <div className="sol-panel-keys">
              {mine.canUndo && <button type="button" className="sol-key is-wide rl-key rl-key-brass" onClick={() => send({ type: 'undo' })}>{Icon.undo}<span>{say(T.undo, lang)}</span></button>}
              {onRestart && <button type="button" className="sol-key is-wide rl-key" onClick={() => onRestart({})}>{say(T.newDeal, lang)}</button>}
              {onRestart && <button type="button" className="sol-key is-wide rl-key" onClick={() => onRestart({ deal: view.deal })}>{say(T.replayDeal, lang)}</button>}
              <button type="button" className="sol-key is-wide rl-key" onClick={() => setPanelShut(mine.seq)}>{say(T.keepLooking, lang)}</button>
            </div>
          </div>
        )}
        {dealAsk !== null && (
          <form className="sol-panel rl-mat rl-wood-dark rl-frame" onSubmit={(e) => { e.preventDefault(); if (dealOk) { setDealAsk(null); onRestart({ deal: dealNumber }); } }}>
            <label htmlFor="sol-deal-n"><strong>{say(T.dealNumber, lang)}</strong></label>
            <input id="sol-deal-n" className="sol-deal-input" type="text" inputMode="numeric" autoComplete="off" value={dealAsk} onChange={(e) => setDealAsk(e.target.value.replace(/\D/g, '').slice(0, 10))} />
            <div className="sol-panel-keys">
              <button type="submit" className="sol-key is-wide rl-key rl-key-brass" disabled={!dealOk}>{say(T.playDeal, lang)}</button>
              <button type="button" className="sol-key is-wide rl-key" onClick={() => { setDealAsk(null); onRestart({}); }}>{say(T.newDeal, lang)}</button>
              <button type="button" className="sol-key is-wide rl-key" onClick={() => setDealAsk(null)}>{say(T.closePanel, lang)}</button>
            </div>
          </form>
        )}
      </div>

      <div className="sol-bar">
        <div className="sol-info">
          {onRestart && view?.deal && <button type="button" className="sol-deal" aria-expanded={dealAsk !== null} onClick={() => setDealAsk(dealAsk === null ? String(view.deal) : null)}>{say(T.deal, lang, { n: view.deal })}</button>}
          <span className="sol-note" aria-live="polite">{mine?.done === 'resign' ? say(T.youStopped, lang) : news}</span>
        </div>
        <div className="sol-keys">
          {mine?.canAuto && live && (
            <button type="button" className="sol-key rl-key rl-key-brass" onClick={() => send({ type: 'auto' })}>{Icon.finish}<span>{say(T.finish, lang)}</span></button>
          )}
          <button type="button" className="sol-key rl-key" disabled={!live || !mine?.canUndo} onClick={() => send({ type: 'undo' })}>{Icon.undo}<span>{say(T.undo, lang)}</span></button>
          <button type="button" className="sol-key rl-key" disabled={!live} onClick={showHint}>{Icon.hint}<span>{say(T.hint, lang)}</span></button>
          <button type="button" className={`sol-key rl-key${stopArm ? ' is-armed' : ''}`} disabled={!live} onClick={() => { if (stopArm) { setStopArm(false); send({ type: 'resign' }); } else setStopArm(true); }}>
            {Icon.stop}<span>{stopArm ? say(T.stopSure, lang) : say(T.stop, lang)}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

// Win: the cards lift off the foundations one by one and settle in a fan around the plaque.
function Celebration({ L, T, lang, mine, onDone }) {
  const ref = useRef(null);
  const cards = useMemo(() => {
    const out = [];
    const suits = ['S', 'H', 'D', 'C'];
    const ranks = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
    for (let r = 12; r >= 0 && out.length < 20; r -= 2) for (const s of suits) if (out.length < 20) out.push(ranks[r] + s);
    return out;
  }, []);
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return undefined;
    // Gone before the result card arrives (meta.resultDelayMs); at once when motion is off.
    const t = setTimeout(onDone, calm() ? 0 : 2500);
    if (calm()) return () => clearTimeout(t);
    const cx = L.w / 2 - L.cardW / 2;
    const cy = L.h / 2 - L.cardH / 2;
    const fs = ['f0', 'f1', 'f2', 'f3'].map((id) => L.piles[id]).filter(Boolean);
    [...root.querySelectorAll('.sol-cel-card')].forEach((el, i) => {
      const f = fs[i % Math.max(1, fs.length)] || { x: cx, y: 0 };
      const a = -150 + (300 / Math.max(1, cards.length - 1)) * i;
      const rad = (a - 90) * (Math.PI / 180);
      const R = Math.min(L.w, L.h) * 0.36;
      const x = cx + Math.cos(rad) * R, y = cy + Math.sin(rad) * R * 0.8 + L.cardH * 0.4;
      el.animate([
        { transform: `${tf(f.x, f.y)} rotate(0deg)`, opacity: 0 },
        { transform: `${tf((f.x + x) / 2, Math.min(f.y, y) - L.cardH * 0.6)} rotate(${a / 3}deg)`, opacity: 1, offset: 0.5 },
        { transform: `${tf(x, y)} rotate(${a / 2}deg)`, opacity: 1 },
      ], { duration: 900, delay: i * 70, easing: 'cubic-bezier(0.3, 0.7, 0.3, 1)', fill: 'both' });
    });
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="sol-cel" ref={ref} aria-live="polite">
      {cards.map((c) => <div key={c} className="sol-cel-card"><CardFace card={c} /></div>)}
      <div className="sol-cel-plaque rl-mat rl-brass rl-plaque">
        <strong>{say(T.cleared, lang)}</strong>
        <span>{say(T.clearedIn, lang, { time: clock(mine?.at || 0) })} · {mine?.score}</span>
      </div>
    </div>
  );
}
