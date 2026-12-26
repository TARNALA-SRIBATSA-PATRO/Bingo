// A card (or any object) that arrives from somewhere: it slides across the table on a heavy spring
// when it mounts, then rests. Put the resting position and tilt on a parent; this only carries the
// flight. Still under html.lite and reduced motion (the kit's helpers resolve at once).
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { slideWeighted, Flip3D, calm } from '../../play/real';
import CardFace from './CardFace.jsx';

// True for a moment after mount and after every change of `key` (a new deal): the hand is being
// dealt, so its cards arrive face down and turn over.
export function useDealing(key, ms = 2200) {
  const [on, setOn] = useState(true);
  useEffect(() => {
    setOn(true);
    const t = setTimeout(() => setOn(false), ms);
    return () => clearTimeout(t);
  }, [key, ms]);
  return on;
}

export default function Fly({ dx = 0, dy = 0, duration, delay = 0, className = '', style, children }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !delay || calm()) { slideWeighted(el, { dx, dy, duration }); return undefined; }
    el.style.visibility = 'hidden';
    const t = setTimeout(() => { el.style.visibility = ''; slideWeighted(el, { dx, dy, duration }); }, delay);
    return () => { clearTimeout(t); el.style.visibility = ''; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <span ref={ref} className={`cf-fly ${className}`} style={style}>{children}</span>;
}

// A small stable tilt for a card id, in degrees (-range..range), so a pile looks hand-placed
// but never changes between renders.
export function tilt(key, range = 8) {
  let h = 2166136261;
  const s = String(key);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (((h >>> 0) % 1000) / 1000 * 2 - 1) * range;
}

// A card that arrives face down and turns over where it lands (a draw, a penalty card, a reveal).
// Pass the face as children. Size comes from --card-w like CardFace; no turn under lite or reduced motion.
export function FlipIn({ children, delay = 90, duration = 520, className = '' }) {
  const [up, setUp] = useState(false);
  useEffect(() => { const t = setTimeout(() => setUp(true), calm() ? 0 : delay); return () => clearTimeout(t); }, [delay]);
  return (
    <Flip3D
      flipped={up}
      duration={duration}
      className={`cf-flipin ${className}`}
      front={<CardFace faceDown />}
      back={children}
    />
  );
}

// Edges of a stack of n cards, as a box-shadow: one paper-coloured step per few cards, so a full
// stock looks thick and a nearly empty one looks thin.
export function stackEdge(n) {
  const t = Math.max(1, Math.min(9, Math.ceil((n || 0) / 6)));
  const steps = [];
  for (let i = 1; i <= t; i++) steps.push(`${i * 0.6}px ${i}px 0 ${i % 2 ? 'color-mix(in srgb, var(--ink) 78%, var(--edge))' : 'color-mix(in srgb, var(--ink) 92%, var(--edge))'}`);
  steps.push(`${t * 0.6 + 1}px ${t + 2}px 5px rgba(0, 0, 0, 0.45)`);
  return steps.join(', ');
}

