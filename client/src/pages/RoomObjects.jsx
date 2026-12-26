// Physical objects for the room shell (pages/GameRoom.jsx): the turn clock, the result trophy and
// the hook that sets the board on the table with the seats hugging it. Original SVG art; colours
// come from App.css tokens; one key light at the top left (see play/real/README.md).
import { useId, useLayoutEffect } from 'react';

// A small kitchen-timer face: paper dial in a brass bezel. The hand sits at the time left and walks
// clockwise back to twelve as the turn runs out; the red wedge is the time still left.
export function RoomClock({ secs, low = false, size = 26 }) {
  const id = useId().replace(/:/g, '');
  const s = Math.max(0, Math.min(60, Number(secs) || 0));
  const angle = -s * 6; // 0 = twelve o'clock
  const r = 9.2;
  const a = (angle - 90) * Math.PI / 180;
  const x = 16 + r * Math.cos(a);
  const y = 16 + r * Math.sin(a);
  const large = s > 30 ? 1 : 0;
  const wedge = s > 0 && s < 60 ? `M16 16 L16 ${16 - r} A${r} ${r} 0 ${large} 0 ${x.toFixed(2)} ${y.toFixed(2)} Z` : null;
  return (
    <svg className={`room-clock${low ? ' is-low' : ''}`} viewBox="0 0 32 32" width={size} height={size} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`rcb${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" style={{ stopColor: 'color-mix(in srgb, var(--brass) 55%, var(--ink))' }} />
          <stop offset="0.45" style={{ stopColor: 'var(--brass)' }} />
          <stop offset="1" style={{ stopColor: 'color-mix(in srgb, var(--brass-deep) 70%, var(--edge))' }} />
        </linearGradient>
        <radialGradient id={`rcd${id}`} cx="0.4" cy="0.35" r="0.75">
          <stop offset="0" style={{ stopColor: 'var(--ink)' }} />
          <stop offset="1" style={{ stopColor: 'color-mix(in srgb, var(--ink) 78%, var(--brass-deep))' }} />
        </radialGradient>
      </defs>
      <ellipse cx="17" cy="18.2" rx="14" ry="13" fill="color-mix(in srgb, var(--edge) 35%, transparent)" />
      <rect x="13.5" y="0.6" width="5" height="3.4" rx="1" fill={`url(#rcb${id})`} />
      <circle cx="16" cy="16.6" r="14" fill={`url(#rcb${id})`} />
      <circle cx="16" cy="16" r="11.4" fill={`url(#rcd${id})`} />
      <circle cx="16" cy="16" r="11.4" fill="none" stroke="color-mix(in srgb, var(--edge) 35%, transparent)" strokeWidth="1" />
      {wedge && <path d={wedge} className="room-clock-wedge" />}
      {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(i => (
        <line key={i} x1="16" y1={i % 3 ? 5.8 : 5.2} x2="16" y2="7.3" stroke="var(--edge)" strokeWidth={i % 3 ? 0.7 : 1.3} transform={`rotate(${i * 30} 16 16)`} />
      ))}
      <g className="room-clock-hand" style={{ transform: `rotate(${angle}deg)` }}>
        <path d="M16 17.8 L15.2 16 L16 6.2 L16.8 16 Z" fill="var(--edge)" />
      </g>
      <circle cx="16" cy="16" r="1.5" fill={`url(#rcb${id})`} stroke="var(--edge)" strokeWidth="0.5" />
      <ellipse cx="12" cy="10.5" rx="5" ry="2.4" transform="rotate(-35 12 10.5)" fill="var(--ink)" opacity="0.28" />
    </svg>
  );
}

// The win trophy: a cast brass cup on a small wooden plinth, lit from the top left.
export function ResultTrophy({ size = 76 }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg className="rr-trophy" viewBox="0 0 80 84" width={size} height={size * 84 / 80} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`tb${id}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" style={{ stopColor: 'color-mix(in srgb, var(--brass-deep) 70%, var(--edge))' }} />
          <stop offset="0.18" style={{ stopColor: 'color-mix(in srgb, var(--brass) 50%, var(--ink))' }} />
          <stop offset="0.34" style={{ stopColor: 'var(--brass)' }} />
          <stop offset="0.7" style={{ stopColor: 'var(--brass-deep)' }} />
          <stop offset="1" style={{ stopColor: 'color-mix(in srgb, var(--brass-deep) 55%, var(--edge))' }} />
        </linearGradient>
        <linearGradient id={`tw${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: 'color-mix(in srgb, var(--rl-c-wood) 85%, var(--ink))' }} />
          <stop offset="1" style={{ stopColor: 'color-mix(in srgb, var(--rl-c-wood-dark) 80%, var(--edge))' }} />
        </linearGradient>
      </defs>
      {/* shadow on the table */}
      <ellipse cx="43" cy="80" rx="30" ry="4" fill="url(#rl-contact)" />
      {/* plinth: top face, front with grain */}
      <path d="M18 66 H62 L64 70 H16 Z" fill={`url(#tw${id})`} />
      <rect x="16" y="70" width="48" height="10" rx="1.5" style={{ fill: 'var(--rl-c-wood-dark)' }} />
      <rect x="16" y="70" width="48" height="10" rx="1.5" fill="url(#rl-pat-grain)" opacity="0.8" />
      <rect x="16" y="70" width="48" height="10" rx="1.5" fill="url(#rl-sheen)" />
      <rect x="31" y="73" width="18" height="4.5" rx="0.8" fill={`url(#tb${id})`} />
      {/* foot and stem */}
      <path d="M26 66 C26 61 31 59 34 58 H46 C49 59 54 61 54 66 Z" fill={`url(#tb${id})`} />
      <path d="M36 58 C37 53 38 50 37.5 46 H42.5 C42 50 43 53 44 58 Z" fill={`url(#tb${id})`} />
      <ellipse cx="40" cy="46" rx="6" ry="1.8" fill={`url(#tb${id})`} stroke="color-mix(in srgb, var(--edge) 25%, transparent)" strokeWidth="0.6" />
      {/* handles */}
      <path d="M21 14 C9 14 8 32 25 36" fill="none" stroke={`url(#tb${id})`} strokeWidth="4" strokeLinecap="round" />
      <path d="M59 14 C71 14 72 32 55 36" fill="none" stroke={`url(#tb${id})`} strokeWidth="4" strokeLinecap="round" />
      {/* cup */}
      <path d="M19 8 H61 V18 C61 33 52 45 40 45 C28 45 19 33 19 18 Z" fill={`url(#tb${id})`} />
      <ellipse cx="40" cy="8" rx="21" ry="3.2" style={{ fill: 'color-mix(in srgb, var(--brass-deep) 55%, var(--edge))' }} />
      <ellipse cx="40" cy="8" rx="21" ry="3.2" fill="none" style={{ stroke: 'color-mix(in srgb, var(--brass) 45%, var(--ink))' }} strokeWidth="1.2" />
      {/* specular band */}
      <path d="M25 13 C25 26 28 35 33 40" fill="none" stroke="var(--ink)" strokeOpacity="0.55" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M29.5 13 C29.5 22 31 28 33.5 32" fill="none" stroke="var(--ink)" strokeOpacity="0.25" strokeWidth="1.4" strokeLinecap="round" />
      {/* embossed star */}
      <path d="M40 17 l2.4 5 5.4.6-4 3.7 1.1 5.4L40 29l-4.9 2.7 1.1-5.4-4-3.7 5.4-.6z" style={{ fill: 'color-mix(in srgb, var(--brass-deep) 80%, var(--edge))' }} opacity="0.55" transform="translate(0.6 0.8)" />
      <path d="M40 17 l2.4 5 5.4.6-4 3.7 1.1 5.4L40 29l-4.9 2.7 1.1-5.4-4-3.7 5.4-.6z" style={{ fill: 'color-mix(in srgb, var(--brass) 70%, var(--ink))' }} />
    </svg>
  );
}

// A stamped brass medallion (stars over the trophy, and the hub's medal).
export function Medallion({ size = 22, className = '' }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg className={className} viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id={`md${id}`} cx="0.36" cy="0.3" r="0.8">
          <stop offset="0" style={{ stopColor: 'color-mix(in srgb, var(--brass) 45%, var(--ink))' }} />
          <stop offset="0.5" style={{ stopColor: 'var(--brass)' }} />
          <stop offset="1" style={{ stopColor: 'color-mix(in srgb, var(--brass-deep) 60%, var(--edge))' }} />
        </radialGradient>
      </defs>
      <circle cx="12.6" cy="13.2" r="10.6" fill="color-mix(in srgb, var(--edge) 35%, transparent)" />
      <circle cx="12" cy="12" r="10.6" fill={`url(#md${id})`} />
      <circle cx="12" cy="12" r="8.2" fill="none" stroke="color-mix(in srgb, var(--edge) 25%, transparent)" strokeWidth="0.8" />
      <circle cx="12" cy="12" r="10" fill="none" stroke="url(#rl-rim)" strokeWidth="1.2" />
      <path d="M12 5.6l1.8 3.8 4.1.5-3 2.8.8 4.1L12 14.8l-3.7 2 .8-4.1-3-2.8 4.1-.5z" style={{ fill: 'color-mix(in srgb, var(--brass-deep) 75%, var(--edge))' }} transform="translate(0.4 0.6)" opacity="0.6" />
      <path d="M12 5.6l1.8 3.8 4.1.5-3 2.8.8 4.1L12 14.8l-3.7 2 .8-4.1-3-2.8 4.1-.5z" style={{ fill: 'color-mix(in srgb, var(--brass) 65%, var(--ink))' }} />
    </svg>
  );
}

// Sets the table under the board and keeps the seats next to it. Writes two CSS variables on the
// room page: --room-table-top (where the table starts: under the header on upright screens, the
// whole page when the header is a side column) and --room-lift (how far the players strip and turn
// plaque move down so they sit on the board's top edge instead of across an empty gap). The board
// itself never moves, so nothing a board measures changes. Transforms only: no layout loop.
export function useTableFit(pageRef, headRef, boardRef) {
  useLayoutEffect(() => {
    const page = pageRef.current;
    const board = boardRef.current;
    const head = headRef.current;
    if (!page || !board || !head || typeof ResizeObserver === 'undefined') return undefined;
    let raf = 0;
    let watched = null;
    const measure = () => {
      raf = 0;
      const B = board.getBoundingClientRect();
      const H = head.getBoundingClientRect();
      const P = page.getBoundingClientRect();
      const side = H.right <= B.left + 1; // header is a left column (phone held sideways)
      const root = [...board.children].find(c => !c.classList.contains('fx-turn'));
      if (root && root !== watched) {
        if (watched) ro.unobserve(watched);
        ro.observe(root);
        watched = root;
      }
      let lift = 0;
      if (root && !side) lift = Math.max(0, Math.round(root.offsetTop));
      page.style.setProperty('--room-lift', `${lift}px`);
      page.style.setProperty('--room-table-top', side ? '0px' : `${Math.round(H.bottom - P.top + 6)}px`);
    };
    const schedule = () => { if (!raf) raf = requestAnimationFrame(measure); };
    const ro = new ResizeObserver(schedule);
    ro.observe(board);
    ro.observe(page);
    const mo = new MutationObserver(schedule);
    mo.observe(board, { childList: true });
    measure();
    return () => { ro.disconnect(); mo.disconnect(); if (raf) cancelAnimationFrame(raf); };
  }, [pageRef, headRef, boardRef]);
}
