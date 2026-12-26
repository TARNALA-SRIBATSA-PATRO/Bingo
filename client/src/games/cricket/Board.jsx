// Cricket board: a floodlit ground at dusk seen from behind the bowler (full screen).
// The batter's clock: the delivery animation starts when this device receives the ball, and the
// swing time sent to the server is measured from that moment (see games/cricket/index.js).
import { haptic } from '../../utils/haptics';
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n/index.js';
import { useGameSound, useViewSound } from '../../play/feel/sound';
import { useReal } from '../../play/real';
import { LEAD_MS, MAX_LATE_MS } from '../../../../games/cricket/index.js';
import meta from './meta.js';
import { crowd } from './crowd.js';
import './Board.css';

const KINDS = ['pace', 'spin', 'yorker', 'bouncer'];
const CAMH = 4.2;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const fmt = (s, vars = {}) => String(s).replace(/\{(\w+)\}/g, (m, k) => (vars[k] == null ? m : String(vars[k])));
const lerp = (a, b, t) => a + (b - a) * t;
const quiet = () => typeof document !== 'undefined' && document.documentElement.classList.contains('lite');
const overs = legal => `${Math.floor(legal / 6)}.${legal % 6}`;
const kmh = (kind, speed) => Math.round(kind === 'spin' ? 72 + 22 * speed : 118 + 32 * speed);

// Camera behind the bowler. World: x across (+ = leg side, screen right), y up, z from the
// batter's stumps toward the bowler (m).
function camera(w, h) {
  const land = w > h * 1.15;
  const hz = h * (land ? 0.25 : 0.3);
  const yBat = h * (land ? 0.55 : 0.5);
  const camZ = land ? 36 : 31;
  const F = ((yBat - hz) * camZ) / CAMH;
  const P = (x, y, z) => {
    const d = camZ - z;
    if (d < 1.2) return null;
    return { X: w / 2 + (F * x) / d, Y: hz + (F * (CAMH - y)) / d, s: F / d };
  };
  return { w, h, hz, camZ, F, P, land };
}

// Seeded speckle so the crowd looks the same every render.
function speckle(n, seed) {
  let x = seed;
  const r = () => { x = (x * 16807) % 2147483647; return x / 2147483647; };
  return Array.from({ length: n }, () => [r(), r(), r()]);
}

const Stadium = memo(function Stadium({ cam }) {
  const { w, h, hz, P } = cam;
  const standTop = hz - h * (cam.land ? 0.13 : 0.12);
  const dots = useMemo(() => speckle(cam.land ? 420 : 300, 7), [cam.land]);
  const quad = (pts) => pts.filter(Boolean).map(p => `${p.X.toFixed(1)},${p.Y.toFixed(1)}`).join(' ');
  // Mowing stripes across the ground (bands of constant z).
  const stripes = [];
  for (let z = -70, k = 0; z < cam.camZ - 2; z += 5, k++) {
    if (k % 2) continue;
    const a = P(-200, 0, z), b = P(200, 0, z), c = P(200, 0, Math.min(z + 5, cam.camZ - 1.5)), d = P(-200, 0, Math.min(z + 5, cam.camZ - 1.5));
    if (a && b && c && d) stripes.push(<polygon key={z} className="ck-stripe" points={quad([a, b, c, d])} />);
  }
  const ring = (r) => {
    const pts = [];
    for (let a = 0; a <= 360; a += 4) {
      const t = (a * Math.PI) / 180;
      const p = P(Math.sin(t) * r, 0, Math.cos(t) * r);
      if (p && p.Y < h + 40) pts.push(p);
    }
    return quad(pts);
  };
  const pitch = quad([P(-1.52, 0, -1.6), P(1.52, 0, -1.6), P(1.52, 0, 21.7), P(-1.52, 0, 21.7)]);
  const line = (x1, z1, x2, z2, k) => {
    const a = P(x1, 0, z1), b = P(x2, 0, z2);
    return a && b ? <line key={k} className="ck-crease" x1={a.X} y1={a.Y} x2={b.X} y2={b.Y} style={{ strokeWidth: Math.max(1, 0.05 * (a.s + b.s) / 2) }} /> : null;
  };
  const creases = [];
  for (const [zc, dir] of [[0, -1], [20.12, 1]]) {
    creases.push(line(-1.32, zc, 1.32, zc, `b${zc}`));
    const pz = zc - dir * 1.22;
    creases.push(line(-1.6, pz, 1.6, pz, `p${zc}`));
    creases.push(line(-1.32, pz + dir * 0.0, -1.32, zc + dir * 1.0, `rl${zc}`));
    creases.push(line(1.32, pz, 1.32, zc + dir * 1.0, `rr${zc}`));
  }
  const towers = cam.land ? [0.06, 0.3, 0.7, 0.94] : [0.1, 0.9];
  return (
    <g aria-hidden="true">
      <defs>
        <linearGradient id="ck-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: 'var(--edge)' }} />
          <stop offset="0.45" style={{ stopColor: 'var(--glow)' }} />
          <stop offset="0.8" style={{ stopColor: 'color-mix(in srgb, var(--bad) 45%, var(--glow))' }} />
          <stop offset="1" style={{ stopColor: 'color-mix(in srgb, var(--brass) 55%, var(--bad))' }} />
        </linearGradient>
        <linearGradient id="ck-grass" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: 'color-mix(in srgb, var(--ok) 30%, var(--edge))' }} />
          <stop offset="1" style={{ stopColor: 'color-mix(in srgb, var(--ok) 52%, var(--edge))' }} />
        </linearGradient>
        <radialGradient id="ck-lamp">
          <stop offset="0" stopColor="#fff" stopOpacity="0.95" />
          <stop offset="0.25" stopColor="#fff" stopOpacity="0.45" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="ck-pool" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#fff" stopOpacity="0.16" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect className="ck-sky" x="0" y="0" width={w} height={hz + 2} fill="url(#ck-sky)" />
      {/* far stands: a tiered bowl with the crowd as speckle */}
      <path className="ck-stand" d={`M0 ${hz + 2} L0 ${standTop + h * 0.03} Q${w / 2} ${standTop - h * 0.03} ${w} ${standTop + h * 0.03} L${w} ${hz + 2} Z`} />
      {[0.25, 0.5, 0.75].map(f => (
        <path key={f} className="ck-tier" d={`M0 ${lerp(standTop + h * 0.03, hz, f)} Q${w / 2} ${lerp(standTop - h * 0.03, hz, f)} ${w} ${lerp(standTop + h * 0.03, hz, f)}`} />
      ))}
      <g className="ck-crowd">
        {dots.map(([a, b, c], i) => {
          const x = a * w;
          const top = standTop + h * 0.03 - Math.sin(a * Math.PI) * h * 0.06;
          const y = lerp(top + 3, hz - 2, b);
          return <rect key={i} className={`ck-fan ck-fan-${Math.floor(c * 4)}`} x={x.toFixed(1)} y={y.toFixed(1)} width="2.4" height="2.4" rx="1" />;
        })}
      </g>
      <path className="ck-roof" d={`M0 ${standTop + h * 0.03} Q${w / 2} ${standTop - h * 0.03} ${w} ${standTop + h * 0.03}`} />
      {/* floodlights */}
      {towers.map((f, i) => {
        const x = f * w;
        const top = h * 0.035;
        const base = standTop + h * 0.02;
        const pw = Math.max(18, w * (cam.land ? 0.035 : 0.07));
        return (
          <g key={i} className="ck-tower">
            <polygon className="ck-beam" points={`${x - pw / 2},${top + 8} ${x + pw / 2},${top + 8} ${w / 2 + (x - w / 2) * 0.2 + w * 0.18},${h * 0.62} ${w / 2 + (x - w / 2) * 0.2 - w * 0.18},${h * 0.62}`} />
            <line className="ck-mast" x1={x} y1={top + 10} x2={x} y2={base} />
            <rect className="ck-lamps rl-metal" x={x - pw / 2} y={top} width={pw} height={pw * 0.45} rx="2" />
            {[0, 1, 2].map(r => [0, 1, 2, 3].map(c => (
              <circle key={`${r}${c}`} className="ck-bulb" cx={x - pw / 2 + (pw / 4) * (c + 0.5)} cy={top + (pw * 0.45 / 3) * (r + 0.5)} r={Math.max(1.2, pw * 0.05)} />
            )))}
            <circle className="ck-flare" cx={x} cy={top + pw * 0.22} r={pw * 1.3} fill="url(#ck-lamp)" />
          </g>
        );
      })}
      {/* the ground */}
      <rect x="0" y={hz} width={w} height={h - hz} fill="url(#ck-grass)" />
      {stripes}
      <ellipse cx={w / 2} cy={(hz + h) / 2} rx={w * 0.7} ry={(h - hz) * 0.6} fill="url(#ck-pool)" />
      <polyline className="ck-rope" points={ring(66)} />
      <polyline className="ck-circle" points={ring(27)} />
      <polygon className="ck-pitch" points={pitch} />
      <polygon className="ck-pitch-tex" points={pitch} fill="url(#rl-pat-grain)" />
      <polygon points={pitch} fill="url(#rl-sheen)" />
      {creases}
    </g>
  );
});

// Three stumps and two bails at depth z; `down` knocks them over.
function Stumps({ cam, z, down, tag }) {
  const base = cam.P(0, 0, z);
  if (!base) return null;
  const s = base.s;
  const hh = 0.71 * s, sw = Math.max(1.5, 0.035 * s), gap = 0.1 * s;
  return (
    <g className={`ck-stumps${down ? ' is-down' : ''}`} key={tag}>
      <ellipse className="ck-shadow" cx={base.X + sw} cy={base.Y} rx={gap * 1.8} ry={Math.max(1, gap * 0.25)} />
      {[-1, 0, 1].map(i => (
        <rect key={i} className={`ck-stump ck-stump-${i + 1}`} x={base.X + i * gap - sw / 2} y={base.Y - hh} width={sw} height={hh} rx={sw / 2}
          style={{ transformOrigin: `${base.X + i * gap}px ${base.Y}px` }} />
      ))}
      {[-0.5, 0.5].map(i => (
        <rect key={`b${i}`} className={`ck-bail ck-bail-${i > 0 ? 'r' : 'l'}`} x={base.X + i * gap - gap * 0.5} y={base.Y - hh - sw * 0.6} width={gap} height={sw * 0.7} rx={sw * 0.3} />
      ))}
    </g>
  );
}

// A player in kit, seen from the front (fielders, keeper) at screen point p, s px per metre.
function Fielder({ p, color, active, crouch }) {
  const s = p.s;
  const hgt = (crouch ? 1.2 : 1.75) * s;
  const bw = 0.42 * s;
  return (
    <g className={`ck-fielder${active ? ' is-active' : ''}`} transform={`translate(${p.X.toFixed(1)} ${p.Y.toFixed(1)})`}>
      <ellipse className="ck-shadow" cx={bw * 0.3} cy="0" rx={bw * 0.9} ry={Math.max(1, bw * 0.22)} />
      <rect className="ck-trouser" x={-bw * 0.42} y={-hgt * 0.48} width={bw * 0.36} height={hgt * 0.48} rx={bw * 0.12} />
      <rect className="ck-trouser" x={bw * 0.06} y={-hgt * 0.48} width={bw * 0.36} height={hgt * 0.48} rx={bw * 0.12} />
      <rect className="ck-shirt" style={{ fill: color }} x={-bw / 2} y={-hgt * 0.84} width={bw} height={hgt * 0.4} rx={bw * 0.2} />
      <rect x={-bw / 2} y={-hgt * 0.84} width={bw} height={hgt * 0.4} rx={bw * 0.2} fill="url(#rl-sheen)" />
      <circle className="ck-skin" cx="0" cy={-hgt * 0.92} r={bw * 0.27} />
      <path className="ck-cap" d={`M${-bw * 0.28} ${-hgt * 0.93} a${bw * 0.28} ${bw * 0.28} 0 0 1 ${bw * 0.56} 0 l${bw * 0.12} ${bw * 0.05} Z`} />
      {active && <ellipse className="ck-ring" cx="0" cy="0" rx={bw * 1.4} ry={bw * 0.45} />}
    </g>
  );
}

// The batter, side-on to the camera's left, bat grounded at the crease. The bat swings by WAAPI.
function Batter({ cam, color, batRef }) {
  const p = cam.P(-0.28, 0, 0.9);
  if (!p) return null;
  const s = p.s;
  const u = s / 100; // 1 unit = 1 cm
  return (
    <g className="ck-batter" transform={`translate(${p.X.toFixed(1)} ${p.Y.toFixed(1)}) scale(${u.toFixed(4)})`}>
      <ellipse className="ck-shadow" cx="14" cy="0" rx="46" ry="8" />
      {/* legs with pads */}
      <rect className="ck-pad" x="-22" y="-56" width="17" height="54" rx="6" />
      <rect className="ck-pad" x="4" y="-56" width="17" height="54" rx="6" />
      {[-46, -34, -22].map(y => <line key={y} className="ck-pad-rib" x1="-20" y1={y} x2="-7" y2={y} />)}
      {[-46, -34, -22].map(y => <line key={`r${y}`} className="ck-pad-rib" x1="6" y1={y} x2="19" y2={y} />)}
      <rect className="ck-shoe" x="-25" y="-5" width="21" height="6" rx="3" />
      <rect className="ck-shoe" x="3" y="-5" width="21" height="6" rx="3" />
      <rect className="ck-trouser" x="-20" y="-92" width="40" height="40" rx="10" />
      {/* torso */}
      <path className="ck-shirt" style={{ fill: color }} d="M-24 -142 Q0 -150 24 -142 L20 -88 L-20 -88 Z" />
      <path d="M-24 -142 Q0 -150 24 -142 L20 -88 L-20 -88 Z" fill="url(#rl-sheen)" />
      <path className="ck-shirt-shade" d="M6 -144 L24 -142 L20 -88 L8 -88 Z" />
      {/* arms to the gloves */}
      <path className="ck-sleeve" style={{ stroke: color }} d="M-20 -136 L-14 -104" />
      <path className="ck-sleeve" style={{ stroke: color }} d="M20 -136 L12 -104" />
      <circle className="ck-glove" cx="-4" cy="-98" r="8" />
      <circle className="ck-glove" cx="5" cy="-92" r="8" />
      {/* helmet with grille */}
      <circle className="ck-helmet" cx="0" cy="-160" r="15" />
      <circle cx="0" cy="-160" r="15" fill="url(#rl-dome)" />
      <path className="ck-grille" d="M-12 -156 Q0 -146 12 -156 M-11 -152 Q0 -142 11 -152 M0 -158 L0 -146" />
      <path className="ck-peak" d="M-16 -163 Q0 -170 16 -163 L18 -160 L-18 -160 Z" />
      {/* the bat, hung from the hands; rotated when the shot is played */}
      <g ref={batRef} className="ck-bat">
        <rect className="ck-handle" x="-3" y="-100" width="6" height="26" rx="3" />
        <rect className="ck-blade" x="-6.5" y="-76" width="13" height="72" rx="3" />
        <rect x="-6.5" y="-76" width="13" height="72" rx="3" fill="url(#rl-pat-grain)" opacity="0.5" />
        <rect className="ck-blade-edge" x="3.5" y="-76" width="3" height="72" rx="1.5" />
      </g>
    </g>
  );
}

// The bowler from behind (back of the shirt), drawn at 1 unit = 1 cm with feet at (0, 0).
function Bowler({ color, armRef }) {
  return (
    <g className="ck-bowler-body">
      <ellipse className="ck-shadow" cx="12" cy="0" rx="40" ry="7" />
      <g className="ck-legs">
        <rect className="ck-trouser ck-leg-a" x="-18" y="-92" width="15" height="90" rx="7" />
        <rect className="ck-trouser ck-leg-b" x="3" y="-92" width="15" height="90" rx="7" />
      </g>
      <path className="ck-shirt" style={{ fill: color }} d="M-24 -150 Q0 -158 24 -150 L20 -88 L-20 -88 Z" />
      <path d="M-24 -150 Q0 -158 24 -150 L20 -88 L-20 -88 Z" fill="url(#rl-sheen)" />
      <path className="ck-sleeve" style={{ stroke: color }} d="M-21 -144 L-30 -104" />
      <g ref={armRef} className="ck-arm">
        <path className="ck-sleeve" style={{ stroke: color }} d="M21 -144 L30 -104" />
        <circle className="ck-skin" cx="31" cy="-100" r="6" />
      </g>
      <circle className="ck-hair" cx="0" cy="-166" r="14" />
      <circle cx="0" cy="-166" r="14" fill="url(#rl-dome)" />
    </g>
  );
}

// Where the ball is u (0..1 of its flight) after release, and past the bat (u > 1).
function ballAt(b, u) {
  const z0 = 19.3, x0 = -0.3, y0 = 2.15;
  const zEnd = -0.25;
  const z = lerp(z0, zEnd, u);
  const uB = clamp((z0 - b.pitch) / (z0 - zEnd), 0.05, 0.98);
  if (b.fullToss) return { x: lerp(x0, b.x, u), y: lerp(y0, b.h, Math.min(1, u)), z };
  if (u <= uB) {
    const f = u / uB;
    return { x: lerp(x0, b.line, f), y: y0 * (1 - Math.pow(f, 1.5)), z };
  }
  const f = (u - uB) / (1 - uB);
  const up = u <= 1 ? b.h * Math.sin(Math.min(1, f) * Math.PI * 0.5) : b.h + (u - 1) * 1.2;
  return { x: lerp(b.line, b.x, Math.min(1.4, f)), y: Math.max(0, up), z };
}

function flightDur(out) {
  if (!out?.land) return 0;
  return clamp(450 + out.dist * (out.loft ? 18 : 12), 700, 2100);
}

function hitAt(out, start, v) {
  const L = out.land;
  const x = lerp(start.x, L.x, v);
  const z = lerp(start.z, L.z, v);
  let y;
  if (out.loft) {
    const peak = out.result === 'six' ? 18 + out.dist * 0.1 : 4 + out.dist * 0.22;
    const endY = out.result === 'caught' ? 1.4 : out.result === 'six' ? 6 : 0;
    y = lerp(start.y, endY, v) + peak * 4 * v * (1 - v);
  } else {
    y = Math.abs(Math.sin(v * Math.PI * 3)) * 0.5 * (1 - v);
  }
  return { x, y, z };
}

function resultText(txt, last) {
  if (!last) return null;
  const o = last.out;
  if (last.wide) return { main: txt.wide, sub: '+1', tone: 'info' };
  const nb = last.noBall ? txt.noBall : '';
  let main, tone = 'plain';
  if (o.wicket) { main = txt.out[o.wicket]; tone = 'bad'; }
  else if (o.result === 'six') { main = txt.six; tone = 'gold'; }
  else if (o.result === 'four') { main = txt.four; tone = 'info'; }
  else if (o.runs) main = o.runs === 1 ? txt.runs1 : fmt(txt.runsN, { n: o.runs });
  else main = o.timing === 'leave' ? txt.left : o.timing === 'perfect' || o.timing === 'early' || o.timing === 'late' ? txt.blocked : txt.dot;
  const timing = o.timing && o.timing !== 'leave' ? txt.timing[o.timing] : '';
  return { main, sub: [nb, timing].filter(Boolean).join(' · '), tone };
}

// Pitch map for the bowler: the batter's half of the pitch seen from above.
function PitchPad({ line, length, kind, onChange, txt, disabled }) {
  const ref = useRef(null);
  const fixed = kind === 'yorker' || kind === 'bouncer';
  const set = (e) => {
    const r = ref.current.getBoundingClientRect();
    const fx = clamp((e.clientX - r.left) / r.width, 0, 1);
    const fy = clamp((e.clientY - r.top) / r.height, 0, 1);
    onChange(Math.round((fx * 2 - 1) * 100) / 100, fixed ? length : Math.round(clamp((fy - 0.14) / 0.82, 0, 1) * 100) / 100);
  };
  const ty = 14 + 82 * (kind === 'yorker' ? 0.03 : kind === 'bouncer' ? 0.86 : length);
  return (
    <div className="ck-pad-map" ref={ref} role="group" aria-label={txt.pitchMap}
      onPointerDown={e => { if (disabled) return; e.currentTarget.setPointerCapture(e.pointerId); set(e); }}
      onPointerMove={e => { if (!disabled && e.buttons) set(e); }}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <rect className="ck-pm-pitch" x="8" y="2" width="84" height="98" rx="2" />
        <rect x="8" y="2" width="84" height="98" fill="url(#rl-pat-grain)" opacity="0.4" />
        <rect className="ck-pm-zone" x="8" y="14" width="84" height="18" />
        <rect className="ck-pm-zone ck-pm-good" x="8" y="38" width="84" height="22" />
        <line className="ck-pm-line" x1="8" y1="12" x2="92" y2="12" />
        <line className="ck-pm-line" x1="8" y1="5" x2="92" y2="5" />
        {[-1, 0, 1].map(i => <rect key={i} className="ck-pm-stump" x={50 + i * 4 - 1} y="3" width="2" height="4" />)}
      </svg>
      <span className="ck-pm-target" style={{ left: `${50 + line * 50}%`, top: `${ty}%` }} />
      <span className="ck-pm-lab ck-pm-full">{txt.full}</span>
      <span className="ck-pm-lab ck-pm-short">{txt.short}</span>
    </div>
  );
}

function WagonWheel({ balls, title }) {
  const R = 46;
  return (
    <figure className="ck-wagon">
      <svg viewBox="-50 -50 100 100" role="img" aria-label={title}>
        <circle className="ck-ww-field" r={R} />
        <circle className="ck-ww-in" r={R * 27 / 66} />
        <rect className="ck-ww-pitch" x="-1.6" y="-1" width="3.2" height="11" />
        {balls.filter(b => b.r > 0 && !b.wd && b.dist > 0).map((b, i) => {
          const a = (b.ang * Math.PI) / 180;
          const r = Math.min(R + 2, (b.dist / 66) * R);
          // Screen: the bowler is down the page, leg side to the right.
          return <line key={i} className={`ck-ww-shot ck-ww-${b.res === 'six' ? 6 : b.res === 'four' ? 4 : 1}`} x1="0" y1="0" x2={(Math.sin(a) * r).toFixed(1)} y2={(Math.cos(a) * r).toFixed(1)} />;
        })}
      </svg>
      <figcaption>{title}</figcaption>
    </figure>
  );
}

export default function Board({ view, me, players = [], onMove, disabled, deadline }) {
  useReal();
  const lang = useLang();
  const txt = meta.text[lang] || meta.text.en;
  const sound = useGameSound();
  const rootRef = useRef(null);
  const [size, setSize] = useState({ w: 360, h: 560 });
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return undefined;
    const measure = () => { const r = el.getBoundingClientRect(); if (r.width && r.height) setSize({ w: Math.round(r.width), h: Math.round(r.height) }); };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const cam = useMemo(() => camera(size.w, size.h), [size.w, size.h]);

  const nameOf = useCallback(id => (id === me ? txt.you : players.find(p => p.id === id)?.name || '?'), [players, me, txt.you]);
  const colorOf = id => players.find(p => p.id === id)?.color || 'var(--info)';
  const inn = view.innings[view.inn];
  const iBat = view.bat === me;
  const iBowl = view.bowl === me;
  const playing = view.phase !== 'over';

  // ---- animation state (refs: updated every frame without React) ----
  const anim = useRef({ n: -1 });
  const ballRef = useRef(null), shadowRef = useRef(null), trailRef = useRef(null), bowlerRef = useRef(null), armRef = useRef(null), batRef = useRef(null), markRef = useRef(null);
  const [stumpsDown, setStumpsDown] = useState(0);
  const [banner, setBanner] = useState(null);
  const [activeFielder, setActiveFielder] = useState(-1);
  const [swung, setSwung] = useState(false);
  const loft = useRef(false);
  const [loftOn, setLoftOn] = useState(false);
  const [runOn, setRunOn] = useState(false);
  const runRef = useRef(false);
  const onMoveRef = useRef(onMove);
  onMoveRef.current = onMove;
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;
  const iBatRef = useRef(false);
  iBatRef.current = iBat && view.phase === 'bat';

  const swingBat = useCallback((dir) => {
    const el = batRef.current;
    if (!el || typeof el.animate !== 'function') return;
    const end = dir > 0.25 ? 150 : dir < -0.25 ? -170 : -140;
    try {
      el.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(-120deg)', offset: 0.3 }, { transform: `rotate(${end}deg)`, offset: 0.75 }, { transform: 'rotate(0deg)' }],
        { duration: quiet() ? 1 : 720, easing: 'cubic-bezier(0.3, 0, 0.2, 1)' });
    } catch {}
  }, []);

  // New ball / result arrived.
  useLayoutEffect(() => {
    const now = performance.now();
    const a = anim.current;
    if (view.phase === 'bat' && view.ball && a.n !== view.ballNo) {
      anim.current = { n: view.ballNo, start: now, ball: view.ball, out: null, sent: false, swung: false, banner: false, contact: null, hit: false };
      setSwung(false);
      setStumpsDown(0);
      setActiveFielder(-1);
      setBanner(null);
    } else if (view.phase === 'result' && view.last && a.out == null) {
      const L = view.last;
      if (a.n !== L.n) {
        anim.current = { n: L.n, start: now, ball: L.ball, out: null, sent: true, swung: false, banner: false, contact: null, hit: false };
        setStumpsDown(0);
        setActiveFielder(-1);
        setBanner(null);
      }
      const b = anim.current;
      b.out = L.out;
      b.last = L;
      const contactT = b.start + (L.wide ? L.ball.arrive : clamp(L.t ?? L.ball.arrive, 0, L.ball.arrive + MAX_LATE_MS));
      b.contact = Math.max(now, L.out.timing && L.out.timing !== 'leave' && L.out.timing !== 'miss' ? contactT : b.start + L.ball.arrive);
      b.flight = flightDur(L.out);
    }
  }, [view.phase, view.ballNo, view.last]);

  // The frame loop.
  useEffect(() => {
    if (!(view.phase === 'bat' || view.phase === 'result')) return undefined;
    let raf = 0;
    const trail = [];
    const setBall = (pt, r, visible) => {
      const el = ballRef.current, sh = shadowRef.current;
      if (!el || !sh) return;
      if (!pt || !visible) { el.setAttribute('opacity', '0'); sh.setAttribute('opacity', '0'); return; }
      const p = cam.P(pt.x, pt.y, pt.z), g = cam.P(pt.x, 0, pt.z);
      if (!p || !g) { el.setAttribute('opacity', '0'); sh.setAttribute('opacity', '0'); return; }
      const rad = Math.max(3.4, Math.min(16, 0.085 * p.s * (r || 1)));
      el.setAttribute('transform', `translate(${p.X.toFixed(1)} ${p.Y.toFixed(1)}) scale(${(rad / 10).toFixed(3)})`);
      el.setAttribute('opacity', '1');
      sh.setAttribute('cx', g.X.toFixed(1));
      sh.setAttribute('cy', g.Y.toFixed(1));
      sh.setAttribute('rx', (rad * 1.1).toFixed(1));
      sh.setAttribute('ry', (rad * 0.35).toFixed(1));
      sh.setAttribute('opacity', String(clamp(0.55 - pt.y * 0.04, 0.1, 0.55)));
      trail.push(`${p.X.toFixed(1)},${p.Y.toFixed(1)}`);
      if (trail.length > 9) trail.shift();
      trailRef.current?.setAttribute('points', trail.join(' '));
    };
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const a = anim.current;
      if (!a.ball) return;
      const now = performance.now();
      const el = now - a.start;
      const b = a.ball;
      // Bowler run-up, delivery stride and follow-through.
      const bw = bowlerRef.current;
      if (bw) {
        const runZ = el < LEAD_MS ? lerp(cam.land ? 26 : 24.5, 20.6, el / LEAD_MS) : 20.6 - Math.min(1.4, (el - LEAD_MS) / 500);
        const bx = el < LEAD_MS ? -0.5 : lerp(-0.5, -1.4, Math.min(1, (el - LEAD_MS) / 700));
        const p = cam.P(bx, 0, runZ);
        if (p) bw.setAttribute('transform', `translate(${p.X.toFixed(1)} ${p.Y.toFixed(1)}) scale(${(p.s / 100).toFixed(4)})`);
        bw.classList.toggle('is-running', el < LEAD_MS);
        if (!a.armDone && el >= LEAD_MS - 260) {
          a.armDone = true;
          try { armRef.current?.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(-200deg)' }, { transform: 'rotate(-330deg)' }], { duration: quiet() ? 1 : 420, easing: 'ease-in' }); } catch {}
        }
      }
      if (el < LEAD_MS) { setBall(null); trail.length = 0; trailRef.current?.setAttribute('points', ''); return; }
      const u = (el - LEAD_MS) / b.travel;
      // Auto-leave: the batter let it go.
      if (iBatRef.current && !a.sent && view.phase === 'bat' && el > b.arrive + 450) {
        a.sent = true;
        if (!disabledRef.current) onMoveRef.current?.({ type: 'bat', shot: 'leave', t: Math.round(Math.min(el, b.arrive + MAX_LATE_MS)), dir: 0, power: 0, loft: false, run: false });
      }
      const out = a.out;
      const hit = out && out.land && a.contact != null && now >= a.contact;
      if (out && !a.hit && a.contact != null && now >= a.contact) {
        a.hit = true;
        if (out.land) { sound('strike'); if (iBatRef.current) haptic('move'); if (!a.swung) swingBat(out.ang / 150); }
        else if (out.timing !== 'leave' && !a.swung && !a.last?.wide) swingBat(0);
        if (out.wicket === 'bowled') { setStumpsDown(n => n + 1); sound('drop'); }
        if (out.fielder >= 0) setActiveFielder(out.fielder);
        a.bannerAt = now + (out.land ? Math.min(a.flight, out.loft ? a.flight : 650) : 250);
      }
      if (out && a.bannerAt && !a.banner && now >= a.bannerAt) {
        a.banner = true;
        setBanner({ n: a.n, ...resultText(txt, a.last) });
        if (out.result === 'six' || out.result === 'four') { crowd('roar'); haptic(out.result === 'six' ? 'line' : 'capture'); }
        else if (out.wicket) { crowd('groan'); haptic('alert'); }
        else crowd('murmur');
      }
      if (hit) {
        const v = clamp((now - a.contact) / a.flight, 0, 1);
        if (!a.from) a.from = ballAt(b, clamp(u, 0, 1.05));
        const pt = hitAt(out, a.from, v);
        setBall(pt, 1, v < 1 || out.result !== 'six');
        const m = markRef.current;
        if (m && out.land) {
          const lp = cam.P(out.land.x, 0, out.land.z);
          if (lp && v > 0.15) { m.setAttribute('transform', `translate(${lp.X.toFixed(1)} ${lp.Y.toFixed(1)}) scale(${Math.max(0.4, lp.s / 30).toFixed(3)})`); m.setAttribute('opacity', '0.9'); }
        }
        return;
      }
      markRef.current?.setAttribute('opacity', '0');
      // Not hit (yet): the delivery, then on to the keeper.
      const uu = Math.min(u, out && !out.land ? 1.6 : 1.5);
      setBall(ballAt(b, uu), 1, uu < 1.58);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [view.phase, cam, txt, sound, swingBat]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- batting input ----
  const swipe = useRef(null);
  const kdir = useRef(0);
  const playShot = useCallback((timeStamp, dir, power) => {
    const a = anim.current;
    if (!iBatRef.current || a.sent || disabledRef.current || !a.ball) return;
    const t = Math.round(timeStamp - a.start);
    if (t < 0 || t > a.ball.arrive + MAX_LATE_MS) return;
    a.sent = true;
    a.swung = true;
    setSwung(true);
    swingBat(dir);
    onMoveRef.current?.({ type: 'bat', shot: 'play', t, dir: Math.round(clamp(dir, -1, 1) * 100) / 100, power: Math.round(clamp(power, 0, 1) * 100) / 100, loft: loft.current, run: runRef.current });
  }, [swingBat]);
  const onDown = e => {
    if (!iBatRef.current) return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
    swipe.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
  };
  const onUp = e => {
    const s0 = swipe.current;
    swipe.current = null;
    if (!s0 || s0.id !== e.pointerId) return;
    const dx = e.clientX - s0.x, dy = e.clientY - s0.y;
    const len = Math.hypot(dx, dy);
    const ts = e.timeStamp > 1e12 ? performance.now() : e.timeStamp;
    if (len < 14) { playShot(ts, 0, 0.15); return; }
    // Swipe the way the ball should go: down the screen is straight back past the bowler.
    const ang = (Math.atan2(dx, dy) * 180) / Math.PI;
    playShot(ts, ang / 150, clamp(len / (0.32 * Math.min(cam.w, cam.h)), 0.2, 1));
  };
  const onKey = e => {
    if (!iBatRef.current) return;
    if (e.key === 'ArrowLeft') { kdir.current = -0.6; e.preventDefault(); }
    else if (e.key === 'ArrowRight') { kdir.current = 0.6; e.preventDefault(); }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { kdir.current = 0; e.preventDefault(); }
    else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); playShot(performance.now(), kdir.current, 0.85); }
  };

  // ---- bowling input ----
  const [kind, setKind] = useState('pace');
  const [line, setLine] = useState(-0.2);
  const [length, setLength] = useState(0.45);
  const [speed, setSpeed] = useState(0.6);
  const [meterOn, setMeterOn] = useState(false);
  const meterRef = useRef(null);
  const meterStart = useRef(0);
  const meterPos = useRef(0.5);
  useEffect(() => { setMeterOn(false); }, [view.ballNo, view.phase]);
  const sendBowl = useCallback(() => {
    setMeterOn(false);
    if (disabledRef.current) return;
    onMoveRef.current?.({ type: 'bowl', kind, line, length: kind === 'yorker' ? 0 : kind === 'bouncer' ? 1 : length, speed, meter: Math.round(meterPos.current * 100) / 100 });
  }, [kind, line, length, speed]);
  useEffect(() => {
    if (!meterOn) return undefined;
    meterStart.current = performance.now();
    let raf = 0;
    const loop = () => {
      const t = (performance.now() - meterStart.current) / 850;
      const f = t % 2;
      meterPos.current = f < 1 ? f : 2 - f;
      if (meterRef.current) meterRef.current.style.left = `${(meterPos.current * 100).toFixed(1)}%`;
      if (t > 6) { sendBowl(); return; }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [meterOn, sendBowl]);

  // ---- clock for the bowl phase ----
  const [, setTick] = useState(0);
  useEffect(() => {
    if (view.phase !== 'bowl' || !deadline) return undefined;
    const id = setInterval(() => setTick(n => n + 1), 1000);
    return () => clearInterval(id);
  }, [view.phase, deadline]);
  const secs = view.phase === 'bowl' && deadline ? Math.max(0, Math.ceil((deadline - Date.now()) / 1000)) : null;

  // ---- sounds ----
  useViewSound(view, (p, n, play) => {
    if (n.phase === 'bat' && p.phase !== 'bat') play('deal');
    if (n.phase === 'over' && p.phase !== 'over') {
      if (n.winners?.includes(me)) { play('win'); crowd('roar'); } else if (n.draw) play('draw'); else if (n.players.includes(me)) play('lose');
    }
    if (n.phase === 'break' && p.phase !== 'break') crowd('cheer');
  });

  // ---- scoreboard ----
  // The scoreboard counts a ball only once its result has played out on the field (the banner),
  // so the score never gives away a wicket or a boundary before you see it.
  const hudRef = useRef(view);
  const holdHud = view.phase === 'result' && !(banner && banner.n === view.last?.n) && hudRef.current.inn === view.inn;
  if (!holdHud) hudRef.current = view;
  const hv = hudRef.current;
  const hInn = hv.innings[hv.inn] || inn;
  const ballsThisOver = useMemo(() => {
    if (!hInn) return [];
    const cur = Math.floor(hInn.legal / 6) - (hInn.legal % 6 === 0 && hInn.legal > 0 && hv.phase !== 'bowl' && hv.phase !== 'bat' ? 1 : 0);
    return hInn.balls.filter(b => b.over === cur).slice(-10);
  }, [hInn, hv.phase]);
  const rate = (r, b) => (b > 0 ? (r / (b / 6)).toFixed(2) : '0.00');
  let sub;
  if (hv.inn === 1 && hv.target != null) {
    sub = [fmt(txt.target, { n: hv.target }), fmt(txt.need, { r: hv.need, b: hv.ballsLeft }), hv.ballsLeft > 0 ? fmt(txt.rrr, { v: rate(hv.need, hv.ballsLeft) }) : ''].filter(Boolean).join(' · ');
  } else sub = [fmt(txt.oversOf, { o: overs(hInn.legal), n: hv.overs }), fmt(txt.rr, { v: rate(hInn.runs, hInn.legal) })].join(' · ');

  let status = '';
  if (view.phase === 'bowl') {
    if (iBowl) status = meterOn ? txt.stopNeedle : txt.yourBowl;
    else status = view.ballNo === 0 && view.inn === 0 ? fmt(txt.toss, { name: nameOf(view.toss) }) : fmt(txt.waitBowl, { name: nameOf(view.bowl) });
  } else if (view.phase === 'bat') status = iBat ? (swung ? '' : txt.yourBat) : fmt(txt.waitBat, { name: nameOf(view.bat) });

  const field = view.field || [];
  const fieldColor = colorOf(view.bowl);
  const batColor = colorOf(view.bat);
  const showSheet = view.phase === 'break' || view.phase === 'over';
  const first = view.innings[0];

  let headline = '';
  if (view.phase === 'over') {
    if (view.endedBy === 'left') headline = fmt(txt.won, { name: nameOf(view.winners?.[0]) });
    else if (view.draw) headline = txt.tie;
    else {
      const w = view.winners?.[0];
      const second = view.innings[1];
      const nW = view.wickets - second.wkts, nR = first.runs - (second?.runs || 0);
      const by = view.endedBy === 'chase' ? fmt(nW === 1 ? txt.byWkt1 : txt.byWkts, { n: nW }) : fmt(nR === 1 ? txt.byRun1 : txt.byRuns, { n: nR });
      headline = `${fmt(txt.won, { name: nameOf(w) })} ${by}`;
    }
  }

  return (
    <div className="ck-root" ref={rootRef}>
      <svg className="ck-scene" width={cam.w} height={cam.h} viewBox={`0 0 ${cam.w} ${cam.h}`} role="img" aria-label={txt.sceneLabel}>
        <Stadium cam={cam} />
        {field.map((f, i) => {
          if (f.id === 'bowler') return null;
          const t = (f.a * Math.PI) / 180;
          const p = cam.P(Math.sin(t) * f.r, 0, Math.cos(t) * f.r);
          return p && p.Y < cam.h + 20 ? { f, i, p } : null;
        }).filter(Boolean).sort((a, b) => a.p.Y - b.p.Y).map(({ f, i, p }) => (
          <Fielder key={f.id} p={p} color={fieldColor} active={activeFielder === i} crouch={f.id === 'wk'} />
        ))}
        <Stumps cam={cam} z={0} down={stumpsDown > 0} tag={`s${stumpsDown}`} />
        <Batter cam={cam} color={batColor} batRef={batRef} />
        <Stumps cam={cam} z={20.12} down={false} tag="far" />
      </svg>
      <svg className="ck-fx" width={cam.w} height={cam.h} viewBox={`0 0 ${cam.w} ${cam.h}`} aria-hidden="true">
        <g ref={bowlerRef} className="ck-bowler" transform="translate(-999 -999)"><Bowler color={fieldColor} armRef={armRef} /></g>
        <g ref={markRef} opacity="0"><ellipse className="ck-mark" rx="10" ry="3.5" /></g>
        <polyline ref={trailRef} className="ck-trail" points="" />
        <ellipse ref={shadowRef} className="ck-ball-shadow" opacity="0" />
        <g ref={ballRef} opacity="0">
          <circle className="ck-ball" r="10" />
          <circle r="10" fill="url(#rl-dome)" />
          <path className="ck-seam" d="M-7 -7 Q0 0 7 7" />
        </g>
      </svg>

      {iBat && view.phase === 'bat' && (
        <div className="ck-swipe" tabIndex={0} role="application" aria-label={txt.swipeLabel}
          onPointerDown={onDown} onPointerUp={onUp} onPointerCancel={() => { swipe.current = null; }} onKeyDown={onKey} />
      )}

      <svg className="ck-mini" viewBox="-50 -50 100 100" role="img" aria-label={txt.fieldMap}>
        <circle className="ck-ww-field" r="46" />
        <circle className="ck-ww-in" r={46 * 27 / 66} />
        <rect className="ck-ww-pitch" x="-1.6" y="-1" width="3.2" height="14" />
        {field.map(f => {
          const a = (f.a * Math.PI) / 180;
          const r = (f.r / 66) * 46;
          return <circle key={f.id} className="ck-mini-f" style={{ fill: fieldColor }} cx={(Math.sin(a) * r).toFixed(1)} cy={(Math.cos(a) * r).toFixed(1)} r="2.6" />;
        })}
        {banner && view.phase === 'result' && view.last?.out?.land && (() => {
          const L = view.last.out.land;
          const k = 46 / 66;
          const x = clamp(L.x * k, -49, 49), y = clamp(L.z * k, -49, 49);
          return (
            <g className={`ck-mini-shot ck-mini-${view.last.out.result}`}>
              <line x1="0" y1="0" x2={x.toFixed(1)} y2={y.toFixed(1)} />
              <circle cx={x.toFixed(1)} cy={y.toFixed(1)} r="3.6" />
            </g>
          );
        })()}
      </svg>

      <div className="ck-hud">
        <div className="ck-plaque rl-mat rl-wood-dark rl-plaque" role="status">
          <div className="ck-pl-row">
            <span className="ck-pl-name">{nameOf(hv.bat)}</span>
            <b key={`${hv.inn}.${hInn.runs}.${hInn.wkts}`} className="ck-pl-score ck-pop">{fmt(txt.score, { runs: hInn.runs, wkts: hInn.wkts })}</b>
            <span className="ck-pl-ov">{overs(hInn.legal)}</span>
          </div>
          <div className="ck-pl-sub">{sub}</div>
        </div>
        <div className="ck-strip" aria-label={txt.thisOver}>
          {hv.freeHit && <span className="ck-tag">{txt.freeHit}</span>}
          {ballsThisOver.map((b, i) => (
            <span key={i} className={`ck-chip ck-c-${b.w ? 'w' : b.c === '4' ? '4' : b.c === '6' ? '6' : b.wd || b.nb ? 'x' : 'n'}`}>{b.c}</span>
          ))}
          {secs != null && <span className="ck-secs">{fmt(txt.secs, { s: secs })}</span>}
        </div>
      </div>

      {banner && (
        <div key={banner.n} className={`ck-banner ck-tone-${banner.tone}`} role="status" aria-live="polite">
          <strong>{banner.main}</strong>
          {banner.sub && <span>{banner.sub}</span>}
        </div>
      )}

      <div className="ck-bottom">
        {status && <p className="ck-status">{status}</p>}
        {iBowl && view.phase === 'bowl' && (
          <div className="ck-bowlpanel">
            <PitchPad line={line} length={length} kind={kind} txt={txt} disabled={meterOn}
              onChange={(l, len) => { setLine(l); setLength(len); }} />
            <div className="ck-bowlside">
              <div className="ck-kinds" role="radiogroup">
                {KINDS.map(k => (
                  <button key={k} type="button" role="radio" aria-checked={kind === k} disabled={meterOn}
                    className={`ck-kind rl-key${kind === k ? ' is-on rl-key-brass' : ''}`} onClick={() => setKind(k)}>{txt.kinds[k]}</button>
                ))}
              </div>
              <label className="ck-speed">
                <span>{txt.speed} <b>{fmt(txt.kmh, { v: kmh(kind, speed) })}</b></span>
                <input type="range" min="0" max="1" step="0.05" value={speed} disabled={meterOn} onChange={e => setSpeed(Number(e.target.value))} />
              </label>
              {/* The meter keeps its slot while hidden, so the panel does not grow when it starts. */}
              <div className={`ck-meter${meterOn ? '' : ' is-off'}`} aria-hidden="true"><span className="ck-meter-zone" /><span ref={meterRef} className="ck-needle" /></div>
              <button type="button" className="btn btn-accent ck-go" disabled={disabled}
                onClick={() => (meterOn ? sendBowl() : setMeterOn(true))}>{meterOn ? txt.release : txt.bowl}</button>
            </div>
          </div>
        )}
        {iBat && playing && (view.phase === 'bat' || view.phase === 'bowl' || view.phase === 'result') && (
          <div className="ck-batbar">
            <button type="button" className={`ck-toggle rl-key${loftOn ? ' is-on rl-key-brass' : ''}`} aria-pressed={loftOn}
              onClick={() => { loft.current = !loft.current; setLoftOn(loft.current); }}>{txt.lofted}</button>
            <button type="button" className={`ck-toggle rl-key${runOn ? ' is-on rl-key-brass' : ''}`} aria-pressed={runOn}
              onClick={() => { runRef.current = !runRef.current; setRunOn(runRef.current); }}>{txt.runHard}</button>
          </div>
        )}
      </div>

      {showSheet && (
        <div className="ck-sheet">
          <div className="ck-card">
            <h2>{view.phase === 'break' ? txt.inningsBreak : headline || txt.matchOver}</h2>
            {view.phase === 'break' && <p className="ck-card-sub">{fmt(txt.chase, { name: nameOf(first.bowl), n: view.target })}</p>}
            {view.endedBy === 'left' && <p className="ck-card-sub">{fmt(txt.leftGame, { name: nameOf(view.players.find(id => !view.winners?.includes(id))) })}</p>}
            <div className="ck-cards">
              {view.innings.map((i, k) => (
                <div key={k} className="ck-inn">
                  <div className="ck-inn-head"><span className="ck-pl-name">{nameOf(i.bat)}</span><b>{i.runs}/{i.wkts}</b><span>({overs(i.legal)})</span></div>
                  <div className="ck-inn-sub">{fmt(txt.fours, { n: i.fours })} · {fmt(txt.sixes, { n: i.sixes })} · {fmt(txt.extras, { n: i.extras })}</div>
                  <WagonWheel balls={i.balls} title={`${txt.wagon}: ${nameOf(i.bat)}`} />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
