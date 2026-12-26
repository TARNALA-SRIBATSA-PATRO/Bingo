// Realism kit: SVG side. One shared, hidden <svg> holds the light gradients, texture patterns and
// the few filters every board can point at with url(#rl-...): it is added to <body> once by
// ensureRealDefs() (useReal() does it for you). Piece components draw physical pieces with the
// same top-left key light and a soft contact shadow, from a single colour (token or var()).
//
// Shared ids (objectBoundingBox, so they fit any shape and any viewBox):
//   fill  url(#rl-sheen)    light overlay for flat shapes: lit top-left, shaded bottom-right
//   fill  url(#rl-dome)     light overlay for round things: hot spot top-left, dark rim
//   fill  url(#rl-spec)     small specular highlight (draw as a little ellipse top-left)
//   fill  url(#rl-contact)  contact / ground shadow ellipse
//   fill  url(#rl-recess)   overlay that makes a shape look cut into the surface
//   fill  url(#rl-glass)    light that passed through glass, pooling bottom-right
//   stroke url(#rl-rim)     bevelled rim: bright top-left edge, dark bottom-right edge
//   stroke url(#rl-rim-in)  the reverse, for the lip of a hole
//   filter url(#rl-drop)    drop shadow sized to the element (static pieces only, never animated ones)
//   filter url(#rl-inset)   inner shadow (wells, grooves, engraved lines)
//   fill  url(#rl-pat-<name>) tiled texture at 1 user unit = 1 px (grain, fibre, paper, brush,
//                           stone, water, speck); for other scales use <TexturePattern>.
import { useId, useSyncExternalStore } from 'react';
import { ensureTextures, textureUrl, onTextures, TEXTURE_NAMES, TEXTURE_SIZE } from './textures.js';

const DEFS_ID = 'rl-defs';

function defsMarkup() {
  const pats = TEXTURE_NAMES.map((n) => {
    const url = textureUrl(n);
    const s = TEXTURE_SIZE[n];
    return url
      ? `<pattern id="rl-pat-${n}" patternUnits="userSpaceOnUse" width="${s}" height="${s}"><image href="${url}" width="${s}" height="${s}"/></pattern>`
      : `<pattern id="rl-pat-${n}" patternUnits="userSpaceOnUse" width="1" height="1"></pattern>`;
  }).join('');
  return `
<linearGradient id="rl-sheen" x1="0" y1="0" x2="1" y2="1">
  <stop offset="0" stop-color="#fff" stop-opacity="0.34"/><stop offset="0.42" stop-color="#fff" stop-opacity="0"/>
  <stop offset="0.6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.3"/>
</linearGradient>
<radialGradient id="rl-dome" cx="0.4" cy="0.36" r="0.72" fx="0.34" fy="0.28">
  <stop offset="0" stop-color="#fff" stop-opacity="0.5"/><stop offset="0.28" stop-color="#fff" stop-opacity="0.1"/>
  <stop offset="0.62" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.45"/>
</radialGradient>
<radialGradient id="rl-spec" cx="0.5" cy="0.5" r="0.5">
  <stop offset="0" stop-color="#fff" stop-opacity="0.95"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
</radialGradient>
<radialGradient id="rl-contact" cx="0.5" cy="0.5" r="0.5">
  <stop offset="0" stop-color="#000" stop-opacity="0.55"/><stop offset="0.55" stop-color="#000" stop-opacity="0.26"/><stop offset="1" stop-color="#000" stop-opacity="0"/>
</radialGradient>
<linearGradient id="rl-recess" x1="0" y1="0" x2="1" y2="1">
  <stop offset="0" stop-color="#000" stop-opacity="0.55"/><stop offset="0.5" stop-color="#000" stop-opacity="0.14"/><stop offset="1" stop-color="#fff" stop-opacity="0.1"/>
</linearGradient>
<radialGradient id="rl-glass" cx="0.64" cy="0.72" r="0.5">
  <stop offset="0" stop-color="#fff" stop-opacity="0.45"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
</radialGradient>
<linearGradient id="rl-rim" x1="0" y1="0" x2="1" y2="1">
  <stop offset="0" stop-color="#fff" stop-opacity="0.55"/><stop offset="0.5" stop-color="#fff" stop-opacity="0.05"/><stop offset="1" stop-color="#000" stop-opacity="0.45"/>
</linearGradient>
<linearGradient id="rl-rim-in" x1="0" y1="0" x2="1" y2="1">
  <stop offset="0" stop-color="#000" stop-opacity="0.5"/><stop offset="0.5" stop-color="#000" stop-opacity="0.05"/><stop offset="1" stop-color="#fff" stop-opacity="0.35"/>
</linearGradient>
<filter id="rl-drop" x="-30%" y="-30%" width="170%" height="180%" primitiveUnits="objectBoundingBox">
  <feDropShadow dx="0.02" dy="0.07" stdDeviation="0.045" flood-color="#000" flood-opacity="0.45"/>
</filter>
<filter id="rl-inset" x="-10%" y="-10%" width="120%" height="120%" primitiveUnits="objectBoundingBox">
  <feComponentTransfer in="SourceAlpha"><feFuncA type="table" tableValues="1 0"/></feComponentTransfer>
  <feGaussianBlur stdDeviation="0.04"/><feOffset dx="0.02" dy="0.045" result="s"/>
  <feFlood flood-color="#000" flood-opacity="0.6"/><feComposite in2="s" operator="in"/>
  <feComposite in2="SourceAlpha" operator="in"/>
  <feMerge><feMergeNode in="SourceGraphic"/><feMergeNode/></feMerge>
</filter>
${pats}`;
}

let defsHooked = false;
function writeDefs() {
  const svg = document.getElementById(DEFS_ID);
  if (svg) svg.innerHTML = `<defs>${defsMarkup()}</defs>`;
}

export function ensureRealDefs() {
  if (typeof document === 'undefined') return;
  if (!document.getElementById(DEFS_ID)) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.id = DEFS_ID;
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    svg.setAttribute('width', '0');
    svg.setAttribute('height', '0');
    svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none';
    document.body.appendChild(svg);
    writeDefs();
  }
  if (!defsHooked) {
    defsHooked = true;
    // patterns pick up each texture tile as it arrives
    onTextures((name) => { if (name) writeDefs(); });
  }
  ensureTextures();
}

// The URL of one texture tile, re-rendering when it becomes ready ('' until then / under lite).
export function useTextureUrl(name) {
  return useSyncExternalStore(onTextures, () => textureUrl(name), () => '');
}

// A colour one step lighter / darker, for the body of a piece.
export const lighter = (c, p = 45) => `color-mix(in srgb, ${c} ${100 - p}%, #fff)`;
export const darker = (c, p = 40) => `color-mix(in srgb, ${c} ${100 - p}%, #000)`;

// Texture at your own scale inside your own <defs>: tile = tile size in YOUR user units. With base
// the pattern is opaque (base colour + texture); without it, it is a see-through overlay.
export function TexturePattern({ id, name = 'grain', tile = 64, base, rotate = 0 }) {
  const url = useTextureUrl(name);
  return (
    <pattern id={id} patternUnits="userSpaceOnUse" width={tile} height={tile} patternTransform={rotate ? `rotate(${rotate})` : undefined}>
      {base ? <rect width={tile} height={tile} style={{ fill: base }} /> : null}
      {url ? <image href={url} width={tile} height={tile} preserveAspectRatio="none" /> : null}
    </pattern>
  );
}

// Soft shadow where a piece touches the board. The light is top-left, so it sits a little down-right.
export function ContactShadow({ cx, cy, rx, ry, opacity = 1, className }) {
  return <ellipse className={className} cx={cx + rx * 0.08} cy={cy + (ry ?? rx * 0.4) * 0.35} rx={rx * 1.05} ry={ry ?? rx * 0.4} fill="url(#rl-contact)" opacity={opacity} />;
}

// Glossy ball / stone / seed seen from above.
export function Sphere({ cx, cy, r, color, shadow = true, spec = true, className, style }) {
  return (
    <g className={className} style={style}>
      {shadow ? <ellipse cx={cx + r * 0.22} cy={cy + r * 0.38} rx={r * 1.02} ry={r * 0.82} fill="url(#rl-contact)" /> : null}
      <circle cx={cx} cy={cy} r={r} style={{ fill: color }} />
      <circle cx={cx} cy={cy} r={r} fill="url(#rl-dome)" />
      {spec ? <ellipse cx={cx - r * 0.36} cy={cy - r * 0.42} rx={r * 0.3} ry={r * 0.2} transform={`rotate(-35 ${cx - r * 0.36} ${cy - r * 0.42})`} fill="url(#rl-spec)" /> : null}
    </g>
  );
}

// See-through glass marble: coloured body, light pooling on the far side, sharp highlight,
// and a tinted shadow because coloured light passes through it.
export function Marble({ cx, cy, r, color, shadow = true, className, style }) {
  return (
    <g className={className} style={style}>
      {shadow ? <ellipse cx={cx + r * 0.3} cy={cy + r * 0.45} rx={r * 1.05} ry={r * 0.8} style={{ fill: color }} opacity="0.28" /> : null}
      {shadow ? <ellipse cx={cx + r * 0.15} cy={cy + r * 0.3} rx={r * 0.9} ry={r * 0.7} fill="url(#rl-contact)" /> : null}
      <circle cx={cx} cy={cy} r={r} style={{ fill: color }} opacity="0.88" />
      <path d={`M${cx - r * 0.55} ${cy + r * 0.1} Q${cx} ${cy - r * 0.5} ${cx + r * 0.55} ${cy + r * 0.05}`} style={{ stroke: lighter(color, 55) }} strokeWidth={r * 0.18} fill="none" strokeLinecap="round" opacity="0.7" />
      <circle cx={cx} cy={cy} r={r} fill="url(#rl-glass)" />
      <circle cx={cx} cy={cy} r={r * 0.96} fill="none" style={{ stroke: darker(color, 35) }} strokeWidth={r * 0.08} opacity="0.7" />
      <ellipse cx={cx - r * 0.34} cy={cy - r * 0.4} rx={r * 0.26} ry={r * 0.16} transform={`rotate(-35 ${cx - r * 0.34} ${cy - r * 0.4})`} fill="#fff" opacity="0.9" />
    </g>
  );
}

// Flat cylinder (draughts man, carrom coin, reversi disc, poker chip): visible thickness on the lower
// edge, a bevelled rim, an optional groove ring, and a sheen on top.
export function Disc({ cx, cy, r, color, depth, groove = true, rimColor, className, style }) {
  const d = depth ?? r * 0.16;
  return (
    <g className={className} style={style}>
      <ellipse cx={cx + r * 0.1} cy={cy + d + r * 0.18} rx={r * 1.04} ry={r * 0.92} fill="url(#rl-contact)" />
      <circle cx={cx} cy={cy + d} r={r} style={{ fill: darker(color, 45) }} />
      <rect x={cx - r} y={cy} width={r * 2} height={d} style={{ fill: darker(color, 35) }} />
      <circle cx={cx} cy={cy} r={r} style={{ fill: color }} />
      <circle cx={cx} cy={cy} r={r} fill="url(#rl-sheen)" />
      {groove ? <circle cx={cx} cy={cy} r={r * 0.68} fill="none" stroke="url(#rl-rim-in)" strokeWidth={r * 0.09} /> : null}
      <circle cx={cx} cy={cy} r={r - r * 0.05} fill="none" style={rimColor ? { stroke: rimColor } : undefined} stroke={rimColor ? undefined : 'url(#rl-rim)'} strokeWidth={r * 0.1} />
    </g>
  );
}

// Board-game pawn (Ludo, Snakes and Ladders) standing at (x, y) = the point where it touches the
// board. size = total height in user units.
export function Pawn({ x, y, size, color, className, style }) {
  const u = size / 10;
  const gid = useId().replace(/:/g, '');
  return (
    <g className={className} style={style}>
      <defs>
        <linearGradient id={`pb${gid}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" style={{ stopColor: lighter(color, 30) }} />
          <stop offset="0.45" style={{ stopColor: color }} />
          <stop offset="1" style={{ stopColor: darker(color, 45) }} />
        </linearGradient>
      </defs>
      <ellipse cx={x + u * 0.6} cy={y + u * 0.2} rx={u * 3.6} ry={u * 1.2} fill="url(#rl-contact)" />
      <ellipse cx={x} cy={y - u * 0.4} rx={u * 3} ry={u * 1.05} style={{ fill: darker(color, 40) }} />
      <ellipse cx={x} cy={y - u * 0.75} rx={u * 3} ry={u * 1.05} fill={`url(#pb${gid})`} />
      <path d={`M${x - u * 2.3} ${y - u * 0.9} Q${x - u * 1.1} ${y - u * 3.5} ${x - u * 0.85} ${y - u * 5.6} L${x + u * 0.85} ${y - u * 5.6} Q${x + u * 1.1} ${y - u * 3.5} ${x + u * 2.3} ${y - u * 0.9} Z`} fill={`url(#pb${gid})`} />
      <ellipse cx={x} cy={y - u * 5.7} rx={u * 1.55} ry={u * 0.5} style={{ fill: darker(color, 25) }} />
      <circle cx={x} cy={y - u * 7.4} r={u * 2.1} style={{ fill: color }} />
      <circle cx={x} cy={y - u * 7.4} r={u * 2.1} fill="url(#rl-dome)" />
      <ellipse cx={x - u * 0.75} cy={y - u * 8.2} rx={u * 0.65} ry={u * 0.42} fill="url(#rl-spec)" />
    </g>
  );
}

// A round hole or cup cut into the board (mancala pit, peg hole, socket). fill = colour of the
// hole floor (defaults to darkened wood).
export function Pit({ cx, cy, r, ry, fill, className, style }) {
  const h = ry ?? r;
  return (
    <g className={className} style={style}>
      <ellipse cx={cx} cy={cy} rx={r} ry={h} style={{ fill: fill || 'color-mix(in srgb, var(--rl-c-wood-dark) 75%, #000)' }} />
      <ellipse cx={cx} cy={cy} rx={r} ry={h} fill="url(#rl-recess)" />
      <ellipse cx={cx} cy={cy} rx={r - r * 0.04} ry={h - r * 0.04} fill="none" stroke="url(#rl-rim-in)" strokeWidth={r * 0.08} />
    </g>
  );
}

// Light overlay for any flat SVG shape: draw the same geometry again with this on top.
//   <Sheen as="rect" x=.. y=.. width=.. height=.. rx=.. />
export function Sheen({ as: Tag = 'rect', kind = 'sheen', ...geom }) {
  return <Tag {...geom} fill={`url(#rl-${kind})`} pointerEvents="none" />;
}
