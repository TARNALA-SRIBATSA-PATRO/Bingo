import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n';
import meta from './meta.js';
import { useViewSound } from '../../play/feel/sound';
import { withBuzz } from '../../play/feel/buzz';
import { useReal, Marble, spring, calm } from '../../play/real';
import './Board.css';

const FALLBACK = ['var(--brass)', 'var(--info)'];
const TONES = ['a', 'b', 'c', 'd'];
const BEADS = { a: 'var(--brass)', b: 'var(--info)', c: 'var(--ok)', d: 'var(--bad)' };
const STEP_MS = 170;

function say(entry, lang, vars) {
  const s = (entry && (entry[lang] || entry.en)) || '';
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k]))) : s;
}

// Fixed pebble spots (a golden-angle spiral) so a pebble never moves when another is added.
const SPOTS = Array.from({ length: 16 }, (_, i) => {
  const a = i * 2.39996 + 0.6;
  const r = i === 0 ? 0 : 15 + 22 * Math.sqrt(i / 15);
  return [50 + Math.cos(a) * r, 50 + Math.sin(a) * r];
});

// Where seed i of pit `slot` rests: the spiral plus a small jitter seeded by (slot, i), so heaps look
// tossed in by hand, not gridded, and a seed never moves when another is added.
const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const spot = (slot, i) => {
  const [x, y] = SPOTS[i];
  return [x + (hash(slot * 31 + i) - 0.5) * 9, y + (hash(slot * 17 + i * 5 + 3) - 0.5) * 9];
};

// Glass seeds heaped in a pit. The last `fresh` seeds drop in from above, one after the other.
const Pebbles = memo(function Pebbles({ count, max, r, fresh = 0, seed, sweep = false }) {
  const n = Math.min(count, max);
  const out = [];
  for (let i = 0; i < n; i++) {
    const [x, y] = spot(seed, i);
    const drop = fresh > 0 && i >= n - fresh;
    out.push(
      <Marble key={i} cx={x} cy={y} r={r} color={BEADS[TONES[(i + seed) % 4]]}
        className={drop ? (sweep ? 'mc-sweep' : 'rl-drop-in') : undefined}
        style={drop && !sweep ? { '--rl-from': '-34px', animationDelay: `${(i - (n - fresh)) * 70}ms` } : undefined} />,
    );
  }
  return <svg className="mc-seeds" viewBox="0 0 100 100" aria-hidden="true">{out}</svg>;
});

const reducedMotion = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('lite'));

export default function Board({ view, me, players = [], onMove, disabled = false }) {
  useViewSound(view, (p, n, s) => tableSounds(p, n, withBuzz(s)));
  useReal();
  const lang = useLang();
  const T = meta.text;
  const wrap = useRef(null);
  const [narrow, setNarrow] = useState(false);
  const [shown, setShown] = useState(() => (view?.pits ? view.pits.slice() : Array(14).fill(0)));
  const [anim, setAnim] = useState(null); // { slot, flash: [slots] }
  const prev = useRef(null);
  const timers = useRef([]);

  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);

  useEffect(() => {
    const el = wrap.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    // A phone held sideways is short and wide: lay the board out flat so it fits the height.
    const fit = () => setNarrow(el.clientWidth < 560 && !window.matchMedia?.('(orientation: landscape) and (max-height: 520px)').matches);
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    fit();
    return () => ro.disconnect();
  }, []);

  const key = view?.pits ? `${view.moves}|${view.pits.join(',')}` : '';
  useEffect(() => {
    if (!view?.pits) return undefined;
    const clear = () => { timers.current.forEach(clearTimeout); timers.current = []; };
    clear();
    const last = view.lastMove;
    const before = prev.current;
    prev.current = { moves: view.moves, pits: view.pits.slice() };
    if (!last || !before || before.moves !== view.moves - 1 || !last.path?.length || reducedMotion()) {
      setShown(view.pits.slice());
      setAnim(null);
      return clear;
    }
    const cur = before.pits.slice();
    cur[last.from] = 0;
    setShown(cur.slice());
    const step = Math.min(STEP_MS, Math.floor(2600 / last.path.length));
    let t = 140;
    last.path.forEach((slot) => {
      timers.current.push(setTimeout(() => {
        cur[slot] += 1;
        setShown(cur.slice());
        setAnim({ slot, flash: [] });
      }, t));
      t += step;
    });
    t += 80;
    const store = last.side === 0 ? 6 : 13;
    if (last.capture) {
      const { at, opp, amount } = last.capture;
      timers.current.push(setTimeout(() => setAnim({ slot: at, flash: [at, opp, store] }), t));
      t += 520;
      timers.current.push(setTimeout(() => {
        cur[store] += amount; cur[at] = 0; cur[opp] = 0;
        setShown(cur.slice());
        setAnim({ slot: -1, flash: [store], swept: amount + 1 });
      }, t));
      t += 380;
    }
    timers.current.push(setTimeout(() => { setShown(view.pits.slice()); setAnim(null); }, t));
    return clear;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // Captured seeds are swept from the two pits into the store: each slides across the board on a spring.
  const swept = anim?.swept || 0;
  useLayoutEffect(() => {
    if (!swept || calm() || !wrap.current) return;
    const cap = view?.lastMove?.capture;
    const store = wrap.current.querySelector('.mc-store.is-flash');
    if (!cap || !store) return;
    const seeds = [...store.querySelectorAll('.mc-sweep')];
    const svg = store.querySelector('.mc-seeds');
    const srect = svg.getBoundingClientRect();
    const k = Math.min(srect.width, srect.height) / 100;
    const sp = spring(240, 22);
    seeds.forEach((g, j) => {
      const from = wrap.current.querySelector(`.mc-pit[data-slot="${j === seeds.length - 1 ? cap.at : cap.opp}"]`);
      if (!from) return;
      const fr = from.getBoundingClientRect();
      const gr = g.getBoundingClientRect();
      const dx = (fr.left + fr.width / 2 - (gr.left + gr.width / 2)) / k;
      const dy = (fr.top + fr.height / 2 - (gr.top + gr.height / 2)) / k;
      g.style.transformBox = 'fill-box';
      g.animate([
        { transform: `translate(${dx}px, ${dy}px) scale(1.15)` },
        { transform: `translate(${dx * 0.45}px, ${dy * 0.45 - 6}px) scale(1.25)`, offset: 0.4 },
        { transform: 'none' },
      ], { duration: Math.max(460, sp.duration * 0.7), delay: j * 55, easing: sp.easing, fill: 'backwards' });
    });
  }, [swept]);

  if (!view || !Array.isArray(view.pits)) return null;

  const { phase, turn, lastMove: last } = view;
  const mySide = Math.max(0, view.players.indexOf(me));
  const oppSide = 1 - mySide;
  const animating = !!anim;
  const myTurn = phase === 'play' && turn === me && !disabled && !animating;
  const idOf = (side) => view.players[side];
  const nameOf = (side) => (idOf(side) === me ? say(T.you, lang) : byId[idOf(side)]?.name || '');
  const colorOf = (side) => byId[idOf(side)]?.color || FALLBACK[side];

  // One status line above the board.
  let status, tone = '';
  if (animating) status = say(T.sowing, lang);
  else if (phase === 'over') {
    if (view.left && view.left !== me) status = say(T.opponentLeft, lang, { name: byId[view.left]?.name || '' });
    else if (view.draw) status = say(T.drawMatch, lang);
    else if (view.winner === me) { status = say(T.youWin, lang); tone = 'good'; }
    else status = say(T.theyWin, lang, { name: byId[view.winner]?.name || '' });
  } else if (last?.auto) {
    status = say(T.timedOut, lang, { name: byId[last.by]?.name || '' });
  } else if (turn === me) {
    if (last?.extra && last.by === me) { status = say(T.extraYou, lang); tone = 'turn'; }
    else { status = say(T.yourTurn, lang); tone = 'turn'; }
  } else if (last?.extra && last.by === turn) {
    status = say(T.extraThem, lang, { name: byId[turn]?.name || '' });
  } else {
    status = say(byId[turn]?.isBot ? T.thinking : T.theirTurn, lang, { name: byId[turn]?.name || '' });
  }

  const showStatus = !animating && (!!last?.auto || (phase === 'play' && !!last?.extra && (turn === me ? last.by === me : last.by === turn)));

  // Grid cell of a slot. Horizontal: my row at the bottom, sowing left to right. Narrow screens turn the
  // board a quarter turn so my pits run down the left column and every pit stays large enough to tap.
  const place = (slot) => {
    const side = slot < 7 ? 0 : 1;
    const k = side === 0 ? slot : slot - 7;
    const mine = side === mySide;
    if (k === 6) return narrow ? (mine ? { r: 8, c: '1 / 3' } : { r: 1, c: '1 / 3' }) : (mine ? { r: '1 / 3', c: 8 } : { r: '1 / 3', c: 1 });
    if (narrow) return mine ? { r: 2 + k, c: 1 } : { r: 7 - k, c: 2 };
    return mine ? { r: 2, c: 2 + k } : { r: 1, c: 7 - k };
  };

  const items = [];
  for (let slot = 0; slot < 14; slot++) {
    const side = slot < 7 ? 0 : 1;
    const k = side === 0 ? slot : slot - 7;
    const n = shown[slot];
    const pos = place(slot);
    const style = { gridRow: pos.r, gridColumn: pos.c };
    const flash = anim?.flash?.includes(slot);
    const active = anim?.slot === slot;
    if (k === 6) {
      items.push(
        <div key={slot} className={`mc-store rl-pit ${side === mySide ? 'is-mine' : 'is-theirs'} ${flash ? 'is-flash' : ''} ${active ? 'is-active' : ''}`}
          style={{ ...style, '--mc-side': colorOf(side) }} role="img"
          aria-label={say(T.storeLabel, lang, { name: nameOf(side), n })}>
          <Pebbles count={n} max={14} r={8} seed={slot} sweep={!active && !!anim?.swept} fresh={active ? 1 : anim?.swept && flash ? anim.swept : 0} />
          <span className="mc-store-name rl-mat rl-brass rl-plaque">{nameOf(side)}</span>
          <span className="mc-store-n rl-engrave">{n}</span>
        </div>,
      );
      continue;
    }
    const mine = side === mySide;
    const canPlay = mine && myTurn && n > 0;
    const isFrom = !animating && last && last.from === slot;
    const cls = ['mc-pit', 'rl-pit', mine ? 'is-mine' : 'is-theirs', canPlay ? 'is-live' : '', n === 0 ? 'is-empty' : '',
      flash ? 'is-flash' : '', active ? 'is-active' : '', isFrom ? 'is-from' : ''].filter(Boolean).join(' ');
    items.push(
      <button key={slot} type="button" data-slot={slot} className={cls} style={{ ...style, '--mc-side': colorOf(side) }} disabled={!canPlay}
        aria-label={mine ? say(T.pitLabel, lang, { k: k + 1, n }) : say(T.theirPitLabel, lang, { name: nameOf(side), k: k + 1, n })}
        onClick={() => canPlay && onMove?.({ type: 'sow', pit: k })}>
        <Pebbles count={n} max={8} r={12} seed={slot} fresh={active ? 1 : 0} />
        {n > 8 && <span className="mc-badge">{n}</span>}
      </button>,
    );
  }

  return (
    <div className="mc" ref={wrap}>
      <div className={`mc-board rl-mat rl-wood rl-bevel-lg rl-edge rl-drop ${narrow ? 'is-narrow' : 'is-wide'} ${myTurn ? 'is-live' : ''}`} role="group" aria-label={say(T.boardLabel, lang)}>
                {/* The room shell already says whose turn it is; this pill only carries what the shell does not. */}
        <div className="mc-status" aria-live="polite">
          {showStatus && (
            <span className={`mc-turn ${tone ? `is-${tone}` : ''}`} style={{ '--mc-me': colorOf(mySide) }}>
              <span className="mc-turn-text">{status}</span>
            </span>
          )}
        </div>
        {items}
        {phase === 'over' && !animating && (
          <div className={`mc-result ${tone === 'good' ? 'is-good' : ''}`} aria-hidden="true"><span>{status}</span></div>
        )}
      </div>
    </div>
  );
}

// Sounds from what changed in the view (play/feel/sound.js).
function tableSounds(p, n, sound) {
  const m = n.lastMove;
  if (!m || (n.moves || 0) <= (p.moves || 0)) return;
  const k = Math.min(6, m.path?.length || 1);
  for (let i = 0; i < k; i++) setTimeout(() => sound('pick'), i * 70);
  const end = k * 70 + 60;
  if (m.capture) setTimeout(() => sound('capture'), end);
  if (m.extra) setTimeout(() => sound('goal'), end + (m.capture ? 200 : 0));
}
