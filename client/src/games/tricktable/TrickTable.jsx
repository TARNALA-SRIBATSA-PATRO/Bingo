// The card table shared by the Hearts and Spades boards: seats round a felt top, the trick in the
// middle, a score sheet, and the hand fanned across the bottom. Every card strip that can be
// tapped is at least 44 px wide (the hand folds into more rows when it has to); a first tap lifts
// a card, a second tap plays it.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import CardFace, { SuitIcon } from '../cards/CardFace.jsx';
import Fly, { FlipIn, tilt, useDealing } from '../cards/Fly.jsx';
import { useReal, calm } from '../../play/real';
import { useViewSound, useDealSound } from '../../play/feel/sound';
import { useDragPlay, whyNot, LEAD } from '../cards/handfx.js';
import { useStableBox } from '../../play/stableBox.js';
import './TrickTable.css';

// Seats clockwise from the viewer at the bottom.
const SLOTS = { 3: ['bottom', 'left', 'right'], 4: ['bottom', 'left', 'top', 'right'], 5: ['bottom', 'left', 'tl', 'tr', 'right'] };
const FROM = { bottom: [0, 60], left: [-70, 0], top: [0, -60], right: [70, 0], tl: [-60, -50], tr: [60, -50] };
const FALLBACK = ['var(--brass)', 'var(--info)', 'var(--ok)', 'var(--bad)', 'var(--ink-2)'];
const STRIP = 44;

export function say(entry, lang, vars) {
  const s = (entry && (entry[lang] || entry.en)) || '';
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k]))) : s;
}
export function cardNamer(T, lang) {
  return (c) => {
    const r = c.slice(0, -1);
    return say(T.cardName, lang, { rank: T.ranks[r] ? say(T.ranks[r], lang) : r, suit: say(T.suits[c.slice(-1)], lang) });
  };
}

function useNow(active) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return undefined;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

function useWidth(ref) {
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    setW(el.clientWidth);
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return w;
}

const SHORT = '(max-height: 500px)';
function useShort() {
  const [s, setS] = useState(() => typeof matchMedia !== 'undefined' && matchMedia(SHORT).matches);
  useEffect(() => {
    if (typeof matchMedia === 'undefined') return undefined;
    const m = matchMedia(SHORT);
    const f = () => setS(m.matches);
    f();
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, []);
  return s;
}

// Rows of cards whose visible strips are all at least 44 px.
export function fanLayout(n, width, short) {
  const W = Math.max(240, width || 340);
  const cw = Math.round(short ? 44 : Math.min(80, Math.max(52, W / 6)));
  const per = Math.max(1, Math.floor((W - cw - 4) / STRIP) + 1);
  const rows = Math.max(1, Math.ceil(n / per));
  const counts = [];
  let left = n;
  for (let r = 0; r < rows; r++) { const k = Math.ceil(left / (rows - r)); counts.push(k); left -= k; }
  const widest = Math.max(1, ...counts);
  const step = widest > 1 ? Math.min(cw + 6, (W - cw - 4) / (widest - 1)) : cw;
  return { cw, rows: counts, step };
}

const freshDeal = (v) => !v.tricks?.length && !v.trick?.length && !Object.values(v.passed || {}).some(Boolean) && !Object.values(v.bids || {}).some((b) => b != null);

function tableSounds(p, n, sound) {
  if (n.round !== p.round) { sound('deal'); return; }
  if (p.phase === 'pass' && n.phase === 'play') sound('pick'); // the passed cards arrive
  if ((n.tricks?.length || 0) > (p.tricks?.length || 0)) sound('trick');
  else if ((n.trick?.length || 0) > (p.trick?.length || 0)) sound('card');
}

// props:
//   seat(id) -> { sub: node, label: string, active: bool, done: bool }
//   hand: { mode: 'play' | 'select' | 'idle', selected: [ids], onSelect(card), onPlay(card),
//           legal: Set, marked: Set, hidden: number (cards shown face down) }
export default function TrickTable({
  view, me, players = [], T, lang, round, note, status, tone, timed, seat, hand: h, actions, sheet, won,
}) {
  const v = view || {};
  useViewSound(view, tableSounds);
  useDealSound(view, freshDeal);
  useReal();
  const bottomRef = useRef(null);
  useStableBox(bottomRef, v.round);
  const dealing = useDealing(v.round);
  const ids = Array.isArray(v.players) ? v.players : [];
  const n = SLOTS[ids.length] ? ids.length : 4;
  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  const name = (id) => (id === me ? say(T.you, lang) : byId[id]?.name || '');
  const color = (id) => byId[id]?.color || FALLBACK[Math.max(0, ids.indexOf(id)) % FALLBACK.length];
  const cardName = cardNamer(T, lang);

  const mine = ids.indexOf(me);
  const base = mine >= 0 ? mine : 0;
  const slotOf = {};
  ids.forEach((id, i) => { slotOf[id] = SLOTS[n][(i - base + n) % n]; });
  const bottomId = ids[base];
  const hand = Array.isArray(v.hand) && v.hand.length ? v.hand : Array.from({ length: h.hidden || 0 }, (_, i) => `?${i}`);
  const left = new Set(v.left || []);

  const now = useNow(Boolean(timed && v.deadline));
  const msLeft = v.deadline ? Math.max(0, v.deadline - now) : 0;
  const secs = Math.ceil(msLeft / 1000);

  const [lifted, setLifted] = useState(null);
  const handKey = hand.join(',');
  // With only one legal card it starts lifted, so a single tap plays it.
  const only = h.mode === 'play' && h.legal.size === 1 ? [...h.legal][0] : null;
  useEffect(() => { setLifted(only); }, [handKey, v.turn, v.phase, only]);

  const lastTrick = v.tricks?.length ? v.tricks[v.tricks.length - 1] : null;
  const [showLast, setShowLast] = useState(false);
  useEffect(() => { setShowLast(false); }, [v.round, v.tricks?.length, v.phase]);
  const canShowLast = Boolean(lastTrick && !actions && !sheet && v.phase === 'play' && T.lastTrick);
  // Why the last tapped card is not allowed, shown on the status line for a moment.
  const [why, setWhy] = useState(null);
  useEffect(() => { setWhy(null); }, [handKey, v.turn, v.phase]);
  useEffect(() => {
    if (!why) return undefined;
    const t = setTimeout(() => setWhy(null), 2600);
    return () => clearTimeout(t);
  }, [why]);
  const refuse = (c) => { setLifted(null); setWhy({ text: whyNot(c, hand, v.trick, lang), at: Date.now() }); };
  const drag = useDragPlay((c) => {
    if (h.mode !== 'play') return false;
    if (!h.legal.has(c)) { refuse(c); return false; }
    setLifted(null);
    h.onPlay(c);
    return true;
  });
  const tap = (c) => {
    if (h.mode === 'select') { h.onSelect(c); return; }
    if (h.mode !== 'play') return;
    if (!h.legal.has(c)) { refuse(c); return; }
    setWhy(null);
    if (lifted === c && h.legal.has(c)) { setLifted(null); h.onPlay(c); return; }
    setLifted(c);
  };

  const handRef = useRef(null);
  const width = useWidth(handRef);
  const short = useShort();
  const fan = fanLayout(hand.length, width, short);

  const chip = (id) => {
    const s = seat(id);
    return (
      <div
        key={id}
        className={`tt-seat rl-mat rl-wood-dark rl-bevel tt-at-${id === bottomId ? 'me' : slotOf[id]}${s.active ? ' is-turn' : ''}${left.has(id) ? ' is-left' : ''}`}
        style={{ '--seat': color(id) }}
        role="group"
        aria-label={`${name(id)}: ${s.label}`}
      >
        <span className="tt-avatar rl-disc" aria-hidden="true">{(name(id) || '?').trim().slice(0, 1).toUpperCase()}</span>
        <span className="tt-seat-main">
          <span className="tt-seat-name">{name(id)}</span>
          <span className="tt-seat-sub" aria-hidden="true">{left.has(id) ? <span className="tt-left-tag">{say(T.left, lang)}</span> : null}{s.sub}</span>
        </span>
        {v.dealer === id && <span className="tt-dealer rl-disc" title={say(T.dealer, lang)} aria-hidden="true">D</span>}
        {s.active && timed ? (
          <span className="tt-seat-timer" aria-hidden="true">
            <span key={`${v.deadline}`} className="tt-seat-timer-fill" style={{ animationDuration: `${msLeft}ms` }} />
          </span>
        ) : null}
      </div>
    );
  };

  const trick = Array.isArray(v.trick) ? v.trick : [];
  const winnerSlot = v.phase === 'trick' && v.trickWinner ? slotOf[v.trickWinner] : null;

  return (
    <div className={`tt-root tt-n${n}`} aria-label={say(T.boardLabel, lang)}>
      <div className="tt-head">
        <span className="tt-round">{round}</span>
        <span className="tt-note">{note}</span>
        {timed && v.deadline ? <span className={`tt-secs${secs <= 5 ? ' is-low' : ''}`} role="timer" aria-live="off">{say(T.secondsLeft, lang, { s: secs })}</span> : null}
        <p className={`tt-status${why ? ' tt-tone-bad' : tone ? ` tt-tone-${tone}` : ''}`} aria-live="polite">{why ? why.text : status}</p>
      </div>

      <div className="tt-table">
        <div className="tt-felt rl-mat rl-wood rl-frame" aria-hidden="true"><div className="tt-felt-in rl-mat rl-felt rl-surface" /></div>
        {ids.filter((id) => id !== bottomId).map(chip)}
        <div className={`tt-trick${winnerSlot ? ` to-${winnerSlot}` : ''}`} aria-live="polite">
          {trick.map((t, i) => {
            const slot = slotOf[t.p];
            const [fx, fy] = FROM[slot] || [0, 0];
            return (
              <span
                key={`${t.c}-${v.round}`}
                className={`tt-played tt-p-${slot}${v.phase === 'trick' && t.p === v.trickWinner ? ' is-win' : ''}`}
                style={{ rotate: `${tilt(t.c)}deg`, '--k': i, zIndex: i + 1 }}
                role="img"
                aria-label={`${name(t.p)}: ${cardName(t.c)}`}
              >
                <Fly dx={fx} dy={fy}><CardFace card={t.c} /></Fly>
                {i === 0 && v.phase === 'play' ? <span className="cf-lead" aria-hidden="true">{say(LEAD, lang)}</span> : null}
              </span>
            );
          })}
        </div>
        {actions}
        {sheet ? <div className="tt-sheet-wrap"><div className="tt-sheet rl-mat rl-paper rl-float">{sheet({ name, color })}</div></div> : null}
        {showLast && canShowLast ? (
          <div className="tt-sheet-wrap" onClick={() => setShowLast(false)}>
            <div className="tt-sheet rl-mat rl-paper rl-float">
              <span className="tt-sheet-title">{say(T.lastTrickBy, lang, { name: name(lastTrick.winner) })}</span>
              <div className="tt-last">
                {lastTrick.cards.map((x) => (
                  <span key={x.c} className={`tt-last-card${x.p === lastTrick.winner ? ' is-win' : ''}`} role="img" aria-label={`${name(x.p)}: ${cardName(x.c)}`}>
                    <CardFace card={x.c} />
                    <span className="tt-last-name" aria-hidden="true">{name(x.p)}</span>
                  </span>
                ))}
              </div>
            </div>
          </div>
        ) : null}
        {won && !calm() ? (
          <div className="tt-party" aria-hidden="true">
            {Array.from({ length: 24 }, (_, i) => <i key={i} style={{ left: `${(i * 41) % 100}%`, animationDelay: `${(i % 8) * 110}ms`, '--c': FALLBACK[i % 4] }} />)}
          </div>
        ) : null}
      </div>

      <div ref={bottomRef} className="tt-bottom">
        <div className="tt-me">
          {bottomId ? chip(bottomId) : null}
          {canShowLast ? (
            <button type="button" className="tt-btn tt-lastbtn rl-key" aria-pressed={showLast} onClick={() => setShowLast((s) => !s)}>{say(T.lastTrick, lang)}</button>
          ) : null}
        </div>
        <div ref={handRef} {...drag} className="tt-hand" style={{ '--card-w': `${fan.cw}px` }} role="group" aria-label={say(T.handLabel, lang)}>
          {fan.rows.map((count, r) => {
            const startIx = fan.rows.slice(0, r).reduce((a, b) => a + b, 0);
            const cards = hand.slice(startIx, startIx + count);
            return (
              <div key={r} className="tt-row" style={{ width: `${fan.cw + Math.max(0, count - 1) * fan.step}px` }}>
                {cards.map((c, i) => {
                  const down = c[0] === '?';
                  const d = i - (cards.length - 1) / 2;
                  const rot = d * Math.min(1.6, 8 / Math.max(1, cards.length - 1));
                  const up = h.mode === 'select' ? h.selected.includes(c) : lifted === c;
                  const legal = h.mode === 'play' && h.legal.has(c);
                  const dim = h.mode === 'play' && !h.legal.has(c);
                  const mark = h.marked?.has(c);
                  const label = down ? say(T.faceDown, lang) : dim ? say(T.cantPlay, lang, { card: cardName(c) }) : up && h.mode === 'play' ? say(T.playCard, lang, { card: cardName(c) }) : cardName(c);
                  const face = down ? <CardFace faceDown /> : <CardFace card={c} dim={dim} />;
                  return (
                    <button
                      key={`${v.round}-${c}`}
                      data-card={c}
                      type="button"
                      className={`tt-card${up ? ' is-up' : ''}${legal ? ' is-legal' : ''}${mark ? ' is-new' : ''}`}
                      style={{ left: `${i * fan.step}px`, zIndex: r * 30 + i + 1, '--i': startIx + i, '--rot': `${rot.toFixed(2)}deg`, '--dy': `${(Math.abs(d) * Math.abs(d) * 0.1).toFixed(1)}px` }}
                      onClick={() => tap(c)}
                      disabled={h.mode === 'idle' || down}
                      aria-pressed={up}
                      aria-label={label}
                    >
                      {dealing && !down ? <FlipIn delay={(startIx + i) * 30 + 300}>{face}</FlipIn> : face}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export { SuitIcon };
