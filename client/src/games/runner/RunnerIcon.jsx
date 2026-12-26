// A runner icon (coin, magnet, kite, shop ...) painted on a small canvas from the App.css tokens,
// the same drawing as the in-game pickups (icons.js). Painted bitmaps are cached per
// (name, pixel size, letter, palette) so lists of icons cost one paint each.
import { useEffect, useRef } from 'react';
import { paintIcon } from './icons.js';
import { readPalette } from './palette.js';

const cache = new Map();
const MAX = 160;

function bitmap(name, px, letter) {
  const P = readPalette(document.documentElement);
  const key = `${name}|${px}|${letter || ''}|${P.brass.join(',')}|${P.edge.join(',')}|${P.ink.join(',')}`;
  let c = cache.get(key);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = px; c.height = px;
  try { paintIcon(c.getContext('2d'), name, px, px, P, { letter }); } catch { /* blank icon */ }
  if (cache.size >= MAX) cache.delete(cache.keys().next().value);
  cache.set(key, c);
  return c;
}

export default function RunnerIcon({ name, size = 24, letter, className }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const dpr = Math.max(1, Math.min(3, (typeof window !== 'undefined' && window.devicePixelRatio) || 1));
    const px = Math.max(8, Math.round(size * dpr));
    if (el.width !== px) el.width = px;
    if (el.height !== px) el.height = px;
    const g = el.getContext('2d');
    if (!g) return;
    g.clearRect(0, 0, px, px);
    g.drawImage(bitmap(name, px, letter), 0, 0);
  }, [name, size, letter]);
  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      className={className}
      width={size}
      height={size}
      style={{ width: size, height: size, display: 'inline-block', verticalAlign: 'middle' }}
    />
  );
}
