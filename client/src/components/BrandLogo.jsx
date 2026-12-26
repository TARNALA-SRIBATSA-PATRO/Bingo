import { useId } from 'react';
import { useT } from '../i18n';
import { WORDMARK } from './brandWordmark';
import './BrandLogo.css';

// The Khel Mandi mark: a marigold die flying right (three pips set as a play arrow) with motion
// streaks in the other three ludo colours. Geometry comes from tools/brand/mark.mjs, the source of
// the app icons (icons/icon-v5-*.png, favicon-v5.svg); utils/brandMark.js draws it on canvas for
// the share pictures. The viewBox crops the 512 art space to the drawing.
const STREAKS = [[52, 196, 104, '--bad'], [84, 256, 84, '--ok'], [64, 316, 96, '--info']];
const PIPS = [[242.6, 193.5], [242.6, 324.5], [352.64, 259]];

export function BrandMark({ size = 32, className = '' }) {
  const face = `bm${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <svg className={`brand-mark ${className}`.trim()} width={size} height={size} viewBox="46 70 402 402" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={face} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="color-mix(in srgb, var(--brass) 62%, #fff)" />
          <stop offset="1" stopColor="var(--brass)" />
        </linearGradient>
      </defs>
      {STREAKS.map(([x, y, w, c]) => <rect key={c} x={x} y={y} width={w} height="36" rx="18" fill={`var(${c})`} />)}
      <g transform="rotate(14 294 262)">
        <rect x="164" y="150" width="262" height="262" rx="62" fill="var(--brass-deep)" />
        <rect x="164" y="128" width="262" height="262" rx="62" fill={`url(#${face})`} />
        <rect x="184" y="142" width="222" height="74" rx="37" fill="#fff" opacity="0.24" />
        {PIPS.map(([cx, cy]) => <circle key={cy + cx} cx={cx} cy={cy} r="31" fill="var(--brass-ink)" />)}
      </g>
    </svg>
  );
}

// Mark plus wordmark. The first word is ink, the rest brass ("Khel Mandi", "खेल मंडी"). When the
// translated name matches a generated outline (brandWordmark.js, Baloo 2) that is drawn; any other
// text falls back to plain type.
export default function BrandLogo({ size = 32, className = '', word = true }) {
  const t = useT();
  const name = t('hub.brand');
  const art = Object.values(WORDMARK).find((w) => w.text === name);
  const cut = name.indexOf(' ');
  const first = cut > 0 ? name.slice(0, cut) : name;
  const rest = cut > 0 ? name.slice(cut + 1) : '';
  let wordEl = null;
  if (word && art) {
    const [, , vw, vh] = art.viewBox;
    const h = (vh / 1000) * size * 0.62;
    wordEl = (
      <svg className="brand-logo-art" viewBox={art.viewBox.join(' ')} width={(h * vw) / vh} height={h} aria-hidden="true" focusable="false">
        {art.words.map((glyphs, i) => (
          <g key={i} fill={i === 0 ? 'var(--ink)' : 'var(--brass)'}>
            {glyphs.map(([x, y, d], j) => <path key={j} transform={`translate(${x} ${y}) scale(1 -1)`} d={d} />)}
          </g>
        ))}
      </svg>
    );
  } else if (word) {
    wordEl = (
      <span className="brand-logo-word" aria-hidden="true">
        {first}{rest && <> <span className="brand-logo-rest">{rest}</span></>}
      </span>
    );
  }
  return (
    <span className={`brand-logo ${className}`.trim()} role="img" aria-label={name} style={{ '--brand-size': `${size}px` }}>
      <BrandMark size={size} />
      {wordEl}
    </span>
  );
}
