// Original tile art, 30 x 40: circles, bamboo, numbers, winds, dragons, flowers and seasons.
const RED = 'var(--mj-red)';
const GREEN = 'var(--mj-green)';
const BLUE = 'var(--mj-blue)';
const INK = 'var(--mj-ink)';

// Positions for one to nine marks.
const SPOTS = [
  [[15, 20]],
  [[15, 11], [15, 29]],
  [[8, 9], [15, 20], [22, 31]],
  [[9, 11], [21, 11], [9, 29], [21, 29]],
  [[8, 10], [22, 10], [15, 20], [8, 30], [22, 30]],
  [[9, 9], [21, 9], [9, 20], [21, 20], [9, 31], [21, 31]],
  [[7, 7], [15, 10], [23, 13], [9, 23], [21, 23], [9, 33], [21, 33]],
  [[9, 7], [21, 7], [9, 16], [21, 16], [9, 25], [21, 25], [9, 34], [21, 34]],
  [[7, 9], [15, 9], [23, 9], [7, 20], [15, 20], [23, 20], [7, 31], [15, 31], [23, 31]],
];

const circles = (n) => SPOTS[n - 1].map(([x, y], i) => {
  const r = n === 1 ? 11 : n === 2 ? 7 : n < 5 ? 5 : n < 7 ? 4.6 : 3.6;
  const c = [BLUE, RED, GREEN][(i + n) % 3];
  return (
    <g key={i}>
      <circle cx={x} cy={y} r={r} fill={c} />
      <circle cx={x} cy={y} r={r * 0.55} fill="none" stroke="var(--rl-c-paper)" strokeWidth={r * 0.2} />
      <circle cx={x} cy={y} r={r * 0.18} fill="var(--rl-c-paper)" />
    </g>
  );
});

const bamboo = (n) => {
  if (n === 1) {
    return (
      <g fill={GREEN}>
        <rect x="12.5" y="10" width="5" height="25" rx="2.5" />
        <path d="M15 14 C6 14 4 8 4 5 C11 5 15 9 15 14 Z M15 22 C24 22 26 16 26 13 C19 13 15 17 15 22 Z" />
        <rect x="11" y="21" width="8" height="2.4" rx="1.2" fill={RED} />
      </g>
    );
  }
  const h = n < 4 ? 14 : n < 7 ? 9 : 7.4;
  const w = n > 6 ? 3.6 : 4.4;
  return SPOTS[n - 1].map(([x, y], i) => (
    <g key={i} fill={(n % 2 && i === Math.floor(n / 2)) ? RED : GREEN}>
      <rect x={x - w / 2} y={y - h / 2} width={w} height={h} rx={w / 2} />
      <rect x={x - w / 2 - 0.9} y={y - 0.8} width={w + 1.8} height="1.6" rx="0.8" />
    </g>
  ));
};

const label = (text, y, size, fill) => <text x="15" y={y} textAnchor="middle" fontSize={size} fontWeight="700" fill={fill}>{text}</text>;

const number = (n) => (
  <g>
    {label(n, 24, 23, INK)}
    <path d="M15 28 C18 31 18 33 15 37 C12 33 12 31 15 28 Z M13 36 C9 36 7 34 6 31 C10 31 12 33 13 36 Z M17 36 C21 36 23 34 24 31 C20 31 18 33 17 36 Z" fill={RED} />
  </g>
);

const wind = (k, tx) => (
  <g>
    <path d={['M22 6 L28 9.5 L22 13 Z', 'M11.5 33 L15 39 L18.5 33 Z', 'M8 6 L2 9.5 L8 13 Z', 'M11.5 7 L15 1 L18.5 7 Z'][k]} fill={RED} />
    {label(tx[['e', 's', 'w', 'n'][k]], 27, 18, BLUE)}
  </g>
);

const dragon = (k) => {
  if (k === 0) {
    return (
      <g fill={RED}>
        <circle cx="15" cy="20" r="6.5" />
        {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => <path key={a} d="M13.4 11.5 L15 4 L16.6 11.5 Z" transform={`rotate(${a} 15 20)`} />)}
      </g>
    );
  }
  if (k === 1) {
    return (
      <g>
        <path d="M15 4 C26 12 27 26 15 34 C3 26 4 12 15 4 Z" fill={GREEN} />
        <path d="M15 9 V38 M15 17 L20 13 M15 23 L9 18 M15 27 L21 21" stroke="var(--rl-c-paper)" strokeWidth="1.6" fill="none" />
      </g>
    );
  }
  return (
    <g fill="none" stroke={BLUE}>
      <rect x="4" y="5" width="22" height="30" rx="3" strokeWidth="3" />
      <rect x="9.5" y="11" width="11" height="18" rx="1.5" strokeWidth="1.6" />
    </g>
  );
};

const flower = (k) => {
  const petals = [5, 6, 4, 8][k];
  const colour = [RED, BLUE, RED, BLUE][k];
  return (
    <g>
      <path d="M15 22 V37 M15 33 C10 33 8 30 7 28 M15 31 C20 31 22 28 23 26" stroke={GREEN} strokeWidth="2.2" fill="none" strokeLinecap="round" />
      {Array.from({ length: petals }, (_, i) => (
        <ellipse key={i} cx="15" cy="8.5" rx={petals > 6 ? 2.6 : 3.8} ry="6" fill={colour} transform={`rotate(${(360 / petals) * i} 15 15)`} />
      ))}
      <circle cx="15" cy="15" r="3.6" fill="var(--rl-c-brass)" stroke={INK} strokeWidth="0.8" />
    </g>
  );
};

const season = (k) => (
  <g>
    <circle cx="15" cy="20" r="13" fill="none" stroke={INK} strokeWidth="1.6" strokeDasharray="3 2" />
    {k === 0 && <path d="M15 29 V19 C9 19 7 15 7 12 C12 12 15 14 15 19 C15 14 18 11 23 11 C23 15 21 19 15 19" fill={GREEN} stroke={GREEN} strokeWidth="1.6" />}
    {k === 1 && (
      <g fill={RED}>
        <circle cx="15" cy="20" r="5" />
        {[0, 60, 120, 180, 240, 300].map((a) => <rect key={a} x="14" y="10" width="2" height="4" rx="1" transform={`rotate(${a} 15 20)`} />)}
      </g>
    )}
    {k === 2 && <path d="M15 11 C20 18 22 20 22 23 A7 7 0 0 1 8 23 C8 20 10 18 15 11 Z" fill={BLUE} />}
    {k === 3 && <path d="M15 11 V29 M7.2 15.5 L22.8 24.5 M22.8 15.5 L7.2 24.5 M12 12.5 L15 15 L18 12.5 M12 27.5 L15 25 L18 27.5" stroke={BLUE} strokeWidth="2" fill="none" strokeLinecap="round" />}
  </g>
);

export function faceName(f, tx) {
  if (f >= 42) return tx.covered;
  const put = (s, n) => s.replace('{n}', n);
  if (f < 9) return put(tx.circle, f + 1);
  if (f < 18) return put(tx.bamboo, f - 8);
  if (f < 27) return put(tx.number, f - 17);
  if (f < 31) return tx[['east', 'south', 'west', 'north'][f - 27]];
  if (f < 34) return tx[['red', 'green', 'white'][f - 31]];
  if (f < 38) return put(tx.flower, f - 33);
  return put(tx.season, f - 37);
}

export default function TileFace({ f, tx }) {
  if (f >= 42) return null; // covered: the face is not sent to the client
  const art = f < 9 ? circles(f + 1) : f < 18 ? bamboo(f - 8) : f < 27 ? number(f - 17)
    : f < 31 ? wind(f - 27, tx) : f < 34 ? dragon(f - 31) : f < 38 ? flower(f - 34) : season(f - 38);
  return <svg viewBox="0 0 30 40" aria-hidden="true" focusable="false">{art}</svg>;
}
