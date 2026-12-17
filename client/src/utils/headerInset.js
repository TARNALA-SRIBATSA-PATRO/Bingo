import { getLayoutZoom } from './phoneLayout';

// The bottom edge (in CSS px) of the current screen's header: the room or setup bar, the round-over
// bar, the watch bar, or the floating Back and menu buttons. Toasts and the invite banner sit just
// below it so they never cover a header control. 0 when the screen has none.
const HEADER_SELECTOR = '.game-topbar, .round-bar, .setup-header, .watch-top, .top-actions, .back-btn';

function headerElements() {
  if (typeof document === 'undefined') return [];
  return [...document.querySelectorAll(HEADER_SELECTOR)];
}

export function headerBottom() {
  let bottom = 0;
  for (const el of headerElements()) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0 || r.top > window.innerHeight / 3) continue;
    bottom = Math.max(bottom, r.bottom);
  }
  return bottom > 0 ? Math.round(bottom / getLayoutZoom()) : 0;
}

// Calls onChange(headerBottom()) now and whenever it may have moved: a header element resizes
// (wrapping, a taller row), one is added or removed next to it (the round-over bar, the connection
// bar), or the window resizes. No polling. Returns a cleanup function.
export function watchHeaderBottom(onChange) {
  if (typeof window === 'undefined') return () => {};
  let frame = 0;
  let watched = [];
  const parents = new Set();
  const queue = () => { if (!frame) frame = requestAnimationFrame(run); };
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(queue) : null;
  const mo = typeof MutationObserver !== 'undefined' ? new MutationObserver(queue) : null;
  const watchParent = (p) => {
    if (!p || parents.has(p) || !mo) return;
    parents.add(p);
    mo.observe(p, { childList: true });
  };

  function rewatch() {
    const els = headerElements();
    if (els.length === watched.length && els.every((el, i) => el === watched[i])) return;
    ro?.disconnect();
    for (const el of els) { ro?.observe(el); watchParent(el.parentElement); }
    watched = els;
  }
  function run() {
    frame = 0;
    rewatch();
    onChange(headerBottom());
  }

  run();
  // A page that mounts after this (a route change) brings its header with it.
  watchParent(document.querySelector('.app-wrapper') || document.getElementById('root'));
  window.addEventListener('resize', queue);
  return () => {
    if (frame) cancelAnimationFrame(frame);
    ro?.disconnect();
    mo?.disconnect();
    window.removeEventListener('resize', queue);
  };
}
