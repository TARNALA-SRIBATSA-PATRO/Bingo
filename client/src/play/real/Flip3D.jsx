// Realism kit: a two-faced object (card, tile, chit) that turns over in perspective. It lifts off the
// table at the halfway point, its shadow spreads, and it lands on the other face with a small
// overshoot. The outer element keeps its size; both faces fill it.
//
//   <Flip3D flipped={open} front={<CardFace card="AS" />} back={<CardFace faceDown />} />
//   className / style go on the outer element (give it a size). duration ms (default 520).
//   axis 'y' (default, turns left-right) or 'x' (turns top-bottom, e.g. a chit being unfolded).
// Under html.lite / reduced motion the face changes without the turn.
import { useLayoutEffect, useRef } from 'react';
import { calm } from './motion.js';
import './real.css';

export default function Flip3D({ flipped = false, front, back, duration = 520, axis = 'y', className = '', style, ...rest }) {
  const inner = useRef(null);
  const prev = useRef(flipped);
  const rot = axis === 'x' ? 'rotateX' : 'rotateY';

  useLayoutEffect(() => {
    const el = inner.current;
    const target = flipped ? 180 : 0;
    if (prev.current === flipped || !el) { if (el) el.style.transform = `${rot}(${target}deg)`; return; }
    const from = prev.current ? 180 : 0;
    prev.current = flipped;
    el.style.transform = `${rot}(${target}deg)`;
    if (calm() || !el.animate) return;
    const mid = (from + target) / 2;
    const anim = el.animate([
      { transform: `${rot}(${from}deg) translateZ(0) scale(1)`, easing: 'cubic-bezier(0.4, 0, 0.7, 0.4)' },
      { transform: `${rot}(${mid}deg) translateZ(24px) scale(1.06)`, offset: 0.45, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' },
      { transform: `${rot}(${target + (target > from ? 6 : -6)}deg) translateZ(4px) scale(1.01)`, offset: 0.82, easing: 'ease-in-out' },
      { transform: `${rot}(${target}deg) translateZ(0) scale(1)` },
    ], { duration });
    return () => anim.cancel();
  }, [flipped, duration, rot]);

  return (
    <div className={`rl-flip${flipped ? ' is-flipped' : ''} ${className}`} style={style} {...rest}>
      <div className="rl-flip-inner" ref={inner} style={{ transform: `${rot}(${flipped ? 180 : 0}deg)` }}>
        <div className="rl-flip-face rl-flip-front">{front}</div>
        <div className="rl-flip-face rl-flip-back" style={axis === 'x' ? { transform: 'rotateX(180deg)' } : undefined}>{back}</div>
      </div>
    </div>
  );
}
