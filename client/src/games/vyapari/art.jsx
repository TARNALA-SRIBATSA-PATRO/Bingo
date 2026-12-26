// Vyapari board art: square geometry, engraved icons, metal tokens and wooden buildings (inline SVG).
// Board units: the board is 1000 x 1000; corners are 130, side squares 92.5 x 130.
import { SQUARES } from '../../../../games/vyapari/index.js';

export const CORNER = 130;
export const CELL = (1000 - 2 * CORNER) / 8;
export const BAND = 22;

// Square i: its rectangle, which side of the loop it sits on, its colour band and content area.
export function rectOf(i) {
  let x, y, w, h, side;
  if (i % 9 === 0) {
    side = 'corner';
    w = h = CORNER;
    [x, y] = [[870, 870], [0, 870], [0, 0], [870, 0]][i / 9];
  } else if (i < 9) { side = 'bottom'; w = CELL; h = CORNER; x = 870 - i * CELL; y = 870; }
  else if (i < 18) { side = 'left'; w = CORNER; h = CELL; x = 0; y = 870 - (i - 9) * CELL; }
  else if (i < 27) { side = 'top'; w = CELL; h = CORNER; x = CORNER + (i - 19) * CELL; y = 0; }
  else { side = 'right'; w = CORNER; h = CELL; x = 870; y = CORNER + (i - 28) * CELL; }
  let band = null;
  let area = { x, y, w, h };
  if (side === 'bottom') { band = { x, y, w, h: BAND }; area = { x, y: y + BAND, w, h: h - BAND }; }
  if (side === 'top') { band = { x, y: y + h - BAND, w, h: BAND }; area = { x, y, w, h: h - BAND }; }
  if (side === 'left') { band = { x: x + w - BAND, y, w: BAND, h }; area = { x, y, w: w - BAND, h }; }
  if (side === 'right') { band = { x, y, w: BAND, h }; area = { x: x + BAND, y, w: w - BAND, h }; }
  return { x, y, w, h, side, band, area };
}
export const RECTS = SQUARES.map((_, i) => rectOf(i));

// Which square is under board point (bx, by), or -1.
export function squareAt(bx, by) {
  for (let i = 0; i < RECTS.length; i++) {
    const r = RECTS[i];
    if (bx >= r.x && bx < r.x + r.w && by >= r.y && by < r.y + r.h) return i;
  }
  return -1;
}

// Where token number k (of n on the square) stands.
export function tokenSpot(i, k = 0, n = 1) {
  const a = RECTS[i].area;
  const cx = a.x + a.w / 2, cy = a.y + a.h / 2 + (RECTS[i].side === 'corner' ? 18 : 8);
  if (n <= 1) return [cx, cy];
  const cols = n <= 2 ? 2 : 3;
  const rows = Math.ceil(n / cols);
  const gx = Math.min(30, (a.w - 20) / cols), gy = Math.min(28, (a.h - 30) / rows);
  const col = k % cols, row = Math.floor(k / cols);
  return [cx + (col - (cols - 1) / 2) * gx, cy + (row - (rows - 1) / 2) * gy];
}

const ICON = {
  ne: 'M2 26 L10 14 L16 20 L22 10 L30 26 Z M8 26 Q12 22 16 26',
  east: 'M4 20 H28 L24 26 H8 Z M16 20 V5 L25 16 H16',
  central: 'M5 27 H27 M8 27 Q8 14 16 12 Q24 14 24 27 M16 12 V6 M13 6 H19 M12 27 V22 H20 V27',
  south: 'M8 28 L11 6 H21 L24 28 Z M9.6 21 H22.4 M10.6 14 H21.4 M14 28 V24 H18 V28',
  west: 'M5 28 V8 H27 V28 M11 28 V18 Q16 12 21 18 V28 M5 13 H27 M9 8 V5 M23 8 V5',
  north: 'M4 28 H28 M7 28 V18 H25 V28 M10 18 Q16 6 22 18 M16 10 V4 M5 18 V14 M27 18 V14',
  rail: 'M5 23 V11 H19 L26 16 V23 Z M3 23 H29 M9 11 V6 H14 V11 M19 11 V16 H26',
  air: 'M16 3 Q18 5 18 9 V14 L29 20 V22 L18 19 V25 L22 28 V29 L16 27.5 L10 29 V28 L14 25 V19 L3 22 V20 L14 14 V9 Q14 5 16 3 Z',
  power: 'M18 3 L8 18 H16 L13 29 L24 13 H16 Z',
  water: 'M16 4 Q24 15 24 20 A8 8 0 0 1 8 20 Q8 15 16 4 Z M12 20 Q12 24 16 24',
  tax: 'M8 4 H24 V28 L21 26 L18 28 L15 26 L12 28 L8 26 Z M12 10 H20 M12 15 H20 M12 20 H17',
  bazaar: 'M4 12 L7 5 H25 L28 12 Z M4 12 Q7 16 10 12 Q13 16 16 12 Q19 16 22 12 Q25 16 28 12 M7 14 V27 H25 V14 M13 27 V19 H19 V27',
  yatra: 'M5 11 H27 V26 H5 Z M12 11 V7 H20 V11 M5 17 H27 M10 26 V28 M22 26 V28',
  start: 'M28 16 H6 M13 9 L5 16 L13 23 M24 9 V23',
  detention: 'M6 5 H26 V27 H6 Z M11 5 V27 M16 5 V27 M21 5 V27 M6 16 H26',
  rest: 'M16 28 V16 M16 16 C5 17 5 4 16 5 C27 4 27 17 16 16 M8 28 H24 M11 22 H21',
  raid: 'M16 4 L26 8 V16 Q26 24 16 28 Q6 24 6 16 V8 Z M16 10 V18 M16 21.5 V22.5',
};
export function iconKey(q) {
  if (q.kind === 'city') return q.region;
  if (q.kind === 'util') return q.key === 'power' ? 'power' : 'water';
  return q.kind;
}

// An icon cut into the paper: a light lip below-right, the groove itself in ink.
export function Engraved({ name, x, y, size = 32, className = '' }) {
  const d = ICON[name];
  if (!d) return null;
  const s = size / 32;
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} className={`vy-engr ${className}`}>
      <path d={d} className="vy-engr-lip" transform="translate(0.7 0.9)" />
      <path d={d} className="vy-engr-cut" />
    </g>
  );
}

export function IconSvg({ name, size = 22, className = '' }) {
  return (
    <svg className={`vy-icon ${className}`} viewBox="0 0 32 32" width={size} height={size} aria-hidden="true">
      <path d={ICON[name]} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

// Token silhouettes (original shapes), centred on 0,0 in a 40-unit box, metal finish in the player's tint.
const TOKEN_ART = {
  rickshaw: (
    <>
      <path d="M-15 6 V-4 Q-15 -14 -5 -14 H3 Q9 -14 9 -8 V6 Z" />
      <path d="M9 0 H16 L18 6 H9 Z" />
      <circle cx="-9" cy="9" r="5.5" /><circle cx="13" cy="9" r="4.5" />
    </>
  ),
  kite: (
    <>
      <path d="M0 -17 L12 -2 L0 13 L-12 -2 Z" />
      <path d="M0 13 Q4 16 0 19 Q-4 22 1 24" fill="none" strokeWidth="2.4" />
    </>
  ),
  elephant: (
    <>
      <path d="M-15 8 V-2 Q-15 -11 -4 -11 H5 Q12 -11 13 -4 Q17 -2 16 6 Q15 12 11 12 L12 7 Q13 3 10 2 V8 H6 V3 H-6 V8 H-10 V3 Q-13 4 -13 8 Z" />
      <circle cx="6" cy="-5" r="1.6" className="vy-tok-eye" />
    </>
  ),
  lotus: (
    <>
      <path d="M0 -15 Q7 -5 0 9 Q-7 -5 0 -15 Z" />
      <path d="M-3 9 Q-15 4 -15 -6 Q-6 -4 0 9 Z" />
      <path d="M3 9 Q15 4 15 -6 Q6 -4 0 9 Z" />
      <path d="M-14 11 H14 Q10 16 0 16 Q-10 16 -14 11 Z" />
    </>
  ),
  tabla: (
    <>
      <path d="M-16 -4 Q-16 -9 -9 -9 Q-2 -9 -2 -4 V9 Q-2 14 -9 14 Q-16 14 -16 9 Z" />
      <path d="M1 -9 Q1 -14 8 -14 Q16 -14 16 -9 L14 10 Q13 15 8 15 Q3 15 2 10 Z" />
      <ellipse cx="8.5" cy="-10" rx="4.5" ry="1.8" className="vy-tok-eye" />
    </>
  ),
  cycle: (
    <>
      <circle cx="-9" cy="7" r="7" fill="none" strokeWidth="3" />
      <circle cx="10" cy="7" r="7" fill="none" strokeWidth="3" />
      <path d="M-9 7 L-2 -6 H8 L10 7 M-2 -6 L1 7 L8 -6 M-4 -10 H1 M6 -11 H11" fill="none" strokeWidth="2.6" />
    </>
  ),
};

export function Token({ kind, seat, size = 38, active = false }) {
  const s = size / 40;
  return (
    <g className={`vy-token${active ? ' is-turn' : ''}`} transform={`scale(${s})`}>
      <ellipse cx="2" cy="17" rx="17" ry="5" fill="url(#rl-contact)" />
      {active ? <circle r="22" className="vy-tok-ring" /> : null}
      <g className="vy-tok-body" fill={`url(#vy-metal-${seat})`} stroke={`url(#vy-metal-edge-${seat})`} strokeWidth="1.3" strokeLinejoin="round">
        {TOKEN_ART[kind] || TOKEN_ART.kite}
      </g>
    </g>
  );
}

export function TokenSvg({ kind, seat, size = 26 }) {
  return (
    <svg viewBox="-22 -22 44 44" width={size} height={size} className="vy-tok-svg" aria-hidden="true">
      <g fill={`url(#vy-metal-${seat})`} stroke={`url(#vy-metal-edge-${seat})`} strokeWidth="1.3" strokeLinejoin="round">
        {TOKEN_ART[kind] || TOKEN_ART.kite}
      </g>
    </svg>
  );
}

// Wooden shops (small houses) and a mall (a long block with a brass sign) on a square's colour band.
export function Buildings({ i, n }) {
  if (!n) return null;
  const r = RECTS[i];
  const b = r.band;
  const vertical = r.side === 'left' || r.side === 'right';
  if (n >= 5) {
    const w = vertical ? 18 : 50, h = vertical ? 50 : 18;
    const x = b.x + (b.w - w) / 2, y = b.y + (b.h - h) / 2;
    return (
      <g className="vy-mall">
        <rect x={x + 1.2} y={y + 2} width={w} height={h} rx="2" className="vy-bld-shadow" />
        <rect x={x} y={y} width={w} height={h} rx="2" className="vy-mall-body" />
        <rect x={x} y={y} width={w} height={h} rx="2" fill="url(#rl-sheen)" />
        <rect x={x + w * 0.3} y={y + h * 0.3} width={w * 0.4} height={h * 0.4} rx="1" className="vy-mall-sign" />
      </g>
    );
  }
  const out = [];
  for (let k = 0; k < n; k++) {
    const step = (vertical ? b.h : b.w) / 4;
    const cx = vertical ? b.x + b.w / 2 : b.x + step * (k + 0.5);
    const cy = vertical ? b.y + step * (k + 0.5) : b.y + b.h / 2;
    out.push(
      <g key={k} transform={`translate(${cx} ${cy})`} className="vy-shop">
        <path d="M-6.5 7.5 V-1 L0 -7.5 L6.5 -1 V7.5 Z" className="vy-bld-shadow" transform="translate(1 1.4)" />
        <path d="M-6.5 7.5 V-1 L0 -7.5 L6.5 -1 V7.5 Z" className="vy-shop-body" />
        <path d="M-7.5 -0.5 L0 -8.5 L7.5 -0.5" className="vy-shop-roof" />
      </g>,
    );
  }
  return <g>{out}</g>;
}
