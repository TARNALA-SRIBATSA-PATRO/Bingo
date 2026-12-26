// 18 original inline-SVG card faces (viewBox 48). Drawn with currentColor; no emoji.
const S = { fill: 'none', stroke: 'currentColor', strokeWidth: 3, strokeLinecap: 'round', strokeLinejoin: 'round' };
const F = { fill: 'currentColor', stroke: 'none' };

const FACES = [
  // 0 kite
  <g key="0"><path {...S} d="M24 5 L38 20 L24 34 L10 20 Z M24 5 V34 M10 20 H38" /><path {...S} d="M24 34 C20 38 28 41 24 45" /></g>,
  // 1 diya
  <g key="1"><path {...F} d="M6 26 H42 C42 36 34 42 24 42 C14 42 6 36 6 26 Z" /><path {...F} d="M24 7 C30 14 30 19 24 22 C18 19 18 14 24 7 Z" /></g>,
  // 2 mango
  <g key="2"><path {...F} d="M24 12 C38 10 44 24 36 36 C30 44 16 44 11 34 C6 24 12 13 24 12 Z" /><path {...S} d="M24 12 C24 8 28 6 32 6" /></g>,
  // 3 peacock feather
  <g key="3"><path {...S} d="M24 46 C24 36 24 30 24 24" /><ellipse {...S} cx="24" cy="16" rx="11" ry="13" /><ellipse {...F} cx="24" cy="17" rx="5" ry="7" /></g>,
  // 4 tabla
  <g key="4"><ellipse {...F} cx="15" cy="30" rx="9" ry="12" /><ellipse {...S} cx="34" cy="26" rx="8" ry="15" /><path {...S} d="M26 12 L30 40" /></g>,
  // 5 star
  <path key="5" {...F} d="M24 4 L29.5 18 L44 19 L33 28.5 L36.5 43 L24 35 L11.5 43 L15 28.5 L4 19 L18.5 18 Z" />,
  // 6 heart
  <path key="6" {...F} d="M24 42 C6 30 4 18 12 12 C18 8 23 12 24 16 C25 12 30 8 36 12 C44 18 42 30 24 42 Z" />,
  // 7 moon
  <path key="7" {...F} d="M32 6 C20 6 12 14 12 25 C12 36 20 43 32 43 C24 38 22 30 25 22 C27 15 30 10 32 6 Z" />,
  // 8 sun
  <g key="8"><circle {...F} cx="24" cy="24" r="9" /><path {...S} d="M24 4 V10 M24 38 V44 M4 24 H10 M38 24 H44 M10 10 L14 14 M34 34 L38 38 M38 10 L34 14 M14 34 L10 38" /></g>,
  // 9 leaf
  <g key="9"><path {...F} d="M8 40 C6 18 20 6 42 6 C42 28 30 42 8 40 Z" /><path {...S} d="M8 40 L30 18" style={{ stroke: 'var(--mm-paper)' }} /></g>,
  // 10 flower
  <g key="10"><circle {...F} cx="24" cy="12" r="8" /><circle {...F} cx="36" cy="22" r="8" /><circle {...F} cx="31" cy="36" r="8" /><circle {...F} cx="17" cy="36" r="8" /><circle {...F} cx="12" cy="22" r="8" /><circle cx="24" cy="26" r="5" style={{ fill: 'var(--mm-paper)' }} /></g>,
  // 11 fish
  <g key="11"><path {...F} d="M4 24 C12 10 28 10 36 24 C28 38 12 38 4 24 Z" /><path {...F} d="M34 24 L44 14 V34 Z" /><circle cx="14" cy="21" r="2.5" style={{ fill: 'var(--mm-paper)' }} /></g>,
  // 12 bird
  <g key="12"><path {...F} d="M6 30 C10 16 24 12 32 18 C36 12 42 12 44 14 L38 20 C38 32 28 42 14 40 C10 38 7 35 6 30 Z" /><circle cx="33" cy="17" r="2" style={{ fill: 'var(--mm-paper)' }} /></g>,
  // 13 cat
  <g key="13"><path {...F} d="M8 8 L18 15 H30 L40 8 V30 C40 38 32 43 24 43 C16 43 8 38 8 30 Z" /><circle cx="18" cy="27" r="2.6" style={{ fill: 'var(--mm-paper)' }} /><circle cx="30" cy="27" r="2.6" style={{ fill: 'var(--mm-paper)' }} /></g>,
  // 14 elephant
  <g key="14"><path {...F} d="M6 18 C6 8 24 6 34 10 C42 14 42 24 40 30 V42 H32 V34 H18 V42 H10 V28 C8 26 6 22 6 18 Z" /><path {...S} d="M8 20 C2 26 2 38 8 40" /></g>,
  // 15 cherry
  <g key="15"><circle {...F} cx="14" cy="34" r="8" /><circle {...F} cx="34" cy="34" r="8" /><path {...S} d="M14 26 C16 16 24 8 34 6 M34 26 C34 18 34 12 34 6" /></g>,
  // 16 key
  <g key="16"><circle {...S} cx="14" cy="14" r="8" /><path {...S} d="M20 20 L42 42 M32 32 L38 26 M38 38 L43 33" /></g>,
  // 17 bell
  <g key="17"><path {...F} d="M24 6 C14 6 12 16 12 24 C12 32 8 34 8 38 H40 C40 34 36 32 36 24 C36 16 34 6 24 6 Z" /><circle {...F} cx="24" cy="42" r="3.5" /></g>,
];

export const SYMBOL_COLORS = [
  'color-mix(in srgb, var(--brass-deep) 90%, var(--edge))',
  'color-mix(in srgb, var(--info) 62%, var(--edge))',
  'color-mix(in srgb, var(--ok) 62%, var(--edge))',
  'color-mix(in srgb, var(--bad) 85%, var(--edge))',
  'var(--edge)',
  'color-mix(in srgb, var(--info) 30%, var(--bad) 40%)',
];

export default function Symbol({ face }) {
  return (
    <svg className="mm-sym" viewBox="0 0 48 48" aria-hidden="true" style={{ color: SYMBOL_COLORS[face % SYMBOL_COLORS.length] }}>
      {FACES[face] || null}
    </svg>
  );
}
