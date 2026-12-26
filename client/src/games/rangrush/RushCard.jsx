// Rang Rush card artwork: an original design drawn as inline SVG. Cream card stock with a coloured
// arch window (a jharokha) holding a big numeral or an action symbol, corner indices with the
// colour's own motif (marigold blossom, peacock feather, rose, leaf: readable without colour too),
// and a quartered arch for the wilds. Colours come from tokens via --rr-M/P/R/L (Board.css).
// No text strings except numerals and "+2"/"+4", so nothing to translate.
import { useEffect, useState } from 'react';
import { useReal, Flip3D, calm } from '../../play/real';
import '../cards/cards.css';

export const ARCH = 'M22 120 V58 C22 40 34 26 50 18 C66 26 78 40 78 58 V120 Z';

// Colour motifs, in a 24 x 24 box centred on 12,12.
export function Motif({ color, x = 0, y = 0, s = 24, className = '' }) {
  const t = `translate(${x} ${y}) scale(${s / 24})`;
  if (color === 'M') {
    // Marigold: a ruffled round blossom.
    return (
      <g transform={t} className={className}>
        {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((a) => <ellipse key={a} cx="12" cy="4.6" rx="2.6" ry="4.2" transform={`rotate(${a} 12 12)`} />)}
        <circle cx="12" cy="12" r="4.2" className="rr-mo-eye" />
      </g>
    );
  }
  if (color === 'P') {
    // Peacock: a feather eye on a quill.
    return (
      <g transform={t} className={className}>
        <path d="M12 1.5 C19 6 20.5 13 16.6 17.2 C14.8 19 13 19.4 12.6 22.5 L11.4 22.5 C11 19.4 9.2 19 7.4 17.2 C3.5 13 5 6 12 1.5 Z" />
        <ellipse cx="12" cy="11" rx="3.6" ry="4.6" className="rr-mo-eye" />
        <ellipse cx="12" cy="11.6" rx="1.6" ry="2.2" />
      </g>
    );
  }
  if (color === 'R') {
    // Rose: five round petals around a curled heart.
    return (
      <g transform={t} className={className}>
        {[0, 72, 144, 216, 288].map((a) => <circle key={a} cx="12" cy="5.6" r="5" transform={`rotate(${a} 12 12)`} />)}
        <path d="M12 8.2 C15.4 8.2 16 12.6 12.8 13.6 C10.6 14.2 9.4 12 11 11" className="rr-mo-curl" />
      </g>
    );
  }
  if (color === 'L') {
    // Leaf: a pointed leaf with a midrib.
    return (
      <g transform={t} className={className}>
        <path d="M3 21 C3 9 10 3 21.5 2.5 C21 14 15 21 3 21 Z" />
        <path d="M4.5 19.5 L17 7 M9.6 14.4 L9.4 9.6 M13.2 10.8 L13.4 6.6 M9.6 14.4 L14.2 14.6" className="rr-mo-curl" />
      </g>
    );
  }
  return null;
}

// Action symbols, in a 40 x 40 box centred on 20,20.
function Symbol({ face, x, y, s }) {
  const t = `translate(${x} ${y}) scale(${s / 40})`;
  if (face === 'S') {
    // Ruko: an open palm held up.
    return (
      <g transform={t} className="rr-sym">
        <path d="M11 22 V9.5 a2.6 2.6 0 0 1 5.2 0 V18 V6.5 a2.6 2.6 0 0 1 5.2 0 V18 V7.5 a2.6 2.6 0 0 1 5.2 0 V19 V11 a2.6 2.6 0 0 1 5.2 0 V25 C31.8 32 27 37 20.5 37 C15.5 37 12.6 34.4 10.4 30.6 L5.6 22.4 a2.7 2.7 0 0 1 4.4 -3.1 Z" />
      </g>
    );
  }
  if (face === 'U') {
    // Ulta: a U-turn arrow.
    return (
      <g transform={t} className="rr-sym">
        <path d="M12 36 V17 a8 8 0 0 1 16 0 V25" className="rr-sym-line" />
        <path d="M20.5 23 L28 33 L35.5 23 Z" />
      </g>
    );
  }
  if (face === 'H') {
    // Dhaal: a round shield with a boss and four studs.
    return (
      <g transform={t} className="rr-sym">
        <circle cx="20" cy="20" r="16.5" />
        <circle cx="20" cy="20" r="12.4" className="rr-sym-cut" />
        <circle cx="20" cy="20" r="5" />
        {[[20, 11.4], [28.6, 20], [20, 28.6], [11.4, 20]].map(([a, b]) => <circle key={`${a}${b}`} cx={a} cy={b} r="1.8" />)}
      </g>
    );
  }
  if (face === 'T') {
    // Toofan: a whirl.
    return (
      <g transform={t} className="rr-sym">
        <path d="M6 9 H31 M9 16 H33 M12 23 H28 M15 30 H24 M18 37 H21" className="rr-sym-line" />
      </g>
    );
  }
  if (face === 'W') {
    // Rang Badlo: a turning pinwheel.
    return (
      <g transform={t} className="rr-sym">
        <path d="M20 20 C20 10 26 5 33 7 C31 14 27 18 20 20 Z M20 20 C30 20 35 26 33 33 C26 31 22 27 20 20 Z M20 20 C20 30 14 35 7 33 C9 26 13 22 20 20 Z M20 20 C10 20 5 14 7 7 C14 9 18 13 20 20 Z" />
        <circle cx="20" cy="20" r="3" className="rr-sym-cut" />
      </g>
    );
  }
  return null;
}

const parse = (card) => {
  if (card === 'W' || card === 'T') return { wild: true, face: card };
  if (typeof card === 'string' && /^[MPRL][1-9SUDH]$/.test(card)) return { color: card[0], face: card[1] };
  return null;
};

// Corner index: the numeral or a small symbol, with the colour motif under it.
function Corner({ info }) {
  const { face, color } = info;
  const num = /[1-9]/.test(face);
  return (
    <g className="rr-corner">
      {num ? <text x="14" y="26" className="rr-idx">{face}</text>
        : face === 'D' ? <text x="15" y="25" className="rr-idx is-small">+2</text>
        : face === 'T' ? <text x="15" y="25" className="rr-idx is-small">+4</text>
        : <g className="rr-idx-sym"><Symbol face={face} x={4} y={9} s={20} /></g>}
      {color ? <Motif color={color} x={6.5} y={31} s={15} className={`rr-motif rr-fill-${color}`} /> : (
        <g transform="translate(6.5 31)">
          {['M', 'P', 'R', 'L'].map((c, i) => <rect key={c} x={(i % 2) * 7.5} y={Math.floor(i / 2) * 7.5} width="7" height="7" rx="1.6" className={`rr-fill-${c}`} />)}
        </g>
      )}
    </g>
  );
}

function Front({ info, clip }) {
  const { face, color, wild } = info;
  const num = /[1-9]/.test(face);
  return (
    <>
      <Corner info={info} />
      <g transform="rotate(180 50 70)"><Corner info={info} /></g>
      <clipPath id={clip}><path d={ARCH} /></clipPath>
      {wild ? (
        <g clipPath={`url(#${clip})`}>
          <rect x="20" y="16" width="30" height="52" className="rr-fill-M" />
          <rect x="50" y="16" width="30" height="52" className="rr-fill-P" />
          <rect x="20" y="68" width="30" height="54" className="rr-fill-L" />
          <rect x="50" y="68" width="30" height="54" className="rr-fill-R" />
        </g>
      ) : (
        <path d={ARCH} className={`rr-fill-${color}`} />
      )}
      {/* A woven lattice and a lit edge in the window, like a painted panel. */}
      <g clipPath={`url(#${clip})`} className="rr-jali">
        {!wild && color ? <Motif color={color} x={30} y={66} s={40} className="rr-wm" /> : null}
      </g>
      <path d={ARCH} className="rr-arch-edge" />
      <path d="M28 118 V60 C28 45 37 33 50 26" className="rr-arch-lip" />
      {num ? <text x="50" y="96" className="rr-big">{face}</text>
        : face === 'D' ? <text x="50" y="91" className="rr-big is-plus">+2</text>
        : face === 'T' ? (
          <>
            <Symbol face="T" x={33} y={34} s={34} />
            <text x="50" y="104" className="rr-big is-plus is-four">+4</text>
          </>
        ) : <Symbol face={face} x={27} y={46} s={46} />}
    </>
  );
}

// Back: deep cloth with a brass keyline and a rosette of four arches, one per colour.
export function RushBack() {
  return (
    <g className="rr-back">
      <rect x="7" y="7" width="86" height="126" rx="5.5" className="rr-back-field" />
      <rect x="11.5" y="11.5" width="77" height="117" rx="3.5" className="rr-back-line" />
      {[0, 90, 180, 270].map((a, i) => (
        <path key={a} d="M50 70 L41 52 C41 42 45 36 50 32 C55 36 59 42 59 52 Z" transform={`rotate(${a} 50 70)`} className={`rr-fill-${['M', 'P', 'R', 'L'][i]} rr-back-petal`} />
      ))}
      <circle cx="50" cy="70" r="6" className="rr-back-dot" />
      <path d="M18 30 V18 H30 M70 18 H82 V30 M82 110 V122 H70 M30 122 H18 V110" className="rr-back-corner" />
    </g>
  );
}

let uid = 0;
export default function RushCard({ card, faceDown = false, size, className = '', style }) {
  useReal();
  const [clip] = useState(() => `rrc${++uid}`);
  const info = faceDown ? null : parse(card);
  const cls = ['rr-card cf-card rl-card rl-overlay', info ? (info.wild ? 'is-wild' : `is-${info.color}`) : 'is-back', className].filter(Boolean).join(' ');
  const st = typeof size === 'number' ? { ...style, '--card-w': `${size}px` } : style;
  return (
    <span className={cls} style={st} aria-hidden="true">
      <svg viewBox="0 0 100 140" className="cf-svg" focusable="false">
        <rect x="1" y="1" width="98" height="138" rx="9" className="rr-base" />
        {info ? <Front info={info} clip={clip} /> : <RushBack />}
      </svg>
    </span>
  );
}

// A card that arrives face down and turns over where it lands.
export function RushFlipIn({ children, delay = 90, duration = 520 }) {
  const [up, setUp] = useState(false);
  useEffect(() => { const t = setTimeout(() => setUp(true), calm() ? 0 : delay); return () => clearTimeout(t); }, [delay]);
  return <Flip3D flipped={up} duration={duration} className="cf-flipin" front={<RushCard faceDown />} back={children} />;
}
