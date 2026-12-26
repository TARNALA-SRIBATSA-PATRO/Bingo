import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n';
import CardFace, { SuitIcon } from '../cards/CardFace.jsx';
import Fly, { tilt, useDealing } from '../cards/Fly.jsx';
import { useReal } from '../../play/real';
import { useStableBox } from '../../play/stableBox.js';
import meta from './meta.js';
import { useViewSound, useDealSound } from '../../play/feel/sound';
import { useDragPlay, LEAD } from '../cards/handfx.js';
import RoundLog from '../cards/RoundLog.jsx';
import './Board.css';

// Seats clockwise from the viewer at the bottom. Trick cards slide in from their seat.
const SLOTS = ['bottom', 'left', 'top', 'right'];
const FROM = { bottom: [0, 60], left: [-70, 0], top: [0, -60], right: [70, 0] };
const FALLBACK_COLORS = ['var(--brass)', 'var(--info)', 'var(--ok)', 'var(--bad)'];

function say(entry, lang, vars) {
  const s = (entry && (entry[lang] || entry.en)) || '';
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k]))) : s;
}
const fmt = (n) => (Number.isFinite(n) ? (Math.round(n * 10) / 10).toFixed(1) : '0.0');

// The seconds counter ticks on its own, so the table (13 card faces) is not re-rendered four times a second.
function Secs({ deadline, label }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [deadline]);
  const secs = Math.ceil(Math.max(0, deadline - now) / 1000);
  return <span className={`cb-secs${secs <= 5 ? ' is-low' : ''}`} role="timer" aria-live="off">{label(secs)}</span>;
}

// Why a card cannot be played now (mirrors the rules; the server still decides).
function illegalWhy(card, hand, trick) {
  if (!trick.length) return null;
  const led = trick[0].c.slice(-1);
  const s = card.slice(-1);
  if (hand.some((c) => c.slice(-1) === led)) return s === led ? 'must-play-higher' : 'must-follow-suit';
  if (s === 'S') return 'must-overtrump';
  return trick.some((t) => t.c.slice(-1) === 'S') && led !== 'S' ? 'must-overtrump' : 'must-trump';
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

// Lay out the hand: one overlapping row when every card shows at least 44 px, else two rows.
function fanLayout(n, width, short) {
  const W = Math.max(240, width || 340);
  if (short) { // landscape phone: always one overlapping row, small cards
    const sw = Math.min(54, Math.max(40, W / 8));
    return { cw: Math.round(sw), rows: [n], step: n > 1 ? Math.min((W - sw) / (n - 1), sw + 6) : sw };
  }
  const cw = Math.round(Math.min(84, Math.max(52, W / 5.3)));
  const one = n > 1 ? (W - cw) / (n - 1) : cw;
  if (n <= 1 || one >= 44) return { cw, rows: [n], step: Math.min(one, cw + 6) };
  const top = Math.ceil(n / 2);
  const step = Math.min(cw + 6, (W - cw) / Math.max(1, top - 1));
  return { cw, rows: [top, n - top], step };
}

export default function Board({ view, me, players = [], onMove, disabled = false }) {
  const lang = useLang();
  const T = meta.text;
  const v = view || {};
  useViewSound(view, tableSounds);
  useDealSound(view, (x) => !x.tricks?.length && !x.trick?.length && !Object.values(x.bids || {}).some((b) => b != null));
  useReal();
  const bottomRef = useRef(null);
  useStableBox(bottomRef, v.round);
  const dealing = useDealing(v.round);
  const ids = Array.isArray(v.players) ? v.players : [];
  const phase = v.phase;
  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  const name = (id) => (id === me ? say(T.you, lang) : byId[id]?.name || '');
  const color = (id) => byId[id]?.color || FALLBACK_COLORS[Math.max(0, ids.indexOf(id))] || 'var(--ink-2)';
  const cardName = (c) => {
    const r = c.slice(0, -1);
    const s = c.slice(-1);
    return say(T.cardName, lang, { rank: T.ranks[r] ? say(T.ranks[r], lang) : r, suit: say(T.suits[s], lang) });
  };

  const mine = ids.indexOf(me);
  const base = mine >= 0 ? mine : 0;
  const seatOf = {};
  ids.forEach((id, i) => { seatOf[id] = SLOTS[(i - base + 4) % 4]; });
  const bottomId = ids[base];
  const hand = Array.isArray(v.hand) ? v.hand : [];
  const legal = new Set(v.legal || []);
  const myTurn = !!me && v.turn === me && !disabled;
  const left = new Set(v.left || []);

  const timed = (phase === 'bid' || phase === 'play') && !!v.deadline;
  // Read once per render; the seat bar is keyed by the deadline, so it starts with the right length.
  const msLeft = v.deadline ? Math.max(0, v.deadline - Date.now()) : 0;
  const maxBid = v.maxBid || 8;

  // Tap to lift, tap the lifted card again to play it.
  // A card that cannot be played does not lift; a short line says which rule stops it.
  const [lifted, setLifted] = useState(null);
  const [why, setWhy] = useState(null);
  const handKey = hand.join(',');
  useEffect(() => { setLifted(null); setWhy(null); }, [handKey, v.turn, phase]);
  useEffect(() => {
    if (!why) return undefined;
    const t = setTimeout(() => setWhy(null), 2600);
    return () => clearTimeout(t);
  }, [why]);
  const tapCard = (c) => {
    if (!myTurn || phase !== 'play') return;
    if (!legal.has(c)) { setLifted(null); setWhy({ code: illegalWhy(c, hand, v.trick || []) || 'must-follow-suit', at: Date.now() }); return; }
    setWhy(null);
    if (lifted === c) { setLifted(null); onMove?.({ type: 'play', card: c }); return; }
    setLifted(c);
  };
  const drag = useDragPlay((c) => {
    if (!myTurn || phase !== 'play') return false;
    if (!legal.has(c)) { tapCard(c); return false; }
    setLifted(null);
    onMove?.({ type: 'play', card: c });
    return true;
  });
  // Last trick: the four cards of the trick just taken, on request (good apps keep it one tap away).
  const [showLast, setShowLast] = useState(false);
  const tricksDone = Array.isArray(v.tricks) ? v.tricks : [];
  const lastTrick = tricksDone.length ? tricksDone[tricksDone.length - 1] : null;
  useEffect(() => { setShowLast(false); }, [tricksDone.length, v.round]);

  const handRef = useRef(null);
  const width = useWidth(handRef);
  const short = useShort();
  const fan = fanLayout(hand.length, width, short);

  // Status line.
  let status = '';
  let tone = '';
  if (phase === 'bid') status = v.turn === me ? say(T.yourBid, lang) : say(T.bidding, lang, { name: name(v.turn) });
  else if (phase === 'play') {
    if (v.turn === me && why) { status = say(meta.errors[why.code], lang); tone = 'bad'; }
    else if (v.turn === me) { status = say(v.trick?.length ? T.yourTurn : T.yourLead, lang); tone = 'brass'; }
    else status = say(T.theirTurn, lang, { name: name(v.turn) });
  } else if (phase === 'trick') {
    status = v.trickWinner === me ? say(T.trickToYou, lang) : say(T.trickTo, lang, { name: name(v.trickWinner) });
    tone = v.trickWinner === me ? 'ok' : '';
  } else if (phase === 'roundEnd') status = say(T.nextDeal, lang);
  else if (phase === 'over') {
    status = v.draw ? say(T.drawGame, lang) : v.winners?.[0] === me ? say(T.youWin, lang) : say(T.theyWin, lang, { name: name(v.winners?.[0]) });
    tone = 'brass';
  }

  const lastRound = v.history?.length ? v.history[v.history.length - 1] : null;
  const standings = [...ids].sort((a, b) => (v.scores?.[b] || 0) - (v.scores?.[a] || 0));

  const seatChip = (id) => {
    const bid = v.bids?.[id];
    const won = v.won?.[id] || 0;
    const active = v.turn === id && (phase === 'bid' || phase === 'play');
    const made = bid != null && won >= bid;
    return (
      <div
        key={id}
        className={`cb-seat rl-mat rl-wood-dark rl-bevel cb-seat-${seatOf[id]}${active ? ' is-turn' : ''}${left.has(id) ? ' is-left' : ''}${id === me ? ' is-me' : ''}`}
        style={{ '--seat': color(id) }}
        role="group"
        aria-label={say(T.seatLabel, lang, { name: name(id), bid: bid ?? '-', won, n: v.handCounts?.[id] ?? 0, pts: fmt(v.scores?.[id] || 0) })}
      >
        {id !== bottomId && (v.handCounts?.[id] || 0) > 0 && (
          <span className="cb-backs" aria-hidden="true">
            {(v.handCounts?.[id] || 0) > 0 && <CardFace faceDown size={22} className="cb-back b1" />}
            {(v.handCounts?.[id] || 0) > 1 && <CardFace faceDown size={22} className="cb-back b2" />}
            {(v.handCounts?.[id] || 0) > 2 && <CardFace faceDown size={22} className="cb-back b3" />}
            <span className="cb-count rl-mat rl-brass rl-plaque">{v.handCounts?.[id] || 0}</span>
          </span>
        )}
        <span className="cb-avatar rl-disc" aria-hidden="true">{(name(id) || '?').trim().slice(0, 1).toUpperCase()}</span>
        <span className="cb-seat-main">
          <span className="cb-seat-name"><span className="cb-name-text">{name(id)}</span></span>
          <span className="cb-seat-sub" aria-hidden="true">
            {left.has(id) ? <span className="cb-left-tag">{say(T.left, lang)}</span> : null}
            <span className={`cb-bid${bid == null ? ' is-wait' : made ? ' is-made' : ''}`}>
              {bid == null ? (active ? say(T.noCall, lang) : say(T.waitCall, lang)) : say(T.callWon, lang, { won, bid })}
            </span>
            <span className="cb-pts">{fmt(v.scores?.[id] || 0)}</span>
          </span>
        </span>
        {v.dealer === id && <span className="cb-dealer rl-disc rl-emboss" title={say(T.dealer, lang)} aria-hidden="true">D</span>}
        {active && timed ? (
          <span className="cb-seat-timer" aria-hidden="true">
            <span key={`${v.deadline}`} className="cb-seat-timer-fill" style={{ animationDuration: `${msLeft}ms` }} />
          </span>
        ) : null}
      </div>
    );
  };

  const trick = Array.isArray(v.trick) ? v.trick : [];
  const winnerSlot = phase === 'trick' && v.trickWinner ? seatOf[v.trickWinner] : null;

  return (
    <div className={`cb-root cb-phase-${phase || 'none'}`} aria-label={say(T.boardLabel, lang)}>
      <div className={`cb-top${lastTrick && phase === 'play' ? ' has-last' : ''}`}>
        <span className="cb-round">{say(T.round, lang, { n: v.round || 1, total: v.rounds || 1 })}</span>
        <span className="cb-trump" title={say(T.trumpNote, lang)}><SuitIcon suit="S" /><span className="cb-trump-text">{say(T.trumpNote, lang)}</span></span>
        {lastTrick && phase === 'play' ? (
          <button type="button" className={`cb-last-btn rl-key${showLast ? ' is-on' : ''}`} aria-pressed={showLast} onClick={() => setShowLast((x) => !x)}>{say(T.lastTrick, lang)}</button>
        ) : null}
        {timed ? <Secs deadline={v.deadline} label={(s) => say(T.secondsLeft, lang, { s })} /> : null}
      </div>
      <p className={`cb-status${tone ? ` cb-tone-${tone}` : ''}`} aria-live="polite">{status}</p>

      <div className="cb-table">
        <div className="cb-felt rl-mat rl-wood rl-frame" aria-hidden="true"><div className="cb-felt-in rl-mat rl-felt rl-surface"><span className="cb-felt-mark"><SuitIcon suit="S" /></span></div></div>
        {ids.filter((id) => id !== bottomId).map(seatChip)}
        <div className={`cb-trick${winnerSlot ? ` to-${winnerSlot}` : ''}`} aria-live="polite">
          {trick.map((t, i) => {
            const slot = seatOf[t.p];
            const [fx, fy] = FROM[slot] || [0, 0];
            return (
              <span
                key={`${t.c}-${v.round}`}
                className={`cb-played cb-at-${slot}${phase === 'trick' && t.p === v.trickWinner ? ' is-win' : ''}`}
                style={{ '--rz': `${tilt(t.c)}deg`, '--k': i, zIndex: i + 1 }}
                role="img"
                aria-label={`${name(t.p)}: ${cardName(t.c)}`}
              >
                <Fly dx={fx} dy={fy}><CardFace card={t.c} trump={t.c.slice(-1) === 'S'} className="cb-trick-card" /></Fly>
                {i === 0 && phase === 'play' ? <span className="cf-lead" aria-hidden="true">{say(LEAD, lang)}</span> : null}
              </span>
            );
          })}
        </div>

        {phase === 'bid' && v.turn === me && !disabled && (
          <div className={`cb-bids${maxBid > 8 ? ' is-wide' : ''}`} role="group" aria-label={say(T.yourBid, lang)}>
            {Array.from({ length: maxBid }, (_, k) => k + 1).map((n) => (
              <button key={n} type="button" className="cb-bid-btn rl-key rl-key-brass" onClick={() => onMove?.({ type: 'bid', n })} aria-label={say(T.bidButton, lang, { n })}>
                {n}
              </button>
            ))}
          </div>
        )}
        {showLast && lastTrick && phase === 'play' && (
          <button type="button" className="cb-lastview" onClick={() => setShowLast(false)} aria-label={say(T.lastTrickClose, lang)}>
            <span className="cb-lastview-title">{say(T.lastTrickBy, lang, { name: name(lastTrick.winner) })}</span>
            {lastTrick.cards.map((t, i) => (
              <span key={t.c} className={`cb-played cb-at-${seatOf[t.p]}${t.p === lastTrick.winner ? ' is-win' : ''}${i === 0 ? ' is-lead' : ''}`} style={{ '--rz': '0deg', zIndex: i + 1 }} role="img" aria-label={`${name(t.p)}: ${cardName(t.c)}`}>
                <CardFace card={t.c} trump={t.c.slice(-1) === 'S'} className="cb-trick-card" />
              </span>
            ))}
          </button>
        )}

        {phase === 'roundEnd' && lastRound && (
          <div className="cb-sheet-wrap">
            <div className="cb-sheet rl-mat rl-paper rl-float">
              <span className="cb-sheet-title">{say(T.roundOver, lang, { n: lastRound.round })}</span>
              <table className="cb-score-table">
                <thead><tr><th /><th>{say(T.calls, lang)}</th><th>{say(T.tricks, lang)}</th><th>{say(T.points, lang)}</th><th>{say(T.total, lang)}</th></tr></thead>
                <tbody>
                  {ids.map((id) => (
                    <tr key={id} style={{ '--seat': color(id) }}>
                      <td className="cb-td-name"><span className="cb-td-inner"><span className="cb-dot" aria-hidden="true" /><span className="cb-name-text">{name(id)}</span></span></td>
                      <td>{lastRound.bids[id]}</td>
                      <td>{lastRound.won[id]}</td>
                      <td className={lastRound.points[id] < 0 ? 'is-neg' : 'is-pos'}>{lastRound.points[id] > 0 ? '+' : ''}{fmt(lastRound.points[id])}</td>
                      <td className="cb-td-total">{fmt(v.scores?.[id] || 0)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {phase === 'over' && (
          <div className="cb-sheet-wrap">
            <div className="cb-sheet rl-mat rl-paper rl-float">
              <span className="cb-sheet-title">{say(T.finalScores, lang)}</span>
              <ol className="cb-standings">
                {standings.map((id, i) => (
                  <li key={id} className={(v.top || v.winners || []).includes(id) ? 'is-top' : ''} style={{ '--seat': color(id) }}>
                    <span className="cb-rank">{i + 1}</span>
                    <span className="cb-dot" aria-hidden="true" />
                    <span className="cb-name-text">{name(id)}</span>
                    <span className="cb-st-pts">{fmt(v.scores?.[id] || 0)}</span>
                  </li>
                ))}
              </ol>
              <RoundLog lang={lang} cols={ids.map(name)} rows={(v.history || []).map((h) => ids.map((id) => `${h.won[id]}/${h.bids[id]} ${h.points[id] > 0 ? '+' : ''}${fmt(h.points[id])}`))} />
            </div>
          </div>
        )}
      </div>

      <div ref={bottomRef} className="cb-bottom">
        {bottomId ? seatChip(bottomId) : null}
        <div
          ref={handRef}
          {...drag}
          className={`cb-hand${fan.rows.length > 1 ? ' is-two' : ''}${dealing ? ' is-dealing' : ''}`}
          style={{ '--card-w': `${fan.cw}px` }}
          role="group"
          aria-label={say(T.handLabel, lang)}
        >
          {fan.rows.map((count, r) => {
            const startIx = r === 0 ? 0 : fan.rows[0];
            const cards = hand.slice(startIx, startIx + count);
            const rowW = fan.cw + Math.max(0, count - 1) * fan.step;
            return (
              <div key={r} className={`cb-row cb-row-${r}`} style={{ width: `${rowW}px`, zIndex: r + 1 }}>
                {cards.map((c, i) => {
                  const nn = cards.length;
                  const mid = (nn - 1) / 2;
                  const d = i - mid;
                  const rot = d * Math.min(2.4, 12 / Math.max(1, nn - 1));
                  const dy = (d * d - mid * mid) * 0.2;
                  const canPlay = phase === 'play' && myTurn && legal.has(c);
                  const dim = phase === 'play' && myTurn && !legal.has(c);
                  const up = lifted === c;
                  return (
                    <button
                      key={`${v.round}-${c}`}
                      data-card={c}
                      type="button"
                      className={`cb-card rl-liftable${up ? ' is-up is-lifted' : ''}${canPlay ? ' is-legal' : ''}`}
                      style={{ left: `${i * fan.step}px`, zIndex: up ? 40 : i + 1, '--i': startIx + i, '--rot': `${rot.toFixed(2)}deg`, '--dy': `${dy.toFixed(1)}px` }}
                      onClick={() => tapCard(c)}
                      disabled={!myTurn || phase !== 'play'}
                      aria-pressed={up}
                      aria-label={dim ? say(T.cantPlay, lang, { card: cardName(c) }) : up ? say(T.playCard, lang, { card: cardName(c) }) : cardName(c)}
                    >
                      {/* The deal turn is pure CSS (compositor only): the face never remounts and React does
                          no work per card. The back is a sibling that is simply dropped when the deal ends. */}
                      <span className="cb-turn">
                        <CardFace card={c} dim={dim} trump={c.slice(-1) === 'S'} />
                        {dealing ? <span className="cb-turn-back"><CardFace faceDown /></span> : null}
                      </span>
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

// Sounds from what changed on the table (play/feel/sound.js).
function tableSounds(p, n, sound) {
  if (n.round !== p.round) { sound('deal'); return; }
  if ((n.tricks?.length || 0) > (p.tricks?.length || 0)) sound('trick');
  else if ((n.trick?.length || 0) > (p.trick?.length || 0)) sound('card');
}
