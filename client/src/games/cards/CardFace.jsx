// Shared playing-card artwork for the card games (Call Break, Rummy, Crazy Eights).
// Original flat design drawn as inline SVG: corner indices, one large centre pip, a framed letter
// for J/Q/K, a star for the printed joker and a lattice back. No text strings, so nothing to translate.
//
// API (kept stable for every card game):
//   <CardFace card="10H" />                 face up; card ids from games/cards/deck.js ('AS', '10H', 'JK')
//   <CardFace faceDown />                   card back
//   size: width in px (number) or 'sm' | 'md' | 'lg'; default follows the CSS var --card-w (56px)
//   className, style, wild (bool: marks a wild card with a small star), dim (bool) are optional.
import { memo, useId } from 'react';
import { useReal } from '../../play/real';
import './cards.css';

const SUIT_PATH = {
  H: 'M50 90 C22 66 6 50 6 31 C6 17 17 7 30 7 C39 7 46 12 50 20 C54 12 61 7 70 7 C83 7 94 17 94 31 C94 50 78 66 50 90 Z',
  D: 'M50 4 L86 50 L50 96 L14 50 Z',
  S: 'M50 5 C79 29 94 45 94 62 C94 76 84 85 72 85 C63 85 56 81 52 74 C53 83 57 90 63 96 L37 96 C43 90 47 83 48 74 C44 81 37 85 28 85 C16 85 6 76 6 62 C6 45 21 29 50 5 Z',
  C: 'M50 8 a19 19 0 0 1 17.5 26.4 a19 19 0 1 1 -9.5 29.6 C58 79 61 88 66 96 L34 96 C39 88 42 79 42 64 a19 19 0 1 1 -9.5 -29.6 A19 19 0 0 1 50 8 Z',
};
const STAR = 'M50 6 L61 38 L95 38 L67 58 L78 92 L50 71 L22 92 L33 58 L5 38 L39 38 Z';
const SIZES = { sm: 40, md: 56, lg: 76 };

export function SuitIcon({ suit, className = '', title }) {
  const d = SUIT_PATH[suit];
  if (!d) return null;
  return (
    <svg className={`cf-suit-icon cf-s-${suit} ${className}`} viewBox="0 0 100 100" aria-hidden={title ? undefined : 'true'} role={title ? 'img' : undefined}>
      {title ? <title>{title}</title> : null}
      <path d={d} fill="currentColor" />
    </svg>
  );
}

function parse(card) {
  if (card === 'JK') return { joker: true };
  const m = typeof card === 'string' && /^(10|[2-9JQKA])([SHDC])$/.exec(card);
  return m ? { rank: m[1], suit: m[2] } : null;
}

// Pip glyph placed inside the 100 x 140 card space.
const pip = (suit, x, y, s, flip) => (
  <path d={SUIT_PATH[suit]} transform={`translate(${x - s / 2} ${y - s / 2}) scale(${s / 100})${flip ? ` rotate(180 50 50)` : ''}`} />
);

// Standard pip layouts for 2-10: [column, y] (column 0 = left, 1 = centre, 2 = right); lower half is flipped.
const COLX = [36, 50, 64];
const PIPS = {
  '2': [[1, 36], [1, 104]],
  '3': [[1, 36], [1, 70], [1, 104]],
  '4': [[0, 36], [2, 36], [0, 104], [2, 104]],
  '5': [[0, 36], [2, 36], [1, 70], [0, 104], [2, 104]],
  '6': [[0, 36], [2, 36], [0, 70], [2, 70], [0, 104], [2, 104]],
  '7': [[0, 36], [2, 36], [1, 53], [0, 70], [2, 70], [0, 104], [2, 104]],
  '8': [[0, 36], [2, 36], [1, 53], [0, 70], [2, 70], [1, 87], [0, 104], [2, 104]],
  '9': [[0, 34], [2, 34], [0, 57], [2, 57], [1, 70], [0, 83], [2, 83], [0, 106], [2, 106]],
  '10': [[0, 34], [2, 34], [1, 46], [0, 57], [2, 57], [0, 83], [2, 83], [1, 94], [0, 106], [2, 106]],
};

// One half of a court card (the other half is the same figure turned 180 degrees). 48 x 48 box,
// head at the top, cut along the centre line. Original line-free flat art: crown / hair / cap decide the rank.
function Half({ rank, suit }) {
  return (
    <g className="cf-half">
      <path className="cf-robe" d="M3 66 C3 46 9 34 17 31 L31 31 C39 34 45 46 45 66 Z" />
      <path className="cf-fold" d="M15 42 C13 50 12 58 12 66 M33 42 C35 50 36 58 36 66 M24 44 V66" />
      <path className="cf-trim" d="M3 58 L45 49 L45 54 L3 63 Z" />
      <path className="cf-trim" d="M17 31 L24 41 L31 31 L28.5 30.6 L24 36 L19.5 30.6 Z" />
      <path className="cf-trim" d="M3.4 52 C3.6 47 5 42 7 38.6 L11 40 C8 44 7 48 7 52 Z M44.6 52 C44.4 47 43 42 41 38.6 L37 40 C40 44 41 48 41 52 Z" />
      <rect className="cf-skin" x="21" y="27" width="6" height="6" rx="2" />
      <ellipse className="cf-skin" cx="24" cy="20" rx="7.4" ry="8.8" />
      {rank === 'K' && (
        <>
          <path className="cf-hair" d="M16.6 22 C17 33 31 33 31.4 22 C29 26 27 27 24 27 C21 27 19 26 16.6 22 Z" />
          <path className="cf-crown" d="M14.5 13 L13.5 2.5 L19 8 L24 1 L29 8 L34.5 2.5 L33.5 13 Z" />
          <rect className="cf-gem" x="22.4" y="8.2" width="3.2" height="3.2" transform="rotate(45 24 9.8)" />
          <path className="cf-trim" d="M39.6 20 H42.4 V42 H39.6 Z M37 31 H45 V33.4 H37 Z" />
        </>
      )}
      {rank === 'Q' && (
        <>
          <path className="cf-hair" d="M15.4 17 C9 22 9.5 33 14 38 C14.4 31 15.6 26 17.6 21 Z M32.6 17 C39 22 38.5 33 34 38 C33.6 31 32.4 26 30.4 21 Z M16.4 15 C17 8.5 31 8.5 31.6 15 C28.5 12 19.5 12 16.4 15 Z" />
          <path className="cf-crown" d="M16.4 12.2 L15.6 4.4 L20 8 L24 2.6 L28 8 L32.4 4.4 L31.6 12.2 Z" />
          <circle className="cf-gem" cx="24" cy="6.4" r="1.7" />
          <g className="cf-flower"><circle cx="38.5" cy="40" r="2.2" /><circle cx="38.5" cy="35.6" r="2" /><circle cx="42.6" cy="38.4" r="2" /><circle cx="34.4" cy="38.4" r="2" /></g>
        </>
      )}
      {rank === 'J' && (
        <>
          <path className="cf-hair" d="M16.2 17.5 C15.6 8 32.4 8 31.8 17.5 C28 14 20 14 16.2 17.5 Z" />
          <path className="cf-crown" d="M15.6 14.4 C15.4 10 32.6 10 32.4 14.4 C28 12.4 20 12.4 15.6 14.4 Z" />
          <path className="cf-feather" d="M30 8.6 C34 0.6 42 0 45.6 3 C40.6 3 37.4 6 34.4 11.4 Z" />
          <path className="cf-trim" d="M7 47 L12 33 L14 33.6 L9.4 47 Z" />
        </>
      )}
      <circle className="cf-eye" cx="21" cy="20.2" r="0.9" />
      <circle className="cf-eye" cx="27" cy="20.2" r="0.9" />
    </g>
  );
}

function Face({ rank, suit }) {
  const clip = 'cfc' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const court = rank === 'J' || rank === 'Q' || rank === 'K';
  const corner = (
    <g className="cf-corner">
      <text x="10" y="25" className={`cf-idx${rank === '10' ? ' is-ten' : ''}`}>{rank}</text>
      {pip(suit, 15.5, 38, 15)}
    </g>
  );
  return (
    <>
      {corner}
      <g className="cf-flip" transform="rotate(180 50 70)">{corner}</g>
      {/* Tiny cards (solitaire on a narrow phone) show a big suit instead of pips: solitaire.css. */}
      <g className="cf-big">{pip(suit, 50, 103, 56)}</g>
      {court ? (
        <g className="cf-court">
          <rect x="27" y="22" width="46" height="96" rx="4" className="cf-frame" />
          <clipPath id={clip}><path d="M27 22 H73 V57 L27 83 Z" /></clipPath>
          <g clipPath={`url(#${clip})`}><g transform="translate(26 22)"><Half rank={rank} suit={suit} /></g></g>
          <g transform="rotate(180 50 70)" clipPath={`url(#${clip})`}><g transform="translate(26 22)"><Half rank={rank} suit={suit} /></g></g>
          <path d="M27 83 L73 57" className="cf-split" />
        </g>
      ) : rank === 'A' ? (
        <g className="cf-center">{pip(suit, 50, 70, 52)}</g>
      ) : (
        <g className="cf-center">
          {PIPS[rank].map(([c, y], i) => pip(suit, COLX[c], y, rank === '10' || rank === '9' ? 17 : 20, y > 70)).map((el, i) => <g key={i}>{el}</g>)}
        </g>
      )}
    </>
  );
}

// Card back: a framed field, a diamond lattice, a corner trim and an eight-petal rosette.
export function CardBack() {
  const clip = 'cfb' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  return (
    <g className="cf-back">
      <clipPath id={clip}><rect x="14" y="14" width="72" height="112" rx="3.5" /></clipPath>
      <rect x="8" y="8" width="84" height="124" rx="5" className="cf-back-field" />
      <rect x="8" y="8" width="84" height="124" rx="5" className="cf-back-edge" />
      <rect x="12.5" y="12.5" width="75" height="115" rx="3.5" className="cf-back-inner" />
      <g className="cf-back-lattice" clipPath={`url(#${clip})`}>
        {[...Array(9)].map((_, i) => <path key={`a${i}`} d={`M${-40 + i * 20} 12 L${48 + i * 20} 128`} />)}
        {[...Array(9)].map((_, i) => <path key={`b${i}`} d={`M${140 - i * 20} 12 L${52 - i * 20} 128`} />)}
      </g>
      <g className="cf-back-corners">
        <path d="M16 24 V16 H24 M76 16 H84 V24 M84 116 V124 H76 M24 124 H16 V116" />
      </g>
      <circle cx="50" cy="70" r="21" className="cf-back-disc" />
      <g className="cf-back-rosette">
        {[0, 45, 90, 135].map((a) => <ellipse key={a} cx="50" cy="70" rx="5.4" ry="17.5" transform={`rotate(${a} 50 70)`} />)}
      </g>
      <circle cx="50" cy="70" r="5.2" className="cf-back-dot" />
      <circle cx="50" cy="70" r="21" className="cf-back-ring" />
    </g>
  );
}

function CardFace({ card, faceDown = false, size, className = '', style, wild = false, dim = false, trump = false }) {
  useReal();
  const px = typeof size === 'number' ? size : SIZES[size];
  const info = faceDown ? null : parse(card);
  const red = info && (info.suit === 'H' || info.suit === 'D');
  const cls = [
    'cf-card rl-card rl-overlay',
    faceDown || !info ? 'is-back' : info.joker ? 'is-joker' : red ? 'is-red' : 'is-black',
    dim ? 'is-dim' : '',
    trump && !faceDown ? 'is-trump' : '',
    wild && !faceDown ? 'is-wild' : '',
    className,
  ].filter(Boolean).join(' ');
  const st = px ? { ...style, '--card-w': `${px}px` } : style;
  return (
    <span className={cls} style={st} aria-hidden="true">
      <svg viewBox="0 0 100 140" className="cf-svg" focusable="false">
        <rect x="1" y="1" width="98" height="138" rx="9" className="cf-base" />
        {faceDown || !info ? null : <rect x="4.5" y="4.5" width="91" height="131" rx="6" className="cf-print" />}
        {faceDown || !info ? <CardBack /> : info.joker ? (
          <g className="cf-joker">
            <rect x="26" y="22" width="48" height="96" rx="4" className="cf-frame" />
            <g className="cf-jidx"><text transform="translate(14 12) rotate(90)">JOKER</text></g>
            <g className="cf-jidx" transform="rotate(180 50 70)"><text transform="translate(14 12) rotate(90)">JOKER</text></g>
            <path className="cf-jhorn" d="M36 64 C27 55 25 42 27 32 C40 37 48 48 48 60 Z" />
            <path className="cf-jhorn b" d="M64 64 C73 55 75 42 73 32 C60 37 52 48 52 60 Z" />
            <circle cx="27" cy="31" r="4.2" className="cf-jbell" /><circle cx="73" cy="31" r="4.2" className="cf-jbell" /><circle cx="50" cy="48" r="3.4" className="cf-jbell" />
            <circle cx="50" cy="75" r="16" className="cf-jface" />
            <path d="M34.4 69 C41 61 59 61 65.6 69 L64.8 73 C58 67.5 42 67.5 35.2 73 Z" className="cf-jband" />
            <circle cx="43.5" cy="78" r="2.2" className="cf-jeye" /><circle cx="56.5" cy="78" r="2.2" className="cf-jeye" />
            <circle cx="50" cy="83" r="2" className="cf-jnose" />
            <path d="M41.5 86.5 C46 92 54 92 58.5 86.5" className="cf-jsmile" />
            <path d="M31 96 q4.2 -5 8.4 0 q4.2 -5 8.4 0 q4.2 -5 8.4 0 q4.2 -5 8.4 0 L66 108 H34 Z" className="cf-jcollar" />
            <path d="M42 100 V108 M50 100 V108 M58 100 V108" className="cf-jfold" />
          </g>
        ) : <Face rank={info.rank} suit={info.suit} />}
        {wild && !faceDown ? (
          <g className="cf-wild-badge">
            <circle cx="82" cy="17" r="11.5" className="cf-wild-disc" />
            <path d={STAR} className="cf-wild-star" transform="translate(73.4 8.4) scale(0.172)" />
          </g>
        ) : null}
      </svg>
    </span>
  );
}

// Memoised: a board re-render (a clock tick, a new view) skips every card whose props did not change.
// Pass a stable `style` object (or none) to benefit.
export default memo(CardFace);
