// Three original pictures for the sliding puzzle, drawn from tokens in a 300 x 300 space.
export default function Scene({ kind }) {
  const sky = <rect width="300" height="300" style={{ fill: 'color-mix(in srgb, var(--info) 55%, var(--ink))' }} />;
  if (kind === 1) {
    return (
      <>
        {sky}
        <circle cx="235" cy="62" r="34" style={{ fill: 'var(--brass)' }} />
        <path d="M0 190 H300 V300 H0Z" style={{ fill: 'color-mix(in srgb, var(--info) 65%, var(--edge))' }} />
        <path d="M70 200 H240 L210 240 H100Z" style={{ fill: 'color-mix(in srgb, var(--brass) 45%, var(--edge))' }} />
        <path d="M150 40 L150 195 L62 185Z" style={{ fill: 'var(--ink)' }} />
        <path d="M162 70 L162 195 L232 185Z" style={{ fill: 'var(--bad)' }} />
        <path d="M10 255 q25 -14 50 0 t50 0 M160 275 q25 -14 50 0 t50 0" fill="none" stroke="var(--ink)" strokeWidth="6" strokeLinecap="round" />
      </>
    );
  }
  if (kind === 2) {
    return (
      <>
        {sky}
        <ellipse cx="62" cy="58" rx="46" ry="20" style={{ fill: 'var(--ink)' }} />
        <path d="M0 210 Q90 150 170 220 T300 200 V300 H0Z" style={{ fill: 'color-mix(in srgb, var(--ok) 70%, var(--edge))' }} />
        <path d="M190 30 L262 108 L190 190 L118 108Z" style={{ fill: 'var(--bad)' }} />
        <path d="M190 30 L190 190 L262 108Z" style={{ fill: 'var(--brass)' }} />
        <path d="M118 108 H262 M190 190 q-30 30 -6 55 t-40 45" fill="none" stroke="var(--edge)" strokeWidth="4" />
        <path d="M176 225 l20 -6 -6 18Z M158 268 l20 -6 -6 18Z" style={{ fill: 'var(--brass)' }} />
      </>
    );
  }
  return (
    <>
      {sky}
      <circle cx="70" cy="70" r="36" style={{ fill: 'var(--brass)' }} />
      <path d="M0 210 L95 90 L170 210Z" style={{ fill: 'color-mix(in srgb, var(--info) 30%, var(--edge))' }} />
      <path d="M100 215 L205 70 L300 215Z" style={{ fill: 'color-mix(in srgb, var(--info) 45%, var(--edge))' }} />
      <path d="M205 70 L180 105 L198 98 L212 112 L230 108Z" style={{ fill: 'var(--ink)' }} />
      <path d="M0 200 Q80 170 160 215 T300 200 V300 H0Z" style={{ fill: 'color-mix(in srgb, var(--ok) 70%, var(--edge))' }} />
      <path d="M60 232 h60 v45 h-60Z" style={{ fill: 'color-mix(in srgb, var(--brass) 50%, var(--ink))' }} />
      <path d="M50 236 L90 200 L130 236Z" style={{ fill: 'var(--bad)' }} />
      <path d="M82 252 h16 v25 h-16Z" style={{ fill: 'var(--edge)' }} />
      <circle cx="235" cy="230" r="28" style={{ fill: 'color-mix(in srgb, var(--ok) 45%, var(--edge))' }} />
      <path d="M231 250 h8 v30 h-8Z" style={{ fill: 'color-mix(in srgb, var(--brass) 40%, var(--edge))' }} />
    </>
  );
}
