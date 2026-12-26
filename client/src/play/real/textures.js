// Realism kit: material textures. Each texture is a small seamless tile drawn ONCE, off the main
// thread when the browser allows (Worker + OffscreenCanvas), otherwise one tile per idle slot. The
// tiles become blob: URLs published as CSS custom properties on <html> (--rl-tex-grain, -fibre,
// -paper, -brush, -stone, -water, -speck). Until a tile is ready, and always under html.lite, the
// property stays `none` and materials show their flat lit colour, so nothing waits on textures.
// No SVG feTurbulence, nothing per frame.
//
//   ensureTextures()        start building (idempotent; useReal() calls it)
//   textureUrl(name)        the tile's URL, '' until ready
//   onTextures(fn)          call fn() whenever another tile becomes ready; returns unsubscribe
//   texturesReady()         true once every tile is in
//   TEXTURE_NAMES, TEXTURE_SIZE (px per tile)
import { TEXTURE_NAMES, TEXTURE_SIZE, draw } from './texgen.js';

export { TEXTURE_NAMES, TEXTURE_SIZE };

const urls = {};
const listeners = new Set();
let started = false;
let finished = false;

function lite() {
  return typeof document !== 'undefined' && document.documentElement.classList.contains('lite');
}

function publish(name, blob) {
  if (blob) {
    const url = URL.createObjectURL(blob);
    urls[name] = url;
    document.documentElement.style.setProperty(`--rl-tex-${name}`, `url("${url}")`);
  }
  for (const fn of listeners) { try { fn(name); } catch { /* listener errors stay local */ } }
}

function finish() {
  finished = true;
  ensureTextures.ms = Math.round(performance.now() - ensureTextures.t0);
  for (const fn of listeners) { try { fn(null); } catch { /* ignore */ } }
}

function onMainThread() {
  const queue = [...TEXTURE_NAMES];
  const idle = window.requestIdleCallback || ((cb) => setTimeout(() => cb({ timeRemaining: () => 8 }), 16));
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const step = () => {
    const name = queue.shift();
    if (!name) { finish(); return; }
    const canvas = draw(name, mk);
    canvas.toBlob((blob) => { publish(name, blob); idle(step); }, 'image/png');
  };
  idle(step);
}

export function ensureTextures() {
  if (started || typeof document === 'undefined' || lite()) return;
  started = true;
  ensureTextures.t0 = performance.now();
  if (typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined') {
    try {
      const w = new Worker(new URL('./texWorker.js', import.meta.url), { type: 'module' });
      w.onmessage = (e) => {
        if (e.data?.done) { w.terminate(); finish(); return; }
        publish(e.data.name, e.data.blob);
      };
      w.onerror = () => { w.terminate(); if (!finished) onMainThread(); };
      w.postMessage({ names: TEXTURE_NAMES });
      return;
    } catch { /* fall through to the main thread */ }
  }
  onMainThread();
}

export const textureUrl = (name) => urls[name] || '';
export const texturesReady = () => finished;
export function onTextures(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
