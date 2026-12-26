import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n/index.js';
import { simulate, TARGET, ARCHER } from '../../../../games/archery/index.js';
import meta from './meta.js';
import { useGameSound } from '../../play/feel/sound';
import { useReal } from '../../play/real';
import './Board.css';

const ANGLE = [-10, 60];
const POWER = [0.15, 1];
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const fmt = (s, vars) => s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] == null ? m : String(vars[k])));
const shotKey = (end, s, so) => `${so || 0}:${end}:${s.n}:${s.id}`;

// Why a shot landed where it did, in one word: short (fell before the target), high, low, left or
// right (the larger miss direction). Centre shots (within a ring) get no word.
export function missWhy(s) {
  if (!s.hit) return 'short';
  const { y, z, r } = s.hit;
  if (r < TARGET.ringW) return null;
  if (Math.abs(y) >= Math.abs(z)) return y > 0 ? 'high' : 'low';
  return z > 0 ? 'right' : 'left';
}

// The wind in words for the side view: along the range (tail pushes the arrow on, head holds it
// back) and up or down. dir 0 = toward the target, 90 = up.
function windWords(wind, txt) {
  if (!wind || wind.speed < 0.3) return '';
  const parts = [];
  if (Math.abs(wind.x) >= 0.25) parts.push(wind.x > 0 ? txt.tailwind : txt.headwind);
  if (Math.abs(wind.y) >= 0.25) parts.push(wind.y > 0 ? txt.updraft : txt.downdraft);
  return parts.join(', ');
}
const reducedMotion = () =>
  typeof window !== 'undefined' &&
  (document.documentElement.classList.contains('lite') ||
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

// Scene geometry for a playfield of w x h CSS px at this distance: world metres -> px.
function sceneOf(w, h, distance) {
  const groundY = h - Math.max(22, h * 0.11);
  const sy = groundY / (6 + distance * 0.12);
  const x0 = Math.max(40, w * 0.1, sy * 0.95); // room for the archer's back and quiver
  const xT = w - Math.max(34, w * 0.09, TARGET.radius * sy * 0.8);
  const sx = (xT - x0) / Math.max(1, distance);
  return { w, h, groundY, x0, xT, sx, sy, X: (m) => x0 + m * sx, Y: (m) => groundY - m * sy };
}

function Archer({ sc, angle, power }) {
  const s = sc.sy; // px per metre
  const hx = sc.X(ARCHER.x);
  const hy = sc.Y(ARCHER.y);
  const footY = sc.groundY;
  const rad = (angle * Math.PI) / 180;
  const ux = Math.cos(rad), uy = -Math.sin(rad); // aim direction (screen)
  const nx = -uy, ny = ux; // normal
  const bowR = 0.62 * s;
  const pull = (0.12 + 0.38 * power) * s;
  const topX = hx + nx * bowR * -1, topY = hy + ny * bowR * -1;
  const botX = hx + nx * bowR, botY = hy + ny * bowR;
  const ctrlX = hx + ux * bowR * 0.75, ctrlY = hy + uy * bowR * 0.75;
  const nockX = hx - ux * pull, nockY = hy - uy * pull;
  const bodyX = hx - 0.42 * s;
  const shoulderY = sc.Y(1.45);
  const headY = sc.Y(1.68);
  const lw = Math.max(3.5, 0.17 * s);
  const hipY = sc.Y(0.95);
  const tw = 0.2 * s;
  const deg = (Math.atan2(uy, ux) * 180) / Math.PI;
  const bowPath = `M${topX},${topY} Q${ctrlX},${ctrlY} ${botX},${botY}`;
  const hcx = bodyX + 0.02 * s, hr = 0.15 * s;
  const kneeF = [bodyX + 0.12 * s, sc.Y(0.5)], kneeB = [bodyX - 0.1 * s, sc.Y(0.5)];
  const mix = (ax, ay, bx, by, t) => [ax + (bx - ax) * t, ay + (by - ay) * t];
  const elbowN = mix(bodyX, shoulderY, nockX, nockY, 0.55), elbowH = mix(bodyX, shoulderY, hx, hy, 0.55);
  const torso = `M${bodyX - tw * 0.6},${shoulderY} Q${bodyX},${shoulderY - 0.04 * s} ${bodyX + tw * 0.6},${shoulderY} L${bodyX + tw * 0.46},${hipY} L${bodyX - tw * 0.46},${hipY} Z`;
  return (
    <g className="arc-archer" aria-hidden="true">
      <ellipse className="arc-shadow" cx={bodyX + 0.5 * s} cy={footY + 1} rx={0.62 * s} ry={Math.max(2, 0.06 * s)} />
      <g className="arc-quiver-g">
        <g transform={`rotate(-12 ${bodyX - 0.27 * s} ${sc.Y(1.5)})`}>
          <rect className="arc-quiver" x={bodyX - 0.34 * s} y={sc.Y(1.5)} width={0.15 * s} height={0.52 * s} rx={0.05 * s} />
          <rect className="arc-quiver-lit" x={bodyX - 0.34 * s + 0.012 * s} y={sc.Y(1.5) + 0.03 * s} width={0.035 * s} height={0.46 * s} rx={0.02 * s} />
          <rect x={bodyX - 0.34 * s} y={sc.Y(1.5)} width={0.15 * s} height={0.52 * s} rx={0.05 * s} fill="url(#rl-sheen)" />
          <rect className="arc-quiver-band" x={bodyX - 0.34 * s} y={sc.Y(1.5) + 0.16 * s} width={0.15 * s} height={Math.max(1.5, 0.025 * s)} />
        </g>
        {[0, 1, 2].map((k) => (
          <g key={k} transform={`translate(${bodyX - 0.3 * s + k * 0.045 * s} ${sc.Y(1.5) - 0.02 * s}) rotate(${-12 + k * 6})`}>
            <line className="arc-q-shaft" x1="0" y1="0" x2="0" y2={-0.2 * s} />
            <path className="arc-q-fletch" d={`M0 ${-0.2 * s} l${-0.03 * s} ${-0.07 * s} M0 ${-0.2 * s} l${0.03 * s} ${-0.07 * s}`} />
          </g>
        ))}
      </g>
      {/* legs: thigh to knee to ankle, back leg in shade */}
      <path className="arc-trouser arc-limb-back" style={{ strokeWidth: lw * 1.15 }} d={`M${bodyX - 0.02 * s},${hipY} L${kneeB[0]},${kneeB[1]} L${bodyX - 0.16 * s},${footY - 2}`} />
      <path className="arc-trouser" style={{ strokeWidth: lw * 1.15 }} d={`M${bodyX + 0.02 * s},${hipY} L${kneeF[0]},${kneeF[1]} L${bodyX + 0.2 * s},${footY - 2}`} />
      <path className="arc-limb-lit" style={{ strokeWidth: lw * 0.28 }} d={`M${bodyX - lw * 0.2},${hipY} L${kneeF[0] - lw * 0.2},${kneeF[1]} L${bodyX + 0.2 * s - lw * 0.2},${footY - 3}`} />
      <path className="arc-boot" d={`M${bodyX - 0.27 * s},${footY - 1} h${0.2 * s} q${0.04 * s},0 ${0.04 * s},${-0.05 * s} v${-0.04 * s} h${-0.2 * s} z`} />
      <path className="arc-boot" d={`M${bodyX + 0.12 * s},${footY - 1} h${0.24 * s} q${0.05 * s},0 ${0.05 * s},${-0.05 * s} v${-0.04 * s} h${-0.24 * s} z`} />
      {/* torso, belt, chest strap */}
      <path className="arc-body" d={torso} />
      <path className="arc-body-shade" d={`M${bodyX + tw * 0.05},${shoulderY} L${bodyX + tw * 0.6},${shoulderY} L${bodyX + tw * 0.46},${hipY} L${bodyX + tw * 0.02},${hipY} Z`} />
      <path d={torso} fill="url(#rl-sheen)" stroke="none" />
      <line className="arc-belt" x1={bodyX - tw * 0.47} y1={hipY - 0.07 * s} x2={bodyX + tw * 0.47} y2={hipY - 0.07 * s} />
      <line className="arc-strap" x1={bodyX - tw * 0.5} y1={shoulderY} x2={bodyX + tw * 0.4} y2={hipY - 0.1 * s} />
      {/* neck and head with a face in profile */}
      <rect className="arc-skin" x={hcx - 0.045 * s} y={shoulderY - 0.1 * s} width={0.09 * s} height={0.12 * s} rx={0.02 * s} />
      <circle className="arc-skin" cx={hcx} cy={headY} r={hr} />
      <path className="arc-hair" d={`M${hcx - hr},${headY + 0.02 * s} Q${hcx - hr},${headY - hr} ${hcx + 0.02 * s},${headY - hr} Q${hcx - 0.05 * s},${headY - 0.02 * s} ${hcx - 0.04 * s},${headY + 0.1 * s} Q${hcx - hr * 0.8},${headY + 0.12 * s} ${hcx - hr},${headY + 0.02 * s} Z`} />
      <path className="arc-nose" d={`M${hcx + hr * 0.92},${headY - 0.01 * s} l${0.05 * s},${0.06 * s} l${-0.05 * s},${0.01 * s}`} />
      <circle className="arc-eye" cx={hcx + 0.075 * s} cy={headY - 0.02 * s} r={Math.max(0.9, 0.016 * s)} />
      <path className="arc-brow" d={`M${hcx + 0.045 * s},${headY - 0.05 * s} l${0.065 * s},${-0.012 * s}`} />
      <path className="arc-mouth" d={`M${hcx + 0.07 * s},${headY + 0.075 * s} l${0.05 * s},${0.004 * s}`} />
      <circle cx={hcx} cy={headY} r={hr} fill="url(#rl-dome)" stroke="none" />
      <path className="arc-cap" d={`M${hcx - hr * 1.02},${headY - 0.01 * s} A${hr * 1.02},${hr * 1.02} 0 0 1 ${hcx + hr * 1.02},${headY - 0.01 * s} L${hcx + hr * 1.5},${headY - 0.01 * s} Q${hcx + hr * 1.2},${headY - 0.045 * s} ${hcx + hr * 0.8},${headY - 0.05 * s} Z`} />
      <path d={`M${hcx - hr * 1.02},${headY - 0.01 * s} A${hr * 1.02},${hr * 1.02} 0 0 1 ${hcx + hr * 1.02},${headY - 0.01 * s} Z`} fill="url(#rl-sheen)" stroke="none" />
      {/* arms: sleeve to the elbow, bare forearm and glove after */}
      <path className="arc-sleeve" style={{ strokeWidth: lw * 1.0 }} d={`M${bodyX},${shoulderY} L${elbowN[0]},${elbowN[1]}`} />
      <path className="arc-skin-line" style={{ strokeWidth: lw * 0.72 }} d={`M${elbowN[0]},${elbowN[1]} L${nockX},${nockY}`} />
      <path className="arc-bow-edge" d={bowPath} />
      <path className="arc-bow" d={bowPath} />
      <path className="arc-bow-grain" d={bowPath} />
      <path className="arc-bow-lam" d={bowPath} transform="translate(-0.9 -0.9)" />
      <polyline className="arc-string" points={`${topX},${topY} ${nockX},${nockY} ${botX},${botY}`} />
      <path className="arc-sleeve" style={{ strokeWidth: lw * 1.0 }} d={`M${bodyX},${shoulderY} L${elbowH[0]},${elbowH[1]}`} />
      <path className="arc-skin-line" style={{ strokeWidth: lw * 0.72 }} d={`M${elbowH[0]},${elbowH[1]} L${hx},${hy}`} />
      <path className="arc-limb-lit" style={{ strokeWidth: lw * 0.22 }} d={`M${bodyX},${shoulderY - lw * 0.25} L${hx},${hy - lw * 0.25}`} />
      <line className="arc-grip" x1={hx - nx * 0.09 * s} y1={hy - ny * 0.09 * s} x2={hx + nx * 0.09 * s} y2={hy + ny * 0.09 * s} />
      <circle className="arc-glove" cx={hx} cy={hy} r={Math.max(2.6, 0.08 * s)} />
      <circle className="arc-glove" cx={nockX} cy={nockY} r={Math.max(2.1, 0.06 * s)} />
      <g transform={`translate(${nockX + ux * 1.0 * s} ${nockY + uy * 1.0 * s}) rotate(${deg})`}>
        <ArrowArt L={1.0 * s} />
      </g>
    </g>
  );
}

// An arrow drawn tip at (0,0), tail at (-L,0): wood shaft with grain, two-tone feather vanes, steel head.
function ArrowArt({ L, color }) {
  const v = Math.min(9, Math.max(4.5, L * 0.17));
  const vc = color || 'var(--bad)';
  const tip = Math.min(9, Math.max(5.5, L * 0.14));
  return (
    <g className="arc-arrow">
      <line className="arc-shaft-shade" x1={-L} y1="0.7" x2={-tip * 0.5} y2="0.7" />
      <line className="arc-shaft" x1={-L} y1="0" x2={-tip * 0.5} y2="0" />
      <line className="arc-shaft-grain" x1={-L} y1="0" x2={-tip * 0.5} y2="0" />
      <line className="arc-shaft-lit" x1={-L + v} y1="-0.7" x2={-tip * 0.5} y2="-0.7" />
      {[0.1, 0.42].map((o) => (
        <g key={o}>
          <polygon points={`${-L + L * o * 0.3},0 ${-L + L * o * 0.3 - v * 0.5},${-v * 0.62} ${-L + L * o * 0.3 + v * 1.25},${-0.5}`} fill={vc} className="arc-vane" />
          <polygon points={`${-L + L * o * 0.3},0 ${-L + L * o * 0.3 - v * 0.5},${v * 0.62} ${-L + L * o * 0.3 + v * 1.25},${0.5}`} fill={vc} className="arc-vane arc-vane-dk" />
        </g>
      ))}
      <polygon points={`${-L + 1},0 ${-L - v * 0.5 + 1},${-v * 0.62} ${-L + v * 1.25 + 1},${-0.5}`} fill="#fff" className="arc-vane-gloss" />
      <rect x={-L - 2} y="-1.5" width="2.2" height="3" rx="0.8" className="arc-nock" />
      <polygon points={`0,0 ${-tip},${-1.9} ${-tip},${1.9}`} className="arc-tip" />
      <polygon points={`0,-0.1 ${-tip},${-1.9} ${-tip * 0.55},${-0.2}`} className="arc-tip-lit" />
    </g>
  );
}

function SideTarget({ sc, hitKey }) {
  const cx = sc.xT;
  const cy = sc.Y(TARGET.y);
  const ry = Math.max(6, TARGET.radius * sc.sy);
  const rx = Math.max(3, ry * 0.22);
  const bossRx = rx * 1.5;
  return (
    <g className="arc-sidetarget" aria-hidden="true">
      {/* shadow of the whole stand, thrown down-right along the ground */}
      <path className="arc-cast" d={`M${cx - ry * 0.3},${sc.groundY} L${cx + ry * 0.7},${sc.groundY} L${cx + ry * 1.9},${sc.groundY + Math.max(3, ry * 0.12)} L${cx + ry * 0.2},${sc.groundY + Math.max(3, ry * 0.12)} Z`} />
      <ellipse className="arc-shadow" cx={cx + ry * 0.35} cy={sc.groundY + 1} rx={ry * 0.8} ry={Math.max(2, ry * 0.07)} />
      <g className="arc-knock" key={hitKey || 'k'}>
        {[[rx * 0.6, ry * 0.7], [-rx * 0.6, -ry * 0.3], [rx * 0.4, ry * 0.3]].map(([x1, x2], i) => (
          <g key={i} className={i === 2 ? 'arc-stand-back' : undefined}>
            <line className="arc-stand" x1={cx + (i === 2 ? rx * 0.4 : x1)} y1={i === 2 ? cy + ry * 0.4 : cy} x2={cx + (i === 2 ? ry * 0.3 : x2)} y2={sc.groundY} />
            <line className="arc-stand-grain" x1={cx + (i === 2 ? rx * 0.4 : x1)} y1={i === 2 ? cy + ry * 0.4 : cy} x2={cx + (i === 2 ? ry * 0.3 : x2)} y2={sc.groundY} />
            <line className="arc-stand-lit" x1={cx + (i === 2 ? rx * 0.4 : x1) - 0.9} y1={i === 2 ? cy + ry * 0.4 : cy} x2={cx + (i === 2 ? ry * 0.3 : x2) - 0.9} y2={sc.groundY} />
          </g>
        ))}
        <line className="arc-stand arc-stand-bar" x1={cx - rx * 0.5} y1={sc.groundY - ry * 0.32} x2={cx + ry * 0.55} y2={sc.groundY - ry * 0.32} />
        {/* straw boss: a thick coil of straw seen from the side, bound with cord */}
        <ellipse className="arc-boss-back" cx={cx - bossRx * 0.55} cy={cy} rx={bossRx} ry={ry * 1.1} />
        <ellipse className="arc-boss" cx={cx - rx * 0.35} cy={cy} rx={bossRx} ry={ry * 1.1} />
        <ellipse cx={cx - rx * 0.35} cy={cy} rx={bossRx} ry={ry * 1.1} fill="url(#rl-pat-fibre)" opacity="0.85" />
        <ellipse className="arc-boss-cord" cx={cx - rx * 0.35} cy={cy} rx={bossRx * 0.96} ry={ry * 1.04} />
        <ellipse cx={cx - rx * 0.35} cy={cy} rx={bossRx} ry={ry * 1.1} fill="url(#rl-sheen)" />
        {/* the printed paper face */}
        {[1, 0.8, 0.6, 0.4, 0.2].map((f, i) => (
          <ellipse key={i} className={`arc-ring arc-ring-${i}`} cx={cx} cy={cy} rx={rx * f} ry={ry * f} />
        ))}
        <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="url(#rl-pat-paper)" opacity="0.7" />
        <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="url(#rl-sheen)" />
        <ellipse className="arc-face-edge" cx={cx} cy={cy} rx={rx} ry={ry} />
        <ellipse className="arc-gloss" cx={cx - rx * 0.3} cy={cy - ry * 0.3} rx={rx * 0.3} ry={ry * 0.4} />
      </g>
    </g>
  );
}

// An arrow that has stuck in the boss: tip at the hit, leaning the way it flew. The newest one quivers.
function StuckArrow({ sc, s, color, fresh }) {
  const L = Math.max(14, 0.75 * sc.sy);
  const y = sc.Y(TARGET.y + s.hit.y);
  const p = s.path;
  let ang = 0;
  if (p && p.length > 1) {
    const a = p[p.length - 2], b = p[p.length - 1];
    ang = Math.atan2(sc.Y(b[1]) - sc.Y(a[1]), sc.X(b[0]) - sc.X(a[0])) * (180 / Math.PI);
  }
  ang = clamp(ang, -32, 32);
  const g = (
    <g className={fresh ? 'arc-quiver-in' : undefined}>
      <g transform={`rotate(${ang.toFixed(1)})`}><ArrowArt L={L} color={color} /></g>
    </g>
  );
  return <g transform={`translate(${sc.xT.toFixed(1)} ${y.toFixed(1)})`}>{g}</g>;
}

function StrawPuff({ sc, hit }) {
  const y = sc.Y(TARGET.y + hit.y);
  const dots = [[-14, -10], [-18, 2], [-12, 12], [-20, -4], [-9, -16], [-16, 8]];
  return (
    <g className="arc-puff" transform={`translate(${(sc.xT - 3).toFixed(1)} ${y.toFixed(1)})`}>
      {dots.map(([dx, dy], i) => (
        <line key={i} className="arc-straw" x1="0" y1="0" x2={i % 2 ? 3.4 : -3.4} y2="1.2" style={{ '--dx': `${dx}px`, '--dy': `${dy}px`, animationDelay: `${i * 12}ms` }} />
      ))}
    </g>
  );
}

function WindFlag({ sc, wind }) {
  const px = sc.x0 + (sc.xT - sc.x0) * 0.5;
  const top = sc.Y(4.2);
  const len = Math.min(48, Math.max(10, Math.min(1, wind.speed / 6) * 3 * sc.sy + 6));
  const ang = Math.atan2(-(wind.y || 0), wind.x || 0);
  const droop = wind.speed < 0.3;
  const fx = droop ? 0 : Math.cos(ang), fy = droop ? 1 : Math.sin(ang);
  const w = Math.min(11, Math.max(4, 0.35 * sc.sy));
  const ex = px + fx * len, ey = top + fy * len;
  const nx = -fy * w, ny = fx * w;
  return (
    <g className="arc-flag" aria-hidden="true">
      <line className="arc-pole" x1={px} y1={sc.groundY} x2={px} y2={top - 2} />
      <circle className="arc-pole-ball" cx={px} cy={top - 3} r="2.6" />
      <polygon className={`arc-cloth${droop ? '' : ' arc-flutter'}`} points={`${px},${top} ${ex},${ey} ${px + nx},${top + ny}`} />
      <line className="arc-cloth-stripe" x1={px + (ex - px) * 0.5 + nx * 0.2} y1={top + (ey - top) * 0.5 + ny * 0.2} x2={px + (ex - px) * 0.5 + nx * 0.2 + (ex - px) * 0.01} y2={top + (ey - top) * 0.5 + ny * 0.2} />
    </g>
  );
}

function WindDial({ wind, txt }) {
  const calm = wind.speed < 0.3;
  const deg = -(wind.dir || 0);
  return (
    <div className="arc-chip arc-wind">
      <svg viewBox="-12 -12 24 24" width="22" height="22" aria-hidden="true">
        <circle r="11" className="arc-dial" />
        {!calm && (
          <g transform={`rotate(${deg})`}>
            <line x1="-7" y1="0" x2="6" y2="0" className="arc-dial-arrow" />
            <polyline points="2,-4 7,0 2,4" className="arc-dial-arrow" />
          </g>
        )}
      </svg>
      <span className="arc-chip-label">{txt.wind}</span>
      <b>{calm ? txt.calm : fmt(txt.windSpeed, { v: wind.speed.toFixed(1) })}</b>
      {!calm && <span className="arc-wind-words">{windWords(wind, txt)}</span>}
    </div>
  );
}

function Face({ shots, colorOf, pop, label }) {
  const R = 50;
  const k = R / TARGET.radius;
  const rings = [];
  for (let i = 10; i >= 1; i--) rings.push(<circle key={i} r={(i * R) / 10} className={`arc-face-ring arc-face-${6 - Math.ceil(i / 2)}`} />);
  return (
    <svg className="arc-face" viewBox="-58 -58 116 116" role="img" aria-label={label}>
      <circle className="arc-face-shadow" cx="1.5" cy="2.5" r="57" />
      <circle r="57" className="arc-face-back" />
      <circle r="57" fill="url(#rl-pat-paper)" opacity="0.8" />
      {rings}
      <circle r="50" fill="url(#rl-pat-paper)" opacity="0.55" />
      <circle r="50" fill="url(#rl-sheen)" />
      <circle r="0.9" className="arc-face-x" />
      {shots.map((s) => {
        if (!s.hit) return null;
        let x = s.hit.z * k, y = -s.hit.y * k;
        const d = Math.hypot(x, y);
        const off = d > R;
        if (d > 55) { x = (x / d) * 55; y = (y / d) * 55; }
        return (
          <g key={s.key} className={off ? 'arc-hole arc-hole-off' : 'arc-hole'}>
            <circle cx={x + 0.6} cy={y + 0.9} r="3.6" className="arc-hole-lip" />
            <circle cx={x} cy={y} r="3.6" fill={colorOf(s.id)} />
            <circle cx={x} cy={y} r="3.6" className="arc-hole-ring" />
            <circle cx={x} cy={y} r="1.5" className="arc-hole-core" />
          </g>
        );
      })}
      <g className="arc-pin" transform="translate(-40 -46)">
        <ellipse cx="1.4" cy="2.8" rx="5" ry="3.2" className="arc-pin-sh" />
        <circle r="4.6" className="arc-pin-head" />
        <circle r="4.6" fill="url(#rl-dome)" />
        <ellipse cx="-1.5" cy="-1.7" rx="1.5" ry="1" fill="url(#rl-spec)" />
      </g>
      {pop && pop.hit && (
        <text
          key={pop.key}
          className="arc-pop"
          x={clamp(pop.hit.z * k, -40, 40)}
          y={clamp(-pop.hit.y * k - 8, -44, 48)}
          fill={colorOf(pop.id)}
        >
          {pop.score}
        </text>
      )}
    </svg>
  );
}

export default function Board({ view, me, players = [], onMove, disabled = false }) {
  useReal();
  const lang = useLang();
  const txt = meta.text[lang] || meta.text.en;
  const fieldRef = useRef(null);
  const [box, setBox] = useState({ w: 360, h: 240 });
  const [aim, setAim] = useState({ angle: 8, power: 0.6, touched: false });
  const [drag, setDrag] = useState(null);
  const dragRef = useRef(null);
  const [anim, setAnim] = useState(null); // { key, shot, p (0..1) }
  const [doneKey, setDoneKey] = useState(null);
  const seen = useRef(null);
  const [now, setNow] = useState(() => Date.now());

  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  const colorOf = useCallback((id) => byId[id]?.color || 'var(--ink-2)', [byId]);
  const nameOf = (id) => (id === me ? txt.you : byId[id]?.name || '?');

  useLayoutEffect(() => {
    const el = fieldRef.current;
    if (!el) return undefined;
    const measure = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) setBox({ w: Math.round(r.width), h: Math.round(r.height) });
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const distance = view?.distance || 30;
  const sc = useMemo(() => sceneOf(box.w, box.h, distance), [box.w, box.h, distance]);
  const soRound = view?.shootoff?.round || 0;
  const shots = useMemo(
    () => (view?.shots || []).map((s) => ({ ...s, key: shotKey(view.end, s, soRound) })),
    [view?.shots, view?.end, soRound],
  );
  const last = shots[shots.length - 1] || null;

  // Animate a shot the first time it appears; shots present at mount are shown landed.
  // Keyed on the shot, so re-sent views during the flight do not restart or cut it.
  const lastRef = useRef(null);
  lastRef.current = last;
  const lastKey = last?.key || null;
  const sound = useGameSound();
  useEffect(() => {
    const last = lastRef.current;
    if (!last) { if (seen.current === null) seen.current = new Set(); return undefined; }
    if (seen.current === null) { seen.current = new Set([last.key]); setDoneKey(last.key); return undefined; }
    if (seen.current.has(last.key)) return undefined;
    seen.current.add(last.key);
    const land = () => sound(last.score > 0 ? 'thunk' : 'flip');
    sound('bow');
    if (reducedMotion() || !last.path?.length) { land(); setAnim(null); setDoneKey(last.key); return undefined; }
    const dur = clamp(500 + last.path.length * 38, 700, 1500);
    const t0 = performance.now();
    let raf = 0;
    const tick = (t) => {
      const p = Math.min(1, (t - t0) / dur);
      setAnim({ key: last.key, shot: last, p });
      if (p < 1) raf = requestAnimationFrame(tick);
      else { land(); setAnim(null); setDoneKey(last.key); }
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); setAnim(null); setDoneKey(last.key); };
  }, [lastKey]);

  const myTurn = !!view && view.phase === 'aim' && view.shooter === me && !disabled;

  useEffect(() => {
    if (!view || view.phase !== 'aim' || !view.deadline) return undefined;
    const id = setInterval(() => setNow(Date.now()), 250);
    setNow(Date.now());
    return () => clearInterval(id);
  }, [view?.phase, view?.deadline, view]);

  useEffect(() => { if (!myTurn) { dragRef.current = null; setDrag(null); } }, [myTurn]);

  const shoot = useCallback(
    (a) => {
      if (!myTurn) return;
      onMove?.({ type: 'shoot', angle: Math.round(a.angle * 10) / 10, power: Math.round(a.power * 100) / 100 });
    },
    [myTurn, onMove],
  );

  // Drag back (like drawing a bow): pull direction sets the angle, pull length the power.
  const maxPull = Math.max(110, Math.min(box.w, box.h * 1.6) * 0.42);
  const aimFromDrag = (d, x, y) => {
    let dx = d.x - x, dy = y - d.y;
    const len = Math.hypot(dx, dy);
    // Pulling back (away from the target) launches the opposite way, like a bow. A player who
    // instead drags toward the target is pointing where they want to shoot: honour that too,
    // rather than reading it upside down and clamping it into the ground.
    if (dx < 0) { dx = -dx; dy = -dy; }
    const angle = clamp((Math.atan2(dy, Math.max(dx, 0.0001)) * 180) / Math.PI, ANGLE[0], ANGLE[1]);
    const power = clamp(POWER[0] + (POWER[1] - POWER[0]) * (len / maxPull), POWER[0], POWER[1]);
    return { angle, power, len };
  };
  const local = (e) => {
    const r = fieldRef.current.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const onDown = (e) => {
    if (!myTurn || e.button > 0) return;
    e.preventDefault();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
    const p = local(e);
    dragRef.current = { id: e.pointerId, x: p.x, y: p.y, cx: p.x, cy: p.y };
    setDrag(dragRef.current);
  };
  const onMoveP = (e) => {
    // Read the drag from a ref: fast pointer moves can arrive before React re-renders.
    const drag = dragRef.current;
    if (!drag || drag.id !== e.pointerId) return;
    const p = local(e);
    const a = aimFromDrag(drag, p.x, p.y);
    dragRef.current = { ...drag, cx: p.x, cy: p.y };
    setDrag(dragRef.current);
    if (a.len > 8) setAim({ angle: a.angle, power: a.power, touched: true });
  };
  const onUp = (e) => {
    const drag = dragRef.current;
    if (!drag || drag.id !== e.pointerId) return;
    // Shoot the aim the player was looking at (the last move), not the lift-off point: a finger
    // wobbles a few pixels as it leaves the glass, which on a short pull swings the angle.
    const p = local(e);
    const near = Math.hypot(p.x - drag.cx, p.y - drag.cy) < 16;
    const a = aimFromDrag(drag, near ? drag.cx : p.x, near ? drag.cy : p.y);
    dragRef.current = null;
    setDrag(null);
    if (a.len > 14) { setAim({ angle: a.angle, power: a.power, touched: true }); shoot(a); }
  };
  const onCancel = () => { dragRef.current = null; setDrag(null); };
  const onKey = (e) => {
    if (!myTurn) return;
    const step = e.shiftKey ? 2 : 0.5;
    let { angle, power } = aim;
    if (e.key === 'ArrowUp') angle += step;
    else if (e.key === 'ArrowDown') angle -= step;
    else if (e.key === 'ArrowRight') power += step / 25;
    else if (e.key === 'ArrowLeft') power -= step / 25;
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); shoot(aim); return; }
    else return;
    e.preventDefault();
    setAim({ angle: clamp(angle, ANGLE[0], ANGLE[1]), power: clamp(power, POWER[0], POWER[1]), touched: true });
  };

  // Tufts of grass along the shooting line: drawn once per size, the same every time.
  const blades = useMemo(() => {
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    let d = '';
    const gy = sc.groundY;
    for (let x = 4; x < box.w; x += 7 + rnd() * 9) {
      const hgt = 3 + rnd() * 5, lean = (rnd() - 0.4) * 4;
      d += `M${x.toFixed(1)} ${(gy + 1).toFixed(1)}q${(lean * 0.4).toFixed(1)} ${(-hgt * 0.6).toFixed(1)} ${lean.toFixed(1)} ${-hgt.toFixed(1)}`;
    }
    return d;
  }, [box.w, sc.groundY]);

  // Aim guide: part of a calm-air flight, so reading the wind stays the skill. The room picks how
  // much (short = first quarter, long = first 60 percent, off).
  const guideFrac = view?.guide === 'off' ? 0 : view?.guide === 'long' ? 0.6 : 0.25;
  const guide = useMemo(() => {
    if (!myTurn || !aim.touched || !guideFrac) return null;
    const sim = simulate(aim.angle, aim.power, 0, 0, distance, true);
    const pts = sim.path || [];
    const n = Math.max(2, Math.ceil(pts.length * guideFrac));
    return pts.slice(0, n).map(([x, y]) => `${sc.X(x).toFixed(1)},${sc.Y(y).toFixed(1)}`).join(' ');
  }, [myTurn, aim, distance, sc, guideFrac]);

  if (!view) return null;

  // Arrow in flight, or the last arrow resting where it landed.
  const flying = anim?.shot;
  let arrowEl = null;
  if (flying) {
    const pts = flying.path;
    const f = anim.p * (pts.length - 1);
    const i = Math.min(pts.length - 2, Math.floor(f));
    const a = pts[Math.max(0, i)], b = pts[Math.min(pts.length - 1, i + 1)];
    const t = f - i;
    const x = sc.X(a[0] + (b[0] - a[0]) * t), y = sc.Y(a[1] + (b[1] - a[1]) * t);
    const ang = Math.atan2(sc.Y(b[1]) - sc.Y(a[1]), sc.X(b[0]) - sc.X(a[0]));
    const L = Math.max(14, 0.75 * sc.sy);
    const trail = pts.slice(0, i + 1).map(([px, py]) => `${sc.X(px).toFixed(1)},${sc.Y(py).toFixed(1)}`).concat(`${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
    arrowEl = (
      <g aria-hidden="true">
        <polyline className="arc-trail" points={trail} stroke={colorOf(flying.id)} />
        <g transform={`translate(${x.toFixed(1)},${y.toFixed(1)}) rotate(${((ang * 180) / Math.PI).toFixed(1)})`}>
          <ArrowArt L={L} color={colorOf(flying.id)} />
        </g>
      </g>
    );
  }
  const landed = shots.filter((s) => !(anim && anim.key === s.key));
  const lastDone = last && doneKey === last.key && !anim ? last : null;

  // Status line
  let status;
  const shooterName = view.shooter ? nameOf(view.shooter) : '';
  if (view.phase === 'over') status = txt.over;
  else if (anim) status = txt.flying;
  else if (view.phase === 'shot' && lastDone) {
    const why = missWhy(lastDone);
    const base = fmt(lastDone.score > 0 ? txt.landed : txt.miss, { name: nameOf(lastDone.id), score: lastDone.score });
    status = why ? `${base}, ${txt[lastDone.score > 0 ? `bit_${why}` : `why_${why}`] || ''}` : base;
  }
  else if (myTurn) status = txt.yourShot;
  else if (view.phase === 'aim') status = fmt(txt.aiming, { name: shooterName });
  else status = txt.flying;

  const secsLeft = view.phase === 'aim' && view.deadline ? Math.max(0, Math.ceil((view.deadline - now) / 1000)) : null;
  const timeFrac = secsLeft != null && view.aimMs ? clamp((view.deadline - now) / view.aimMs, 0, 1) : 0;
  const shownAim = myTurn ? aim : { angle: 6, power: 0.25 };
  const ordered = view.players;

  return (
    <div className={`arc${myTurn ? ' arc-myturn' : ''}`}>
      <div
        ref={fieldRef}
        className={`arc-field${drag ? ' arc-dragging' : ''}`}
        tabIndex={myTurn ? 0 : -1}
        aria-label={txt.fieldLabel}
        onPointerDown={onDown}
        onPointerMove={onMoveP}
        onPointerUp={onUp}
        onPointerCancel={onCancel}
        onLostPointerCapture={onCancel}
        onKeyDown={onKey}
      >
        <svg className="arc-scene" width={box.w} height={box.h} viewBox={`0 0 ${box.w} ${box.h}`} aria-hidden="true">
          <rect className="arc-sky" x="0" y="0" width={box.w} height={sc.groundY} />
          <defs>
            <radialGradient id="arc-glow" cx="0.5" cy="0.5" r="0.5">
              <stop offset="0" stopColor="var(--brass)" stopOpacity="0.55" /><stop offset="1" stopColor="var(--brass)" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="arc-cloud" cx="0.5" cy="0.5" r="0.5">
              <stop offset="0" stopColor="#fff" stopOpacity="0.2" /><stop offset="0.6" stopColor="#fff" stopOpacity="0.07" /><stop offset="1" stopColor="#fff" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="arc-grass" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="var(--ok)" stopOpacity="0.28" /><stop offset="1" stopColor="var(--ok)" stopOpacity="0.02" />
            </linearGradient>
          </defs>
          <circle cx={box.w * 0.78} cy={sc.groundY * 0.22} r={Math.max(10, box.h * 0.06) * 2.6} fill="url(#arc-glow)" />
          <circle className="arc-sun" cx={box.w * 0.78} cy={sc.groundY * 0.22} r={Math.max(10, box.h * 0.06)} />
          <g className="arc-clouds"><g className="arc-cloud-drift">
            {[[0.2, 0.2, 0.11, 0.022], [0.27, 0.17, 0.07, 0.016], [0.13, 0.235, 0.07, 0.013], [0.52, 0.33, 0.1, 0.017], [0.6, 0.3, 0.06, 0.012], [0.9, 0.42, 0.08, 0.012]].map(([fx, fy, fw, fh], i) => (
              <ellipse key={i} cx={box.w * fx} cy={sc.groundY * fy} rx={box.w * fw} ry={box.h * fh} fill="url(#arc-cloud)" />
            ))}
          </g></g>
          <path
            className="arc-hills"
            d={`M0,${sc.groundY} Q${box.w * 0.2},${sc.groundY - box.h * 0.1} ${box.w * 0.42},${sc.groundY - box.h * 0.03} T${box.w * 0.8},${sc.groundY - box.h * 0.06} T${box.w},${sc.groundY - box.h * 0.02} V${sc.groundY} Z`}
          />
          <rect className="arc-ground" x="0" y={sc.groundY} width={box.w} height={box.h - sc.groundY} />
          <rect x="0" y={sc.groundY} width={box.w} height={box.h - sc.groundY} fill="url(#arc-grass)" />
          <rect x="0" y={sc.groundY} width={box.w} height={box.h - sc.groundY} fill="url(#rl-pat-fibre)" opacity="0.5" />
          <rect x="0" y={sc.groundY} width={box.w} height={Math.max(3, (box.h - sc.groundY) * 0.3)} className="arc-turf" />
          <path className="arc-blades" d={blades} />
          <line className="arc-groundline" x1="0" y1={sc.groundY} x2={box.w} y2={sc.groundY} />
          {[0.25, 0.5, 0.75].map((f) => (
            <line key={f} className="arc-mark" x1={sc.x0 + (sc.xT - sc.x0) * f} y1={sc.groundY + 3} x2={sc.x0 + (sc.xT - sc.x0) * f} y2={sc.groundY + 8} />
          ))}
          <WindFlag sc={sc} wind={view.wind} />
          <SideTarget sc={sc} hitKey={lastDone && lastDone.hit && lastDone.hit.r < TARGET.radius ? lastDone.key : null} />
          {landed.map((s) =>
            s.hit && s.hit.r < TARGET.radius ? (
              <StuckArrow key={s.key} sc={sc} s={s} color={colorOf(s.id)} fresh={lastDone?.key === s.key} />
            ) : null,
          )}
          {lastDone && lastDone.path?.length > 1 && (
            <polyline className="arc-trail arc-trail-done" stroke={colorOf(lastDone.id)} points={lastDone.path.map(([x, y]) => `${sc.X(x).toFixed(1)},${sc.Y(y).toFixed(1)}`).join(' ')} />
          )}
          {view.phase === 'aim' && !anim && landed.map((s) => (s.path?.length > 1 ? (
            <polyline key={`g${s.key}`} className="arc-trail arc-trail-ghost" stroke={colorOf(s.id)} points={s.path.map(([x, y]) => `${sc.X(x).toFixed(1)},${sc.Y(y).toFixed(1)}`).join(' ')} />
          ) : null))}
          {guide && <polyline className="arc-guide" points={guide} />}
          {lastDone && lastDone.hit && lastDone.hit.r < TARGET.radius + 0.3 && (
            <circle key={lastDone.key} className="arc-impact" cx={sc.xT} cy={sc.Y(TARGET.y + lastDone.hit.y)} r="4" style={{ stroke: colorOf(lastDone.id) }} />
          )}
          {lastDone && lastDone.hit && lastDone.hit.r < TARGET.radius && <StrawPuff key={lastDone.key} sc={sc} hit={lastDone.hit} />}
          <Archer sc={sc} angle={shownAim.angle} power={drag || myTurn ? shownAim.power : 0.15} />
          {arrowEl}
          {drag && <line className="arc-pull" x1={drag.x} y1={drag.y} x2={drag.cx} y2={drag.cy} />}
          {drag && <circle className="arc-pull-dot" cx={drag.x} cy={drag.y} r="5" />}
        </svg>

        {secsLeft != null && (
          <div className="arc-timer" role="timer" aria-label={fmt(txt.seconds, { s: secsLeft })}>
            <span style={{ transform: `scaleX(${timeFrac})` }} className={secsLeft <= 5 ? 'arc-timer-low' : ''} />
          </div>
        )}
        <div className="arc-hud">
          <WindDial wind={view.wind} txt={txt} />
          <div className="arc-chip arc-range">
            <span>{view.shootoff ? txt.shootoffShort : fmt(txt.end, { end: view.end, ends: view.ends })}</span>
            <b>{fmt(txt.distance, { m: view.distance })}</b>
          </div>
        </div>
        {myTurn && (
          <div className="arc-readout" aria-live="off">
            <span>{txt.angle} <b>{aim.angle.toFixed(1)}°</b></span>
            <span className="arc-powerbar" aria-hidden="true"><i style={{ transform: `scaleX(${aim.power})` }} /></span>
            <span>{txt.power} <b>{Math.round(aim.power * 100)}%</b></span>
            {secsLeft != null && <span className="arc-secs">{fmt(txt.seconds, { s: secsLeft })}</span>}
          </div>
        )}
      </div>

      <p className={`arc-status${view.shootoff && view.phase !== 'over' ? ' arc-status-so' : ''}`} aria-live="polite">
        {view.shootoff && view.phase === 'aim' && !myTurn ? `${txt.shootoff}. ${status}` : status}
      </p>

      <div className="arc-panel">
        <div className="arc-face-wrap rl-mat rl-wood rl-recess">
          <Face shots={landed} colorOf={colorOf} pop={lastDone} label={txt.faceLabel} />
        </div>
        <div className="arc-scores-wrap"><table className="arc-scores" aria-label={txt.scoreTable}>
          <tbody>
            {ordered.map((id) => {
              const out = view.active && view.active[id] === false;
              const mine = shots.filter((s) => s.id === id);
              return (
                <tr key={id} className={`${view.shooter === id && view.phase === 'aim' ? 'arc-row-now' : ''}${out ? ' arc-row-out' : ''}`}>
                  <td className="arc-who">
                    <i className="arc-dot" style={{ background: colorOf(id) }} />
                    <span className="arc-name">{nameOf(id)}</span>
                  </td>
                  <td className="arc-arrows">
                    {out ? <em>{txt.left}</em> : mine.map((s) => (
                      <span key={s.key} className={`arc-pip${s.score === 0 ? ' arc-pip-miss' : ''}`} title={s.auto ? txt.auto : undefined}>
                        {s.key === anim?.key ? '·' : s.score}
                      </span>
                    ))}
                  </td>
                  <td className="arc-total"><b>{view.totals?.[id] ?? 0}</b></td>
                </tr>
              );
            })}
          </tbody>
        </table></div>
      </div>
    </div>
  );
}
