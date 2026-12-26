// The Khel Mandi mark: a marigold die flying right, three pips set as a play arrow, with motion
// streaks in the other three ludo colours. One source of geometry (512 x 512 art space) for every
// generated asset. client/src/components/BrandLogo.jsx and client/src/utils/brandMark.js redraw the
// same numbers; keep them in step when this changes.

// Theme tokens (client/src/App.css).
export const T = {
  bg: '#100e26', glow: '#33267a', ink: '#f7f4ff', ink2: '#cdc7ea',
  brass: '#ffb627', brassHi: '#ffd25e', deep: '#e08f00', brassInk: '#2a1700',
  coral: '#ff6f61', green: '#4fd18b', sky: '#5cc8ff',
};

export const DIE = { x: 164, y: 128, s: 262, rx: 62, depth: 22, rot: 14, cx: 294, cy: 262 };
export const PIPS = [[0.3, 0.25], [0.3, 0.75], [0.72, 0.5]].map(([u, v]) => [DIE.x + DIE.s * u, DIE.y + DIE.s * v]);
export const PIP_R = 31;
export const STREAKS = [[52, 196, 104, 'coral'], [84, 256, 84, 'green'], [64, 316, 96, 'sky']];
export const STREAK_H = 36;
export const GLOSS = { x: 184, y: 142, w: 222, h: 74, rx: 37, opacity: 0.24 };

const defs = (id) => `<linearGradient id="${id}face" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${T.brassHi}"/><stop offset="1" stop-color="${T.brass}"/></linearGradient>
<radialGradient id="${id}bg" cx="50%" cy="26%" r="80%"><stop offset="0" stop-color="${T.glow}"/><stop offset="1" stop-color="${T.bg}"/></radialGradient>`;

// The art without any background. mono: one flat colour with pips punched out.
export function art({ mono = false, shadow = true, id = 'm', color = '#fff' } = {}) {
  const { x, y, s, rx, depth, rot, cx, cy } = DIE;
  const streaks = STREAKS.map(([sx, sy, w, c]) => `<rect x="${sx}" y="${sy}" width="${w}" height="${STREAK_H}" rx="${STREAK_H / 2}" fill="${mono ? color : T[c]}"/>`).join('');
  const pips = PIPS.map(([px, py]) => `<circle cx="${px}" cy="${py}" r="${PIP_R}"/>`).join('');
  if (mono) {
    return `<mask id="${id}pm" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512"><rect width="512" height="512" fill="#fff"/><g fill="#000">${pips}</g></mask>
${streaks}<g transform="rotate(${rot} ${cx} ${cy})"><rect x="${x}" y="${y}" width="${s}" height="${s + depth}" rx="${rx}" fill="${color}" mask="url(#${id}pm)"/></g>`;
  }
  return `${shadow ? `<ellipse cx="288" cy="430" rx="104" ry="15" fill="#05030f" opacity="0.45"/>` : ''}${streaks}
<g transform="rotate(${rot} ${cx} ${cy})">
<rect x="${x}" y="${y + depth}" width="${s}" height="${s}" rx="${rx}" fill="${T.deep}"/>
<rect x="${x}" y="${y}" width="${s}" height="${s}" rx="${rx}" fill="url(#${id}face)"/>
<rect x="${GLOSS.x}" y="${GLOSS.y}" width="${GLOSS.w}" height="${GLOSS.h}" rx="${GLOSS.rx}" fill="#fff" opacity="${GLOSS.opacity}"/>
<g fill="${T.brassInk}">${pips}</g></g>`;
}

// Full-bleed square icon. scale shrinks the art about the centre (maskable / adaptive safe zones).
export function iconSvg({ scale = 1, bg = true, mono = false, shadow = true, size = 512, color } = {}) {
  const k = scale, t = 256 - 256 * k;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="${size}" height="${size}"><defs>${defs('m')}</defs>${bg ? `<rect width="512" height="512" fill="url(#mbg)"/>` : ''}<g transform="translate(${t} ${t}) scale(${k})">${art({ mono, shadow: shadow && bg, color })}</g></svg>`;
}

// Background layer only (Android adaptive background).
export const bgSvg = (size = 512) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="${size}" height="${size}"><defs>${defs('m')}</defs><rect width="512" height="512" fill="url(#mbg)"/></svg>`;

// Favicon: the die alone fills the tile (streaks are too fine at 16 px). 64 x 64.
export function faviconSvg() {
  const r = 31 / 262 * 60, P = [[0.3, 0.25], [0.3, 0.75], [0.72, 0.5]].map(([u, v]) => [2 + 60 * u, 1 + 60 * v]);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64"><defs>${defs('f')}</defs>
<rect x="2" y="4" width="60" height="59" rx="15" fill="${T.deep}"/><rect x="2" y="1" width="60" height="59" rx="15" fill="url(#fface)"/>
<g fill="${T.brassInk}">${P.map(([x, y]) => `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${r.toFixed(2)}"/>`).join('')}</g></svg>`;
}
