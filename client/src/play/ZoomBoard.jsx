// Opt-in pinch and double-tap zoom for boards whose cells cannot reach a 44px tap target on a
// phone (9-column boards, big puzzle grids). Wrap only the grid itself:
//
//   <ZoomBoard cols={9}>{grid}</ZoomBoard>
//
// - The outer box never changes size: the zoom is a transform on the inner layer, which does not
//   affect layout, so the table around the board (and play/stableBox.js) never moves.
// - Zoom turns on only when a cell would be narrower than `minCell` px (44 by default); on a wide screen the
//   wrapper is inert.
// - Tap vs pan: a finger that moves more than SLOP px while zoomed is a pan, never a move. The
//   game gets a pointercancel for it and the click that would follow is swallowed. A second
//   finger always starts a pinch and cancels the first finger's press the same way.
// - Drag games (word search, nonogram) pass oneFingerPan={false}: one finger stays with the
//   game and two fingers pan and zoom.
// - Double-tap zooms in (and back out); the second tap never reaches the game. Games where a
//   single tap commits a move at once pass doubleTap={false} and offer a zoom button instead
//   (use the ref: ref.current.toggle()).
// - Reduced motion: zoom steps jump instead of easing.
import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { useLang } from '../i18n';
import './zoomBoard.css';

const SLOP = 10;
const DOUBLE_MS = 300;
const DOUBLE_PX = 28;
const STEP = 2;
const MAX = 3;
const HINT_KEY = 'khel_zoom_hint';

const TEXT = {
  en: { reset: 'Reset zoom', zoomIn: 'Zoom in', hint: 'Pinch or double-tap to zoom', hintPinch: 'Pinch to zoom' },
  hi: { reset: 'ज़ूम हटाएँ', zoomIn: 'ज़ूम करें', hint: 'ज़ूम: दो उँगलियाँ फैलाएँ या दो बार टैप', hintPinch: 'ज़ूम: दो उँगलियाँ फैलाएँ' },
};
export const ZOOM_TEXT = TEXT;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function ZoomBoard({ cols, minCell = 44, oneFingerPan = true, doubleTap = true, onState, className = '', children }, ref) {
  const tx = TEXT[useLang()] || TEXT.en;
  const outerRef = useRef(null);
  const [enabled, setEnabled] = useState(false);
  const [z, setZ] = useState({ s: 1, x: 0, y: 0 });
  const [anim, setAnim] = useState(false);
  const [hint, setHint] = useState(false);
  const zr = useRef(z);
  zr.current = z;

  // Zoom only where a cell would be too small to tap.
  useLayoutEffect(() => {
    const el = outerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const check = () => {
      const w = el.getBoundingClientRect().width / (zr.current.s || 1);
      const on = w > 0 && w / cols < minCell;
      setEnabled(on);
      if (!on) setZ({ s: 1, x: 0, y: 0 });
    };
    const ro = new ResizeObserver(check);
    ro.observe(el);
    check();
    return () => ro.disconnect();
  }, [cols, minCell]);

  // A short first-time hint.
  useEffect(() => {
    if (!enabled) return undefined;
    let seen = 0;
    try { seen = Number(localStorage.getItem(HINT_KEY)) || 0; } catch { /* private mode */ }
    if (seen >= 2) return undefined;
    try { localStorage.setItem(HINT_KEY, String(seen + 1)); } catch { /* private mode */ }
    setHint(true);
    const id = setTimeout(() => setHint(false), 3500);
    return () => clearTimeout(id);
  }, [enabled]);

  const size = () => {
    const el = outerRef.current;
    return { w: el?.offsetWidth || 1, h: el?.offsetHeight || 1 };
  };
  const fit = useCallback((s, x, y) => {
    const { w, h } = size();
    s = clamp(s, 1, MAX);
    if (s <= 1.02) return { s: 1, x: 0, y: 0 };
    return { s, x: clamp(x, w - w * s, 0), y: clamp(y, h - h * s, 0) };
  }, []);

  // Zoom to scale s keeping the point (px, py) of the outer box under the same spot.
  const zoomAt = useCallback((s, px, py, smooth) => {
    const c = zr.current;
    const k = s / c.s;
    setAnim(!!smooth);
    setZ(fit(s, px - (px - c.x) * k, py - (py - c.y) * k));
  }, [fit]);

  const toggleAt = useCallback((px, py) => {
    if (zr.current.s > 1) { setAnim(true); setZ({ s: 1, x: 0, y: 0 }); } else zoomAt(STEP, px, py, true);
  }, [zoomAt]);

  useImperativeHandle(ref, () => ({
    toggle: () => { const { w, h } = size(); toggleAt(w / 2, h / 2); },
    reset: () => { setAnim(true); setZ({ s: 1, x: 0, y: 0 }); },
    get zoomed() { return zr.current.s > 1; },
    get enabled() { return enabled; },
  }), [toggleAt, enabled]);

  // Gesture handling, in the capture phase so the game below never sees a pan or a pinch.
  useEffect(() => {
    const el = outerRef.current;
    if (!el || !enabled) return undefined;
    const pts = new Map(); // pointerId -> { x, y, x0, y0, target }
    const swallow = new Set(); // pointers whose remaining events and click the game must not get
    let mode = null; // null | 'pan' | 'pinch'
    let start = null; // gesture start: { s, x, y, d, mx, my }
    let lastTap = null; // { t, x, y }
    let eatClick = 0; // time until which a click is swallowed
    let synth = false; // our own pointercancel to the game passes through untouched

    const local = (e) => { const r = el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const cancelGame = (id) => {
      const p = pts.get(id);
      if (!p || swallow.has(id)) return;
      swallow.add(id);
      synth = true;
      try {
        p.target.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: id, pointerType: p.type, isPrimary: p.primary }));
      } catch { /* old browser */ }
      synth = false;
    };
    const begin = (m) => {
      mode = m;
      const c = zr.current;
      const list = [...pts.values()];
      if (m === 'pinch' && list.length >= 2) {
        const [a, b] = list;
        start = { s: c.s, x: c.x, y: c.y, d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
      } else {
        const a = list[0];
        start = { s: c.s, x: c.x, y: c.y, mx: a.x, my: a.y };
      }
      setAnim(false);
    };

    const down = (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const p = local(e);
      pts.set(e.pointerId, { ...p, x0: p.x, y0: p.y, target: e.target, type: e.pointerType, primary: e.isPrimary, t: performance.now() });
      if (pts.size === 2) {
        // A second finger: the game must forget the first press, and must not see this one.
        for (const id of pts.keys()) if (id !== e.pointerId) cancelGame(id);
        swallow.add(e.pointerId);
        e.stopPropagation(); e.preventDefault();
        begin('pinch');
        lastTap = null;
        return;
      }
      if (pts.size > 2) { swallow.add(e.pointerId); e.stopPropagation(); return; }
      // Second tap of a double-tap: zoom, and keep the tap from the game.
      if (doubleTap && lastTap && performance.now() - lastTap.t < DOUBLE_MS && Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < DOUBLE_PX) {
        swallow.add(e.pointerId);
        e.stopPropagation(); e.preventDefault();
        mode = 'dtap';
      }
    };
    const move = (e) => {
      const p = pts.get(e.pointerId);
      if (!p) return;
      const q = local(e);
      p.x = q.x; p.y = q.y;
      if (mode === 'pinch') {
        e.stopPropagation(); e.preventDefault();
        const list = [...pts.values()];
        if (list.length < 2) return;
        const [a, b] = list;
        const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        const s = clamp(start.s * (d / start.d), 1, MAX);
        const k = s / start.s;
        // Scale about the starting midpoint, then follow the midpoint (two-finger pan).
        setZ(fit(s, start.mx - (start.mx - start.x) * k + (mx - start.mx), start.my - (start.my - start.y) * k + (my - start.my)));
        return;
      }
      if (mode === 'pan') {
        e.stopPropagation(); e.preventDefault();
        setZ(fit(start.s, start.x + (p.x - start.mx), start.y + (p.y - start.my)));
        return;
      }
      if (swallow.has(e.pointerId)) { e.stopPropagation(); return; }
      if (oneFingerPan && zr.current.s > 1 && pts.size === 1 && Math.hypot(p.x - p.x0, p.y - p.y0) > SLOP) {
        cancelGame(e.pointerId);
        e.stopPropagation(); e.preventDefault();
        const c = zr.current;
        mode = 'pan';
        start = { s: c.s, x: c.x, y: c.y, mx: p.x0, my: p.y0 };
        setAnim(false);
        setZ(fit(start.s, start.x + (p.x - start.mx), start.y + (p.y - start.my)));
      }
    };
    const up = (e) => {
      if (synth) return;
      const p = pts.get(e.pointerId);
      if (!p) return;
      const wasSwallowed = swallow.has(e.pointerId);
      pts.delete(e.pointerId);
      swallow.delete(e.pointerId);
      const cancelled = e.type === 'pointercancel';
      if (mode === 'dtap' && !cancelled) {
        e.stopPropagation(); e.preventDefault();
        eatClick = performance.now() + 500;
        toggleAt(p.x, p.y);
        mode = null; lastTap = null;
        return;
      }
      if (wasSwallowed || mode === 'pan' || mode === 'pinch') {
        if (!cancelled) { e.stopPropagation(); e.preventDefault(); }
        eatClick = performance.now() + 500;
        if (pts.size === 0) { mode = null; start = null; }
        else if (mode === 'pinch' && pts.size === 1) begin('pan'); // keep panning with the finger left
        lastTap = null;
        return;
      }
      // A plain tap: remember it for a double-tap.
      const still = Math.hypot(p.x - p.x0, p.y - p.y0) < SLOP && performance.now() - p.t < 400;
      lastTap = still && !cancelled ? { t: performance.now(), x: p.x, y: p.y } : null;
      if (pts.size === 0) mode = null;
    };
    const click = (e) => {
      if (performance.now() < eatClick) { e.stopPropagation(); e.preventDefault(); eatClick = 0; }
    };
    const wheel = (e) => {
      if (!e.ctrlKey) return; // trackpad pinch and ctrl+wheel
      e.preventDefault();
      const p = local(e);
      zoomAt(zr.current.s * Math.exp(-e.deltaY * 0.01), p.x, p.y, false);
    };
    const opts = { capture: true };
    el.addEventListener('pointerdown', down, opts);
    el.addEventListener('pointermove', move, opts);
    el.addEventListener('pointerup', up, opts);
    el.addEventListener('pointercancel', up, opts);
    el.addEventListener('click', click, opts);
    el.addEventListener('wheel', wheel, { passive: false });
    return () => {
      el.removeEventListener('pointerdown', down, opts);
      el.removeEventListener('pointermove', move, opts);
      el.removeEventListener('pointerup', up, opts);
      el.removeEventListener('pointercancel', up, opts);
      el.removeEventListener('click', click, opts);
      el.removeEventListener('wheel', wheel);
    };
  }, [enabled, oneFingerPan, doubleTap, fit, zoomAt, toggleAt]);

  const zoomed = z.s > 1;
  const stateRef = useRef(onState);
  stateRef.current = onState;
  useEffect(() => { stateRef.current?.({ enabled, zoomed }); }, [enabled, zoomed]);
  return (
    <div
      ref={outerRef}
      className={`zb${enabled ? ' is-on' : ''}${zoomed ? ' is-zoomed' : ''}${className ? ' ' + className : ''}`}
    >
      <div
        className={`zb-in${anim ? ' is-anim' : ''}`}
        style={zoomed ? { transform: `translate(${z.x}px, ${z.y}px) scale(${z.s})` } : undefined}
      >
        {children}
      </div>
      {zoomed && (
        <button type="button" className="zb-reset" aria-label={tx.reset} title={tx.reset}
          onClick={(e) => { e.stopPropagation(); setAnim(true); setZ({ s: 1, x: 0, y: 0 }); }}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6" /><path d="M15 15l5 5M7.5 10.5h6" /></svg>
        </button>
      )}
      {enabled && hint && !zoomed && <div className="zb-hint" aria-hidden="true">{doubleTap ? tx.hint : tx.hintPinch}</div>}
    </div>
  );
}

export default forwardRef(ZoomBoard);
