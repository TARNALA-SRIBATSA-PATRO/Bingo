import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n';
import CardFace from '../cards/CardFace.jsx';
import Fly, { FlipIn, tilt, useDealing, stackEdge } from '../cards/Fly.jsx';
import { useReal } from '../../play/real';
import meta from './meta.js';
import { useViewSound, useDealSound } from '../../play/feel/sound';
import { useDragPlay, whyNot } from '../cards/handfx.js';
import RoundLog from '../cards/RoundLog.jsx';
import { useStableBox } from '../../play/stableBox.js';
import './Board.css';

// Gadha table. You sit at the bottom; the others sit round the felt in seat order (the next player
// is on your left). The table is a grid, so seats, the trick and the set-aside pile never overlap:
//   wide:   tl top tr / left mid right          narrow portrait:  tl top tr / mid mid mid / left pile right
// Slots per number of opponents, clockwise from your left:
const SLOT_SETS = {
  1: ['top'],
  2: ['tl', 'tr'],
  3: ['left', 'top', 'right'],
  4: ['left', 'tl', 'tr', 'right'],
  5: ['left', 'tl', 'top', 'tr', 'right'],
};
// Where a card flies in from, per slot (px offsets from its resting place).
const FROM = { bottom: [0, 110], left: [-120, 0], right: [120, 0], top: [0, -90], tl: [-80, -80], tr: [80, -80] };
const FALLBACK_COLORS = ['var(--brass)', 'var(--info)', 'var(--ok)', 'var(--bad)', 'var(--ink-2)', 'var(--brass-deep)'];

function say(entry, lang, vars) {
  const s = (entry && (entry[lang] || entry.en)) || '';
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k]))) : s;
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

// Width of an element, kept current.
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

// True on a short (landscape phone) screen.
function useShort() {
  const q = '(max-height: 460px)';
  const [s, setS] = useState(() => typeof matchMedia !== 'undefined' && matchMedia(q).matches);
  useEffect(() => {
    if (typeof matchMedia === 'undefined') return undefined;
    const m = matchMedia(q);
    const f = () => setS(m.matches);
    f();
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, []);
  return s;
}

// Lay out the hand in overlapping rows: the fewest rows (up to 3) in which every card still shows
// at least 44 px. Landscape phones have little height, so they keep one row down to a 30 px strip
// (the card is still over 70 px tall) and use at most two rows of smaller cards. A picked-up pile
// can make a very long hand; then the last allowed row count is used and the cards overlap more.
export function fanLayout(n, width, short) {
  const W = Math.max(240, width || 340);
  const base = short ? Math.min(54, Math.max(40, W / 9)) : Math.min(84, Math.max(52, W / 5.3));
  const maxRows = short ? 2 : 3;
  const minStep = short ? 30 : 44;
  if (n <= 1) return { cw: Math.round(base), rows: [n], step: base };
  for (let r = 1; r <= maxRows; r++) {
    const cw = Math.round(short ? (r > 1 ? Math.max(40, base * 0.8) : base) : r === 3 ? Math.max(48, base * 0.86) : base);
    const per = Math.ceil(n / r);
    const step = per > 1 ? (W - cw) / (per - 1) : cw;
    if (step >= minStep || r === maxRows) {
      const rows = [];
      let left = n;
      for (let k = 0; k < r; k++) { const c = Math.min(per, left); if (c > 0) rows.push(c); left -= c; }
      return { cw, rows, step: Math.min(step, cw + 6) };
    }
  }
  return { cw: Math.round(base), rows: [n], step: 44 };
}

export default function Board({ view, me, players = [], onMove, disabled = false }) {
  const lang = useLang();
  const T = meta.text;
  const v = view || {};
  useViewSound(view, tableSounds);
  useDealSound(view, (x) => !x.tricksPlayed && !x.trick?.length);
  useReal();
  const dealing = useDealing(v.round);
  const ids = Array.isArray(v.players) ? v.players : [];
  const phase = v.phase;
  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  const name = (id) => (id === me ? say(T.you, lang) : byId[id]?.name || '');
  const color = (id) => byId[id]?.color || FALLBACK_COLORS[Math.max(0, ids.indexOf(id)) % FALLBACK_COLORS.length];
  const cardName = (c) => {
    const r = c.slice(0, -1);
    const s = c.slice(-1);
    return say(T.cardName, lang, { rank: T.ranks[r] ? say(T.ranks[r], lang) : r, suit: say(T.suits[s], lang) });
  };

  const mine = ids.indexOf(me);
  const base = mine >= 0 ? mine : 0;
  const bottomId = ids[base];
  const others = [];
  for (let k = 1; k < ids.length; k++) others.push(ids[(base + k) % ids.length]);
  const slots = SLOT_SETS[others.length] || SLOT_SETS[5];
  const slotOf = { [bottomId]: 'bottom' };
  others.forEach((id, i) => { slotOf[id] = slots[i] || 'top'; });

  const hand = Array.isArray(v.hand) ? v.hand : [];
  const legal = new Set(v.legal || []);
  const myTurn = !!me && v.turn === me && phase === 'play' && !disabled;
  const left = new Set(v.left || []);
  const out = Array.isArray(v.out) ? v.out : [];
  const trick = Array.isArray(v.trick) ? v.trick : [];
  const gone = Array.isArray(v.gone) ? v.gone : [];

  const timed = phase === 'play' && !!v.deadline;
  const now = useNow(timed);
  const msLeft = v.deadline ? Math.max(0, v.deadline - now) : 0;
  const secs = Math.ceil(msLeft / 1000);

  // Tap to lift, tap the lifted card again to play it.
  const [lifted, setLifted] = useState(null);
  const handKey = hand.join(',');
  useEffect(() => { setLifted(null); }, [handKey, v.turn, phase]);
  const [why, setWhy] = useState(null);
  useEffect(() => { setWhy(null); }, [handKey, v.turn, phase]);
  useEffect(() => {
    if (!why) return undefined;
    const t = setTimeout(() => setWhy(null), 2600);
    return () => clearTimeout(t);
  }, [why]);
  const refuse = (c) => { setLifted(null); setWhy({ text: whyNot(c, hand, trick, lang), at: Date.now() }); };
  const play = (c) => { setLifted(null); onMove?.({ type: 'play', card: c }); };
  const tapCard = (c) => {
    if (!myTurn) return;
    if (!legal.has(c)) { refuse(c); return; }
    setWhy(null);
    if (lifted === c) { play(c); return; }
    setLifted(c);
  };
  const drag = useDragPlay((c) => {
    if (!myTurn) return false;
    if (!legal.has(c)) { refuse(c); return false; }
    play(c);
    return true;
  });

  // Cards that just arrived in the hand (a thulla pick-up) slide in on their own.
  const prevHand = useRef(hand);
  const fresh = useMemo(() => {
    const before = new Set(prevHand.current);
    return dealing ? new Set() : new Set(hand.filter((c) => !before.has(c)));
  }, [handKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { prevHand.current = hand; }, [handKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const handRef = useRef(null);
  const bottomRef = useRef(null);
  useStableBox(bottomRef, v.round);
  const width = useWidth(handRef);
  const short = useShort();
  const fan = fanLayout(hand.length, width, short);

  // Where a resolved trick goes: the set-aside pile, or the hand of whoever picks it up.
  const trickRef = useRef(null);
  const pileRef = useRef(null);
  const seatRefs = useRef({});
  const [sweep, setSweep] = useState(null);
  const res = phase === 'trick' ? v.resolved : null;
  const sweepKey = res ? `${v.round}:${v.tricksPlayed}:${res.kind}:${res.to}` : '';
  useLayoutEffect(() => {
    if (!res) { setSweep(null); return; }
    const from = trickRef.current?.getBoundingClientRect();
    const toEl = res.kind === 'thulla' && res.to ? (res.to === bottomId && hand.length ? handRef.current : seatRefs.current[res.to]) : pileRef.current;
    const to = toEl?.getBoundingClientRect();
    if (!from || !to) { setSweep(null); return; }
    setSweep({
      x: Math.round(to.left + to.width / 2 - (from.left + from.width / 2)),
      y: Math.round(to.top + to.height / 2 - (from.top + from.height / 2)),
      pick: res.kind === 'thulla' && !!res.to,
    });
  }, [sweepKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Status line.
  let status = '';
  let tone = '';
  const ledSuit = trick.length ? trick[0].c.slice(-1) : null;
  if (phase === 'play') {
    if (v.turn === me) {
      tone = 'brass';
      if (!trick.length) status = say(v.first ? T.openAce : T.yourLead, lang);
      else if (hand.some((c) => c.slice(-1) === ledSuit)) status = say(T.yourFollow, lang);
      else if (v.safeTrick) status = say(T.safeCut, lang);
      else { status = say(T.yourCut, lang); tone = 'bad'; }
    } else if (out.includes(me)) { status = say(T.youSafe, lang); tone = 'ok'; }
    else status = say(T.theirTurn, lang, { name: name(v.turn) });
  } else if (phase === 'trick' && res) {
    if (res.kind === 'clear') status = (v.handCounts?.[res.to] || 0) > 0 ? say(res.to === me ? T.clearToYou : T.clearTo, lang, { name: name(res.to) }) : say(T.clearAside, lang);
    else if (res.to) { status = say(res.to === me ? T.thullaToYou : T.thullaTo, lang, { by: name(res.by), name: name(res.to), n: trick.length }); tone = 'bad'; }
    else status = say(T.thullaAside, lang, { by: name(res.by) });
  } else if (phase === 'roundEnd') {
    const g = v.history?.length ? v.history[v.history.length - 1].gadha : null;
    status = g ? (g === me ? say(T.youGadha, lang) : say(T.gadhaIs, lang, { name: name(g) })) : say(T.noGadha, lang);
    tone = g === me ? 'bad' : 'ok';
  } else if (phase === 'over') {
    const w = v.winners || [];
    status = v.draw ? say(T.drawGame, lang) : w.includes(me) ? say(T.youWin, lang) : say(T.theyWin, lang, { name: w.map(name).join(', ') });
    tone = 'brass';
  }

  // What happened to the previous trick, readable after the cards have gone.
  const lt = phase === 'play' ? v.lastTrick : null;
  const lastLine = !lt ? '' : lt.to ? say(T.lastPick, lang, { name: name(lt.to), n: lt.cards.length }) : say(T.lastAside, lang);

  const pts = (id) => v.gadha?.[id] || 0;
  const highIx = (() => {
    if (!trick.length) return -1;
    let best = 0;
    const rv = (c) => ({ J: 11, Q: 12, K: 13, A: 14 }[c.slice(0, -1)] || Number(c.slice(0, -1)));
    for (let i = 1; i < trick.length; i++) if (trick[i].c.slice(-1) === ledSuit && rv(trick[i].c) > rv(trick[best].c)) best = i;
    return best;
  })();

  const seatChip = (id) => {
    const slot = slotOf[id];
    const active = v.turn === id && phase === 'play';
    const n = v.handCounts?.[id] ?? 0;
    const safeAt = out.indexOf(id);
    const gone2 = left.has(id);
    return (
      <div
        key={id}
        ref={(el) => { seatRefs.current[id] = el; }}
        className={`gd-seat rl-mat rl-wood-dark rl-bevel gd-at-${slot}${active ? ' is-turn' : ''}${safeAt >= 0 ? ' is-safe' : ''}${gone2 ? ' is-left' : ''}${id === me ? ' is-me' : ''}`}
        style={{ '--seat': color(id) }}
        role="group"
        aria-label={say(T.seatLabel, lang, { name: name(id), n, pts: pts(id) })}
      >
        <span className="gd-avatar rl-disc" aria-hidden="true">{(name(id) || '?').trim().slice(0, 1).toUpperCase()}</span>
        <span className="gd-seat-main">
          <span className="gd-seat-name"><span className="gd-name-text">{name(id)}</span></span>
          <span className="gd-seat-sub" aria-hidden="true">
            {gone2 ? <span className="gd-left-tag">{say(T.left, lang)}</span>
              : safeAt >= 0 ? <span className="gd-safe-tag">{say(T.safeN, lang, { n: safeAt + 1 })}</span>
                : (
                  <span className="gd-count">
                    <span className="gd-mini-back"><CardFace faceDown size={13} /></span>
                    <span className="gd-count-n">{n}</span>
                  </span>
                )}
            <span className={`gd-pts${pts(id) ? ' has-pts' : ''}`} title={say(T.finalScores, lang)}>
              <span className="gd-pts-g">{say(T.gadha, lang).slice(0, 1)}</span>{pts(id)}
            </span>
          </span>
        </span>
        {v.dealer === id && <span className="gd-dealer rl-disc rl-emboss" title={say(T.dealer, lang)} aria-hidden="true">D</span>}
        {active && timed ? (
          <span className="gd-seat-timer" aria-hidden="true">
            <span key={`${v.deadline}`} className="gd-seat-timer-fill" style={{ animationDuration: `${msLeft}ms` }} />
          </span>
        ) : null}
      </div>
    );
  };

  const lastRound = v.history?.length ? v.history[v.history.length - 1] : null;
  const standings = [...ids].sort((a, b) => pts(a) - pts(b) || ids.indexOf(a) - ids.indexOf(b));
  const winners = new Set(v.winners || []);
  const sweepStyle = sweep ? { '--tx': `${sweep.x}px`, '--ty': `${sweep.y}px` } : undefined;

  return (
    <div className={`gd-root gd-phase-${phase || 'none'} gd-n${ids.length}`} aria-label={say(T.boardLabel, lang)}>
      <div className="gd-top">
        <span className="gd-round">{say(T.round, lang, { n: v.round || 1, total: v.rounds || 1 })}</span>
        <span className="gd-last">{lastLine}</span>
        {timed ? (
          <span className={`gd-secs${secs <= 5 ? ' is-low' : ''}`} role="timer" aria-live="off">{say(T.secondsLeft, lang, { s: secs })}</span>
        ) : null}
      </div>
      <p className={`gd-status${why ? ' gd-tone-bad' : tone ? ` gd-tone-${tone}` : ''}`} aria-live="polite">{why ? why.text : status}</p>

      <div className="gd-table">
        <div className="gd-felt rl-mat rl-wood rl-frame" aria-hidden="true"><div className="gd-felt-in rl-mat rl-felt rl-surface" /></div>
        <div className="gd-grid">
          {others.map(seatChip)}
          <div className="gd-mid">
            <div
              ref={trickRef}
              className={`gd-trick${sweep ? (sweep.pick ? ' is-pick' : ' is-aside') : ''}`}
              style={{ ...sweepStyle, '--n': Math.max(1, trick.length) }}
              aria-live="polite"
            >
              {trick.map((t, i) => {
                const [fx, fy] = FROM[slotOf[t.p]] || [0, 0];
                const cut = res?.kind === 'thulla' && i === trick.length - 1;
                const high = i === highIx && phase === 'trick';
                return (
                  <span
                    key={`${t.c}-${v.round}-${v.tricksPlayed}`}
                    className={`gd-played${cut ? ' is-cut' : ''}${high ? ' is-high' : ''}`}
                    style={{ '--rz': `${tilt(t.c, 5)}deg`, '--k': i, zIndex: i + 1, '--seat': color(t.p) }}
                    role="img"
                    aria-label={`${name(t.p)}: ${cardName(t.c)}`}
                  >
                    <Fly dx={fx} dy={fy}><CardFace card={t.c} className="gd-trick-card" /></Fly>
                    <span className="gd-tag rl-disc" aria-hidden="true">{(name(t.p) || '?').trim().slice(0, 1).toUpperCase()}</span>
                  </span>
                );
              })}
            </div>
          </div>
          <div className="gd-pile-cell">
            <div ref={pileRef} className={`gd-pile${gone.length ? '' : ' is-empty'}`} role="img" aria-label={say(T.asideLabel, lang, { n: gone.length })}>
              {gone.length ? (
                <span className="gd-pile-stack" style={{ boxShadow: stackEdge(gone.length) }}><CardFace faceDown className="gd-pile-card" /></span>
              ) : null}
              <span className="gd-pile-n rl-mat rl-brass rl-plaque">{gone.length}</span>
            </div>
            <span className="gd-pile-label">{say(T.aside, lang)}</span>
          </div>
        </div>
      </div>

      <div ref={bottomRef} className="gd-bottom">
        {bottomId ? seatChip(bottomId) : null}
        <div
          ref={handRef}
          {...drag}
          className={`gd-hand gd-rows-${fan.rows.length}`}
          style={{ '--card-w': `${fan.cw}px` }}
          role="group"
          aria-label={say(T.handLabel, lang)}
        >
          {fan.rows.map((count, r) => {
            const startIx = fan.rows.slice(0, r).reduce((a, b) => a + b, 0);
            const cards = hand.slice(startIx, startIx + count);
            const rowW = fan.cw + Math.max(0, count - 1) * fan.step;
            return (
              <div key={r} className={`gd-row gd-row-${r}`} style={{ width: `${rowW}px`, zIndex: r + 1 }}>
                {cards.map((c, i) => {
                  const nn = cards.length;
                  const mid = (nn - 1) / 2;
                  const d = i - mid;
                  const rot = d * Math.min(2.4, 12 / Math.max(1, nn - 1));
                  const dy = (d * d - mid * mid) * 0.2;
                  const canPlay = myTurn && legal.has(c);
                  const dim = myTurn && !legal.has(c);
                  const up = lifted === c;
                  return (
                    <button
                      key={`${v.round}-${c}`}
                      data-card={c}
                      type="button"
                      className={`gd-card rl-liftable${up ? ' is-up is-lifted' : ''}${canPlay ? ' is-legal' : ''}${fresh.has(c) ? ' is-new' : ''}`}
                      style={{ left: `${i * fan.step}px`, zIndex: up ? 40 : i + 1, '--i': startIx + i, '--rot': `${rot.toFixed(2)}deg`, '--dy': `${dy.toFixed(1)}px` }}
                      onClick={() => tapCard(c)}
                      disabled={!myTurn}
                      aria-pressed={up}
                      aria-label={dim ? say(T.cantPlay, lang, { card: cardName(c) }) : up ? say(T.playCard, lang, { card: cardName(c) }) : cardName(c)}
                    >
                      {dealing
                        ? <FlipIn delay={(startIx + i) * 34 + 320}><CardFace card={c} dim={dim} /></FlipIn>
                        : <CardFace card={c} dim={dim} />}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>

      {phase === 'roundEnd' && lastRound && (
        <div className="gd-sheet-wrap">
          <div className="gd-sheet rl-mat rl-paper rl-float">
            <span className="gd-sheet-title">{say(T.roundOver, lang, { n: lastRound.round })}</span>
            <ol className="gd-standings">
              {[...lastRound.order, ...(lastRound.gadha ? [lastRound.gadha] : [])].map((id, i) => (
                <li key={id} className={id === lastRound.gadha ? 'is-gadha' : ''} style={{ '--seat': color(id) }}>
                  <span className="gd-rank">{i + 1}</span>
                  <span className="gd-dot" aria-hidden="true" />
                  <span className="gd-name-text">{name(id)}</span>
                  <span className="gd-st-tag">{id === lastRound.gadha ? say(T.gadha, lang) : say(T.safe, lang)}</span>
                  <span className="gd-st-pts">{pts(id)}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}

      {phase === 'over' && (
        <div className="gd-sheet-wrap">
          <div className="gd-sheet rl-mat rl-paper rl-float">
            <span className="gd-sheet-title">{say(T.finalScores, lang)}</span>
            <ol className="gd-standings">
              {standings.map((id, i) => (
                <li key={id} className={`${winners.has(id) ? 'is-top' : ''}${left.has(id) ? ' is-left' : ''}`} style={{ '--seat': color(id) }}>
                  <span className="gd-rank">{i + 1}</span>
                  <span className="gd-dot" aria-hidden="true" />
                  <span className="gd-name-text">{name(id)}</span>
                  {left.has(id) ? <span className="gd-st-tag">{say(T.left, lang)}</span> : null}
                  <span className="gd-st-pts">{pts(id)}</span>
                </li>
              ))}
            </ol>
            <RoundLog lang={lang} cols={[say(T.gadha, lang)]} rows={(v.history || []).map((h) => [h.gadha ? name(h.gadha) : '-'])} />
          </div>
        </div>
      )}
    </div>
  );
}

// Sounds from what changed on the table (play/feel/sound.js).
function tableSounds(p, n, sound) {
  if (n.round !== p.round) { sound('deal'); return; }
  if (n.phase === 'trick' && p.phase !== 'trick') {
    sound(n.resolved?.kind === 'thulla' ? 'strike' : 'trick');
    return;
  }
  if (p.phase === 'trick' && n.phase !== 'trick' && n.lastTrick?.to) { sound('pick'); return; }
  if ((n.trick?.length || 0) > (p.trick?.length || 0)) sound('card');
}
