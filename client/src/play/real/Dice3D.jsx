// Realism kit: a solid six-sided die in CSS 3D. It tumbles through real rotations, bounces on the
// table with its shadow, and settles flat, FACE-ON to the player: the result is the only face you see,
// with a short pop and ring so it is unmistakable. The cube is tipped over (three faces showing) only
// while it is in the air. Opposite faces add up to seven. Use exactly one die per roll on screen.
//
//   <Dice3D value={4} rollKey={rollCount} />      tumble whenever rollKey changes, land on value
//   <Dice3D rolling />                            keep spinning in the air (waiting for the server)
//   size (px, default 48), color (body, default card stock), pip (pip colour), label (aria),
//   onSettled() called when a tumble ends, className.
// Under html.lite / reduced motion it simply shows the face.
import { useEffect, useLayoutEffect, useRef } from 'react';
import { calm } from './motion.js';
import './real.css';

const PIPS = {
  1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8],
};
// face value -> where it sits on the cube, and the cube rotation [rx, ry] that brings it to the front
const FACES = [
  { v: 1, place: 'translateZ(var(--h))', n: [0, 0, 1], rot: [0, 0] },
  { v: 6, place: 'rotateY(180deg) translateZ(var(--h))', n: [0, 0, -1], rot: [0, 180] },
  { v: 3, place: 'rotateY(90deg) translateZ(var(--h))', n: [1, 0, 0], rot: [0, -90] },
  { v: 4, place: 'rotateY(-90deg) translateZ(var(--h))', n: [-1, 0, 0], rot: [0, 90] },
  { v: 2, place: 'rotateX(90deg) translateZ(var(--h))', n: [0, -1, 0], rot: [-90, 0] },
  { v: 5, place: 'rotateX(-90deg) translateZ(var(--h))', n: [0, 1, 0], rot: [90, 0] },
];
const TILT = 'rotateX(-22deg) rotateY(-30deg)'; // seen at an angle only while tumbling; flat at rest
const LIGHT = (() => { const l = [-0.45, -0.7, 0.62]; const m = Math.hypot(...l); return l.map((x) => x / m); })();
const rad = (d) => (d * Math.PI) / 180;
// CSS rotate formulas (y points down, z toward the viewer)
const rotX = ([x, y, z], a) => { const c = Math.cos(rad(a)), s = Math.sin(rad(a)); return [x, y * c - z * s, y * s + z * c]; };
const rotY = ([x, y, z], a) => { const c = Math.cos(rad(a)), s = Math.sin(rad(a)); return [x * c + z * s, y, -x * s + z * c]; };

function shades(rx, ry) {
  // at rest the cube is not tilted: "cubeX cubeY", the last one applies first
  return FACES.map((f) => {
    const n = rotX(rotY(f.n, ry), rx);
    if (n[2] > 0.99) return 0.03; // the face toward the player stays bright so the pips read clearly
    const d = Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
    return +(0.5 * (1 - d) + 0.02).toFixed(3);
  });
}
const cubeTf = (rx, ry) => `rotateX(${rx}deg) rotateY(${ry}deg)`;

export default function Dice3D({ value, rollKey, rolling = false, size = 48, color, pip, label, onSettled, className = '' }) {
  const cubeRef = useRef(null);
  const hopRef = useRef(null);
  const shadowRef = useRef(null);
  const faceRefs = useRef([]);
  const rootRef = useRef(null);
  const tiltRef = useRef(null);
  const tiltFrom = useRef('none');
  const pose = useRef(null);
  const firstKey = useRef(rollKey);
  const settledRef = useRef(onSettled);
  settledRef.current = onSettled;

  const paintPose = (rx, ry) => {
    pose.current = [rx, ry];
    if (cubeRef.current) cubeRef.current.style.transform = cubeTf(rx, ry);
    const sh = shades(rx, ry);
    faceRefs.current.forEach((el, i) => el && el.style.setProperty('--rl-shade', String(sh[i])));
  };

  // Initial pose without animation.
  useLayoutEffect(() => {
    const f = FACES.find((x) => x.v === value) || FACES[0];
    if (!pose.current) paintPose(f.rot[0], f.rot[1]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Waiting spin, run from JS so the landing tumble can start exactly where the spin left the die
  // (same angles, same height). Its cleanup runs before the tumble effect below.
  const lift = useRef('none');
  useEffect(() => {
    if (!rolling || calm() || !cubeRef.current?.animate) return undefined;
    const [cx, cy] = pose.current || [0, 0];
    faceRefs.current.forEach((el) => el && el.style.setProperty('--rl-shade', '0.14'));
    const turn = cubeRef.current.animate([{ transform: cubeTf(cx, cy) }, { transform: cubeTf(cx + 360, cy + 720) }], { duration: 1100, iterations: Infinity });
    const tip = tiltRef.current.animate([{ transform: 'none' }, { transform: TILT }], { duration: 180, fill: 'forwards', easing: 'ease-out' });
    const jig = hopRef.current.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(-18%)' }], { duration: 260, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' });
    return () => {
      const p = turn.effect.getComputedTiming().progress || 0;
      lift.current = hopRef.current ? getComputedStyle(hopRef.current).transform : 'none';
      pose.current = [(cx + 360 * p) % 360, (cy + 720 * p) % 360];
      if (cubeRef.current) cubeRef.current.style.transform = cubeTf(...pose.current);
      tiltFrom.current = tiltRef.current ? getComputedStyle(tiltRef.current).transform : 'none';
      turn.cancel();
      jig.cancel();
      tip.cancel();
    };
  }, [rolling]);

  useEffect(() => {
    const f = FACES.find((x) => x.v === value);
    if (!f || rolling) return undefined;
    const [cx, cy] = pose.current || [0, 0];
    const changed = rollKey !== firstKey.current;
    firstKey.current = rollKey;
    if (!changed || calm() || !cubeRef.current?.animate) {
      if (!changed && pose.current && (((cx - f.rot[0]) % 360) + 360) % 360 === 0 && (((cy - f.rot[1]) % 360) + 360) % 360 === 0) return undefined;
      paintPose(f.rot[0], f.rot[1]);
      if (changed) settledRef.current?.();
      return undefined;
    }
    // about one turn on each axis, ending exactly on the face. Kept slow enough (under ~25 degrees a frame)
    // that the faces are seen turning over; much faster reads as the numbers flickering on a still die.
    const up = (from, base, turns) => { let t = base; while (t < from + 360 * turns) t += 360; return t; };
    const tx = up(cx, f.rot[0], 1);
    const ty = up(cy, f.rot[1], 1);
    const ms = 1100;
    faceRefs.current.forEach((el) => el && el.style.setProperty('--rl-shade', '0.14'));
    const spin = cubeRef.current.animate([
      { transform: cubeTf(cx, cy) },
      { transform: cubeTf(cx + (tx - cx) * 0.55, cy + (ty - cy) * 0.7), offset: 0.35 },
      { transform: cubeTf(tx - 14, ty + 10), offset: 0.72 },
      { transform: cubeTf(tx + 4, ty - 3), offset: 0.88 },
      { transform: cubeTf(tx, ty) },
    ], { duration: ms, easing: 'cubic-bezier(0.3, 0.36, 0.4, 1)' });
    const from = lift.current === 'none' ? 'translateY(0)' : lift.current;
    lift.current = 'none';
    rootRef.current?.classList.remove('is-landed');
    const tipFrom = tiltFrom.current === 'none' ? 'none' : tiltFrom.current;
    tiltFrom.current = 'none';
    const tip = tiltRef.current?.animate([
      { transform: tipFrom },
      { transform: TILT, offset: 0.16 },
      { transform: TILT, offset: 0.62 },
      { transform: 'none', offset: 0.94 },
      { transform: 'none' },
    ], { duration: ms, easing: 'linear' });
    const hop = hopRef.current?.animate([
      { transform: from, easing: 'cubic-bezier(0.3, 0.7, 0.5, 1)' },
      { transform: 'translateY(-55%)', offset: 0.24, easing: 'cubic-bezier(0.6, 0, 0.9, 0.5)' },
      { transform: 'translateY(0) scale(1.06, 0.92)', offset: 0.48, easing: 'ease-out' },
      { transform: 'translateY(-16%)', offset: 0.62, easing: 'ease-in' },
      { transform: 'translateY(0) scale(1.03, 0.96)', offset: 0.76, easing: 'ease-out' },
      { transform: 'translateY(-3%)', offset: 0.86, easing: 'ease-in' },
      { transform: 'translateY(0)' },
    ], { duration: ms });
    shadowRef.current?.animate([
      { transform: 'scale(1)', opacity: 1 },
      { transform: 'scale(0.6)', opacity: 0.45, offset: 0.24 },
      { transform: 'scale(1.05)', opacity: 1, offset: 0.48 },
      { transform: 'scale(0.85)', opacity: 0.8, offset: 0.62 },
      { transform: 'scale(1)', opacity: 1, offset: 0.76 },
      { transform: 'scale(1)', opacity: 1 },
    ], { duration: ms });
    let live = true;
    spin.finished.then(() => {
      if (!live) return;
      // keep the angles small so the next roll starts from a tidy pose
      paintPose(((tx % 360) + 360) % 360, ((ty % 360) + 360) % 360);
      // pop and ring on the face that counts
      rootRef.current?.classList.add('is-landed');
      hopRef.current?.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.16)', offset: 0.45 }, { transform: 'scale(1)' }], { duration: 320, easing: 'ease-out' });
      settledRef.current?.();
    }, () => {});
    return () => { live = false; spin.cancel(); hop?.cancel(); tip?.cancel(); rootRef.current?.classList.remove('is-landed'); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, rollKey, rolling]);

  const style = { '--rl-dice-s': `${size}px`, '--h': `${size / 2}px` };
  if (color) style['--rl-dice-c'] = color;
  if (pip) style['--rl-dice-pip'] = pip;
  return (
    <span ref={rootRef} className={`rl-dice${rolling ? ' is-spinning' : ''} ${className}`} style={style} role="img" aria-label={label || (value ? String(value) : undefined)}>
      <span className="rl-dice-shadow" ref={shadowRef} aria-hidden="true" />
      <span className="rl-dice-hop" ref={hopRef} aria-hidden="true">
        <span className="rl-dice-tilt" ref={tiltRef}>
          <span className="rl-dice-cube" ref={cubeRef}>
            <span className="rl-dice-core" style={{ transform: 'scale(0.96)' }} />
            <span className="rl-dice-core" style={{ transform: 'rotateY(90deg) scale(0.96)' }} />
            <span className="rl-dice-core" style={{ transform: 'rotateX(90deg) scale(0.96)' }} />
            {FACES.map((f, i) => (
              <span key={f.v} className="rl-dice-face" ref={(el) => { faceRefs.current[i] = el; }} style={{ transform: f.place }}>
                {Array.from({ length: 9 }, (_, k) => (
                  PIPS[f.v].includes(k) ? <span key={k} className="rl-dice-pip" style={{ gridArea: `${Math.floor(k / 3) + 1} / ${(k % 3) + 1}` }} /> : null
                ))}
              </span>
            ))}
          </span>
        </span>
      </span>
    </span>
  );
}
