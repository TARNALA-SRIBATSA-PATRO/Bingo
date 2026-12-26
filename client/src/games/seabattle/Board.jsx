import { useEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n';
import { N, FLEET, shipCells, randomFleet } from '../../../../games/seabattle/index.js';
import meta from './meta.js';
import { useViewSound } from '../../play/feel/sound';
import { withBuzz } from '../../play/feel/buzz';
import { useReal, TexturePattern, Sphere } from '../../play/real';
import './Board.css';

function say(entry, lang, vars) {
  const s = (entry && (entry[lang] || entry.en)) || '';
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k]))) : s;
}

// Burst for a fresh hit: a sixteen-point star that blooms and fades.
const BURST = (() => {
  const pts = [];
  for (let i = 0; i < 16; i++) {
    const a = (Math.PI * 2 * i) / 16 - Math.PI / 2;
    const rad = i % 2 ? 1.9 : 4;
    pts.push(`${(5 + Math.cos(a) * rad).toFixed(2)},${(5 + Math.sin(a) * rad).toFixed(2)}`);
  }
  return pts.join(' ');
})();

// Two layers of wave lines, drifting in opposite directions.
const wavePath = (rows) => rows.map((y) => `M-20 ${y}${' q2.5 -1.5 5 0 t5 0'.repeat(14)}`).join('');
const WAVES_A = wavePath([9, 29, 49, 69, 89]);
const WAVES_B = wavePath([19, 39, 59, 79, 99]);

const KIND = { 5: 0, 4: 1, 2: 4 };
// Which of the five ships each entry is. The two 3-square ships are the cruiser, then the submarine.
const kindList = (ships) => { let t = 0; return ships.map((s) => (s.len === 3 ? 2 + (t++ % 2) : KIND[s.len])); };
const withKinds = (ships) => { const k = kindList(ships); return ships.map((s, i) => ({ ...s, k: k[i] })); };
const NAME_KEYS = ['carrier', 'battleship', 'cruiser', 'submarine', 'destroyer'];

// One shared set of definitions for the whole board: ship silhouettes (bow to the right, 10 units wide
// per square) and the sea gradient. Colours come from CSS variables set on the ship that uses them.
function SeaDefs() {
  return (
    <svg className="sb-defs" width="0" height="0" aria-hidden="true" focusable="false">
      <defs>
        <TexturePattern id="sb-grain" name="grain" tile={36} />
        <TexturePattern id="sb-brush" name="brush" tile={24} />
        <linearGradient id="sbSea" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className="sb-g0" />
          <stop offset="1" className="sb-g1" />
        </linearGradient>
        <g id="sbS0">
          <path className="sb-hull" d="M1.5 1.8H41Q48.4 2.2 49 5Q48.4 7.8 41 8.2H1.5Q.8 8.2 .8 7.4V2.6Q.8 1.8 1.5 1.8Z" />
          <rect className="sb-deck" x="3" y="2.8" width="42" height="4.4" rx="1" />
          <path className="sb-mark" d="M6 5H44" strokeDasharray="2.2 1.6" />
          <path className="sb-plane" d="M9 3.4V6.6M7.3 4.6H10.7M8.1 6.4H9.9M16 3.4V6.6M14.3 4.6H17.7M15.1 6.4H16.9M23 3.4V6.6M21.3 4.6H24.7M22.1 6.4H23.9" />
          <rect className="sb-acc sb-edge" x="30" y="1" width="7" height="2.4" rx=".8" />
          <rect className="sb-sheen" x="2" y="2" width="44" height="1" rx=".5" />
          <rect className="sb-plank" x="3" y="2.8" width="42" height="4.4" rx="1" fill="url(#sb-grain)" />
          <path className="sb-lit" d="M1.5 1.8H41Q48.4 2.2 49 5Q48.4 7.8 41 8.2H1.5Q.8 8.2 .8 7.4V2.6Q.8 1.8 1.5 1.8Z" fill="url(#rl-sheen)" />
          <path className="sb-gunwale" d="M1.6 2.1H41Q47.6 2.5 48.3 5" />
        </g>
        <g id="sbS1">
          <path className="sb-hull" d="M1.2 2.7H29L38.8 5L29 7.3H1.2Q.6 7.3 .6 6.7V3.3Q.6 2.7 1.2 2.7Z" />
          <rect className="sb-deck" x="3" y="3.5" width="26" height="3" rx=".8" />
          <path className="sb-barrel" d="M26 5H33.5M19 5H25.5M4.5 5H1.4" />
          <circle className="sb-gun" cx="26" cy="5" r="1.5" />
          <circle className="sb-gun" cx="19" cy="5" r="1.5" />
          <circle className="sb-gun" cx="4.8" cy="5" r="1.4" />
          <rect className="sb-acc sb-edge" x="11" y="3.9" width="5" height="2.2" rx=".6" />
          <circle className="sb-gun" cx="8.6" cy="5" r="1" />
          <rect className="sb-sheen" x="2" y="2.9" width="24" height=".8" rx=".4" />
          <rect className="sb-plank" x="3" y="3.5" width="26" height="3" rx=".8" fill="url(#sb-grain)" />
          <path className="sb-lit" d="M1.2 2.7H29L38.8 5L29 7.3H1.2Q.6 7.3 .6 6.7V3.3Q.6 2.7 1.2 2.7Z" fill="url(#rl-sheen)" />
          <path className="sb-gunwale" d="M1.4 3H29L37.6 5" />
        </g>
        <g id="sbS2">
          <path className="sb-hull" d="M1 3.1H21L29 5L21 6.9H1Z" />
          <rect className="sb-deck" x="2.4" y="3.8" width="17" height="2.4" rx=".7" />
          <path className="sb-barrel" d="M21 5H27M5 5H1.5" />
          <circle className="sb-gun" cx="21" cy="5" r="1.3" />
          <circle className="sb-gun" cx="5.2" cy="5" r="1.2" />
          <rect className="sb-acc sb-edge" x="10" y="4" width="4.5" height="2" rx=".6" />
          <circle className="sb-gun" cx="17" cy="5" r=".8" />
          <rect className="sb-plank" x="2.4" y="3.8" width="17" height="2.4" rx=".7" fill="url(#sb-grain)" />
          <path className="sb-lit" d="M1 3.1H21L29 5L21 6.9H1Z" fill="url(#rl-sheen)" />
          <path className="sb-gunwale" d="M1.2 3.4H21L27.6 5" />
        </g>
        <g id="sbS3">
          <path className="sb-hull sb-sub" d="M1.6 5Q1.6 3 5 3H24Q29 3 29 5Q29 7 24 7H5Q1.6 7 1.6 5Z" />
          <path className="sb-mark" d="M4 5H26" />
          <rect className="sb-acc sb-edge" x="12.5" y="3.9" width="6" height="2.2" rx="1.1" />
          <circle className="sb-gun" cx="15.5" cy="5" r=".55" />
          <rect className="sb-hull sb-sub" x="19" y="2.1" width="2.6" height="1" rx=".4" />
          <rect className="sb-hull sb-sub" x="19" y="6.9" width="2.6" height="1" rx=".4" />
          <circle className="sb-gun" cx="7" cy="5" r=".8" />
          <path className="sb-lit" d="M1.6 5Q1.6 3 5 3H24Q29 3 29 5Q29 7 24 7H5Q1.6 7 1.6 5Z" fill="url(#rl-dome)" />
          <path className="sb-gunwale" d="M3 4H25" />
        </g>
        <g id="sbS4">
          <path className="sb-hull" d="M1 3.4H12.5L19 5L12.5 6.6H1Z" />
          <rect className="sb-deck" x="2" y="4" width="9.5" height="2" rx=".6" />
          <path className="sb-barrel" d="M13 5H17.4M3.6 5H1.2" />
          <circle className="sb-gun" cx="13" cy="5" r="1" />
          <circle className="sb-gun" cx="3.8" cy="5" r=".8" />
          <rect className="sb-acc sb-edge" x="6.5" y="4.1" width="3.2" height="1.8" rx=".5" />
          <rect className="sb-plank" x="2" y="4" width="9.5" height="2" rx=".6" fill="url(#sb-grain)" />
          <path className="sb-lit" d="M1 3.4H12.5L19 5L12.5 6.6H1Z" fill="url(#rl-sheen)" />
          <path className="sb-gunwale" d="M1.2 3.7H12.5L17.6 5" />
        </g>
      </defs>
    </svg>
  );
}

function Ship({ s, cls }) {
  const tf = s.dir === 'h' ? `translate(${s.c * 10} ${s.r * 10})` : `translate(${s.c * 10 + 10} ${s.r * 10}) rotate(90)`;
  return (
    <g className={`sb-ship ${cls || ''}`} transform={tf}>
      <rect className="sb-wake" x="-0.8" y="0.9" width={s.len * 10 + 1.6} height="8.2" rx="4.1" />
      <use className="sb-ship-shadow" href={`#sbS${s.k}`} transform="translate(0.7 1.1)" />
      <use href={`#sbS${s.k}`} />
    </g>
  );
}

function Mark({ m, fresh }) {
  const x = m.c * 10, y = m.r * 10;
  if (m.res === 'miss') {
    return (
      <g className={`sb-miss ${fresh ? 'is-new' : ''}`} transform={`translate(${x} ${y})`}>
        <circle className="sb-ring r1" cx="5" cy="5" r="2" />
        <circle className="sb-ring r2" cx="5" cy="5" r="3.6" />
        {fresh && [[-3, -2.6], [3.2, -2.2], [-2.4, 3], [2.8, 3]].map(([dx, dy], i) => (
          <circle key={i} className="sb-drop" cx="5" cy="5" r="0.7" style={{ '--dx': `${dx}px`, '--dy': `${dy}px` }} />
        ))}
        <Peg color="var(--rl-c-paper)" cls="sb-peg-white" />
      </g>
    );
  }
  const sunk = m.res === 'sunk';
  return (
    <g className={`sb-hit ${sunk ? 'is-sunk' : ''} ${fresh ? 'is-new' : ''}`} transform={`translate(${x} ${y})`}>
      <circle className="sb-scorch" cx="5" cy="5" r="3.5" />
      {fresh && <polygon className="sb-boom" points={BURST} />}
      {fresh && <circle className="sb-boom-ring" cx="5" cy="5" r="3" />}
      <Peg color="var(--bad)" cls={sunk ? 'sb-peg-sunk' : 'sb-peg-red'} />
      {fresh && <circle className="sb-puff" cx="5.6" cy="3.6" r="1.2" />}
      {fresh && <circle className="sb-puff p2" cx="4.6" cy="3.2" r="0.9" />}
    </g>
  );
}

// A peg pushed into a hole: socket, a short shaft in shadow, and a round lit head.
function Peg({ color, cls }) {
  return (
    <g className={`sb-peg ${cls}`}>
      <circle className="sb-hole" cx="5" cy="5.2" r="2.6" />
      <ellipse cx="5.5" cy="6.1" rx="2.3" ry="1.6" fill="url(#rl-contact)" />
      <Sphere className="sb-peg-head" cx={5} cy={4.9} r={2} color={color} shadow={false} />
    </g>
  );
}

function Grid({ label, ships = [], sunk = [], markers = [], last, aim, ghost, onCell, onKey, placing, hold, sunkOwn, tabIndex, aria, waves = true, banner, cleared = [], survivors = [] }) {
  const ref = useRef(null);
  const drag = useRef(null);
  const cellAt = (e) => {
    // Measure the sea (the svg), not the wrapper: the wrapper also holds the label and banner,
    // so its box is taller than the grid and would shift the picked row downwards.
    const el = ref.current.querySelector(':scope > svg') || ref.current;
    const b = el.getBoundingClientRect();
    const bw = el.clientLeft || 0; // svg border
    const w = b.width - bw * 2, h = b.height - bw * 2;
    const c = Math.min(N - 1, Math.max(0, Math.floor(((e.clientX - b.left - bw) / w) * N)));
    const r = Math.min(N - 1, Math.max(0, Math.floor(((e.clientY - b.top - bw) / h) * N)));
    return { r, c };
  };
  const handlers = onCell ? {
    onPointerDown: (e) => {
      if (e.button > 0) return;
      const p = cellAt(e);
      drag.current = { start: p, moved: false };
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
      onCell('down', p);
    },
    onPointerMove: (e) => {
      const p = cellAt(e);
      const d = drag.current;
      if (d && (p.r !== d.start.r || p.c !== d.start.c)) d.moved = true;
      if (d || e.pointerType === 'mouse') onCell('move', p);
    },
    onPointerUp: (e) => {
      const p = cellAt(e);
      const d = drag.current;
      drag.current = null;
      onCell('up', p, d);
    },
    onPointerCancel: () => { drag.current = null; onCell('cancel'); },
    onPointerLeave: (e) => { if (e.pointerType === 'mouse' && !drag.current) onCell('leave'); },
  } : {};
  const lines = [];
  for (let i = 1; i < N; i++) lines.push(`M${i * 10} 0V100M0 ${i * 10}H100`);
  return (
    <div
      ref={ref}
      className={`sb-grid ${onCell ? 'is-live' : ''} ${placing ? 'is-placing' : ''}`}
      role="application"
      aria-label={aria}
      tabIndex={tabIndex}
      onKeyDown={onKey}
      {...handlers}
    >
      <svg viewBox="0 0 100 100" aria-hidden="true" preserveAspectRatio="none" className="rl-mat rl-water">
        <rect className="sb-sea" x="0" y="0" width="100" height="100" />
        {waves && (
          <>
            <path className="sb-wave wa" d={WAVES_A} />
            <path className="sb-wave wb" d={WAVES_B} />
          </>
        )}
        <path className="sb-lines" d={lines.join('')} />
        {ships.map((s) => <Ship key={`s${s.k}-${s.r}-${s.c}`} s={s} cls={sunkOwn?.has(`${s.len},${s.r},${s.c}`) ? 'is-down' : ''} />)}
        {sunk.map((s) => <Ship key={`u${s.r}-${s.c}`} s={s} cls="is-revealed" />)}
        {survivors.map((s) => <Ship key={`v${s.r}-${s.c}`} s={s} cls="is-survivor" />)}
        {cleared.map(([r, c]) => <circle key={`w${r}-${c}`} className="sb-clear" cx={c * 10 + 5} cy={r * 10 + 5} r="0.9" />)}
        {markers.map((m) => <Mark key={`${m.r}-${m.c}`} m={m} fresh={last && last.r === m.r && last.c === m.c} />)}
        {ghost && ghost.cells.map(([r, c], i) => (
          <rect key={`g${i}`} className={`sb-ghost ${ghost.ok ? 'ok' : 'bad'}`} x={c * 10 + 0.8} y={r * 10 + 0.8} width="8.4" height="8.4" rx="2" />
        ))}
        {ghost && ghost.ship && <Ship s={ghost.ship} cls={`is-ghost ${ghost.ok ? 'ok' : 'bad'}`} />}
        {aim && (
          <g className="sb-aim" transform={`translate(${aim.c * 10} ${aim.r * 10})`}>
            <g key={`${aim.r}-${aim.c}`} className="sb-reticle">
              <circle className="sb-aim-ring" cx="5" cy="5" r="3.3" />
              <path d="M5 0.4V2.6M5 7.4V9.6M0.4 5H2.6M7.4 5H9.6" />
              <circle className="sb-aim-dot" cx="5" cy="5" r="0.7" />
            </g>
          </g>
        )}
      </svg>
      {banner}
      <span className="sb-label">{label}</span>
      {hold && <span className="sb-hold-tag" aria-hidden="true" />}
    </div>
  );
}

// Fleet tracker: the five silhouettes spread across the width in proportion to ship length. A sunk
// ship is dimmed with a thin red strike line and a scorch; the silhouette stays readable.
function Fleet({ title, down, names, count }) {
  return (
    <div className="sb-fleet" role="img" aria-label={`${title}: ${count}. ${FLEET.map((_, k) => `${names[k]} ${down[k] ? '-' : '+'}`).join(', ')}`}>
      <span className="sb-fleet-head"><span className="sb-fleet-title">{title}</span><span className="sb-fleet-count">{count}</span></span>
      <span className="sb-fleet-ships">
        {FLEET.map((len, k) => (
          <svg key={k} className={`sb-fl ${down[k] ? 'is-down' : ''}`} viewBox={`0 0 ${len * 10} 10`} style={{ flexGrow: len }} aria-hidden="true">
            <g className="sb-ship"><use href={`#sbS${k}`} /></g>
            {down[k] && <circle className="sb-fl-scorch" cx={len * 5} cy="5" r="3.6" />}
            {down[k] && <path className="sb-fl-x" d={`M2 9L${len * 10 - 2} 1`} />}
          </svg>
        ))}
      </span>
    </div>
  );
}
// down[k] for the enemy fleet, from the ships revealed as sunk (the two 3-square ships go cruiser, then submarine).
const foeDown = (sunkList) => { const d = [false, false, false, false, false]; kindList(sunkList).forEach((k) => { d[k] = true; }); return d; };
const ownDown = (ships, sunkSet) => { const d = [false, false, false, false, false]; const ks = kindList(ships); ships.forEach((s, i) => { if (sunkSet.has(`${s.len},${s.r},${s.c}`)) d[ks[i]] = true; }); return d; };

const keyOf = (s) => `${s.len},${s.r},${s.c}`;

// ---- placement helpers (local, mirrors the rules module) ----
function fits(draft, slot, ship, noTouch) {
  if (ship.dir === 'h' ? ship.c + ship.len > N : ship.r + ship.len > N) return false;
  if (ship.r < 0 || ship.c < 0 || ship.r >= N || ship.c >= N) return false;
  const mine = shipCells(ship);
  for (let i = 0; i < draft.length; i++) {
    const o = draft[i];
    if (!o || i === slot) continue;
    for (const [r, c] of shipCells(o)) {
      for (const [a, b] of mine) {
        if (a === r && b === c) return false;
        if (noTouch && Math.abs(a - r) <= 1 && Math.abs(b - c) <= 1) return false;
      }
    }
  }
  return true;
}
const clampShip = (len, dir, r, c) => ({
  len, dir,
  r: Math.max(0, Math.min(dir === 'v' ? N - len : N - 1, r)),
  c: Math.max(0, Math.min(dir === 'h' ? N - len : N - 1, c)),
});
const firstFree = (draft) => draft.findIndex((s) => !s);

export default function Board({ view, me, players = [], onMove, disabled = false }) {
  useViewSound(view, (p, n, s) => tableSounds(p, n, withBuzz(s), me));
  useReal();
  const lang = useLang();
  const T = meta.text;
  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  const shipName = (k) => say(T[NAME_KEYS[k]], lang);
  const name = (id) => (id === me ? say(T.you, lang) : byId[id]?.name || '');

  const [draft, setDraft] = useState(() => Array(FLEET.length).fill(null));
  const [hold, setHold] = useState({ slot: 0, dir: 'h' });
  const [hover, setHover] = useState(null);
  const [lastSlot, setLastSlot] = useState(null);
  const [aim, setAim] = useState(null);
  const [swap, setSwap] = useState(false);
  const sent = useRef(false);
  const pick = useRef(null); // picked up by this press (a tap keeps it held)

  const phase = view?.phase;
  const turn = view?.turn;
  const noTouch = !!view?.options?.noTouch;
  const iPlaced = !!(view && me && view.placed?.[me]);
  const myTurn = phase === 'play' && turn === me && !disabled;

  // While the opponent shoots, show my own waters so I can watch where their shots land (the
  // phones show one sea at a time); back to their waters a moment after my turn starts, so
  // their last shot stays readable. The inset button still swaps by hand at any time.
  const lastBy = view?.lastMove?.by;
  useEffect(() => {
    if (phase !== 'play' || !me) return undefined;
    if (turn !== me) {
      const t = setTimeout(() => setSwap(true), 900);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setSwap(false), lastBy && lastBy !== me ? 1300 : 0);
    return () => clearTimeout(t);
  }, [phase, turn, me, lastBy]);
  useEffect(() => { if (!myTurn) setAim(null); }, [myTurn]);
  useEffect(() => {
    if (phase === 'place' && !iPlaced) sent.current = false;
  }, [phase, iPlaced]);

  if (!view || !Array.isArray(view.players)) return null;

  const foe = view.players.find((p) => p !== me) || view.players[1];
  const spectator = !me;
  const placing = phase === 'place' && !iPlaced && !spectator && !disabled;
  const last = view.lastMove || null; // never the raw move prop: it has no result yet

  // ---------- placement ----------
  const holdShip = hold && hover ? clampShip(FLEET[hold.slot], hold.dir, hover.r, hover.c) : null;
  const holdOk = holdShip ? fits(draft, hold.slot, holdShip, noTouch) : false;
  const placedAll = draft.every(Boolean);

  const putDown = (p) => {
    if (!hold) return false;
    const ship = clampShip(FLEET[hold.slot], hold.dir, p.r, p.c);
    if (!fits(draft, hold.slot, ship, noTouch)) return false;
    const next = draft.slice();
    next[hold.slot] = ship;
    setDraft(next);
    setLastSlot(hold.slot);
    const nf = firstFree(next);
    setHold(nf >= 0 ? { slot: nf, dir: hold.dir } : null);
    return true;
  };

  const onPlaceCell = (kind, p, d) => {
    if (kind === 'leave' || kind === 'cancel') { if (kind === 'leave') setHover(null); return; }
    if (kind === 'move') { setHover(p); return; }
    if (kind === 'down') {
      setHover(p);
      pick.current = null;
      if (!hold) {
        const slot = draft.findIndex((s) => s && shipCells(s).some(([r, c]) => r === p.r && c === p.c));
        if (slot >= 0) {
          pick.current = p;
          setHold({ slot, dir: draft[slot].dir });
          const next = draft.slice(); next[slot] = null; setDraft(next);
        }
      }
      return;
    }
    if (kind === 'up') {
      const picked = pick.current; pick.current = null;
      if (!hold && !picked) return;
      if (picked && !(d && d.moved)) return; // a plain tap on a ship only picks it up
      // `hold` may be one render behind right after a pick-up; the drag case always has it set.
      putDown(p);
    }
  };

  const rotate = () => {
    if (hold) { setHold({ ...hold, dir: hold.dir === 'h' ? 'v' : 'h' }); return; }
    if (lastSlot === null || !draft[lastSlot]) return;
    const s = draft[lastSlot];
    const next = clampShip(s.len, s.dir === 'h' ? 'v' : 'h', s.r, s.c);
    if (!fits(draft, lastSlot, next, noTouch)) return;
    const d = draft.slice(); d[lastSlot] = next; setDraft(d);
  };
  const randomise = () => {
    setDraft(randomFleet(Math.random, noTouch));
    setHold(null); setLastSlot(null);
  };
  const clearAll = () => { setDraft(Array(FLEET.length).fill(null)); setHold({ slot: 0, dir: hold?.dir || 'h' }); setLastSlot(null); };
  const ready = () => {
    if (!placedAll || sent.current || disabled) return;
    sent.current = true;
    onMove?.({ type: 'place', ships: draft.map(({ len, r, c, dir }) => ({ len, r, c, dir })) });
  };
  const chipTap = (slot) => {
    if (draft[slot]) {
      const next = draft.slice(); const s = next[slot]; next[slot] = null; setDraft(next);
      setHold({ slot, dir: s.dir });
    } else setHold({ slot, dir: hold?.dir || 'h' });
  };

  // ---------- shooting ----------
  const shotsMine = view.shots?.[me] || [];
  const shotsFoe = view.shots?.[foe] || [];
  const fire = (p) => {
    if (!myTurn) return;
    if (shotsMine.some((s) => s.r === p.r && s.c === p.c)) return;
    setAim(null);
    onMove?.({ type: 'fire', r: p.r, c: p.c });
  };
  const onEnemyCell = (kind, p) => {
    if (kind !== 'up' || !myTurn) return;
    if (shotsMine.some((s) => s.r === p.r && s.c === p.c)) return;
    if (aim && aim.r === p.r && aim.c === p.c) fire(p); else setAim(p);
  };
  const onEnemyKey = (e) => {
    if (!myTurn) return;
    const d = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
    if (d) {
      e.preventDefault();
      const a = aim || { r: 4, c: 4 };
      setAim({ r: Math.max(0, Math.min(N - 1, a.r + d[0])), c: Math.max(0, Math.min(N - 1, a.c + d[1])) });
    } else if ((e.key === 'Enter' || e.key === ' ') && aim) { e.preventDefault(); fire(aim); }
  };
  const onPlaceKey = (e) => { if (e.key === 'r' || e.key === 'R') { e.preventDefault(); rotate(); } };

  // ---------- status ----------
  let status, tone = '';
  const cellName = (p) => say(T.cell, lang, { r: p.r + 1, c: p.c + 1 });
  if (phase === 'over') {
    if (view.left && view.left !== me) status = say(T.opponentLeft, lang, { name: name(view.left) });
    else if (view.forfeit) {
      if (view.forfeit === me) status = say(T.theyWinFf, lang);
      else { status = say(T.youWinFf, lang, { name: name(view.forfeit) }); tone = 'good'; }
    } else if (view.winner === me) { status = say(T.youWin, lang); tone = 'good'; }
    else status = say(T.theyWin, lang, { name: name(view.winner) });
  } else if (phase === 'place') {
    if (spectator) status = say(T.placeTitle, lang);
    else if (iPlaced) status = say(T.waitingFoe, lang, { name: name(foe) });
    else if (hold) status = holdShip && !holdOk ? say(T.placeBad, lang) : say(T.placeNamed, lang, { ship: shipName(hold.slot), len: FLEET[hold.slot] });
    else status = say(T.placeNone, lang);
  } else if (last?.auto && last.by !== me && turn === me) {
    status = say(T.timedOut, lang, { name: name(last.by) });
  } else if (turn === me) {
    if (aim) status = say(T.aimed, lang, { cell: cellName(aim) });
    else if (view.options?.salvo && view.shotsLeft > 0) status = say(T.salvoLeft, lang, { n: view.shotsLeft });
    else if (last && last.by === me && last.res !== 'miss' && !last.auto) status = say(T.shootAgain, lang);
    else status = say(T.yourTurn, lang);
    tone = 'turn';
  } else {
    status = say(byId[turn]?.isBot ? T.thinking : T.theirTurn, lang, { name: name(turn) });
  }
  let lastLine = '';
  if (phase === 'play' && last && !(turn === me && aim)) {
    const mine = last.by === me;
    if (last.res === 'miss') lastLine = mine ? say(T.youMiss, lang) : say(T.theyMiss, lang, { name: name(last.by) });
    else if (last.res === 'hit') lastLine = mine ? say(T.youHit, lang) : say(T.theyHit, lang, { name: name(last.by) });
    else {
      // Ship size: from the move, else from the sunk ship covering that cell, so the line never
      // shows a raw placeholder.
      const owner = mine ? foe : me;
      const hit = (view.sunk?.[owner] || []).find((s) => (s.dir === 'v' || s.v
        ? s.c === last.c && last.r >= s.r && last.r < s.r + s.len
        : s.r === last.r && last.c >= s.c && last.c < s.c + s.len));
      const len = last.len || hit?.len || '';
      lastLine = mine ? say(T.youSunk, lang, { len }) : say(T.theySunk, lang, { name: name(last.by), len });
    }
  }
  if (turn === me && status === say(T.shootAgain, lang)) lastLine = '';

  // ---------- grids ----------
  const sunkFoe = withKinds(view.sunk?.[foe] || []);
  const sunkOwnSet = new Set((view.sunk?.[me] || []).map(keyOf));
  const myShips = placing ? draft.map((s, i) => (s ? { ...s, k: i } : null)).filter(Boolean) : withKinds(view.myShips || []);
  const fleetGrid = (
    <Grid
      label={say(T.yourFleet, lang)}
      aria={`${say(T.boardLabel, lang)}: ${say(T.yourFleet, lang)}`}
      ships={myShips}
      sunkOwn={sunkOwnSet}
      markers={shotsFoe}
      last={last && last.by === foe ? last : null}
      ghost={placing && holdShip ? { cells: shipCells(holdShip), ok: holdOk, ship: { ...holdShip, k: hold.slot } } : null}
      onCell={placing ? onPlaceCell : null}
      onKey={placing ? onPlaceKey : undefined}
      tabIndex={placing ? 0 : -1}
      placing={placing}
    />
  );
  const iWon = phase === 'over' && (view.winner === me || (view.forfeit && view.forfeit !== me));
  const banner = phase === 'over' && !spectator && !(view.left && view.left !== me) ? (
    <span className={`sb-result ${iWon ? 'is-win' : 'is-lose'}`} aria-hidden="true">
      <svg viewBox="0 0 24 24"><path d={iWon ? 'M12 3L14.6 9L21 9.6L16.2 13.8L17.6 20L12 16.8L6.4 20L7.8 13.8L3 9.6L9.4 9L12 3Z' : 'M6 6L18 18M18 6L6 18'} /></svg>
      {say(iWon ? T.victory : T.defeat, lang)}
    </span>
  ) : null;
  // No-touch games: the water around a sunk ship cannot hold another ship, so mark it as cleared
  // (good apps do this so nobody wastes a shot there). Shots still allowed, just pointless.
  const cleared = [];
  if (noTouch && phase !== 'place') {
    const fired = new Set(shotsMine.map((x) => x.r * N + x.c));
    const seen = new Set();
    for (const sh of sunkFoe) {
      for (const [r, c] of shipCells(sh)) {
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
          const rr = r + dr, cc = c + dc, k = rr * N + cc;
          if (rr < 0 || cc < 0 || rr >= N || cc >= N || fired.has(k) || seen.has(k)) continue;
          if (sunkFoe.some((o) => shipCells(o).some(([a, b]) => a === rr && b === cc))) continue;
          seen.add(k); cleared.push([rr, cc]);
        }
      }
    }
  }
  // Game over: the enemy ships that were never found are shown faded where they were hiding.
  const foeEnd = phase === 'over' ? (view.endShips?.[foe] || []) : [];
  const survivors = withKinds(foeEnd).filter((x) => !sunkFoe.some((y) => y.r === x.r && y.c === x.c && y.len === x.len));
  const enemyGrid = (
    <Grid
      label={say(T.enemyWaters, lang)}
      aria={`${say(T.boardLabel, lang)}: ${say(T.enemyWaters, lang)}`}
      cleared={cleared}
      survivors={survivors}
      sunk={sunkFoe}
      markers={shotsMine}
      last={last && last.by === me ? last : null}
      aim={myTurn ? aim : null}
      banner={banner}
      onCell={myTurn ? onEnemyCell : null}
      onKey={myTurn ? onEnemyKey : undefined}
      tabIndex={myTurn ? 0 : -1}
    />
  );

  // Spectators see both waters as they stand (shots and sunk ships only).
  const specGrids = spectator ? view.players.map((p) => {
    const shooter = view.players.find((q) => q !== p);
    return (
      <Grid key={p} label={say(T.watersOf, lang, { name: byId[p]?.name || '' })} aria={say(T.watersOf, lang, { name: byId[p]?.name || '' })}
        sunk={withKinds(view.sunk?.[p] || [])} markers={view.shots?.[shooter] || []} tabIndex={-1} />
    );
  }) : null;

  const enemyHitMe = phase === 'play' && last && last.by === foe && last.res !== 'miss';
  const showFleetMain = phase === 'place' ? true : swap;

  const style = {
    '--sb-me': byId[me]?.color || 'var(--brass)',
    '--sb-foe': byId[foe]?.color || 'var(--bad)',
  };
  const classes = ['sb', `ph-${phase}`, showFleetMain ? 'main-fleet' : 'main-enemy', placing ? 'is-placing' : ''].filter(Boolean).join(' ');

  return (
    <div className={classes} style={style}>
      <SeaDefs />
      <div className="sb-head">
        <div className="sb-status" aria-live="polite">
          <span className={`sb-turn ${tone ? `is-${tone}` : ''}`}>{status}</span>
          {lastLine && <span className="sb-last">{lastLine}</span>}
        </div>
        {phase !== 'place' && !spectator && (
          <button
            type="button"
            className="sb-inset-btn"
            onClick={() => setSwap((v) => !v)}
            aria-label={swap ? say(T.swapBack, lang) : say(T.swap, lang)}
            aria-pressed={swap}
          >
            {enemyHitMe && <span key={shotsFoe.length} className="sb-flash" aria-hidden="true" />}
            <MiniMap fleet={!swap} ships={withKinds(view.myShips || [])} shotsFoe={shotsFoe} shotsMine={shotsMine} sunkFoe={sunkFoe} />
          </button>
        )}
      </div>

      {spectator ? (
        <div className="sb-spec">{specGrids}</div>
      ) : (
        <div className="sb-stage">
          <div className="sb-slot sb-slot-fleet">{fleetGrid}</div>
          <div className="sb-slot sb-slot-enemy">{enemyGrid}</div>
        </div>
      )}

      {placing && (
        <div className="sb-tray">
          <div className="sb-chips rl-mat rl-felt rl-recess">
            {FLEET.map((len, slot) => (
              <button
                key={slot}
                type="button"
                className={`sb-chip rl-liftable ${draft[slot] ? 'is-placed' : ''} ${hold?.slot === slot ? 'is-held is-lifted' : ''}`}
                aria-label={`${shipName(slot)} (${say(T.shipChip, lang, { len })})`}
                aria-pressed={hold?.slot === slot}
                onClick={() => chipTap(slot)}
              >
                <svg viewBox={`0 0 ${len * 10} 10`} style={{ width: `${len * 1.3}em` }} aria-hidden="true"><g className="sb-ship"><use href={`#sbS${slot}`} /></g></svg>
              </button>
            ))}
          </div>
          <div className="sb-actions">
            <button type="button" className="sb-btn rl-key" onClick={rotate}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.6-5.9M20 4v5h-5" /></svg>
              {say(T.rotate, lang)}
            </button>
            <button type="button" className="sb-btn rl-key" onClick={randomise}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="3" /><circle cx="9" cy="9" r="1.2" /><circle cx="15" cy="15" r="1.2" /><circle cx="15" cy="9" r="1.2" /><circle cx="9" cy="15" r="1.2" /></svg>
              {say(T.random, lang)}
            </button>
            <button type="button" className="sb-btn rl-key" onClick={clearAll} disabled={!draft.some(Boolean)}>{say(T.clear, lang)}</button>
            <button type="button" className="sb-btn sb-primary rl-key rl-key-brass" onClick={ready} disabled={!placedAll}>{say(T.ready, lang)}</button>
          </div>
        </div>
      )}

      {phase === 'play' && !spectator && (
        <div className="sb-tray">
          <div className="sb-fleets rl-mat rl-felt rl-recess">
            <Fleet title={say(T.enemyFleet, lang)} count={say(T.afloat, lang, { n: 5 - foeDown(sunkFoe).filter(Boolean).length, total: 5 })} down={foeDown(sunkFoe)} names={FLEET.map((_, k) => shipName(k))} />
            <Fleet title={say(T.yourFleet, lang)} count={say(T.afloat, lang, { n: 5 - ownDown(view.myShips || [], sunkOwnSet).filter(Boolean).length, total: 5 })} down={ownDown(view.myShips || [], sunkOwnSet)} names={FLEET.map((_, k) => shipName(k))} />
          </div>
          <div className="sb-actions">
            {swap && (
              <button type="button" className="sb-btn sb-back rl-key" onClick={() => setSwap(false)}>{say(T.backAttack, lang)}</button>
            )}
            <button type="button" className="sb-btn sb-primary sb-fire rl-key rl-key-brass" onClick={() => aim && fire(aim)} disabled={!myTurn || !aim}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7" /><path d="M12 2v5M12 17v5M2 12h5M17 12h5" /></svg>
              {say(T.fire, lang)}
            </button>
          </div>
        </div>
      )}
      {phase === 'over' && !spectator && (
        <div className="sb-tray">
          <div className="sb-fleets rl-mat rl-felt rl-recess">
            <Fleet title={say(T.enemyFleet, lang)} count={say(T.afloat, lang, { n: 5 - foeDown(sunkFoe).filter(Boolean).length, total: 5 })} down={foeDown(sunkFoe)} names={FLEET.map((_, k) => shipName(k))} />
            <Fleet title={say(T.yourFleet, lang)} count={say(T.afloat, lang, { n: 5 - ownDown(view.myShips || [], sunkOwnSet).filter(Boolean).length, total: 5 })} down={ownDown(view.myShips || [], sunkOwnSet)} names={FLEET.map((_, k) => shipName(k))} />
          </div>
        </div>
      )}
    </div>
  );
}

// Small version of the other grid, shown beside the status line on phones. Tap to swap.
function MiniMap({ fleet, ships = [], shotsFoe, shotsMine, sunkFoe }) {
  const marks = fleet ? shotsFoe : shotsMine;
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" className="sb-mini">
      <rect className="sb-sea" width="100" height="100" />
      {fleet ? ships.map((s, i) => <Ship key={i} s={s} />) : sunkFoe.map((s, i) => <Ship key={i} s={s} cls="is-revealed is-still" />)}
      {marks.map((m) => <Mark key={`${m.r}-${m.c}`} m={m} />)}
    </svg>
  );
}

// Sounds from what changed in the view (play/feel/sound.js).
function tableSounds(p, n, sound) {
  const placed = (v) => Object.values(v.placed || {}).filter(Boolean).length;
  if (placed(n) > placed(p)) sound('place');
  const shots = (v) => Object.values(v.shots || {}).reduce((a, l) => a + (l?.length || 0), 0);
  const m = n.lastMove;
  if (!m || shots(n) <= shots(p)) return;
  sound('strike');
  setTimeout(() => {
    if (m.res === 'miss') sound('splash');
    else if (m.res === 'sunk') { sound('explosion'); setTimeout(() => sound('capture'), 220); }
    else sound('explosion');
  }, 240);
}
