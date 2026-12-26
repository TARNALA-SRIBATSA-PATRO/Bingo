import './RankBadge.css';

// Tier badge: a struck medal for Bronze, Silver and Gold, a shield for Platinum and a cut gem for
// Diamond, so tiers differ by shape as well as metal. Pips under the badge show the division
// (one for III, three for I). Placement shows an open ring.
export default function RankBadge({ tier, div = null, size = 40, label = '' }) {
  const kind = tier || 'none';
  const pips = div ? 4 - div : 0;
  return (
    <span className={`rank-badge rank-${kind}`} style={{ '--rb-size': `${size}px` }} role={label ? 'img' : undefined} aria-label={label || undefined} aria-hidden={label ? undefined : 'true'}>
      <svg viewBox="0 0 40 44" width={size} height={size * 1.1} aria-hidden="true" focusable="false">
        {kind === 'none' && (
          <circle cx="20" cy="20" r="14" className="rb-ring" />
        )}
        {(kind === 'bronze' || kind === 'silver' || kind === 'gold') && (
          <>
            <path d="M12 2 L20 12 L28 2" className="rb-ribbon" />
            <circle cx="20" cy="22" r="14" className="rb-metal" />
            <circle cx="20" cy="22" r="10.5" className="rb-rim" />
            <path d="M20 15.5 l2 4.2 4.6.6-3.4 3.2.9 4.6-4.1-2.3-4.1 2.3.9-4.6-3.4-3.2 4.6-.6z" className="rb-mark" />
          </>
        )}
        {kind === 'platinum' && (
          <>
            <path d="M20 3 L34 8 V20 C34 29 27.5 35 20 38 C12.5 35 6 29 6 20 V8 Z" className="rb-metal" />
            <path d="M20 8 L29.5 11.5 V20 C29.5 26.5 25 31 20 33 C15 31 10.5 26.5 10.5 20 V11.5 Z" className="rb-rim" />
            <path d="M20 13 l1.8 3.8 4.2.5-3.1 2.9.8 4.2-3.7-2.1-3.7 2.1.8-4.2-3.1-2.9 4.2-.5z" className="rb-mark" />
          </>
        )}
        {kind === 'diamond' && (
          <>
            <path d="M10 6 H30 L37 15 L20 37 L3 15 Z" className="rb-metal" />
            <path d="M3 15 H37 M10 6 L15 15 L20 6 L25 15 L30 6 M15 15 L20 37 L25 15" className="rb-facet" />
          </>
        )}
        {pips > 0 && [0, 1, 2].slice(0, pips).map((i) => (
          <rect key={i} x={20 - (pips * 6 - 2) / 2 + i * 6} y="39.5" width="4" height="4" rx="1" className="rb-pip" />
        ))}
      </svg>
    </span>
  );
}
