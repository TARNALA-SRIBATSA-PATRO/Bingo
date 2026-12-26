// A drawn hand showing a Hand Cricket number: 1 to 4 are fingers from the index, 5 is all four and
// the thumb, 6 is the thumb alone, 0 is a closed fist.
const UP = { 0: [0, 0, 0, 0, 0], 1: [0, 1, 0, 0, 0], 2: [0, 1, 1, 0, 0], 3: [0, 1, 1, 1, 0], 4: [0, 1, 1, 1, 1], 5: [1, 1, 1, 1, 1], 6: [1, 0, 0, 0, 0] };
// index, middle, ring, little: x and length when stretched.
const FINGERS = [[30, 50], [44, 56], [58, 51], [72, 40]];

export default function Hand({ n = 0, color, label, className = '' }) {
  const [thumb, ...up] = UP[n] || UP[0];
  return (
    <svg className={`hc-hand ${className}`} viewBox="0 0 100 130" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <rect className="hc-sleeve" x="32" y="108" width="50" height="22" rx="5" style={{ fill: color || 'var(--info)' }} />
      <path className="hc-skin" d="M36 88 H78 L76 112 H38 Z" />
      {FINGERS.map(([x, len], k) => {
        const h = up[k] ? len : 14;
        return (
          <g key={x}>
            <rect className="hc-skin" x={x - 6.5} y={70 - h} width="13" height={h + 12} rx="6.5" />
            {up[k] ? <rect className="hc-nail" x={x - 3.5} y={73 - h} width="7" height="9" rx="3.5" /> : null}
          </g>
        );
      })}
      <rect className="hc-skin" x="23" y="68" width="56" height="34" rx="15" />
      {thumb
        ? <g transform="rotate(-42 30 88)"><rect className="hc-skin" x="22" y="42" width="15" height="52" rx="7.5" /><rect className="hc-nail" x="25.5" y="45" width="8" height="10" rx="4" /></g>
        : <g transform="rotate(62 34 88)"><rect className="hc-skin" x="27" y="64" width="14" height="32" rx="7" /></g>}
    </svg>
  );
}
