import { Disc, Sphere, Pawn, Pit, Marble } from './real/RealSvg.jsx';

// Game box art: 64x64 inline SVG of each game's real pieces (realism kit: one top-left light,
// contact shadows, materials from tokens). Shared defs come from play/real useReal(). No images, no emoji.

const ART = {
  vyapari: (
    <>
      <ellipse cx="32" cy="58" rx="25" ry="3.4" fill="url(#rl-contact)" />
      <rect x="7" y="8" width="50" height="48" rx="3" fill="color-mix(in srgb, var(--edge) 45%, transparent)" />
      <rect x="6" y="6" width="50" height="48" rx="3" style={{ fill: 'var(--rl-c-paper)' }} />
      <rect x="6" y="6" width="50" height="7" style={{ fill: 'var(--bad)' }} />
      <rect x="6" y="13" width="7" height="34" style={{ fill: 'var(--ok)' }} />
      <rect x="49" y="13" width="7" height="34" style={{ fill: 'var(--info)' }} />
      <rect x="6" y="47" width="50" height="7" style={{ fill: 'var(--brass)' }} />
      <path d="M22 40 V29 L27 24 L32 29 V40 Z M34 40 V27 H44 V40 Z" style={{ fill: 'var(--rl-c-wood-light)', stroke: 'var(--rl-c-wood-dark)' }} strokeWidth="1" />
      <rect x="6" y="6" width="50" height="48" rx="3" fill="url(#rl-sheen)" />
      <circle cx="46" cy="46" r="8" style={{ fill: 'var(--brass)', stroke: 'var(--brass-deep)' }} strokeWidth="1.2" />
      <circle cx="46" cy="46" r="8" fill="url(#rl-dome)" />
    </>
  ),
  galirunner: (
    <>
      <rect x="4" y="4" width="56" height="56" rx="6" style={{ fill: 'color-mix(in srgb, var(--info) 45%, var(--rl-c-paper))' }} />
      <path d="M4 34 H60 V54 Q60 60 54 60 H10 Q4 60 4 54 Z" style={{ fill: 'color-mix(in srgb, var(--ok) 70%, var(--edge))' }} />
      <path d="M27 34 H37 L52 60 H12 Z" style={{ fill: 'color-mix(in srgb, var(--brass-deep) 55%, var(--rl-c-paper))' }} />
      <path d="M32 36 V40 M32 44 V49 M32 53 V59" stroke="var(--rl-c-paper)" strokeOpacity="0.7" strokeWidth="1.4" />
      <path d="M8 34 V25 L15 19 L22 25 V34 Z" style={{ fill: 'color-mix(in srgb, var(--brass) 40%, var(--rl-c-paper))', stroke: 'var(--rl-c-wood-dark)' }} strokeWidth="0.8" />
      <path d="M6 26 L15 17 L24 26 Z" style={{ fill: 'color-mix(in srgb, var(--brass) 75%, var(--edge))' }} />
      <rect x="13" y="28" width="4" height="6" style={{ fill: 'var(--rl-c-wood-dark)' }} />
      <circle cx="50" cy="22" r="7" style={{ fill: 'color-mix(in srgb, var(--ok) 60%, var(--edge))' }} />
      <rect x="49" y="26" width="2.4" height="9" style={{ fill: 'var(--rl-c-wood-dark)' }} />
      <circle cx="47" cy="11" r="4" style={{ fill: 'var(--brass)' }} />
      <ellipse cx="32" cy="57" rx="6" ry="1.6" fill="url(#rl-contact)" />
      <circle cx="32" cy="38.5" r="3" style={{ fill: 'color-mix(in srgb, var(--brass-deep) 70%, var(--edge))' }} />
      <path d="M32 42 L32 49 M32 44 L27 47 M32 44 L37 41 M32 49 L28 56 M32 49 L36 55" stroke="var(--bad)" strokeWidth="3" strokeLinecap="round" />
      <circle cx="42" cy="47" r="3.2" style={{ fill: 'var(--brass)', stroke: 'var(--brass-deep)' }} strokeWidth="0.8" />
      <rect x="4" y="4" width="56" height="56" rx="6" fill="url(#rl-sheen)" />
    </>
  ),
  pahadidash: (
    <>
      <rect x="4" y="4" width="56" height="56" rx="6" style={{ fill: 'color-mix(in srgb, var(--info) 55%, var(--rl-c-paper))' }} />
      <path d="M4 40 L20 16 L30 28 L42 10 L60 36 V54 Q60 60 54 60 H10 Q4 60 4 54 Z" style={{ fill: 'color-mix(in srgb, var(--ink-3) 55%, var(--edge))' }} />
      <path d="M16 22 L20 16 L24 21 L21 20 Z M37 17 L42 10 L47 17 L44 15.5 L41 18 Z" style={{ fill: 'var(--rl-c-paper)' }} />
      <path d="M4 44 Q20 36 34 42 T60 40 V54 Q60 60 54 60 H10 Q4 60 4 54 Z" style={{ fill: 'color-mix(in srgb, var(--ok) 65%, var(--edge))' }} />
      <path d="M40 41 C28 45 44 50 22 60 H38 C52 51 36 46 46 41 Z" style={{ fill: 'color-mix(in srgb, var(--brass-deep) 50%, var(--rl-c-paper))' }} />
      <path d="M12 52 L16 40 L20 52 Z M9 58 L14 46 L19 58 Z" style={{ fill: 'color-mix(in srgb, var(--ok) 45%, var(--edge))' }} />
      <path d="M26 24 Q36 30 52 24" fill="none" stroke="var(--rl-c-wood-dark)" strokeWidth="0.8" />
      {[[29, 'var(--info)'], [34, 'var(--rl-c-paper)'], [39, 'var(--bad)'], [44, 'var(--ok)'], [49, 'var(--brass)']].map(([x, c]) => (
        <rect key={x} x={x} y={x < 40 ? 26 + (x - 29) * 0.25 : 27.5 - (x - 39) * 0.3} width="3.4" height="4" style={{ fill: c }} />
      ))}
      <ellipse cx="38" cy="57" rx="5" ry="1.4" fill="url(#rl-contact)" />
      <circle cx="38" cy="40" r="2.6" style={{ fill: 'color-mix(in srgb, var(--brass-deep) 70%, var(--edge))' }} />
      <path d="M38 43 L38 49 M38 45 L34 48 M38 45 L42 42 M38 49 L35 55 M38 49 L41 54" stroke="var(--brass)" strokeWidth="2.6" strokeLinecap="round" />
      <rect x="4" y="4" width="56" height="56" rx="6" fill="url(#rl-sheen)" />
    </>
  ),
  blockpuzzle: (
    <>
      <rect x="6" y="6" width="52" height="52" rx="5" style={{ fill: 'var(--rl-c-wood)' }} />
      <rect x="10" y="10" width="44" height="44" rx="2" style={{ fill: 'color-mix(in srgb, var(--edge) 75%, transparent)' }} />
      {[[11, 43], [22, 43], [33, 43], [33, 32], [11, 11], [22, 11], [22, 22], [44, 43]].map(([x, y]) => <rect key={`${x}-${y}`} x={x} y={y} width="10" height="10" rx="2" style={{ fill: 'var(--brass)' }} stroke="var(--edge)" strokeOpacity="0.4" />)}
      <rect x="6" y="6" width="52" height="52" rx="5" fill="url(#rl-sheen)" />
    </>
  ),
  nonogram: (
    <>
      <rect x="6" y="6" width="52" height="52" rx="3" style={{ fill: 'var(--rl-c-paper)' }} />
      <path d="M22 10 V54 M33 10 V54 M44 10 V54 M10 22 H54 M10 33 H54 M10 44 H54" stroke="var(--edge)" strokeOpacity="0.35" strokeWidth="1.2" />
      {[[23, 23], [45, 23], [23, 45], [34, 45], [45, 45], [34, 34]].map(([x, y]) => <rect key={`${x}-${y}`} x={x} y={y} width="9" height="9" rx="1.5" style={{ fill: 'var(--edge)' }} />)}
      <path d="M12 26 h6 M12 37 h6 M12 48 h6 M26 13 v6 M37 13 v6 M48 13 v6" stroke="var(--edge)" strokeWidth="2.4" strokeLinecap="round" />
      <rect x="6" y="6" width="52" height="52" rx="3" fill="url(#rl-sheen)" />
    </>
  ),
  kakuro: (
    <>
      <rect x="6" y="6" width="52" height="52" rx="3" style={{ fill: 'var(--rl-c-paper)' }} />
      <path d="M8 8 H56 V24 H24 V56 H8Z" style={{ fill: 'var(--edge)' }} />
      <path d="M24 8 L40 24 M40 8 L56 24 M8 24 L24 40 M8 40 L24 56" stroke="var(--ink)" strokeOpacity="0.6" strokeWidth="1.4" />
      <path d="M40 24 V56 M24 40 H56" stroke="var(--edge)" strokeOpacity="0.45" strokeWidth="1.4" />
      <path d="M29 30 h6 l-4 7 M47 29 v8 M29 46 q6 -3 3 2 t-3 6 h7" fill="none" stroke="var(--edge)" strokeWidth="2.2" strokeLinecap="round" />
      <rect x="6" y="6" width="52" height="52" rx="3" fill="url(#rl-sheen)" />
    </>
  ),
  hanoi: (
    <>
      <ellipse cx="32" cy="55" rx="28" ry="3.4" fill="url(#rl-contact)" />
      <rect x="5" y="49" width="54" height="7" rx="2" style={{ fill: 'var(--rl-c-wood)' }} />
      <path d="M32 9 V49" style={{ stroke: 'var(--brass)' }} strokeWidth="4" strokeLinecap="round" />
      {[[10, 41, 44], [16, 33, 32], [22, 25, 20]].map(([x, y, w]) => <rect key={y} x={x} y={y} width={w} height="8" rx="4" style={{ fill: 'color-mix(in srgb, var(--brass) 60%, var(--bad))' }} stroke="var(--edge)" strokeOpacity="0.45" />)}
    </>
  ),
  slide15: (
    <>
      <rect x="6" y="6" width="52" height="52" rx="5" style={{ fill: 'var(--rl-c-wood)' }} />
      <rect x="10" y="10" width="44" height="44" rx="2" style={{ fill: 'color-mix(in srgb, var(--edge) 75%, transparent)' }} />
      {[[11, 11], [26, 11], [41, 11], [11, 26], [26, 26], [41, 26], [11, 41], [26, 41]].map(([x, y]) => <rect key={`${x}-${y}`} x={x} y={y} width="12" height="12" rx="2.5" style={{ fill: 'var(--rl-c-paper)' }} />)}
      <path d="M17 14 v6 M30 15 h4 l-4 5 h4 M45 15 h4 v5 h-4 M49 17 h-3" fill="none" stroke="var(--edge)" strokeWidth="1.6" />
      <rect x="6" y="6" width="52" height="52" rx="5" fill="url(#rl-sheen)" />
    </>
  ),
  lightsout: (
    <>
      <rect x="6" y="6" width="52" height="52" rx="6" style={{ fill: 'var(--rl-c-brass)' }} />
      {[16, 32, 48].map((y, r) => [16, 32, 48].map((x, c) => <circle key={`${x}-${y}`} cx={x} cy={y} r="6.5" style={{ fill: (r + c) % 2 ? 'var(--brass)' : 'var(--edge)' }} stroke="var(--edge)" strokeWidth="1.6" />))}
      <rect x="6" y="6" width="52" height="52" rx="6" fill="url(#rl-sheen)" />
    </>
  ),
  mahjong: (
    <>
      <rect x="4" y="4" width="56" height="56" rx="8" style={{ fill: 'var(--rl-c-felt)' }} />
      <rect x="11" y="13" width="22" height="30" rx="3" style={{ fill: 'var(--rl-c-wood-light)' }} stroke="var(--edge)" strokeWidth="0.8" />
      <rect x="8" y="10" width="22" height="30" rx="3" style={{ fill: 'var(--rl-c-paper)' }} stroke="var(--edge)" strokeWidth="0.8" />
      <circle cx="19" cy="25" r="6" style={{ fill: 'color-mix(in srgb, var(--info) 45%, var(--edge))' }} />
      <rect x="35" y="13" width="22" height="30" rx="3" style={{ fill: 'var(--rl-c-wood-light)' }} stroke="var(--edge)" strokeWidth="0.8" />
      <rect x="32" y="10" width="22" height="30" rx="3" style={{ fill: 'var(--rl-c-paper)' }} stroke="var(--edge)" strokeWidth="0.8" />
      <circle cx="43" cy="25" r="6" style={{ fill: 'color-mix(in srgb, var(--info) 45%, var(--edge))' }} />
      <rect x="23" y="25" width="22" height="30" rx="3" style={{ fill: 'var(--rl-c-wood-light)' }} stroke="var(--edge)" strokeWidth="0.8" />
      <rect x="20" y="22" width="22" height="30" rx="3" style={{ fill: 'var(--rl-c-paper)' }} stroke="var(--edge)" strokeWidth="0.8" />
      <path d="M31 28 C39 33 39 43 31 48 C23 43 23 33 31 28 Z" style={{ fill: 'color-mix(in srgb, var(--ok) 50%, var(--edge))' }} />
      <rect x="4" y="4" width="56" height="56" rx="8" fill="url(#rl-sheen)" />
    </>
  ),
  bingo: (
    <>
      <ellipse cx="34" cy="58" rx="24" ry="3" fill="url(#rl-contact)" />
      <rect x="9" y="8" width="46" height="48" rx="4" style={{ fill: 'var(--rl-c-paper)' }} />
      <rect x="9" y="8" width="46" height="9" rx="4" style={{ fill: 'var(--brass)' }} />
      {[0, 1, 2].map(r => [0, 1, 2].map(c => <rect key={`${r}${c}`} x={12 + c * 14} y={20 + r * 12} width="12" height="10" rx="1.5" fill="none" stroke="var(--edge)" strokeOpacity="0.35" />))}
      {[[19, 25], [33, 37], [47, 49], [19, 49]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="4.6" style={{ fill: 'var(--bad)' }} opacity="0.85" />)}
      <rect x="9" y="8" width="46" height="48" rx="4" fill="url(#rl-sheen)" />
    </>
  ),
  tictactoe: (
    <>
      <rect x="6" y="6" width="52" height="52" rx="5" style={{ fill: 'var(--rl-c-wood)' }} />
      <rect x="6" y="6" width="52" height="52" rx="5" fill="url(#rl-pat-grain)" opacity="0.6" />
      <path d="M24.5 10 V54 M40.5 10 V54 M10 24.5 H54 M10 40.5 H54" stroke="color-mix(in srgb, var(--edge) 50%, transparent)" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M25.5 10 V54 M41.5 10 V54 M10 25.5 H54 M10 41.5 H54" stroke="color-mix(in srgb, var(--ink) 18%, transparent)" strokeWidth="1" strokeLinecap="round" />
      <path d="M12 13 L21 22 M21 13 L12 22" stroke="color-mix(in srgb, var(--edge) 40%, transparent)" strokeWidth="5" strokeLinecap="round" transform="translate(1 2)" />
      <path d="M12 13 L21 22 M21 13 L12 22" style={{ stroke: 'var(--bad)' }} strokeWidth="5" strokeLinecap="round" />
      <circle cx="49" cy="34" r="5" fill="none" stroke="color-mix(in srgb, var(--edge) 40%, transparent)" strokeWidth="4" transform="translate(1 2)" />
      <circle cx="49" cy="33" r="5" fill="none" style={{ stroke: 'var(--info)' }} strokeWidth="4" />
      <path d="M44 44 L53 53 M53 44 L44 53" stroke="color-mix(in srgb, var(--edge) 40%, transparent)" strokeWidth="5" strokeLinecap="round" transform="translate(1 2)" />
      <path d="M44 44 L53 53 M53 44 L44 53" style={{ stroke: 'var(--bad)' }} strokeWidth="5" strokeLinecap="round" />
      <rect x="6" y="6" width="52" height="52" rx="5" fill="url(#rl-sheen)" />
    </>
  ),
  rps: (
    <>
      <ellipse cx="33" cy="56" rx="22" ry="3.4" fill="url(#rl-contact)" />
      <path d="M12 30 C12 22 18 18 24 19 L36 19 C40 19 41 24 37 25 L30 25 L44 25 C49 25 49 31 44 31 L46 31 C50 31 50 37 45 37 L44 37 C48 37 48 43 43 43 L40 43 C43 43 43 49 39 49 L22 49 C16 49 12 44 12 38 Z" style={{ fill: 'color-mix(in srgb, var(--brass) 55%, var(--bad))' }} />
      <path d="M12 30 C12 22 18 18 24 19 L36 19 C40 19 41 24 37 25 L30 25 L44 25 C49 25 49 31 44 31 L46 31 C50 31 50 37 45 37 L44 37 C48 37 48 43 43 43 L40 43 C43 43 43 49 39 49 L22 49 C16 49 12 44 12 38 Z" fill="url(#rl-sheen)" style={{ stroke: 'color-mix(in srgb, var(--bad) 40%, var(--edge))' }} strokeWidth="1.4" />
      <path d="M31 31 H44 M31 37 H44 M31 43 H40" stroke="color-mix(in srgb, var(--edge) 28%, transparent)" strokeWidth="1.4" strokeLinecap="round" />
    </>
  ),
  dots: (
    <>
      <rect x="6" y="6" width="52" height="52" rx="3" style={{ fill: 'var(--rl-c-paper)' }} />
      <rect x="6" y="6" width="52" height="52" rx="3" fill="url(#rl-pat-paper)" />
      <rect x="15" y="15" width="17" height="17" style={{ fill: 'var(--bad)' }} opacity="0.28" />
      <path d="M14 14 H32 V32 H14 Z M32 14 H50" style={{ stroke: 'var(--bad)' }} strokeWidth="3" strokeLinecap="round" fill="none" />
      <path d="M50 14 V32 M14 50 H32" style={{ stroke: 'var(--info)' }} strokeWidth="3" strokeLinecap="round" />
      {[14, 32, 50].map(y => [14, 32, 50].map(x => <circle key={`${x}${y}`} cx={x} cy={y} r="2.6" fill="var(--edge)" />))}
      <rect x="6" y="6" width="52" height="52" rx="3" fill="url(#rl-sheen)" />
    </>
  ),
  math: (
    <>
      <rect x="5" y="9" width="54" height="44" rx="3" style={{ fill: 'var(--rl-c-wood)' }} />
      <rect x="9" y="13" width="46" height="36" rx="1" style={{ fill: 'color-mix(in srgb, var(--rl-c-stone) 40%, var(--edge))' }} />
      <path d="M14 26 H24 M19 21 V31 M30 26 H38 M14 40 L22 48 M22 40 L14 48 M30 42 H38 M30 46 H38" stroke="var(--ink)" strokeOpacity="0.88" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M44 24 L47 29 L53 19" style={{ stroke: 'var(--ok)' }} strokeWidth="2.4" strokeLinecap="round" fill="none" />
      <rect x="5" y="9" width="54" height="44" rx="3" fill="url(#rl-sheen)" />
      <rect x="14" y="53" width="14" height="3" rx="1" style={{ fill: 'var(--ink)' }} />
    </>
  ),
  snakes: (
    <>
      <rect x="6" y="6" width="52" height="52" rx="4" style={{ fill: 'var(--rl-c-paper)' }} />
      {[0, 1, 2, 3].map(r => [0, 1, 2, 3].map(c => (r + c) % 2 ? <rect key={`${r}${c}`} x={6 + c * 13} y={6 + r * 13} width="13" height="13" style={{ fill: 'var(--ok)' }} opacity="0.22" /> : null))}
      <path d="M14 52 L22 14 M23 52 L31 14" style={{ stroke: 'var(--rl-c-wood)' }} strokeWidth="2.6" strokeLinecap="round" />
      <path d="M15.5 44 H25 M17 36 H26.5 M18.6 28 H28 M20.3 20 H29.7" style={{ stroke: 'var(--rl-c-wood)' }} strokeWidth="2" strokeLinecap="round" />
      <path d="M46 12 C56 20 36 26 46 34 C56 42 38 46 44 54" style={{ stroke: 'var(--bad)' }} strokeWidth="5" strokeLinecap="round" fill="none" />
      <path d="M45 12.5 C55 20 35 26 45 34" stroke="color-mix(in srgb, var(--ink) 35%, transparent)" strokeWidth="1.4" strokeLinecap="round" fill="none" />
      <circle cx="46" cy="12" r="3.6" style={{ fill: 'var(--bad)' }} />
      <Pawn x={36} y={56} size={16} color="var(--info)" />
      <rect x="6" y="6" width="52" height="52" rx="4" fill="url(#rl-sheen)" />
    </>
  ),
  chorpolice: (
    <>
      {[[6, 12, -8, false], [34, 10, 6, false], [8, 36, 5, false], [34, 36, -6, true]].map(([x, y, r, open]) => (
        <g key={`${x}${y}`} transform={`rotate(${r} ${x + 11} ${y + 9})`}>
          <rect x={x + 1} y={y + 2} width="22" height="17" rx="1.5" fill="color-mix(in srgb, var(--edge) 35%, transparent)" />
          <rect x={x} y={y} width="22" height="17" rx="1.5" style={{ fill: 'var(--rl-c-paper)' }} />
          <path d={`M${x} ${y} L${x + 22} ${y + 17}`} stroke="color-mix(in srgb, var(--edge) 12%, transparent)" strokeWidth="1" />
          {open ? <path d={`M${x + 5} ${y + 9} H${x + 17}`} style={{ stroke: 'var(--bad)' }} strokeWidth="2.4" strokeLinecap="round" /> : null}
          <rect x={x} y={y} width="22" height="17" rx="1.5" fill="url(#rl-sheen)" />
        </g>
      ))}
    </>
  ),
  archery: (
    <>
      <ellipse cx="30" cy="57" rx="20" ry="3" fill="url(#rl-contact)" />
      <circle cx="29" cy="34" r="21" style={{ fill: 'var(--ink)' }} />
      <circle cx="29" cy="34" r="16.5" style={{ fill: 'var(--edge)' }} />
      <circle cx="29" cy="34" r="12" style={{ fill: 'var(--info)' }} />
      <circle cx="29" cy="34" r="7.5" style={{ fill: 'var(--bad)' }} />
      <circle cx="29" cy="34" r="3.5" style={{ fill: 'var(--brass)' }} />
      <circle cx="29" cy="34" r="21" fill="url(#rl-dome)" />
      <path d="M31 32 L54 9" stroke="var(--rl-c-wood-light)" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M49 9 L54 9 L54 4 M52 13 L58 13 L58 7" stroke="var(--bad)" strokeWidth="2.4" strokeLinecap="round" fill="none" />
    </>
  ),
  chaupar: (
    <>
      <rect x="5" y="5" width="54" height="54" rx="4" style={{ fill: 'var(--rl-c-wood-dark)' }} />
      <path d="M25 6 H39 V25 H58 V39 H39 V58 H25 V39 H6 V25 H25 Z" style={{ fill: 'color-mix(in srgb, var(--bad) 62%, var(--rl-c-wood-dark))' }} />
      <path d="M25 6 H39 V25 H58 V39 H39 V58 H25 V39 H6 V25 H25 Z" fill="none" stroke="var(--brass)" strokeWidth="0.8" strokeDasharray="2 1.4" />
      <rect x="27" y="27" width="10" height="10" style={{ fill: 'var(--brass)' }} />
      <path d="M29 46 L35 52 M35 46 L29 52" stroke="var(--brass)" strokeWidth="1.4" strokeLinecap="round" />
      <ellipse cx="16" cy="53" rx="7" ry="4.6" style={{ fill: 'var(--rl-c-paper)' }} />
      <path d="M10 53 Q16 51.4 22 53 Q16 54.6 10 53 Z" style={{ fill: 'var(--rl-c-wood-dark)' }} />
      <ellipse cx="16" cy="53" rx="7" ry="4.6" fill="url(#rl-sheen)" />
      <ellipse cx="48" cy="15" rx="5" ry="1.6" fill="url(#rl-contact)" />
      <path d="M44 15 L47 6.5 L49 6.5 L52 15 Z" style={{ fill: 'var(--info)' }} />
      <circle cx="48" cy="6" r="2" style={{ fill: 'var(--info)' }} />
      <path d="M44 15 L47 6.5 L49 6.5 L52 15 Z" fill="url(#rl-sheen)" />
    </>
  ),
  backgammon: (
    <>
      <rect x="4" y="9" width="56" height="46" rx="4" style={{ fill: 'var(--rl-c-wood-dark)' }} />
      <rect x="7" y="12" width="23" height="40" style={{ fill: 'color-mix(in srgb, var(--ok) 30%, var(--rl-c-wood-dark))' }} />
      <rect x="34" y="12" width="23" height="40" style={{ fill: 'color-mix(in srgb, var(--ok) 30%, var(--rl-c-wood-dark))' }} />
      {[7, 15, 22, 34, 42, 49].map((x, i) => <path key={x} d={`M${x} 12 L${x + 4} 29 L${x + 8} 12 Z M${x} 52 L${x + 4} 35 L${x + 8} 52 Z`} style={{ fill: i % 2 ? 'var(--rl-c-wood-light)' : 'var(--bad)' }} />)}
      {[[11, 47], [11, 41], [53, 16], [53, 22]].map(([x, y], i) => <Disc key={`${x}${y}`} cx={x} cy={y} r={3.6} color={i < 2 ? 'var(--rl-c-paper)' : 'var(--bad)'} />)}
      <rect x="38" y="36" width="8" height="8" rx="1.5" style={{ fill: 'var(--rl-c-paper)' }} />
      <circle cx="40.5" cy="38.5" r="0.9" fill="var(--edge)" /><circle cx="43.5" cy="41.5" r="0.9" fill="var(--edge)" />
      <rect x="4" y="9" width="56" height="46" rx="4" fill="url(#rl-sheen)" />
    </>
  ),
  ludo: (
    <>
      <rect x="6" y="6" width="52" height="52" rx="5" style={{ fill: 'var(--rl-c-paper)' }} />
      <rect x="6" y="6" width="22" height="22" rx="3" style={{ fill: 'var(--bad)' }} />
      <rect x="36" y="36" width="22" height="22" rx="3" style={{ fill: 'var(--info)' }} />
      <rect x="36" y="6" width="22" height="22" rx="3" style={{ fill: 'var(--ok)' }} />
      <rect x="6" y="36" width="22" height="22" rx="3" style={{ fill: 'var(--brass)' }} />
      <rect x="6" y="6" width="52" height="52" rx="5" fill="url(#rl-sheen)" />
      <Pawn x={17} y={25} size={17} color="var(--bad)" />
      <rect x="35" y="35" width="15" height="15" rx="3.5" style={{ fill: 'var(--ink)' }} stroke="color-mix(in srgb, var(--edge) 35%, transparent)" />
      <rect x="35" y="35" width="15" height="15" rx="3.5" fill="url(#rl-sheen)" />
      {[[39, 39], [46, 46], [42.5, 42.5]].map(([x, y]) => <circle key={`${x}`} cx={x} cy={y} r="1.6" fill="var(--edge)" />)}
    </>
  ),
  chess: (
    <>
      <ellipse cx="27" cy="55" rx="14" ry="2.6" fill="url(#rl-contact)" />
      <path d="M17 53 H37 L35 47 H19 Z M21 47 L24 30 C17 28 17 18 24 14 C30 11 38 16 36 24 L32 22 L30 30 L33 47" style={{ fill: 'var(--rl-c-paper)', stroke: 'color-mix(in srgb, var(--edge) 60%, transparent)' }} strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M17 53 H37 L35 47 H19 Z M21 47 L24 30 C17 28 17 18 24 14 C30 11 38 16 36 24 L32 22 L30 30 L33 47" fill="url(#rl-sheen)" />
      <circle cx="28" cy="20" r="1.6" fill="var(--edge)" />
      <ellipse cx="49" cy="56" rx="9" ry="2" fill="url(#rl-contact)" />
      <path d="M42 55 H56 L54 50 H44 Z M45 50 L47 40 C44 38 44 33 49 32 C54 33 54 38 51 40 L53 50" style={{ fill: 'var(--edge)' }} />
      <path d="M45 50 L47 40 C44 38 44 33 49 32" stroke="color-mix(in srgb, var(--ink) 35%, transparent)" strokeWidth="1" fill="none" />
    </>
  ),
  carrom: (
    <>
      <rect x="5" y="5" width="54" height="54" rx="3" style={{ fill: 'var(--rl-c-wood-dark)' }} />
      <rect x="10" y="10" width="44" height="44" style={{ fill: 'var(--rl-c-wood-light)' }} />
      <rect x="10" y="10" width="44" height="44" fill="url(#rl-pat-grain)" opacity="0.5" />
      {[[13, 13], [51, 13], [13, 51], [51, 51]].map(([x, y]) => <Pit key={`${x}${y}`} cx={x} cy={y} r={3.6} fill="var(--edge)" />)}
      <circle cx="32" cy="32" r="9" fill="none" stroke="var(--edge)" strokeOpacity="0.5" strokeWidth="1" />
      <Disc cx={32} cy={32} r={4.2} color="var(--bad)" groove={false} depth={1} />
      <Disc cx={24} cy={29} r={4} color="var(--edge)" groove={false} depth={1} />
      <Disc cx={40} cy={35} r={4} color="var(--rl-c-paper)" groove={false} depth={1} />
      <Disc cx={31} cy={45} r={5} color="var(--brass)" groove={false} depth={1.2} />
      <rect x="5" y="5" width="54" height="54" rx="3" fill="url(#rl-sheen)" />
    </>
  ),
  connect4: (
    <>
      <rect x="7" y="11" width="50" height="44" rx="6" style={{ fill: 'var(--info)' }} />
      <rect x="7" y="11" width="50" height="44" rx="6" fill="url(#rl-sheen)" />
      {[0, 1, 2].map(r => [0, 1, 2, 3].map(c => {
        const on = (r === 2) || (r === 1 && c === 2);
        const cx = 16 + c * 10.7; const cy = 22 + r * 12;
        return on
          ? <Disc key={`${r}${c}`} cx={cx} cy={cy} r={4.4} color={(c + r) % 2 ? 'var(--brass)' : 'var(--bad)'} groove={false} depth={0.8} />
          : <Pit key={`${r}${c}`} cx={cx} cy={cy} r={4.4} fill="var(--edge)" />;
      }))}
    </>
  ),
  gomoku: (
    <>
      <rect x="5" y="5" width="54" height="54" rx="4" style={{ fill: 'var(--rl-c-wood-light)' }} />
      <rect x="5" y="5" width="54" height="54" rx="4" fill="url(#rl-sheen)" />
      <path d="M12 8 V56 M24 8 V56 M36 8 V56 M48 8 V56 M8 12 H56 M8 24 H56 M8 36 H56 M8 48 H56" stroke="var(--edge)" strokeOpacity="0.7" strokeWidth="1.2" />
      {[[12, 48], [24, 36], [36, 24]].map(([x, y]) => <Sphere key={`${x}${y}`} cx={x} cy={y} r={5.4} color="var(--bad)" />)}
      <Sphere cx={24} cy={24} r={5.4} color="var(--edge)" />
      <Sphere cx={48} cy={36} r={5.4} color="var(--edge)" />
    </>
  ),
  go: (
    <>
      <rect x="5" y="5" width="54" height="54" rx="3" style={{ fill: 'var(--rl-c-wood-light)' }} />
      <rect x="5" y="5" width="54" height="54" rx="3" fill="url(#rl-sheen)" />
      <path d="M14 14 V50 M23 14 V50 M32 14 V50 M41 14 V50 M50 14 V50 M14 14 H50 M14 23 H50 M14 32 H50 M14 41 H50 M14 50 H50" stroke="var(--edge)" strokeOpacity="0.7" strokeWidth="1" />
      <circle cx="23" cy="23" r="1.4" style={{ fill: 'var(--edge)' }} opacity="0.8" />
      {[[23, 32], [32, 23], [23, 41]].map(([x, y]) => <Sphere key={`s${x}${y}`} cx={x} cy={y} r={4.3} color="color-mix(in srgb, var(--edge) 45%, #000)" />)}
      {[[32, 32], [41, 23], [41, 41]].map(([x, y]) => <Sphere key={`w${x}${y}`} cx={x} cy={y} r={4.3} color="color-mix(in srgb, var(--ink) 25%, #fff)" />)}
    </>
  ),
  seabattle: (
    <>
      <rect x="5" y="8" width="54" height="48" rx="4" style={{ fill: 'var(--rl-c-water)' }} />
      <rect x="5" y="8" width="54" height="48" rx="4" fill="url(#rl-pat-water)" opacity="0.7" />
      <path d="M5 20 H59 M5 32 H59 M5 44 H59 M18 8 V56 M32 8 V56 M46 8 V56" stroke="color-mix(in srgb, var(--ink) 14%, transparent)" strokeWidth="0.8" />
      <ellipse cx="32" cy="36" rx="20" ry="4" fill="color-mix(in srgb, var(--edge) 30%, transparent)" />
      <path d="M12 30 H52 L46 38 H18 Z" style={{ fill: 'var(--rl-c-metal)' }} />
      <path d="M12 30 H52 L50 33 H14 Z" fill="color-mix(in srgb, var(--ink) 30%, transparent)" />
      <rect x="26" y="22" width="12" height="8" rx="1" style={{ fill: 'var(--rl-c-metal)' }} />
      <rect x="26" y="22" width="12" height="8" rx="1" fill="url(#rl-sheen)" />
      <path d="M30 22 V15" stroke="var(--edge)" strokeWidth="1.6" />
      <Sphere cx={48} cy={48} r={3.4} color="var(--bad)" />
      <circle cx="16" cy="48" r="3" style={{ fill: 'var(--ink)' }} />
    </>
  ),
  hangman: (
    <>
      <path d="M8 8 Q32 16 56 8" stroke="var(--ink-3)" strokeWidth="1" fill="none" />
      {[[16, 12, true], [32, 15, true], [48, 12, false]].map(([x, y, lit]) => (
        <g key={x}>
          {lit ? <circle cx={x} cy={y + 18} r="13" style={{ fill: 'var(--brass)' }} opacity="0.18" /> : null}
          <rect x={x - 3} y={y} width="6" height="3" rx="1" style={{ fill: 'var(--brass-deep)' }} />
          <ellipse cx={x} cy={y + 15} rx="9" ry="12" style={{ fill: lit ? 'var(--bad)' : 'color-mix(in srgb, var(--bad) 35%, var(--edge))' }} />
          <path d={`M${x - 5} ${y + 5} Q${x - 9} ${y + 15} ${x - 5} ${y + 25} M${x} ${y + 3} V${y + 27} M${x + 5} ${y + 5} Q${x + 9} ${y + 15} ${x + 5} ${y + 25}`} stroke="color-mix(in srgb, var(--edge) 25%, transparent)" strokeWidth="0.9" fill="none" />
          {lit ? <ellipse cx={x} cy={y + 16} rx="4.5" ry="6" style={{ fill: 'var(--brass)' }} opacity="0.75" /> : null}
          <ellipse cx={x} cy={y + 15} rx="9" ry="12" fill="url(#rl-dome)" />
          <rect x={x - 3} y={y + 26} width="6" height="2.5" rx="1" style={{ fill: 'var(--brass-deep)' }} />
        </g>
      ))}
      <path d="M12 56 H20 M24 56 H32 M36 56 H44 M48 56 H54" stroke="var(--ink-2)" strokeWidth="2.2" strokeLinecap="round" />
    </>
  ),
  checkers: (
    <>
      {[0, 1, 2, 3].map(r => [0, 1, 2, 3].map(c => <rect key={`${r}${c}`} x={8 + c * 12} y={8 + r * 12} width="12" height="12" style={{ fill: (r + c) % 2 ? 'var(--rl-c-wood)' : 'var(--rl-c-wood-light)' }} />))}
      <rect x="8" y="8" width="48" height="48" fill="url(#rl-sheen)" />
      <Disc cx={26} cy={36} r={8} color="var(--bad)" depth={2} />
      <Disc cx={39} cy={23} r={8} color="var(--info)" depth={2} />
    </>
  ),
  morris: (
    <>
      <ellipse cx="33" cy="58" rx="25" ry="3" fill="url(#rl-contact)" />
      <rect x="5" y="5" width="54" height="54" rx="4" style={{ fill: 'var(--rl-c-wood)' }} />
      <rect x="5" y="5" width="54" height="54" rx="4" fill="url(#rl-pat-grain)" opacity="0.6" />
      <rect x="9" y="9" width="46" height="46" rx="2" style={{ fill: 'var(--rl-c-stone)' }} />
      <path d="M13 13 H51 V51 H13 Z M20 20 H44 V44 H20 Z M26 26 H38 V38 H26 Z M32 13 V26 M32 38 V51 M13 32 H26 M38 32 H51" fill="none" stroke="color-mix(in srgb, var(--edge) 60%, transparent)" strokeWidth="1.6" strokeLinejoin="round" />
      <rect x="9" y="9" width="46" height="46" rx="2" fill="url(#rl-sheen)" />
      <Disc cx={13} cy={13} r={4.6} color="var(--brass)" depth={1.4} />
      <Disc cx={32} cy={13} r={4.6} color="var(--brass)" depth={1.4} />
      <Disc cx={51} cy={13} r={4.6} color="var(--brass)" depth={1.4} />
      <Disc cx={44} cy={44} r={4.6} color="var(--info)" depth={1.4} />
      <Disc cx={26} cy={38} r={4.6} color="var(--info)" depth={1.4} />
    </>
  ),
  starcheckers: (
    <>
      <ellipse cx="33" cy="58" rx="24" ry="3" fill="url(#rl-contact)" />
      <path d="M32 4 L40 18 H56 L48 32 L56 46 H40 L32 60 L24 46 H8 L16 32 L8 18 H24 Z" style={{ fill: 'var(--rl-c-wood-light)' }} />
      <path d="M32 4 L40 18 H56 L48 32 L56 46 H40 L32 60 L24 46 H8 L16 32 L8 18 H24 Z" fill="url(#rl-pat-grain)" opacity="0.5" />
      <path d="M32 4 L40 18 H56 L48 32 L56 46 H40 L32 60 L24 46 H8 L16 32 L8 18 H24 Z" fill="url(#rl-sheen)" />
      {[[24, 32], [32, 32], [40, 32], [28, 25], [36, 25], [28, 39], [36, 39]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="1.6" fill="color-mix(in srgb, var(--edge) 70%, transparent)" />)}
      <Marble cx={32} cy={12} r={3.6} color="var(--info)" />
      <Marble cx={28} cy={18} r={3.6} color="var(--info)" />
      <Marble cx={36} cy={18} r={3.6} color="var(--info)" />
      <Marble cx={32} cy={52} r={3.6} color="var(--bad)" />
      <Marble cx={28} cy={46} r={3.6} color="var(--bad)" />
      <Marble cx={36} cy={46} r={3.6} color="var(--bad)" />
    </>
  ),
  reversi: (
    <>
      <rect x="6" y="6" width="52" height="52" rx="5" style={{ fill: 'var(--rl-c-felt)' }} />
      <rect x="6" y="6" width="52" height="52" rx="5" fill="url(#rl-sheen)" />
      <path d="M32 6 V58 M6 32 H58" stroke="color-mix(in srgb, var(--edge) 45%, transparent)" strokeWidth="1.2" />
      <Disc cx={19} cy={19} r={9} color="var(--ink)" groove={false} depth={1.6} />
      <Disc cx={45} cy={45} r={9} color="var(--ink)" groove={false} depth={1.6} />
      <Disc cx={45} cy={19} r={9} color="var(--edge)" groove={false} depth={1.6} />
      <Disc cx={19} cy={45} r={9} color="var(--edge)" groove={false} depth={1.6} />
    </>
  ),
  mancala: (
    <>
      <ellipse cx="33" cy="51" rx="27" ry="3" fill="url(#rl-contact)" />
      <rect x="4" y="16" width="56" height="32" rx="15" style={{ fill: 'var(--rl-c-wood)' }} />
      <rect x="4" y="16" width="56" height="32" rx="15" fill="url(#rl-pat-grain)" opacity="0.6" />
      <rect x="4" y="16" width="56" height="32" rx="15" fill="url(#rl-sheen)" />
      <Pit cx={12} cy={32} r={5} ry={11} />
      <Pit cx={52} cy={32} r={5} ry={11} />
      {[22, 32, 42].map(x => <Pit key={`t${x}`} cx={x} cy={25} r={4.4} />)}
      {[22, 32, 42].map(x => <Pit key={`b${x}`} cx={x} cy={39} r={4.4} />)}
      <Marble cx={21} cy={25} r={1.9} color="var(--ok)" shadow={false} />
      <Marble cx={23.5} cy={26} r={1.9} color="var(--info)" shadow={false} />
      <Marble cx={32} cy={39} r={1.9} color="var(--bad)" shadow={false} />
      <Marble cx={12} cy={30} r={2} color="var(--brass)" shadow={false} />
      <Marble cx={12} cy={35} r={2} color="var(--info)" shadow={false} />
    </>
  ),
  callbreak: (
    <>
      <g transform="rotate(-12 22 29)">
        <rect x="11" y="14" width="24" height="34" rx="3" fill="color-mix(in srgb, var(--edge) 35%, transparent)" />
        <rect x="10" y="12" width="24" height="34" rx="3" style={{ fill: 'var(--rl-c-paper)' }} stroke="color-mix(in srgb, var(--edge) 25%, transparent)" strokeWidth="0.6" />
        <rect x="12.5" y="14.5" width="19" height="29" rx="2" style={{ fill: 'var(--bad)' }} />
        <path d="M12.5 22 L22 14.5 L31.5 22 M12.5 31 L22 23 L31.5 31 M12.5 40 L22 32 L31.5 40" stroke="color-mix(in srgb, var(--ink) 35%, transparent)" strokeWidth="0.8" fill="none" />
        <rect x="10" y="12" width="24" height="34" rx="3" fill="url(#rl-sheen)" />
      </g>
      <g transform="rotate(10 40 31)">
        <rect x="29" y="16" width="24" height="34" rx="3" fill="color-mix(in srgb, var(--edge) 35%, transparent)" />
        <rect x="28" y="14" width="24" height="34" rx="3" style={{ fill: 'var(--rl-c-paper)' }} stroke="color-mix(in srgb, var(--edge) 25%, transparent)" strokeWidth="0.6" />
        <path d="M40 23 C34 30 35 36 39 34 L38 39 H42 L41 34 C45 36 46 30 40 23 Z" fill="var(--edge)" />
        <text x="31" y="22" fontSize="6" fontWeight="700" fill="var(--edge)">A</text>
        <rect x="28" y="14" width="24" height="34" rx="3" fill="url(#rl-sheen)" />
      </g>
    </>
  ),
  hearts: (
    <>
      <g transform="rotate(-12 22 31)">
        <rect x="11" y="16" width="24" height="34" rx="3" fill="color-mix(in srgb, var(--edge) 35%, transparent)" />
        <rect x="10" y="14" width="24" height="34" rx="3" style={{ fill: 'var(--rl-c-paper)' }} stroke="color-mix(in srgb, var(--edge) 25%, transparent)" strokeWidth="0.6" />
        <path d="M22 41 C13 34 13 25 18 25 C20 25 22 27 22 29 C22 27 24 25 26 25 C31 25 31 34 22 41 Z" style={{ fill: 'var(--bad)' }} />
        <rect x="10" y="14" width="24" height="34" rx="3" fill="url(#rl-sheen)" />
      </g>
      <g transform="rotate(10 40 31)">
        <rect x="29" y="16" width="24" height="34" rx="3" fill="color-mix(in srgb, var(--edge) 35%, transparent)" />
        <rect x="28" y="14" width="24" height="34" rx="3" style={{ fill: 'var(--rl-c-paper)' }} stroke="color-mix(in srgb, var(--edge) 25%, transparent)" strokeWidth="0.6" />
        <path d="M40 41 C31 34 31 25 36 25 C38 25 40 27 40 29 C40 27 42 25 44 25 C49 25 49 34 40 41 Z" style={{ fill: 'var(--bad)' }} />
        <rect x="28" y="14" width="24" height="34" rx="3" fill="url(#rl-sheen)" />
      </g>
    </>
  ),
  spades: (
    <>
      <g transform="rotate(-12 22 31)">
        <rect x="11" y="16" width="24" height="34" rx="3" fill="color-mix(in srgb, var(--edge) 35%, transparent)" />
        <rect x="10" y="14" width="24" height="34" rx="3" style={{ fill: 'var(--rl-c-paper)' }} stroke="color-mix(in srgb, var(--edge) 25%, transparent)" strokeWidth="0.6" />
        <path d="M22 41 C13 34 13 25 18 25 C20 25 22 27 22 29 C22 27 24 25 26 25 C31 25 31 34 22 41 Z" style={{ fill: 'var(--bad)' }} />
        <rect x="10" y="14" width="24" height="34" rx="3" fill="url(#rl-sheen)" />
      </g>
      <g transform="rotate(10 40 31)">
        <rect x="29" y="16" width="24" height="34" rx="3" fill="color-mix(in srgb, var(--edge) 35%, transparent)" />
        <rect x="28" y="14" width="24" height="34" rx="3" style={{ fill: 'var(--rl-c-paper)' }} stroke="color-mix(in srgb, var(--edge) 25%, transparent)" strokeWidth="0.6" />
        <path d="M40 23 C34 30 35 36 39 34 L38 39 H42 L41 34 C45 36 46 30 40 23 Z" fill="var(--edge)" />
        <rect x="28" y="14" width="24" height="34" rx="3" fill="url(#rl-sheen)" />
      </g>
    </>
  ),
  rummy: (
    <>
      <g transform="rotate(-14 20 31)">
        <rect x="9" y="16" width="24" height="34" rx="3" fill="color-mix(in srgb, var(--edge) 35%, transparent)" />
        <rect x="8" y="14" width="24" height="34" rx="3" style={{ fill: 'var(--rl-c-paper)' }} stroke="color-mix(in srgb, var(--edge) 25%, transparent)" strokeWidth="0.6" />
        <rect x="10.5" y="16.5" width="19" height="29" rx="2" style={{ fill: 'var(--bad)' }} />
        <path d="M10.5 24 L20 16.5 L29.5 24 M10.5 33 L20 25 L29.5 33 M10.5 42 L20 34 L29.5 42" stroke="color-mix(in srgb, var(--ink) 35%, transparent)" strokeWidth="0.8" fill="none" />
        <rect x="8" y="14" width="24" height="34" rx="3" fill="url(#rl-sheen)" />
      </g>
      <g transform="rotate(0 32 28)">
        <rect x="21" y="13" width="24" height="34" rx="3" fill="color-mix(in srgb, var(--edge) 35%, transparent)" />
        <rect x="20" y="11" width="24" height="34" rx="3" style={{ fill: 'var(--rl-c-paper)' }} stroke="color-mix(in srgb, var(--edge) 25%, transparent)" strokeWidth="0.6" />
        <path d="M32 35 C25 29 25 22 29.5 22 C31 22 32 24 32 24 C32 24 33 22 34.5 22 C39 22 39 29 32 35 Z" style={{ fill: 'var(--bad)' }} />
        <text x="23" y="19" fontSize="6" fontWeight="700" style={{ fill: 'var(--bad)' }}>8</text>
        <rect x="20" y="11" width="24" height="34" rx="3" fill="url(#rl-sheen)" />
      </g>
      <g transform="rotate(14 44 31)">
        <rect x="33" y="16" width="24" height="34" rx="3" fill="color-mix(in srgb, var(--edge) 35%, transparent)" />
        <rect x="32" y="14" width="24" height="34" rx="3" style={{ fill: 'var(--rl-c-paper)' }} stroke="color-mix(in srgb, var(--edge) 25%, transparent)" strokeWidth="0.6" />
        <path d="M44 23 C38 30 39 36 43 34 L42 39 H46 L45 34 C49 36 50 30 44 23 Z" fill="var(--edge)" />
        <text x="35" y="22" fontSize="6" fontWeight="700" fill="var(--edge)">A</text>
        <rect x="32" y="14" width="24" height="34" rx="3" fill="url(#rl-sheen)" />
      </g>
    </>
  ),
  // Klondike: a fanned column of face-down cards ending in a red seven over a black eight.
  klondike: (
    <>
      <ellipse cx="32" cy="57" rx="22" ry="3" fill="url(#rl-contact)" />
      {[0, 1, 2].map((i) => (
        <g key={i}>
          <rect x="17" y={6 + i * 5} width="30" height="40" rx="3" style={{ fill: 'color-mix(in srgb, var(--bg-raised) 70%, var(--edge))' }} stroke="var(--brass)" strokeOpacity="0.7" strokeWidth="1" />
        </g>
      ))}
      <rect x="17" y="21" width="30" height="34" rx="3" style={{ fill: 'var(--rl-c-paper)' }} stroke="color-mix(in srgb, var(--edge) 25%, transparent)" strokeWidth="0.6" />
      <text x="20" y="29" fontSize="7" fontWeight="700" fill="var(--edge)">8</text>
      <path d="M32 30 C27 35 28 39 31 38 L30 42 H34 L33 38 C36 39 37 35 32 30 Z" fill="var(--edge)" />
      <rect x="17" y="21" width="30" height="34" rx="3" fill="url(#rl-sheen)" />
      <g transform="translate(5 9)">
        <rect x="17" y="21" width="30" height="34" rx="3" style={{ fill: 'var(--rl-c-paper)' }} stroke="color-mix(in srgb, var(--edge) 25%, transparent)" strokeWidth="0.6" />
        <text x="20" y="29" fontSize="7" fontWeight="700" style={{ fill: 'var(--bad)' }}>7</text>
        <path d="M32 44 C26 39 26 33 29.5 33 C31 33 32 35 32 35 C32 35 33 33 34.5 33 C38 33 38 39 32 44 Z" style={{ fill: 'var(--bad)' }} />
        <rect x="17" y="21" width="30" height="34" rx="3" fill="url(#rl-sheen)" />
      </g>
    </>
  ),
  // FreeCell: four cells along the top, one holding an ace, and two columns below.
  freecell: (
    <>
      <ellipse cx="32" cy="58" rx="24" ry="3" fill="url(#rl-contact)" />
      {[0, 1, 2, 3].map((i) => (
        <rect key={i} x={6 + i * 13.5} y="5" width="11" height="15" rx="2" fill="none" stroke="var(--brass)" strokeOpacity="0.75" strokeWidth="1.2" />
      ))}
      <rect x="6" y="5" width="11" height="15" rx="2" style={{ fill: 'var(--rl-c-paper)' }} />
      <text x="8" y="12" fontSize="6" fontWeight="700" style={{ fill: 'var(--bad)' }}>A</text>
      {[0, 1, 2].map((i) => (
        <rect key={`a${i}`} x="10" y={24 + i * 7} width="20" height="27" rx="2.5" style={{ fill: 'var(--rl-c-paper)' }} stroke="color-mix(in srgb, var(--edge) 30%, transparent)" strokeWidth="0.6" />
      ))}
      {[0, 1, 2].map((i) => (
        <rect key={`b${i}`} x="34" y={24 + i * 7} width="20" height="27" rx="2.5" style={{ fill: 'var(--rl-c-paper)' }} stroke="color-mix(in srgb, var(--edge) 30%, transparent)" strokeWidth="0.6" />
      ))}
      <text x="12" y="31" fontSize="5.5" fontWeight="700" fill="var(--edge)">Q</text>
      <text x="12" y="38" fontSize="5.5" fontWeight="700" style={{ fill: 'var(--bad)' }}>J</text>
      <text x="12" y="45" fontSize="5.5" fontWeight="700" fill="var(--edge)">10</text>
      <text x="36" y="31" fontSize="5.5" fontWeight="700" style={{ fill: 'var(--bad)' }}>K</text>
      <text x="36" y="38" fontSize="5.5" fontWeight="700" fill="var(--edge)">Q</text>
      <text x="36" y="45" fontSize="5.5" fontWeight="700" style={{ fill: 'var(--bad)' }}>J</text>
      <rect x="10" y="24" width="44" height="38" fill="url(#rl-sheen)" opacity="0.5" />
    </>
  ),
  // Spider: ten thin columns and one finished run of spades.
  spider: (
    <>
      <ellipse cx="32" cy="58" rx="24" ry="3" fill="url(#rl-contact)" />
      {[0, 1, 2, 3, 4].map((i) => (
        <rect key={i} x={5 + i * 11} y="6" width="9" height={16 + (i % 3) * 5} rx="1.5" style={{ fill: 'color-mix(in srgb, var(--bg-raised) 70%, var(--edge))' }} stroke="var(--brass)" strokeOpacity="0.7" strokeWidth="0.8" />
      ))}
      {['K', 'Q', 'J'].map((r, i) => (
        <g key={r}>
          <rect x="17" y={22 + i * 8} width="30" height="20" rx="3" style={{ fill: 'var(--rl-c-paper)' }} stroke="color-mix(in srgb, var(--edge) 30%, transparent)" strokeWidth="0.6" />
          <text x="20" y={30 + i * 8} fontSize="7" fontWeight="700" fill="var(--edge)">{r}</text>
          <path transform={`translate(38 ${24 + i * 8}) scale(0.07)`} d="M50 5 C79 29 94 45 94 62 C94 84 66 92 52 74 L63 96 L37 96 L48 74 C34 92 6 84 6 62 C6 45 21 29 50 5 Z" fill="var(--edge)" />
        </g>
      ))}
    </>
  ),
  // Pyramid: three rows of cards, a six and a seven picked out.
  pyramid: (
    <>
      <ellipse cx="32" cy="58" rx="24" ry="3" fill="url(#rl-contact)" />
      {[[25, 5, ''], [17, 20, ''], [33, 20, ''], [9, 35, '6'], [25, 35, ''], [41, 35, '7']].map(([x, y, r]) => (
        <g key={`${x}-${y}`}>
          <rect x={x} y={y} width="14" height="20" rx="2" style={{ fill: 'var(--rl-c-paper)' }} stroke={r ? 'var(--brass)' : 'color-mix(in srgb, var(--edge) 30%, transparent)'} strokeWidth={r ? 1.6 : 0.6} />
          {r && <text x={x + 7} y={y + 14} fontSize="11" fontWeight="700" textAnchor="middle" style={{ fill: r === '7' ? 'var(--bad)' : 'var(--edge)' }}>{r}</text>}
        </g>
      ))}
    </>
  ),
  // TriPeaks: three small peaks over a waste card.
  tripeaks: (
    <>
      <ellipse cx="32" cy="58" rx="24" ry="3" fill="url(#rl-contact)" />
      {[0, 1, 2].map((i) => (
        <g key={i} transform={`translate(${4 + i * 19} 6)`}>
          <rect x="5" y="0" width="9" height="13" rx="1.5" style={{ fill: 'color-mix(in srgb, var(--bg-raised) 70%, var(--edge))' }} stroke="var(--brass)" strokeWidth="0.8" />
          {[0, 9].map((x) => <rect key={x} x={x} y="9" width="9" height="13" rx="1.5" style={{ fill: 'color-mix(in srgb, var(--bg-raised) 70%, var(--edge))' }} stroke="var(--brass)" strokeWidth="0.8" />)}
          <rect x="4.5" y="18" width="9" height="13" rx="1.5" style={{ fill: 'var(--rl-c-paper)' }} stroke="color-mix(in srgb, var(--edge) 30%, transparent)" strokeWidth="0.6" />
        </g>
      ))}
      <rect x="23" y="39" width="17" height="21" rx="2.5" style={{ fill: 'var(--rl-c-paper)' }} stroke="var(--brass)" strokeWidth="1.4" />
      <text x="31.5" y="54" fontSize="11" fontWeight="700" textAnchor="middle" style={{ fill: 'var(--bad)' }}>9</text>
    </>
  ),
  crazy8: (
    <>
      <g transform="rotate(-10 24 28)">
        <rect x="13" y="13" width="24" height="34" rx="3" fill="color-mix(in srgb, var(--edge) 35%, transparent)" />
        <rect x="12" y="11" width="24" height="34" rx="3" style={{ fill: 'var(--rl-c-paper)' }} stroke="color-mix(in srgb, var(--edge) 25%, transparent)" strokeWidth="0.6" />
        <rect x="14.5" y="13.5" width="19" height="29" rx="2" style={{ fill: 'var(--bad)' }} />
        <path d="M14.5 21 L24 13.5 L33.5 21 M14.5 30 L24 22 L33.5 30 M14.5 39 L24 31 L33.5 39" stroke="color-mix(in srgb, var(--ink) 35%, transparent)" strokeWidth="0.8" fill="none" />
        <rect x="12" y="11" width="24" height="34" rx="3" fill="url(#rl-sheen)" />
      </g>
      <g transform="rotate(8 40 32)">
        <rect x="29" y="17" width="24" height="34" rx="3" fill="color-mix(in srgb, var(--edge) 35%, transparent)" />
        <rect x="28" y="15" width="24" height="34" rx="3" style={{ fill: 'var(--rl-c-paper)' }} stroke="color-mix(in srgb, var(--edge) 25%, transparent)" strokeWidth="0.6" />
        <path d="M40 39 C33 33 33 26 37.5 26 C39 26 40 28 40 28 C40 28 41 26 42.5 26 C47 26 47 33 40 39 Z" style={{ fill: 'var(--bad)' }} />
        <text x="31" y="23" fontSize="6" fontWeight="700" style={{ fill: 'var(--bad)' }}>8</text>
        <rect x="28" y="15" width="24" height="34" rx="3" fill="url(#rl-sheen)" />
      </g>
    </>
  ),
  // Rang Rush: two cards with coloured arch windows (marigold numeral, rose shield) over a wild.
  // Gadha: a swept-up trick of face-down cards with the ace of spades that opens play.
  gadha: (
    <>
      <ellipse cx="33" cy="57" rx="24" ry="3" fill="url(#rl-contact)" />
      <g transform="rotate(-18 19 48)">
        <rect x="8" y="16" width="24" height="34" rx="3" fill="color-mix(in srgb, var(--edge) 35%, transparent)" />
        <rect x="7" y="14" width="24" height="34" rx="3" style={{ fill: 'var(--rl-c-paper)' }} stroke="color-mix(in srgb, var(--edge) 25%, transparent)" strokeWidth="0.6" />
        <rect x="9.5" y="16.5" width="19" height="29" rx="2" style={{ fill: 'var(--info)' }} />
        <path d="M9.5 24 L19 16.5 L28.5 24 M9.5 33 L19 25 L28.5 33 M9.5 42 L19 34 L28.5 42" stroke="color-mix(in srgb, var(--ink) 35%, transparent)" strokeWidth="0.8" fill="none" />
        <rect x="7" y="14" width="24" height="34" rx="3" fill="url(#rl-sheen)" />
      </g>
      <g transform="rotate(-6 30 46)">
        <rect x="19" y="14" width="24" height="34" rx="3" fill="color-mix(in srgb, var(--edge) 35%, transparent)" />
        <rect x="18" y="12" width="24" height="34" rx="3" style={{ fill: 'var(--rl-c-paper)' }} stroke="color-mix(in srgb, var(--edge) 25%, transparent)" strokeWidth="0.6" />
        <rect x="20.5" y="14.5" width="19" height="29" rx="2" style={{ fill: 'var(--info)' }} />
        <path d="M20.5 22 L30 14.5 L39.5 22 M20.5 31 L30 23 L39.5 31 M20.5 40 L30 32 L39.5 40" stroke="color-mix(in srgb, var(--ink) 35%, transparent)" strokeWidth="0.8" fill="none" />
        <rect x="18" y="12" width="24" height="34" rx="3" fill="url(#rl-sheen)" />
      </g>
      <g transform="rotate(12 42 47)">
        <rect x="31" y="15" width="24" height="34" rx="3" fill="color-mix(in srgb, var(--edge) 35%, transparent)" />
        <rect x="30" y="13" width="24" height="34" rx="3" style={{ fill: 'var(--rl-c-paper)' }} stroke="color-mix(in srgb, var(--edge) 25%, transparent)" strokeWidth="0.6" />
        <text x="33" y="21" fontSize="7" fontWeight="700" fill="var(--edge)">A</text>
        <path d="M42 21 C36 28 37 34 41 32 L40 37 H44 L43 32 C47 34 48 28 42 21 Z" fill="var(--edge)" />
        <rect x="30" y="13" width="24" height="34" rx="3" fill="url(#rl-sheen)" />
      </g>
    </>
  ),
  // Bluff: cards laid face down on the pile, one corner lifted to show it is not what was claimed.
  bluff: (
    <>
      <ellipse cx="32" cy="57" rx="24" ry="3" fill="url(#rl-contact)" />
      <g transform="rotate(-12 21 49)">
        <rect x="10" y="17" width="24" height="34" rx="3" fill="color-mix(in srgb, var(--edge) 35%, transparent)" />
        <rect x="9" y="15" width="24" height="34" rx="3" style={{ fill: 'var(--rl-c-paper)' }} stroke="color-mix(in srgb, var(--edge) 25%, transparent)" strokeWidth="0.6" />
        <rect x="11.5" y="17.5" width="19" height="29" rx="2" style={{ fill: 'var(--info)' }} />
        <path d="M11.5 25 L21 17.5 L30.5 25 M11.5 34 L21 26 L30.5 34 M11.5 43 L21 35 L30.5 43" stroke="color-mix(in srgb, var(--ink) 35%, transparent)" strokeWidth="0.8" fill="none" />
        <rect x="9" y="15" width="24" height="34" rx="3" fill="url(#rl-sheen)" />
      </g>
      <g transform="rotate(4 33 47)">
        <rect x="22" y="15" width="24" height="34" rx="3" fill="color-mix(in srgb, var(--edge) 35%, transparent)" />
        <rect x="21" y="13" width="24" height="34" rx="3" style={{ fill: 'var(--rl-c-paper)' }} stroke="color-mix(in srgb, var(--edge) 25%, transparent)" strokeWidth="0.6" />
        <rect x="23.5" y="15.5" width="19" height="29" rx="2" style={{ fill: 'var(--info)' }} />
        <path d="M23.5 23 L33 15.5 L42.5 23 M23.5 32 L33 24 L42.5 32 M23.5 41 L33 33 L42.5 41" stroke="color-mix(in srgb, var(--ink) 35%, transparent)" strokeWidth="0.8" fill="none" />
        <rect x="21" y="13" width="24" height="34" rx="3" fill="url(#rl-sheen)" />
      </g>
      <g transform="rotate(18 45 44)">
        <rect x="34" y="12" width="24" height="34" rx="3" fill="color-mix(in srgb, var(--edge) 35%, transparent)" />
        <rect x="33" y="10" width="24" height="34" rx="3" style={{ fill: 'var(--rl-c-paper)' }} stroke="color-mix(in srgb, var(--edge) 25%, transparent)" strokeWidth="0.6" />
        <text x="36" y="18" fontSize="7" fontWeight="700" style={{ fill: 'var(--bad)' }}>7</text>
        <path d="M45 34 C38 28 38 21 42.5 21 C44 21 45 23 45 23 C45 23 46 21 47.5 21 C52 21 52 28 45 34 Z" style={{ fill: 'var(--bad)' }} />
        <rect x="33" y="10" width="24" height="34" rx="3" fill="url(#rl-sheen)" />
      </g>
    </>
  ),
  // 29: the jack and nine of one suit, the two best cards, over the face-down trump.
  twentynine: (
    <>
      <ellipse cx="32" cy="57" rx="24" ry="3" fill="url(#rl-contact)" />
      <g transform="rotate(-4 32 52)">
        <rect x="21" y="20" width="24" height="34" rx="3" fill="color-mix(in srgb, var(--edge) 35%, transparent)" />
        <rect x="20" y="18" width="24" height="34" rx="3" style={{ fill: 'var(--rl-c-paper)' }} stroke="color-mix(in srgb, var(--edge) 25%, transparent)" strokeWidth="0.6" />
        <rect x="22.5" y="20.5" width="19" height="29" rx="2" style={{ fill: 'var(--info)' }} />
        <path d="M22.5 28 L32 20.5 L41.5 28 M22.5 37 L32 29 L41.5 37 M22.5 46 L32 38 L41.5 46" stroke="color-mix(in srgb, var(--ink) 35%, transparent)" strokeWidth="0.8" fill="none" />
        <rect x="20" y="18" width="24" height="34" rx="3" fill="url(#rl-sheen)" />
      </g>
      <g transform="rotate(-14 20 45)">
        <rect x="9" y="13" width="24" height="34" rx="3" fill="color-mix(in srgb, var(--edge) 35%, transparent)" />
        <rect x="8" y="11" width="24" height="34" rx="3" style={{ fill: 'var(--rl-c-paper)' }} stroke="color-mix(in srgb, var(--edge) 25%, transparent)" strokeWidth="0.6" />
        <text x="11" y="19" fontSize="7" fontWeight="700" fill="var(--edge)">J</text>
        <path d="M20 22 C14 29 15 35 19 33 L18 38 H22 L21 33 C25 35 26 29 20 22 Z" fill="var(--edge)" />
        <rect x="8" y="11" width="24" height="34" rx="3" fill="url(#rl-sheen)" />
      </g>
      <g transform="rotate(12 44 45)">
        <rect x="33" y="13" width="24" height="34" rx="3" fill="color-mix(in srgb, var(--edge) 35%, transparent)" />
        <rect x="32" y="11" width="24" height="34" rx="3" style={{ fill: 'var(--rl-c-paper)' }} stroke="color-mix(in srgb, var(--edge) 25%, transparent)" strokeWidth="0.6" />
        <text x="35" y="19" fontSize="7" fontWeight="700" fill="var(--edge)">9</text>
        <path d="M44 22 C38 29 39 35 43 33 L42 38 H46 L45 33 C49 35 50 29 44 22 Z" fill="var(--edge)" />
        <rect x="32" y="11" width="24" height="34" rx="3" fill="url(#rl-sheen)" />
      </g>
    </>
  ),
  rangrush: (
    <>
      <ellipse cx="33" cy="56" rx="24" ry="3" fill="url(#rl-contact)" />
      {[
        { r: -16, x: 8, y: 12, c: 'color-mix(in oklch, var(--ok) 82%, var(--brass))', t: null },
        { r: -2, x: 20, y: 10, c: 'color-mix(in oklch, var(--brass) 86%, var(--bad))', t: '7' },
        { r: 13, x: 32, y: 13, c: 'color-mix(in oklch, var(--bad) 60%, var(--info))', t: null },
      ].map((k, i) => (
        <g key={i} transform={`rotate(${k.r} ${k.x + 12} ${k.y + 34})`}>
          <rect x={k.x + 1} y={k.y + 2} width="24" height="34" rx="3" fill="color-mix(in srgb, var(--edge) 35%, transparent)" />
          <rect x={k.x} y={k.y} width="24" height="34" rx="3" style={{ fill: 'var(--rl-c-paper)' }} stroke="color-mix(in srgb, var(--edge) 25%, transparent)" strokeWidth="0.6" />
          <path d={`M${k.x + 5} ${k.y + 30} V${k.y + 14} C${k.x + 5} ${k.y + 9} ${k.x + 8} ${k.y + 6} ${k.x + 12} ${k.y + 4} C${k.x + 16} ${k.y + 6} ${k.x + 19} ${k.y + 9} ${k.x + 19} ${k.y + 14} V${k.y + 30} Z`} style={{ fill: k.c }} stroke="color-mix(in srgb, var(--edge) 60%, transparent)" strokeWidth="0.5" />
          {k.t ? <text x={k.x + 12} y={k.y + 24} fontSize="11" fontWeight="700" textAnchor="middle" style={{ fill: 'var(--ink)', stroke: 'var(--edge)', strokeWidth: 0.8, paintOrder: 'stroke' }}>{k.t}</text>
            : i === 2 ? <circle cx={k.x + 12} cy={k.y + 19} r="4.5" style={{ fill: 'var(--ink)' }} stroke="var(--edge)" strokeWidth="0.6" /> : null}
          <rect x={k.x} y={k.y} width="24" height="34" rx="3" fill="url(#rl-sheen)" />
        </g>
      ))}
    </>
  ),
  drawguess: (
    <>
      <ellipse cx="30" cy="54" rx="24" ry="3" fill="url(#rl-contact)" />
      <rect x="6" y="10" width="44" height="42" rx="2" style={{ fill: 'var(--rl-c-paper)' }} />
      <rect x="22" y="6" width="12" height="7" rx="1.5" style={{ fill: 'var(--brass)' }} />
      <rect x="22" y="6" width="12" height="7" rx="1.5" fill="url(#rl-sheen)" />
      <path d="M12 42 C18 26 24 44 30 28 C34 18 38 30 42 22" style={{ stroke: 'var(--info)' }} strokeWidth="3" strokeLinecap="round" fill="none" />
      <rect x="6" y="10" width="44" height="42" rx="2" fill="url(#rl-sheen)" />
      <g transform="rotate(45 50 44)">
        <rect x="46" y="26" width="8" height="26" rx="1" style={{ fill: 'var(--brass)' }} />
        <rect x="46" y="26" width="8" height="26" rx="1" fill="url(#rl-sheen)" />
        <path d="M46 52 L50 60 L54 52 Z" style={{ fill: 'var(--rl-c-wood-light)' }} />
        <path d="M48.8 57.5 L50 60 L51.2 57.5 Z" fill="var(--edge)" />
      </g>
    </>
  ),
  mafia: (
    <>
      <ellipse cx="32" cy="50" rx="24" ry="6" style={{ fill: 'var(--brass)' }} opacity="0.16" />
      <path d="M18 50 L46 42 M18 42 L46 50" style={{ stroke: 'var(--rl-c-wood)' }} strokeWidth="5" strokeLinecap="round" />
      <path d="M32 46 C22 40 26 30 30 24 C30 30 34 30 34 24 C40 30 42 40 32 46 Z" style={{ fill: 'var(--bad)' }} />
      <path d="M32 46 C27 42 29 36 31 32 C32 36 34 36 34 33 C36 38 36 42 32 46 Z" style={{ fill: 'var(--brass)' }} />
      <circle cx="10" cy="20" r="4" style={{ fill: 'var(--ink)' }} />
      <circle cx="10" cy="20" r="4" fill="url(#rl-dome)" />
      <path d="M48 12 a6 6 0 1 0 6 8 a5 5 0 1 1 -6 -8 Z" style={{ fill: 'var(--ink)' }} />
    </>
  ),
  secretwords: (
    <>
      <ellipse cx="32" cy="56" rx="24" ry="3" fill="url(#rl-contact)" />
      {[0, 1, 2].map((r) => [0, 1, 2].map((c) => (
        <rect key={`${r}${c}`} x={8 + c * 17} y={9 + r * 15} width="14" height="11" rx="2" style={{ fill: (r + c) % 3 === 0 ? 'var(--brass)' : r === 1 && c === 2 ? 'var(--info)' : 'var(--rl-c-paper)' }} />
      )))}
      <path d="M13 29.5h4M30 14.5h4M47 44.5h4M30 44.5h4" stroke="var(--edge)" strokeWidth="1.6" strokeLinecap="round" />
    </>
  ),
  dontsayit: (
    <>
      <ellipse cx="32" cy="56" rx="24" ry="3" fill="url(#rl-contact)" />
      <rect x="13" y="7" width="32" height="46" rx="4" style={{ fill: 'var(--rl-c-paper)' }} transform="rotate(-7 29 30)" />
      <path d="M20 17h18" stroke="var(--edge)" strokeWidth="3.5" strokeLinecap="round" />
      <path d="M19 28h19M20 35h19M21 42h19" stroke="var(--bad)" strokeWidth="2" strokeLinecap="round" />
      <circle cx="48" cy="45" r="10" style={{ fill: 'var(--bad)' }} />
      <circle cx="48" cy="45" r="10" fill="url(#rl-dome)" />
    </>
  ),
  charades: (
    <>
      <ellipse cx="32" cy="57" rx="22" ry="3" fill="url(#rl-contact)" />
      <circle cx="32" cy="15" r="9" style={{ fill: 'var(--brass)' }} />
      <circle cx="32" cy="15" r="9" fill="url(#rl-dome)" />
      <path d="M32 24v16M32 40l-10 15M32 40l10 15M32 29L17 18M32 29l15 5 8-9" fill="none" stroke="var(--brass)" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  truthdare: (
    <>
      <circle cx="32" cy="32" r="27" style={{ fill: 'var(--rl-c-wood)' }} />
      <circle cx="32" cy="32" r="27" fill="url(#rl-dome)" />
      <g transform="rotate(40 32 32)">
        <path d="M29 8h6v9c0 4 6 6 6 13v22c0 4-3 5-9 5s-9-1-9-5V30c0-7 6-9 6-13z" style={{ fill: 'var(--ok)' }} />
        <rect x="23" y="34" width="18" height="11" style={{ fill: 'var(--rl-c-paper)' }} />
        <path d="M27 22v30" stroke="#fff" strokeWidth="2" strokeLinecap="round" opacity="0.5" />
      </g>
    </>
  ),
  wouldyourather: (
    <>
      <ellipse cx="32" cy="56" rx="24" ry="3" fill="url(#rl-contact)" />
      <rect x="7" y="12" width="26" height="36" rx="4" style={{ fill: 'var(--brass)' }} transform="rotate(-10 20 30)" />
      <rect x="31" y="14" width="26" height="36" rx="4" style={{ fill: 'var(--info)' }} transform="rotate(10 44 32)" />
      <path d="M14 30l5 5 8-10M39 28l11 11M50 28L39 39" fill="none" stroke="var(--edge)" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  wordchain: (
    <>
      <rect x="5" y="22.5" width="16" height="18" rx="2.5" style={{ fill: 'color-mix(in srgb, var(--brass) 55%, var(--edge))' }} />
      <rect x="5" y="20" width="16" height="18" rx="2.5" style={{ fill: 'var(--brass)' }} />
      <rect x="5" y="20" width="16" height="18" rx="2.5" fill="url(#rl-sheen)" />
      <text x="13.0" y="33.18" textAnchor="middle" fontSize="11" fontWeight="800" style={{ fill: 'var(--edge)' }}>C</text>
      <rect x="24" y="22.5" width="16" height="18" rx="2.5" style={{ fill: 'color-mix(in srgb, var(--rl-c-paper) 55%, var(--edge))' }} />
      <rect x="24" y="20" width="16" height="18" rx="2.5" style={{ fill: 'var(--rl-c-paper)' }} />
      <rect x="24" y="20" width="16" height="18" rx="2.5" fill="url(#rl-sheen)" />
      <text x="32.0" y="33.18" textAnchor="middle" fontSize="11" fontWeight="800" style={{ fill: 'var(--edge)' }}>A</text>
      <rect x="43" y="22.5" width="16" height="18" rx="2.5" style={{ fill: 'color-mix(in srgb, var(--rl-c-paper) 55%, var(--edge))' }} />
      <rect x="43" y="20" width="16" height="18" rx="2.5" style={{ fill: 'var(--rl-c-paper)' }} />
      <rect x="43" y="20" width="16" height="18" rx="2.5" fill="url(#rl-sheen)" />
      <text x="51.0" y="33.18" textAnchor="middle" fontSize="11" fontWeight="800" style={{ fill: 'var(--edge)' }}>T</text>
      <rect x="18" y="26" width="9" height="6" rx="3" fill="none" stroke="var(--brass)" strokeWidth="1.8" />
      <ellipse cx="32" cy="46" rx="26" ry="2.5" fill="url(#rl-contact)" />
    </>
  ),
  quiz: (
    <>
      <ellipse cx="33" cy="56" rx="22" ry="3.4" fill="url(#rl-contact)" />
      <rect x="10" y="40" width="44" height="14" rx="3" style={{ fill: 'var(--rl-c-wood-dark)' }} />
      <rect x="10" y="40" width="44" height="14" rx="3" fill="url(#rl-sheen)" />
      <ellipse cx="32" cy="40" rx="16" ry="4" style={{ fill: 'color-mix(in srgb, var(--bad) 50%, var(--edge))' }} />
      <path d="M16 40 C16 26 48 26 48 40 Z" style={{ fill: 'var(--bad)' }} />
      <path d="M16 40 C16 26 48 26 48 40 Z" fill="url(#rl-dome)" />
      <ellipse cx="25" cy="32" rx="4" ry="2" transform="rotate(-25 25 32)" fill="var(--ink)" opacity="0.6" />
      <path d="M26 14 C26 8 38 8 38 14 C38 18 32 18 32 22" style={{ stroke: 'var(--brass)' }} strokeWidth="3" strokeLinecap="round" fill="none" />
      <circle cx="32" cy="26" r="1.6" style={{ fill: 'var(--brass)' }} />
    </>
  ),
  sudoku: (
    <>
      <rect x="8" y="9" width="48" height="48" rx="1" fill="color-mix(in srgb, var(--edge) 35%, transparent)" />
      <rect x="7" y="7" width="48" height="48" rx="1" style={{ fill: 'var(--rl-c-paper)' }} />
      <path d="M23 7 V55 M39 7 V55 M7 23 H55 M7 39 H55" stroke="var(--edge)" strokeWidth="1.6" />
      <path d="M15 7 V55 M31 7 V55 M47 7 V55 M7 15 H55 M7 31 H55 M7 47 H55" stroke="var(--edge)" strokeOpacity="0.2" strokeWidth="0.7" />
      <rect x="23" y="23" width="16" height="16" fill="color-mix(in srgb, var(--brass) 70%, var(--ink))" opacity="0.5" />
      <text x="11" y="21" fontSize="9" fontWeight="700" fill="var(--edge)">5</text>
      <text x="27" y="36" fontSize="10" fontStyle="italic" style={{ fill: 'color-mix(in srgb, var(--info) 55%, var(--edge))' }}>3</text>
      <text x="43" y="52" fontSize="9" fontWeight="700" fill="var(--edge)">8</text>
      <rect x="7" y="7" width="48" height="48" rx="1" fill="url(#rl-sheen)" />
    </>
  ),
  memory: (
    <>
      {[[7, 8, false], [34, 8, true], [7, 34, true], [34, 34, false]].map(([x, y, up]) => (
        <g key={`${x}${y}`}>
          <rect x={x + 1} y={y + 3} width="23" height="22" rx="3" fill="color-mix(in srgb, var(--edge) 40%, transparent)" />
          <rect x={x} y={y} width="23" height="22" rx="3" style={{ fill: up ? 'var(--rl-c-paper)' : 'var(--info)' }} />
          {up
            ? <circle cx={x + 11.5} cy={y + 11} r="5" style={{ fill: 'var(--bad)' }} />
            : <path d={`M${x + 11.5} ${y + 4} L${x + 18} ${y + 11} L${x + 11.5} ${y + 18} L${x + 5} ${y + 11} Z`} fill="none" stroke="color-mix(in srgb, var(--ink) 45%, transparent)" strokeWidth="1" />}
          <rect x={x} y={y} width="23" height="22" rx="3" fill="url(#rl-sheen)" />
        </g>
      ))}
    </>
  ),
  brainvita: (
    <>
      <circle cx="33" cy="34" r="28" fill="url(#rl-contact)" />
      <circle cx="32" cy="32" r="28" style={{ fill: 'var(--rl-c-wood)' }} />
      <circle cx="32" cy="32" r="28" fill="url(#rl-sheen)" />
      <circle cx="32" cy="32" r="23.5" fill="none" stroke="color-mix(in srgb, var(--edge) 45%, transparent)" strokeWidth="3" />
      {[[32, 16], [32, 24], [16, 32], [24, 32], [40, 32], [48, 32], [32, 40], [32, 48], [24, 24], [40, 40]].map(([x, y]) => (
        <g key={`${x}-${y}`}>
          <circle cx={x} cy={y} r="3.6" style={{ fill: 'var(--info)' }} />
          <circle cx={x} cy={y} r="3.6" fill="url(#rl-dome)" />
        </g>
      ))}
      <circle cx="32" cy="32" r="3" fill="color-mix(in srgb, var(--edge) 70%, transparent)" />
    </>
  ),
  race2048: (
    <>
      <rect x="7" y="9.5" width="22" height="22" rx="2.5" style={{ fill: 'color-mix(in srgb, var(--rl-c-paper) 55%, var(--edge))' }} />
      <rect x="7" y="7" width="22" height="22" rx="2.5" style={{ fill: 'var(--rl-c-paper)' }} />
      <rect x="7" y="7" width="22" height="22" rx="2.5" fill="url(#rl-sheen)" />
      <text x="18.0" y="22.94" textAnchor="middle" fontSize="13" fontWeight="800" style={{ fill: 'var(--edge)' }}>2</text>
      <rect x="35" y="9.5" width="22" height="22" rx="2.5" style={{ fill: 'color-mix(in srgb, var(--brass) 55%, var(--edge))' }} />
      <rect x="35" y="7" width="22" height="22" rx="2.5" style={{ fill: 'var(--brass)' }} />
      <rect x="35" y="7" width="22" height="22" rx="2.5" fill="url(#rl-sheen)" />
      <text x="46.0" y="22.94" textAnchor="middle" fontSize="13" fontWeight="800" style={{ fill: 'var(--brass-ink)' }}>8</text>
      <rect x="7" y="37.5" width="22" height="22" rx="2.5" style={{ fill: 'color-mix(in srgb, var(--bad) 55%, var(--edge))' }} />
      <rect x="7" y="35" width="22" height="22" rx="2.5" style={{ fill: 'var(--bad)' }} />
      <rect x="7" y="35" width="22" height="22" rx="2.5" fill="url(#rl-sheen)" />
      <text x="18.0" y="50.18" textAnchor="middle" fontSize="11" fontWeight="800" style={{ fill: 'var(--ink)' }}>64</text>
      <rect x="35" y="35" width="22" height="22" rx="2.5" fill="color-mix(in srgb, var(--edge) 35%, transparent)" />
    </>
  ),
  tambola: (
    <>
      <ellipse cx="33" cy="57" rx="25" ry="3.4" fill="url(#rl-contact)" />
      <rect x="4" y="12" width="52" height="28" rx="2" style={{ fill: 'var(--rl-c-paper)' }} />
      <path d="M4 21 H56 M4 31 H56 M17 12 V40 M30 12 V40 M43 12 V40" stroke="color-mix(in srgb, var(--bad) 60%, var(--edge))" strokeWidth="1" />
      {[[10, 16.5], [36, 16.5], [23, 26], [49, 35.5]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="4.4" style={{ fill: 'var(--bad)' }} opacity="0.8" />)}
      <rect x="4" y="12" width="52" height="28" rx="2" fill="url(#rl-sheen)" />
      <circle cx="42" cy="45" r="13" style={{ fill: 'var(--rl-c-wood-light)', stroke: 'var(--brass-deep)' }} strokeWidth="2.5" />
      <circle cx="42" cy="45" r="13" fill="url(#rl-dome)" />
      <text x="42" y="50" textAnchor="middle" fontSize="13" fontWeight="800" style={{ fill: 'var(--edge)' }}>22</text>
    </>
  ),
  handcricket: (
    <>
      <ellipse cx="32" cy="58" rx="22" ry="3.5" fill="url(#rl-contact)" />
      <rect x="21" y="52" width="24" height="8" rx="2" style={{ fill: 'var(--info)' }} />
      {[[21, 10], [29, 6], [37, 9]].map(([x, y]) => <rect key={x} x={x} y={y} width="7.6" height={38 - y} rx="3.8" style={{ fill: 'color-mix(in srgb, var(--brass) 34%, var(--ink))' }} stroke="var(--edge)" strokeOpacity="0.4" />)}
      <rect x="19" y="32" width="30" height="21" rx="9" style={{ fill: 'color-mix(in srgb, var(--brass) 34%, var(--ink))' }} stroke="var(--edge)" strokeOpacity="0.4" />
      <rect x="19" y="32" width="30" height="21" rx="9" fill="url(#rl-sheen)" />
      <circle cx="52" cy="16" r="8" style={{ fill: 'var(--bad)' }} />
      <path d="M46 12 C50 16 50 18 46 21 M58 11 C54 15 54 18 58 20" stroke="var(--ink)" strokeWidth="1.2" />
      <circle cx="52" cy="16" r="8" fill="url(#rl-dome)" />
    </>
  ),
  minesweeper: (
    <>
      <rect x="7" y="9" width="50" height="50" rx="4" fill="color-mix(in srgb, var(--edge) 45%, transparent)" />
      <rect x="6" y="6" width="50" height="50" rx="4" style={{ fill: 'var(--rl-c-stone)' }} />
      {[0, 1, 2].map(r => [0, 1, 2].map(c => <rect key={`${r}${c}`} x={9 + c * 15} y={9 + r * 15} width="14" height="14" rx="2" style={{ fill: r + c > 2 ? 'var(--surface)' : 'var(--surface-3)' }} stroke="var(--ink)" strokeOpacity="0.25" />))}
      <circle cx="46" cy="46" r="4.5" style={{ fill: 'var(--edge)' }} />
      <path d="M46 40 V52 M40 46 H52 M42 42 L50 50 M50 42 L42 50" stroke="var(--edge)" strokeWidth="1.4" />
      <path d="M22 28 V12" stroke="var(--ink)" strokeWidth="1.8" />
      <path d="M22 12 L32 16 L22 20 Z" style={{ fill: 'var(--bad)' }} />
      <rect x="6" y="6" width="50" height="50" rx="4" fill="url(#rl-sheen)" />
    </>
  ),
  shabd: (
    <>
      <ellipse cx="33" cy="60" rx="24" ry="3" fill="url(#rl-contact)" />
      <rect x="5" y="26" width="16" height="16" rx="3" fill="color-mix(in srgb, var(--edge) 45%, transparent)" />
      <rect x="5" y="24" width="16" height="16" rx="3" style={{ fill: 'var(--ok)' }} />
      <rect x="5" y="24" width="16" height="16" rx="3" fill="url(#rl-sheen)" />
      <text x="13" y="35.84" textAnchor="middle" fontSize="10.88" fontWeight="700" style={{ fill: 'var(--edge)' }}>क</text>
      <rect x="24" y="26" width="16" height="16" rx="3" fill="color-mix(in srgb, var(--edge) 45%, transparent)" />
      <rect x="24" y="24" width="16" height="16" rx="3" style={{ fill: 'var(--brass)' }} />
      <rect x="24" y="24" width="16" height="16" rx="3" fill="url(#rl-sheen)" />
      <text x="32" y="35.84" textAnchor="middle" fontSize="10.88" fontWeight="700" style={{ fill: 'var(--edge)' }}>A</text>
      <rect x="43" y="26" width="16" height="16" rx="3" fill="color-mix(in srgb, var(--edge) 45%, transparent)" />
      <rect x="43" y="24" width="16" height="16" rx="3" style={{ fill: 'var(--rl-c-paper)' }} />
      <rect x="43" y="24" width="16" height="16" rx="3" fill="url(#rl-sheen)" />
      <text x="51" y="35.84" textAnchor="middle" fontSize="10.88" fontWeight="700" style={{ fill: 'var(--edge)' }}>B</text>
    </>
  ),
  crossword: (
    <>
      <ellipse cx="33" cy="60" rx="24" ry="3" fill="url(#rl-contact)" />
      <rect x="6" y="10" width="16" height="16" rx="3" fill="color-mix(in srgb, var(--edge) 45%, transparent)" />
      <rect x="6" y="8" width="16" height="16" rx="3" style={{ fill: 'var(--rl-c-paper)' }} />
      <rect x="6" y="8" width="16" height="16" rx="3" fill="url(#rl-sheen)" />
      <text x="14" y="19.84" textAnchor="middle" fontSize="10.88" fontWeight="700" style={{ fill: 'var(--edge)' }}>W</text>
      <rect x="23" y="10" width="16" height="16" rx="3" fill="color-mix(in srgb, var(--edge) 45%, transparent)" />
      <rect x="23" y="8" width="16" height="16" rx="3" style={{ fill: 'var(--rl-c-paper)' }} />
      <rect x="23" y="8" width="16" height="16" rx="3" fill="url(#rl-sheen)" />
      <text x="31" y="19.84" textAnchor="middle" fontSize="10.88" fontWeight="700" style={{ fill: 'var(--edge)' }}>O</text>
      <rect x="40" y="10" width="16" height="16" rx="3" fill="color-mix(in srgb, var(--edge) 45%, transparent)" />
      <rect x="40" y="8" width="16" height="16" rx="3" style={{ fill: 'var(--rl-c-paper)' }} />
      <rect x="40" y="8" width="16" height="16" rx="3" fill="url(#rl-sheen)" />
      <text x="48" y="19.84" textAnchor="middle" fontSize="10.88" fontWeight="700" style={{ fill: 'var(--edge)' }}>R</text>
      <rect x="23" y="27" width="16" height="16" rx="3" fill="color-mix(in srgb, var(--edge) 45%, transparent)" />
      <rect x="23" y="25" width="16" height="16" rx="3" style={{ fill: 'var(--rl-c-paper)' }} />
      <rect x="23" y="25" width="16" height="16" rx="3" fill="url(#rl-sheen)" />
      <text x="31" y="36.84" textAnchor="middle" fontSize="10.88" fontWeight="700" style={{ fill: 'var(--edge)' }}>N</text>
      <rect x="23" y="44" width="16" height="16" rx="3" fill="color-mix(in srgb, var(--edge) 45%, transparent)" />
      <rect x="23" y="42" width="16" height="16" rx="3" style={{ fill: 'var(--brass)' }} />
      <rect x="23" y="42" width="16" height="16" rx="3" fill="url(#rl-sheen)" />
      <text x="31" y="53.84" textAnchor="middle" fontSize="10.88" fontWeight="700" style={{ fill: 'var(--edge)' }}>E</text>
    </>
  ),
  anagram: (
    <>
      <ellipse cx="33" cy="60" rx="24" ry="3" fill="url(#rl-contact)" />
      <rect x="24" y="7" width="16" height="16" rx="3" fill="color-mix(in srgb, var(--edge) 45%, transparent)" />
      <rect x="24" y="5" width="16" height="16" rx="3" style={{ fill: 'var(--rl-c-paper)' }} />
      <rect x="24" y="5" width="16" height="16" rx="3" fill="url(#rl-sheen)" />
      <text x="32" y="16.84" textAnchor="middle" fontSize="10.88" fontWeight="700" style={{ fill: 'var(--edge)' }}>A</text>
      <rect x="6" y="32" width="16" height="16" rx="3" fill="color-mix(in srgb, var(--edge) 45%, transparent)" />
      <rect x="6" y="30" width="16" height="16" rx="3" style={{ fill: 'var(--brass)' }} />
      <rect x="6" y="30" width="16" height="16" rx="3" fill="url(#rl-sheen)" />
      <text x="14" y="41.84" textAnchor="middle" fontSize="10.88" fontWeight="700" style={{ fill: 'var(--edge)' }}>T</text>
      <rect x="42" y="32" width="16" height="16" rx="3" fill="color-mix(in srgb, var(--edge) 45%, transparent)" />
      <rect x="42" y="30" width="16" height="16" rx="3" style={{ fill: 'var(--rl-c-paper)' }} />
      <rect x="42" y="30" width="16" height="16" rx="3" fill="url(#rl-sheen)" />
      <text x="50" y="41.84" textAnchor="middle" fontSize="10.88" fontWeight="700" style={{ fill: 'var(--edge)' }}>E</text>
      <rect x="24" y="44" width="16" height="16" rx="3" fill="color-mix(in srgb, var(--edge) 45%, transparent)" />
      <rect x="24" y="42" width="16" height="16" rx="3" style={{ fill: 'var(--rl-c-paper)' }} />
      <rect x="24" y="42" width="16" height="16" rx="3" fill="url(#rl-sheen)" />
      <text x="32" y="53.84" textAnchor="middle" fontSize="10.88" fontWeight="700" style={{ fill: 'var(--edge)' }}>R</text>
    </>
  ),
  wordladder: (
    <>
      <ellipse cx="33" cy="60" rx="24" ry="3" fill="url(#rl-contact)" />
      <rect x="8" y="44" width="16" height="16" rx="3" fill="color-mix(in srgb, var(--edge) 45%, transparent)" />
      <rect x="8" y="42" width="16" height="16" rx="3" style={{ fill: 'var(--rl-c-paper)' }} />
      <rect x="8" y="42" width="16" height="16" rx="3" fill="url(#rl-sheen)" />
      <text x="16" y="53.84" textAnchor="middle" fontSize="10.88" fontWeight="700" style={{ fill: 'var(--edge)' }}>C</text>
      <rect x="24" y="28" width="16" height="16" rx="3" fill="color-mix(in srgb, var(--edge) 45%, transparent)" />
      <rect x="24" y="26" width="16" height="16" rx="3" style={{ fill: 'var(--brass)' }} />
      <rect x="24" y="26" width="16" height="16" rx="3" fill="url(#rl-sheen)" />
      <text x="32" y="37.84" textAnchor="middle" fontSize="10.88" fontWeight="700" style={{ fill: 'var(--edge)' }}>O</text>
      <rect x="40" y="12" width="16" height="16" rx="3" fill="color-mix(in srgb, var(--edge) 45%, transparent)" />
      <rect x="40" y="10" width="16" height="16" rx="3" style={{ fill: 'var(--ok)' }} />
      <rect x="40" y="10" width="16" height="16" rx="3" fill="url(#rl-sheen)" />
      <text x="48" y="21.84" textAnchor="middle" fontSize="10.88" fontWeight="700" style={{ fill: 'var(--edge)' }}>T</text>
    </>
  ),
  antakshari: (
    <>
      <ellipse cx="33" cy="60" rx="24" ry="3" fill="url(#rl-contact)" />
      <rect x="5" y="16" width="24" height="24" rx="3" fill="color-mix(in srgb, var(--edge) 45%, transparent)" />
      <rect x="5" y="14" width="24" height="24" rx="3" style={{ fill: 'var(--rl-c-paper)' }} />
      <rect x="5" y="14" width="24" height="24" rx="3" fill="url(#rl-sheen)" />
      <text x="17" y="31.759999999999998" textAnchor="middle" fontSize="16.32" fontWeight="700" style={{ fill: 'var(--edge)' }}>अ</text>
      <rect x="35" y="30" width="24" height="24" rx="3" fill="color-mix(in srgb, var(--edge) 45%, transparent)" />
      <rect x="35" y="28" width="24" height="24" rx="3" style={{ fill: 'var(--brass)' }} />
      <rect x="35" y="28" width="24" height="24" rx="3" fill="url(#rl-sheen)" />
      <text x="47" y="45.76" textAnchor="middle" fontSize="16.32" fontWeight="700" style={{ fill: 'var(--edge)' }}>म</text>
    </>
  ),
  wordsearch: (
    <>
      <rect x="8" y="10" width="48" height="48" rx="3" fill="color-mix(in srgb, var(--edge) 40%, transparent)" />
      <rect x="6" y="6" width="50" height="50" rx="3" style={{ fill: 'var(--rl-c-paper)' }} />
      <path d="M16 16 L46 46" style={{ stroke: 'var(--brass)' }} strokeWidth="11" strokeLinecap="round" opacity="0.7" />
      {[['W', 16, 20], ['A', 31, 20], ['T', 46, 20], ['M', 16, 35], ['O', 31, 35], ['K', 46, 35], ['U', 16, 50], ['L', 31, 50], ['D', 46, 50]].map(([t, x, y]) => <text key={t} x={x} y={y} textAnchor="middle" fontSize="11" fontWeight="800" fill="var(--edge)">{t}</text>)}
      <rect x="6" y="6" width="50" height="50" rx="3" fill="url(#rl-sheen)" />
    </>
  ),
  jigsaw: (
    <>
      <ellipse cx="32" cy="57" rx="24" ry="3.4" fill="url(#rl-contact)" />
      <path d="M8 8 H28 C24 18 40 18 36 8 H56 V28 C46 24 46 40 56 36 V54 H36 C40 44 24 44 28 54 H8 Z" style={{ fill: 'var(--info)' }} />
      <path d="M8 32 H22 C18 24 34 24 30 32 H56 V54 H36 C40 44 24 44 28 54 H8 Z" style={{ fill: 'var(--ok)' }} />
      <circle cx="45" cy="19" r="5" style={{ fill: 'var(--brass)' }} />
      <path d="M8 8 H28 C24 18 40 18 36 8 H56 V28 C46 24 46 40 56 36 V54 H36 C40 44 24 44 28 54 H8 Z" fill="url(#rl-sheen)" stroke="var(--edge)" strokeWidth="1.6" />
    </>
  ),
  spotdiff: (
    <>
      {[4, 34].map((x) => (
        <g key={x}>
          <rect x={x + 1} y="13" width="26" height="42" rx="2" fill="color-mix(in srgb, var(--edge) 40%, transparent)" />
          <rect x={x} y="10" width="26" height="42" rx="2" style={{ fill: 'var(--rl-c-paper)' }} />
          <path d={`M${x} 44 Q${x + 13} 32 ${x + 26} 44 V52 H${x} Z`} style={{ fill: 'var(--ok)' }} />
          <circle cx={x + 8} cy="21" r="5" style={{ fill: x > 10 ? 'var(--bad)' : 'var(--brass)' }} />
          <rect x={x} y="10" width="26" height="42" rx="2" fill="url(#rl-sheen)" />
        </g>
      ))}
      <circle cx="42" cy="21" r="10" fill="none" style={{ stroke: 'var(--bad)' }} strokeWidth="2.4" />
    </>
  ),
  cricket: (
    <>
      <ellipse cx="30" cy="58" rx="24" ry="3.5" fill="url(#rl-contact)" />
      {[18, 25, 32].map(x => <rect key={x} x={x} y="22" width="4.4" height="35" rx="2.2" style={{ fill: 'var(--rl-c-paper)' }} stroke="var(--edge)" strokeOpacity="0.4" />)}
      <rect x="17" y="19.5" width="10" height="3" rx="1.5" style={{ fill: 'var(--brass)' }} />
      <rect x="27" y="19.5" width="10" height="3" rx="1.5" style={{ fill: 'var(--brass)' }} />
      <g transform="rotate(28 46 34)">
        <rect x="43.5" y="8" width="5" height="13" rx="2.5" style={{ fill: 'var(--bad)' }} />
        <rect x="41" y="20" width="10" height="34" rx="3" style={{ fill: 'color-mix(in srgb, var(--brass) 38%, var(--ink))' }} stroke="var(--edge)" strokeOpacity="0.4" />
        <rect x="41" y="20" width="10" height="34" rx="3" fill="url(#rl-sheen)" />
      </g>
      <circle cx="51" cy="12" r="6.5" style={{ fill: 'var(--bad)' }} />
      <path d="M46.5 8 Q51 12 55.5 16" stroke="var(--ink)" strokeWidth="1.1" strokeDasharray="1.6 1.2" />
      <circle cx="51" cy="12" r="6.5" fill="url(#rl-dome)" />
    </>
  ),
  gillidanda: (
    <>
      <ellipse cx="32" cy="57" rx="24" ry="3.4" fill="url(#rl-contact)" />
      <g transform="rotate(-38 30 34)">
        <rect x="27" y="6" width="6" height="50" rx="3" style={{ fill: 'var(--rl-c-wood)' }} stroke="var(--edge)" strokeOpacity="0.45" />
        <rect x="27" y="6" width="6" height="50" rx="3" fill="url(#rl-pat-grain)" opacity="0.6" />
        <rect x="27" y="6" width="6" height="50" rx="3" fill="url(#rl-sheen)" />
      </g>
      <g transform="rotate(18 46 16)">
        <path d="M36 16 L40 12.5 L52 12.5 L56 16 L52 19.5 L40 19.5 Z" style={{ fill: 'var(--rl-c-wood-light)' }} stroke="var(--edge)" strokeOpacity="0.5" />
        <path d="M36 16 L40 12.5 L52 12.5 L56 16 Z" fill="url(#rl-sheen)" />
      </g>
      <path d="M40 26 Q44 30 41 34 M47 25 Q52 29 50 34" stroke="var(--ink)" strokeOpacity="0.5" strokeWidth="1.2" strokeDasharray="1.6 1.6" />
    </>
  ),
  lagori: (
    <>
      <ellipse cx="30" cy="57" rx="22" ry="3.6" fill="url(#rl-contact)" />
      {[0, 1, 2, 3, 4, 5, 6].map(i => (
        <g key={i}>
          <ellipse cx="28" cy={54 - i * 5.6} rx={17 - i * 1.4} ry="3.6" style={{ fill: 'color-mix(in srgb, var(--edge) 70%, #000)' }} />
          <ellipse cx="28" cy={52.6 - i * 5.6} rx={17 - i * 1.4} ry="3.4" style={{ fill: ['var(--bad)', 'var(--brass)', 'var(--info)', 'var(--ok)'][i % 4] }} stroke="var(--edge)" strokeOpacity="0.4" />
        </g>
      ))}
      <circle cx="50" cy="16" r="8" style={{ fill: 'color-mix(in srgb, var(--bad) 55%, var(--brass))' }} />
      <circle cx="50" cy="16" r="8" fill="url(#rl-pat-fibre)" opacity="0.6" />
      <circle cx="50" cy="16" r="8" fill="url(#rl-dome)" />
    </>
  ),
  airhockey: (
    <>
      <rect x="4" y="4" width="56" height="56" rx="6" style={{ fill: 'color-mix(in srgb, var(--info) 30%, var(--rl-c-paper))' }} />
      <path d="M4 32 H60" stroke="var(--bad)" strokeWidth="2" />
      <circle cx="32" cy="32" r="10" stroke="var(--bad)" strokeWidth="1.6" />
      <circle cx="20" cy="46" r="10" style={{ fill: 'var(--bad)' }} />
      <circle cx="20" cy="46" r="10" fill="url(#rl-dome)" />
      <circle cx="20" cy="46" r="4.5" style={{ fill: 'var(--bad)' }} />
      <circle cx="20" cy="46" r="4.5" fill="url(#rl-dome)" />
      <circle cx="44" cy="20" r="10" style={{ fill: 'var(--info)' }} />
      <circle cx="44" cy="20" r="10" fill="url(#rl-dome)" />
      <circle cx="44" cy="20" r="4.5" style={{ fill: 'var(--info)' }} />
      <circle cx="44" cy="20" r="4.5" fill="url(#rl-dome)" />
      <circle cx="38" cy="40" r="5" style={{ fill: 'var(--edge)' }} />
      <circle cx="38" cy="40" r="5" fill="url(#rl-dome)" />
      <rect x="4" y="4" width="56" height="56" rx="6" fill="url(#rl-sheen)" />
    </>
  ),
  badminton: (
    <>
      <ellipse cx="32" cy="57" rx="23" ry="3.4" fill="url(#rl-contact)" />
      <path d="M24 37 L12 10 Q28 4 46 18 L37 44 Z" style={{ fill: 'var(--rl-c-paper)' }} stroke="var(--edge)" strokeOpacity="0.45" />
      <path d="M19 9 L28 40 M29 9 L32 41 M39 13 L35 43" stroke="var(--edge)" strokeOpacity="0.35" />
      <path d="M17 21 Q28 18 42 27" stroke="var(--bad)" strokeWidth="2" />
      <circle cx="32" cy="46" r="9" style={{ fill: 'var(--rl-c-wood)' }} />
      <circle cx="32" cy="46" r="9" fill="url(#rl-dome)" />
    </>
  ),
  baghchal: (
    <>
      <rect x="4" y="4" width="56" height="56" rx="6" style={{ fill: 'var(--rl-c-wood-light)' }} />
      <path d="M12 12 H52 V52 H12 Z M12 32 H52 M32 12 V52 M12 12 L52 52 M52 12 L12 52" stroke="var(--rl-c-wood-dark)" strokeWidth="1.4" />
      <circle cx="32" cy="32" r="10" style={{ fill: 'var(--brass)' }} />
      <circle cx="32" cy="32" r="10" fill="url(#rl-dome)" />
      <path d="M28 27 L29 31 M32 26 V31 M36 27 L35 31" stroke="var(--edge)" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="12" cy="12" r="6" style={{ fill: 'var(--rl-c-paper)' }} />
      <circle cx="12" cy="12" r="6" fill="url(#rl-dome)" />
      <circle cx="52" cy="12" r="6" style={{ fill: 'var(--rl-c-paper)' }} />
      <circle cx="52" cy="12" r="6" fill="url(#rl-dome)" />
      <circle cx="12" cy="52" r="6" style={{ fill: 'var(--rl-c-paper)' }} />
      <circle cx="12" cy="52" r="6" fill="url(#rl-dome)" />
      <circle cx="52" cy="52" r="6" style={{ fill: 'var(--rl-c-paper)' }} />
      <circle cx="52" cy="52" r="6" fill="url(#rl-dome)" />
      <rect x="4" y="4" width="56" height="56" rx="6" fill="url(#rl-sheen)" />
    </>
  ),
  basketball: (
    <>
      <ellipse cx="32" cy="57" rx="23" ry="3.4" fill="url(#rl-contact)" />
      <circle cx="30" cy="24" r="17" style={{ fill: 'color-mix(in srgb, var(--brass-deep) 60%, var(--bad))' }} />
      <circle cx="30" cy="24" r="17" fill="url(#rl-dome)" />
      <path d="M13 24 H47 M30 7 V41 M18 12 Q27 24 18 36 M42 12 Q33 24 42 36" stroke="var(--edge)" strokeOpacity="0.6" strokeWidth="1.2" />
      <path d="M20 45 L25 57 H39 L44 45 M25 45 L32 57 L39 45" stroke="var(--rl-c-paper)" strokeOpacity="0.8" strokeWidth="1.2" />
      <ellipse cx="32" cy="45" rx="14" ry="3" stroke="var(--bad)" strokeWidth="2.6" />
    </>
  ),
  bowling: (
    <>
      <ellipse cx="32" cy="57" rx="23" ry="3.4" fill="url(#rl-contact)" />
      <path d="M17 10 Q20 5 23 10 Q24 15 22 19 Q29 30 24 42 H16 Q11 30 18 19 Q16 15 17 10 Z" style={{ fill: 'var(--rl-c-paper)' }} stroke="var(--edge)" strokeOpacity="0.45" />
      <path d="M17.5 20 H22.5" stroke="var(--bad)" strokeWidth="2" />
      <path d="M41 10 Q44 5 47 10 Q48 15 46 19 Q53 30 48 42 H40 Q35 30 42 19 Q40 15 41 10 Z" style={{ fill: 'var(--rl-c-paper)' }} stroke="var(--edge)" strokeOpacity="0.45" />
      <path d="M41.5 20 H46.5" stroke="var(--bad)" strokeWidth="2" />
      <path d="M29 14 Q32 9 35 14 Q36 19 34 23 Q41 34 36 46 H28 Q23 34 30 23 Q28 19 29 14 Z" style={{ fill: 'var(--rl-c-paper)' }} stroke="var(--edge)" strokeOpacity="0.45" />
      <path d="M29.5 24 H34.5" stroke="var(--bad)" strokeWidth="2" />
      <circle cx="46" cy="46" r="11" style={{ fill: 'var(--info)' }} />
      <circle cx="46" cy="46" r="11" fill="url(#rl-dome)" />
      <path d="M43 40 h0.1 M48 40 h0.1 M46 45 h0.1" stroke="var(--edge)" strokeWidth="2.8" strokeLinecap="round" />
    </>
  ),
  bricks: (
    <>
      <rect x="4" y="4" width="56" height="56" rx="6" style={{ fill: 'color-mix(in srgb, var(--info) 22%, var(--edge))' }} />
      <rect x="8" y="9" width="11" height="5.6" rx="1" style={{ fill: 'var(--bad)' }} />
      <rect x="20.4" y="9" width="11" height="5.6" rx="1" style={{ fill: 'var(--bad)' }} />
      <rect x="32.8" y="9" width="11" height="5.6" rx="1" style={{ fill: 'var(--bad)' }} />
      <rect x="45.2" y="9" width="11" height="5.6" rx="1" style={{ fill: 'var(--bad)' }} />
      <rect x="8" y="16" width="11" height="5.6" rx="1" style={{ fill: 'var(--brass)' }} />
      <rect x="20.4" y="16" width="11" height="5.6" rx="1" style={{ fill: 'var(--brass)' }} />
      <rect x="32.8" y="16" width="11" height="5.6" rx="1" style={{ fill: 'var(--brass)' }} />
      <rect x="45.2" y="16" width="11" height="5.6" rx="1" style={{ fill: 'var(--brass)' }} />
      <rect x="8" y="23" width="11" height="5.6" rx="1" style={{ fill: 'var(--ok)' }} />
      <rect x="20.4" y="23" width="11" height="5.6" rx="1" style={{ fill: 'var(--ok)' }} />
      <rect x="45.2" y="23" width="11" height="5.6" rx="1" style={{ fill: 'var(--ok)' }} />
      <path d="M26 47 L38 34" stroke="var(--ink)" strokeOpacity="0.5" strokeDasharray="2 3" />
      <circle cx="38" cy="34" r="4" style={{ fill: 'var(--rl-c-paper)' }} />
      <circle cx="38" cy="34" r="4" fill="url(#rl-dome)" />
      <rect x="15" y="49" width="24" height="6" rx="3" style={{ fill: 'var(--info)' }} />
      <rect x="4" y="4" width="56" height="56" rx="6" fill="url(#rl-sheen)" />
    </>
  ),
  bubbles: (
    <>
      <rect x="4" y="4" width="56" height="56" rx="6" style={{ fill: 'color-mix(in srgb, var(--info) 22%, var(--edge))' }} />
      <circle cx="15" cy="14" r="6.6" style={{ fill: 'var(--bad)' }} />
      <circle cx="15" cy="14" r="6.6" fill="url(#rl-dome)" />
      <circle cx="29" cy="14" r="6.6" style={{ fill: 'var(--info)' }} />
      <circle cx="29" cy="14" r="6.6" fill="url(#rl-dome)" />
      <circle cx="43" cy="14" r="6.6" style={{ fill: 'var(--ok)' }} />
      <circle cx="43" cy="14" r="6.6" fill="url(#rl-dome)" />
      <circle cx="22" cy="25" r="6.6" style={{ fill: 'var(--brass)' }} />
      <circle cx="22" cy="25" r="6.6" fill="url(#rl-dome)" />
      <circle cx="36" cy="25" r="6.6" style={{ fill: 'var(--bad)' }} />
      <circle cx="36" cy="25" r="6.6" fill="url(#rl-dome)" />
      <circle cx="50" cy="25" r="6.6" style={{ fill: 'var(--info)' }} />
      <circle cx="50" cy="25" r="6.6" fill="url(#rl-dome)" />
      <circle cx="32" cy="46" r="7" style={{ fill: 'var(--ok)' }} />
      <circle cx="32" cy="46" r="7" fill="url(#rl-dome)" />
      <path d="M32 37 V30" stroke="var(--ink)" strokeOpacity="0.6" strokeDasharray="2 2.5" />
      <rect x="4" y="4" width="56" height="56" rx="6" fill="url(#rl-sheen)" />
    </>
  ),
  darts: (
    <>
      <ellipse cx="32" cy="57" rx="23" ry="3.4" fill="url(#rl-contact)" />
      <circle cx="30" cy="31" r="25" style={{ fill: 'var(--edge)' }} />
      <circle cx="30" cy="31" r="22" style={{ fill: 'var(--rl-c-paper)' }} />
      <circle cx="30" cy="31" r="17" style={{ fill: 'color-mix(in srgb, var(--ok) 55%, var(--edge))' }} />
      <circle cx="30" cy="31" r="12" style={{ fill: 'var(--rl-c-paper)' }} />
      <circle cx="30" cy="31" r="7" style={{ fill: 'var(--bad)' }} />
      <circle cx="30" cy="31" r="2.6" style={{ fill: 'color-mix(in srgb, var(--ok) 55%, var(--edge))' }} />
      <path d="M31 30 L46 15" stroke="var(--rl-c-wood-light)" strokeWidth="3" strokeLinecap="round" />
      <path d="M45 16 L46 6 L51 11 L60 12 L54 18 Z" style={{ fill: 'var(--info)' }} stroke="var(--edge)" strokeOpacity="0.4" />
    </>
  ),
  hex: (
    <>
      <rect x="4" y="4" width="56" height="56" rx="6" style={{ fill: 'var(--rl-c-wood-dark)' }} />
      <path d="M20 9 L26.6 13 V21 L20 25 L13.4 21 V13 Z" style={{ fill: 'var(--rl-c-wood-light)' }} stroke="var(--edge)" strokeOpacity="0.5" />
      <path d="M34 9 L40.6 13 V21 L34 25 L27.4 21 V13 Z" style={{ fill: 'var(--bad)' }} stroke="var(--edge)" strokeOpacity="0.5" />
      <path d="M48 9 L54.6 13 V21 L48 25 L41.4 21 V13 Z" style={{ fill: 'var(--rl-c-wood-light)' }} stroke="var(--edge)" strokeOpacity="0.5" />
      <path d="M13 22 L19.6 26 V34 L13 38 L6.4 34 V26 Z" style={{ fill: 'var(--info)' }} stroke="var(--edge)" strokeOpacity="0.5" />
      <path d="M27 22 L33.6 26 V34 L27 38 L20.4 34 V26 Z" style={{ fill: 'var(--bad)' }} stroke="var(--edge)" strokeOpacity="0.5" />
      <path d="M41 22 L47.6 26 V34 L41 38 L34.4 34 V26 Z" style={{ fill: 'var(--info)' }} stroke="var(--edge)" strokeOpacity="0.5" />
      <path d="M20 35 L26.6 39 V47 L20 51 L13.4 47 V39 Z" style={{ fill: 'var(--bad)' }} stroke="var(--edge)" strokeOpacity="0.5" />
      <path d="M34 35 L40.6 39 V47 L34 51 L27.4 47 V39 Z" style={{ fill: 'var(--rl-c-wood-light)' }} stroke="var(--edge)" strokeOpacity="0.5" />
      <path d="M48 35 L54.6 39 V47 L48 51 L41.4 47 V39 Z" style={{ fill: 'var(--info)' }} stroke="var(--edge)" strokeOpacity="0.5" />
      <rect x="4" y="4" width="56" height="56" rx="6" fill="url(#rl-sheen)" />
    </>
  ),
  match3: (
    <>
      <rect x="4" y="4" width="56" height="56" rx="6" style={{ fill: 'color-mix(in srgb, var(--info) 22%, var(--edge))' }} />
      <path d="M14 9 L22 17 L14 25 L6 17 Z M32 9 L40 17 L32 25 L24 17 Z M50 9 L58 17 L50 25 L42 17 Z" style={{ fill: 'var(--info)' }} stroke="var(--ink)" strokeOpacity="0.5" />
      <circle cx="14" cy="34" r="7.5" style={{ fill: 'var(--bad)' }} />
      <circle cx="14" cy="34" r="7.5" fill="url(#rl-dome)" />
      <rect x="25" y="27" width="14" height="14" rx="3" style={{ fill: 'var(--ok)' }} />
      <circle cx="50" cy="34" r="7.5" style={{ fill: 'var(--brass)' }} />
      <circle cx="50" cy="34" r="7.5" fill="url(#rl-dome)" />
      <rect x="7" y="43" width="14" height="14" rx="3" style={{ fill: 'var(--ok)' }} />
      <path d="M32 42 L41 57 H23 Z" style={{ fill: 'var(--brass)' }} />
      <circle cx="50" cy="50" r="7.5" style={{ fill: 'var(--bad)' }} />
      <circle cx="50" cy="50" r="7.5" fill="url(#rl-dome)" />
      <rect x="4" y="4" width="56" height="56" rx="6" fill="url(#rl-sheen)" />
    </>
  ),
  minigolf: (
    <>
      <rect x="4" y="4" width="56" height="56" rx="6" style={{ fill: 'color-mix(in srgb, var(--ok) 55%, var(--edge))' }} />
      <path d="M8 22 H40 V8" stroke="var(--rl-c-wood-light)" strokeWidth="4" strokeLinecap="round" />
      <ellipse cx="46" cy="42" rx="7" ry="4" style={{ fill: 'var(--edge)' }} />
      <path d="M46 42 V12" stroke="var(--rl-c-paper)" strokeWidth="2" />
      <path d="M46 12 L58 17 L46 22 Z" style={{ fill: 'var(--bad)' }} />
      <path d="M20 47 Q30 38 40 41" stroke="var(--ink)" strokeOpacity="0.6" strokeDasharray="2 3" />
      <circle cx="17" cy="49" r="5.5" style={{ fill: 'var(--rl-c-paper)' }} />
      <circle cx="17" cy="49" r="5.5" fill="url(#rl-dome)" />
      <rect x="4" y="4" width="56" height="56" rx="6" fill="url(#rl-sheen)" />
    </>
  ),
  penalty: (
    <>
      <rect x="4" y="4" width="56" height="56" rx="6" style={{ fill: 'color-mix(in srgb, var(--ok) 55%, var(--edge))' }} />
      <path d="M10 40 V12 H54 V40" stroke="var(--rl-c-paper)" strokeWidth="3" strokeLinecap="round" />
      <path d="M18 13 V38 M26 13 V38 M38 13 V38 M46 13 V38 M11 20 H53 M11 28 H53" stroke="var(--rl-c-paper)" strokeOpacity="0.35" />
      <circle cx="34" cy="21" r="4" style={{ fill: 'var(--brass)' }} />
      <path d="M34 25 V33 M34 27 L26 21 M34 27 L43 24 M34 33 L29 39 M34 33 L40 39" stroke="var(--brass)" strokeWidth="3" strokeLinecap="round" />
      <circle cx="22" cy="48" r="7" style={{ fill: 'var(--rl-c-paper)' }} />
      <circle cx="22" cy="48" r="7" fill="url(#rl-dome)" />
      <path d="M22 45 L25 47 L24 51 H20 L19 47 Z" style={{ fill: 'var(--edge)' }} />
      <rect x="4" y="4" width="56" height="56" rx="6" fill="url(#rl-sheen)" />
    </>
  ),
  pinball: (
    <>
      <rect x="4" y="4" width="56" height="56" rx="6" style={{ fill: 'color-mix(in srgb, var(--info) 22%, var(--edge))' }} />
      <path d="M8 40 L20 50 M56 40 L44 50" stroke="var(--rl-c-paper)" strokeOpacity="0.5" strokeWidth="2" />
      <circle cx="20" cy="18" r="8" style={{ fill: 'var(--bad)' }} />
      <circle cx="20" cy="18" r="8" fill="url(#rl-dome)" />
      <circle cx="44" cy="18" r="8" style={{ fill: 'var(--info)' }} />
      <circle cx="44" cy="18" r="8" fill="url(#rl-dome)" />
      <circle cx="32" cy="30" r="8" style={{ fill: 'var(--brass)' }} />
      <circle cx="32" cy="30" r="8" fill="url(#rl-dome)" />
      <path d="M19 49 L29 55 M45 49 L35 55" stroke="var(--ok)" strokeWidth="5" strokeLinecap="round" />
      <circle cx="34" cy="45" r="4.5" style={{ fill: 'var(--rl-c-paper)' }} />
      <circle cx="34" cy="45" r="4.5" fill="url(#rl-dome)" />
      <rect x="4" y="4" width="56" height="56" rx="6" fill="url(#rl-sheen)" />
    </>
  ),
  pool: (
    <>
      <rect x="4" y="4" width="56" height="56" rx="6" style={{ fill: 'var(--rl-c-wood-dark)' }} />
      <rect x="9" y="9" width="46" height="46" rx="3" style={{ fill: 'color-mix(in srgb, var(--ok) 55%, var(--edge))' }} />
      <path d="M10 10 h0.1 M54 10 h0.1 M10 54 h0.1 M54 54 h0.1" stroke="var(--edge)" strokeWidth="8" strokeLinecap="round" />
      <circle cx="36" cy="20" r="5.5" style={{ fill: 'var(--brass)' }} />
      <circle cx="36" cy="20" r="5.5" fill="url(#rl-dome)" />
      <circle cx="46" cy="20" r="5.5" style={{ fill: 'var(--bad)' }} />
      <circle cx="46" cy="20" r="5.5" fill="url(#rl-dome)" />
      <circle cx="41" cy="29" r="5.5" style={{ fill: 'var(--edge)' }} />
      <circle cx="41" cy="29" r="5.5" fill="url(#rl-dome)" />
      <circle cx="27" cy="40" r="5.5" style={{ fill: 'var(--rl-c-paper)' }} />
      <circle cx="27" cy="40" r="5.5" fill="url(#rl-dome)" />
      <path d="M23 44 L8 58" stroke="var(--rl-c-wood-light)" strokeWidth="3" strokeLinecap="round" />
      <rect x="4" y="4" width="56" height="56" rx="6" fill="url(#rl-sheen)" />
    </>
  ),
  senapati: (
    <>
      <ellipse cx="32" cy="57" rx="23" ry="3.4" fill="url(#rl-contact)" />
      <path d="M16 8 V54" stroke="var(--rl-c-wood-dark)" strokeWidth="3" strokeLinecap="round" />
      <path d="M17 9 H42 L36 16 L42 23 H17 Z" style={{ fill: 'var(--bad)' }} stroke="var(--edge)" strokeOpacity="0.4" />
      <path d="M26 34 L40 27 L54 34 V44 Q51 52 40 56 Q29 52 26 44 Z" style={{ fill: 'var(--brass)' }} stroke="var(--brass-deep)" strokeWidth="1.6" />
      <path d="M40 33 L43 39 H49 L44 43 L46 49 L40 46 L34 49 L36 43 L31 39 H37 Z" style={{ fill: 'var(--rl-c-paper)' }} />
      <path d="M26 34 L40 27 L54 34 V44 Q51 52 40 56 Q29 52 26 44 Z" fill="url(#rl-sheen)" />
    </>
  ),
  shogi: (
    <>
      <ellipse cx="32" cy="57" rx="23" ry="3.4" fill="url(#rl-contact)" />
      <path d="M32 6 L49 16 L54 55 H10 L15 16 Z" style={{ fill: 'var(--rl-c-wood-light)' }} stroke="var(--rl-c-wood-dark)" strokeWidth="1.4" />
      <path d="M32 6 L49 16 L54 55 H10 L15 16 Z" fill="url(#rl-pat-grain)" opacity="0.5" />
      <text x="32" y="42" textAnchor="middle" fontSize="26" fontWeight="700" style={{ fill: 'var(--edge)' }}>王</text>
      <path d="M32 6 L49 16 L54 55 H10 L15 16 Z" fill="url(#rl-sheen)" />
    </>
  ),
  snake: (
    <>
      <rect x="4" y="4" width="56" height="56" rx="6" style={{ fill: 'color-mix(in srgb, var(--ok) 20%, var(--edge))' }} />
      <path d="M10 50 H32 V34 H16 V18 H40" stroke="var(--ok)" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="41" cy="18" r="6" style={{ fill: 'var(--ok)' }} />
      <circle cx="43" cy="16" r="1.6" style={{ fill: 'var(--edge)' }} />
      <path d="M47 18 H52" stroke="var(--bad)" strokeWidth="1.6" />
      <circle cx="48" cy="42" r="6" style={{ fill: 'var(--bad)' }} />
      <circle cx="48" cy="42" r="6" fill="url(#rl-dome)" />
      <rect x="4" y="4" width="56" height="56" rx="6" fill="url(#rl-sheen)" />
    </>
  ),
  tabletennis: (
    <>
      <ellipse cx="32" cy="57" rx="23" ry="3.4" fill="url(#rl-contact)" />
      <path d="M30 38 L44 55" stroke="var(--rl-c-wood)" strokeWidth="8" strokeLinecap="round" />
      <circle cx="26" cy="27" r="19" style={{ fill: 'var(--rl-c-wood-light)' }} />
      <circle cx="24" cy="25" r="17" style={{ fill: 'var(--bad)' }} />
      <circle cx="24" cy="25" r="17" fill="url(#rl-dome)" />
      <circle cx="50" cy="19" r="6.5" style={{ fill: 'var(--rl-c-paper)' }} />
      <circle cx="50" cy="19" r="6.5" fill="url(#rl-dome)" />
    </>
  ),
  xiangqi: (
    <>
      <ellipse cx="32" cy="57" rx="23" ry="3.4" fill="url(#rl-contact)" />
      <circle cx="32" cy="34" r="23" style={{ fill: 'var(--rl-c-wood-dark)' }} />
      <circle cx="32" cy="31" r="23" style={{ fill: 'var(--rl-c-wood-light)' }} />
      <circle cx="32" cy="31" r="18" stroke="var(--bad)" strokeWidth="1.6" />
      <text x="32" y="40" textAnchor="middle" fontSize="25" fontWeight="700" style={{ fill: 'var(--bad)' }}>帥</text>
      <circle cx="32" cy="31" r="23" fill="url(#rl-sheen)" />
    </>
  ),
};

export default function GameArt({ id, size = 64, className = '' }) {
  const art = ART[id];
  if (!art) return null;
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true" focusable="false">
      {art}
    </svg>
  );
}
