import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n';
import CardFace, { SuitIcon } from '../cards/CardFace.jsx';
import Fly, { FlipIn, tilt, stackEdge, useDealing } from '../cards/Fly.jsx'; // FlipIn: cards drawn mid-round
import { useReal, flipInPlace, calm } from '../../play/real';
import { useStableBox } from '../../play/stableBox.js';
import meta from './meta.js';
import { useViewSound, useDealSound } from '../../play/feel/sound';
import { useDragPlay } from '../cards/handfx.js';
import './Board.css';

const SUIT_ORDER = { S: 0, H: 1, C: 2, D: 3 };
const RV = { J: 11, Q: 12, K: 13, A: 14 };
const rankOf = (c) => c.slice(0, -1);
const suitOf = (c) => c.slice(-1);
const rv = (c) => RV[rankOf(c)] || Number(rankOf(c));
const sortHand = (cards) => cards.slice().sort((a, b) => SUIT_ORDER[suitOf(a)] - SUIT_ORDER[suitOf(b)] || rv(a) - rv(b));

function say(entry, lang, vars) {
  const s = (entry && (entry[lang] || entry.en)) || '';
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k]))) : s;
}

function cardName(card, lang, T) {
  const r = rankOf(card);
  const rank = (lang === 'hi' ? T.ranksHi[r] : T.ranks[r]) || r;
  return say(T.cardOf, lang, { rank, suit: say(T.suits[suitOf(card)], lang) });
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

// One overlapping row while every card keeps a 44 px tap slice, else two rows (same card width rule as the CSS).
function handRows(n, width) {
  const W = width || 340;
  const cw = Math.min(78, Math.max(46, W * 0.155));
  const one = n > 1 ? (W - cw) / (n - 1) : cw;
  if (n <= 1 || one >= 44 || cw + 44 * 2 > W) return [n];
  const top = Math.ceil(n / 2);
  return [top, n - top];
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

// The suit in force: a brass coin with the suit embossed. When an 8 changes it, the coin turns over.
function SuitCoin({ suit, label }) {
  const ref = useRef(null);
  const [shown, setShown] = useState(suit);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    flipInPlace(ref.current, { duration: 460, mid: () => setShown(suit) });
  }, [suit]);
  return (
    <span ref={ref} className="c8-suit rl-disc" role="img" aria-label={label}>
      <SuitIcon suit={shown} />
    </span>
  );
}

// A face-down card flying from the stock to an opponent's hand (their penalty or ordinary draw).
function Flight({ from, to, delay, onDone }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || calm() || !el.animate) { onDone(); return undefined; }
    const dx = to.x - from.x; const dy = to.y - from.y;
    const a = el.animate([
      { transform: 'translate(0, 0) rotate(-6deg) scale(1.15)', opacity: 1, offset: 0 },
      { transform: `translate(${dx * 0.55}px, ${dy * 0.55 - 26}px) rotate(8deg) scale(1.05)`, opacity: 1, offset: 0.55 },
      { transform: `translate(${dx}px, ${dy}px) rotate(0deg) scale(0.62)`, opacity: 0.2, offset: 1 },
    ], { duration: 520, delay, easing: 'cubic-bezier(0.3, 0.7, 0.4, 1)', fill: 'both' });
    a.finished.then(onDone, onDone);
    return () => a.cancel();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <span ref={ref} className="c8-flight" style={{ left: from.x, top: from.y }}><CardFace faceDown size={44} /></span>;
}

function DirArrow({ reversed }) {
  return (
    <svg className={`c8-dir${reversed ? ' is-rev' : ''}`} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 12a7 7 0 0 1 12-4.9" />
      <path d="M17.5 3.5v4.2h-4.2" />
      <path d="M19 12a7 7 0 0 1-12 4.9" />
      <path d="M6.5 20.5v-4.2h4.2" />
    </svg>
  );
}

export default function Board({ view, me, players = [], onMove, disabled = false, lastMove }) {
  const lang = useLang();
  const T = meta.text;
  const [sel, setSel] = useState(null);
  const [picking, setPicking] = useState(null);
  const handRef = useRef(null);
  const handW = useWidth(handRef);
  const seq = view?.lastMove?.seq ?? 0;
  const turn = view?.turn ?? null;
  useEffect(() => { setSel(null); setPicking(null); }, [seq, turn, view?.round]);
  useViewSound(view, tableSounds);
  useDealSound(view, (x) => !x.lastMove?.seq);
  const [why, setWhy] = useState(0);
  useEffect(() => { setWhy(0); }, [seq, turn]);
  useEffect(() => {
    if (!why) return undefined;
    const t = setTimeout(() => setWhy(0), 2600);
    return () => clearTimeout(t);
  }, [why]);
  const dropRef = useRef(null);
  const drag = useDragPlay((c) => dropRef.current?.(c) || false);
  useReal();
  const bottomRef = useRef(null);
  useStableBox(bottomRef, view?.round);
  const dealing = useDealing(view?.round);
  const rootRef = useRef(null);
  const [flights, setFlights] = useState([]);
  const prevCounts = useRef(null);
  useEffect(() => {
    const counts = view?.counts;
    if (!counts) return;
    const prev = prevCounts.current;
    prevCounts.current = { ...counts, round: view.round };
    if (!prev || prev.round !== view.round || calm()) return;
    const root = rootRef.current;
    const stock = root?.querySelector('.c8-stock .c8-stack');
    if (!stock) return;
    const sr = stock.getBoundingClientRect();
    const out = [];
    for (const id of Object.keys(counts)) {
      if (id === me) continue;
      const d = (counts[id] || 0) - (prev[id] || 0);
      const dest = root.querySelector(`[data-oid="${CSS.escape(id)}"] .c8-mini`);
      if (d <= 0 || !dest) continue;
      const dr = dest.getBoundingClientRect();
      if (!dr.width) continue;
      for (let k = 0; k < Math.min(d, 6); k++) out.push({ key: `${id}-${Date.now()}-${k}`, delay: k * 150, from: { x: sr.left + sr.width / 2 - 22, y: sr.top + sr.height / 2 - 31 }, to: { x: dr.left + dr.width / 2 - 22, y: dr.top + dr.height / 2 - 31 } });
    }
    if (out.length) setFlights((f) => f.concat(out));
  }, [view?.counts]); // eslint-disable-line react-hooks/exhaustive-deps
  const short = useShort();
  // Cards that just joined my hand (a draw or a penalty) arrive from the stock and turn over.
  const prevHand = useRef({ round: null, cards: [] });
  const [fresh, setFresh] = useState([]);
  const handNow = view?.hand;
  useEffect(() => {
    if (!handNow) return undefined;
    const prev = prevHand.current;
    const have = new Map();
    if (prev.round === view.round) for (const c of prev.cards) have.set(c, (have.get(c) || 0) + 1);
    const arrived = [];
    if (prev.round === view.round && prev.cards.length) {
      for (const c of handNow) { const k = have.get(c) || 0; if (k > 0) have.set(c, k - 1); else arrived.push(c); }
    }
    prevHand.current = { round: view.round, cards: handNow.slice() };
    if (!arrived.length) return undefined;
    setFresh(arrived);
    const t = setTimeout(() => setFresh([]), 1500);
    return () => clearTimeout(t);
  }, [handNow, view?.round]); // eslint-disable-line react-hooks/exhaustive-deps

  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  const hand = useMemo(() => sortHand(view?.hand || []), [view?.hand]);
  if (!view || !Array.isArray(view.players)) return null;

  const name = (id) => (id === me ? say(T.you, lang) : byId[id]?.name || '');
  const colorOf = (id) => byId[id]?.color || 'var(--brass)';
  const { phase } = view;
  const last = view.lastMove || lastMove || null;
  const myTurn = phase === 'play' && turn === me && !disabled;
  const playable = new Set(myTurn ? view.playable : []);
  const suitName = (s) => say(T.suits[s], lang);

  // Opponents in seating order starting after me.
  const mi = view.players.indexOf(me);
  const order = mi < 0 ? view.players : view.players.slice(mi + 1).concat(view.players.slice(0, mi));

  let status, tone = '';
  if (phase === 'over') {
    if (view.draw) status = say(T.drawMatch, lang);
    else if (view.winner === me) { status = say(T.youWin, lang); tone = 'good'; }
    else status = say(T.theyWin, lang, { name: name(view.winner) });
  } else if (phase === 'between') {
    status = view.roundWinner === me ? say(T.youWinRound, lang) : say(T.theyWinRound, lang, { name: name(view.roundWinner) });
    if (view.roundWinner === me) tone = 'good';
  } else if (turn === me) {
    status = view.pending > 0 ? say(view.options?.stack === 0 ? T.yourTurnPenaltyDraw : T.yourTurnPenalty, lang, { n: view.pending }) : view.drew ? say(T.yourTurnDrew, lang) : say(T.yourTurn, lang);
    tone = 'turn';
  } else {
    status = say(byId[turn]?.isBot ? T.thinking : T.theirTurn, lang, { name: name(turn) });
  }

  // One line describing what just happened.
  let note = null;
  if (phase === 'play' && last) {
    if (last.auto) note = say(T.timedOut, lang, { name: name(last.by) });
    else if (last.type === 'draw') {
      note = last.penalty ? say(T.didPenalty, lang, { name: name(last.by), n: last.count })
        : last.count === 1 ? say(T.didDrawOne, lang, { name: name(last.by) })
          : say(T.didDraw, lang, { name: name(last.by), n: last.count });
    } else if (last.type === 'pass') note = say(T.didPass, lang, { name: name(last.by) });
    else if (last.type === 'play' && rankOf(last.card) === '8') note = say(T.didSuit, lang, { name: name(last.by), suit: suitName(last.suit) });
    else if (last.type === 'play') note = say(T.didPlay, lang, { name: name(last.by) });
  }

  const WHY = lang === 'hi' ? 'रंग या अंक मिलाएँ, या 8 चलें।' : 'Match the suit or number, or play an 8.';
  dropRef.current = (card) => {
    if (!myTurn) return false;
    if (!playable.has(card)) { setSel(null); setWhy(Date.now()); return false; }
    setSel(null);
    if (rankOf(card) === '8') { setPicking(card); return false; }
    onMove?.({ type: 'play', card });
    return true;
  };
  const onCard = (card) => {
    if (!myTurn) return;
    if (!playable.has(card)) { setSel(null); setWhy(Date.now()); return; }
    setWhy(0);
    if (sel !== card) { setSel(card); return; }
    if (rankOf(card) === '8') { setPicking(card); return; }
    setSel(null);
    onMove?.({ type: 'play', card });
  };
  const chooseSuit = (suit) => {
    const card = picking;
    setPicking(null);
    setSel(null);
    if (card) onMove?.({ type: 'play', card, suit });
  };

  const remainingMs = view.deadline ? Math.max(0, view.deadline - Date.now()) : 0;
  const showTimer = phase === 'play' && !!view.deadline;
  const top = view.top;
  const fromMe = last?.type === 'play' && last.by === me;
  const n = hand.length;
  const rows = short ? [n] : handRows(n, handW);
  const style = { '--n': Math.max(1, n - 1), '--me': colorOf(me) };
  const summaryRows = view.players.map((id) => ({
    id,
    score: view.scores[id] ?? 0,
    left: view.reveal?.[id]?.length ?? view.counts[id] ?? 0,
  }));

  return (
    <div className="c8" ref={rootRef} style={style} role="group" aria-label={say(T.boardLabel, lang)}>
      <div className="c8-status" aria-live="polite">
        {view.rounds > 1 && <span className="c8-round">{say(T.round, lang, { n: view.round, total: view.rounds })}</span>}
        <span className={`c8-turn ${tone === 'turn' || tone === 'good' ? 'rl-mat rl-brass rl-plaque ' : ''}${tone ? `is-${tone}` : ''}`}>
          {phase === 'play' && <span className="c8-dot" style={{ background: colorOf(turn) }} />}
          <span className="c8-turn-text">{status}</span>
        </span>
      </div>
      <div className="c8-timer" aria-hidden="true">
        {showTimer && <span key={`${view.deadline}-${turn}`} style={{ animationDuration: `${remainingMs}ms`, background: colorOf(turn) }} />}
      </div>

      <div className="c8-opps">
        {order.filter((id) => id !== me).map((id) => {
          const count = view.counts[id] ?? 0;
          const active = phase === 'play' && turn === id;
          return (
            <div key={id} data-oid={id} className={`c8-opp rl-mat rl-wood-dark rl-bevel${active ? ' is-active' : ''}`} style={{ '--pc': colorOf(id) }}>
              <span className="c8-avatar rl-disc" aria-hidden="true">{(name(id) || '?').trim().slice(0, 1).toUpperCase()}</span>
              <span className="c8-opp-name">{name(id)}</span>
              <span className="c8-opp-row">
                <span className="c8-mini" aria-hidden="true">
                  <CardFace faceDown size={18} />
                  {count > 1 && <CardFace faceDown size={18} />}
                  {count > 2 && <CardFace faceDown size={18} />}
                </span>
                <span className="c8-opp-count" aria-label={count === 1 ? say(T.cardOne, lang) : say(T.cards, lang, { n: count })}>{count}</span>
                {view.scores[id] > 0 && view.rounds > 1 && <span className="c8-opp-score">{view.scores[id]}</span>}
              </span>
            </div>
          );
        })}
      </div>

      <div className="c8-table rl-mat rl-wood rl-frame">
       <div className="c8-felt rl-mat rl-felt rl-surface">
        {phase === 'play' ? (
          <>
            <button
              type="button"
              className={`c8-stock${view.canDraw && myTurn ? ' is-live' : ''}`}
              disabled={!(view.canDraw && myTurn)}
              onClick={() => onMove?.({ type: 'draw' })}
              aria-label={say(view.pending > 0 ? T.drawN : T.draw, lang, { n: view.pending })}
            >
              <span className="c8-stack" aria-hidden="true">
                <CardFace faceDown className="c8-pile" style={{ '--cf-sh': stackEdge(view.stockCount) }} />
              </span>
              <span className="c8-stock-label">{view.canDraw && myTurn ? say(view.pending > 0 ? T.drawN : T.draw, lang, { n: view.pending }) : ''}</span>
              <span className="c8-stock-n rl-mat rl-brass rl-plaque" aria-label={say(T.stock, lang, { n: view.stockCount })}>{view.stockCount}</span>
            </button>

            <div className="c8-discard" aria-label={say(T.discardTop, lang)}>
              {(view.recent || []).slice(0, -1).map((c, i, arr) => (
                <CardFace key={`u${i}-${c}`} card={c} className="c8-under" style={{ '--rot': `${(i - arr.length) * 9 - 4}deg`, '--dx': `${(i - arr.length) * 7}px` }} />
              ))}
              {top && (
                <span key={`${seq}-${top}`} className="c8-top" style={{ '--rz': `${tilt(`${top}${seq}`, 7)}deg` }}>
                  <Fly dx={0} dy={seq ? (fromMe ? 120 : -140) : 0}><CardFace card={top} /></Fly>
                </span>
              )}
              {view.pending > 0 && <span className="c8-pending" aria-hidden="true">+{view.pending}</span>}
            </div>

            <div className="c8-side">
              <SuitCoin suit={view.suit} label={say(T.suitNow, lang, { suit: suitName(view.suit) })} />
              {view.options?.power === 1 && view.players.length > 2 && (
                <span role="img" aria-label={say(view.dir === 1 ? T.reverse : T.reversed, lang)}><DirArrow reversed={view.dir === -1} /></span>
              )}
            </div>
          </>
        ) : (
          <div className="c8-summary rl-mat rl-paper rl-float">
            {phase === 'between' && <span className="c8-sum-head">{view.blocked ? say(T.blocked, lang) : say(T.pointsGained, lang, { pts: view.roundPoints })}</span>}
            {phase === 'over' && view.left?.length > 0 && (
              <span className="c8-sum-head">{say(T.opponentLeft, lang, { name: name(view.left[view.left.length - 1]) })}</span>
            )}
            <ul className="c8-sum-list">
              {summaryRows.map((r) => (
                <li key={r.id} className={r.id === view.roundWinner ? 'is-win' : ''}>
                  <span className="c8-dot" style={{ background: colorOf(r.id) }} />
                  <span className="c8-sum-name">{name(r.id)}</span>
                  <span className="c8-sum-left">{r.left > 0 ? say(T.left, lang, { n: r.left }) : ''}</span>
                  <span className="c8-sum-score">{r.score}</span>
                </li>
              ))}
            </ul>
            {phase === 'between' && <span className="c8-sum-foot">{say(T.nextRound, lang)}</span>}
          </div>
        )}
       </div>
      </div>

      <div className={`c8-note${why ? ' is-why' : ''}`} aria-live="polite">{why ? WHY : note}</div>

      <div ref={bottomRef} className="c8-mine">
        <div className="c8-actions">
          {myTurn && view.canPass ? (
            <button type="button" className="c8-btn rl-key rl-key-brass" onClick={() => onMove?.({ type: 'pass' })}>{say(T.pass, lang)}</button>
          ) : <span className="c8-hand-label">{phase === 'play' && n > 0 ? `${say(T.handLabel, lang)} · ${n}` : ''}</span>}
        </div>
        {phase === 'play' && (
          <div ref={handRef} {...drag} className={`c8-hand${rows.length > 1 ? ' is-two' : ''}${dealing ? ' is-dealing' : ''}`} style={style} role="group" aria-label={say(T.handLabel, lang)}>
            {rows.map((count, r) => {
              const start = r === 0 ? 0 : rows[0];
              return (
                <div key={r} className={`c8-row c8-row-${r}`} style={{ '--n': Math.max(1, count - 1) }}>
                  {hand.slice(start, start + count).map((card, ci) => {
                    const can = playable.has(card);
                    const rn = count;
                    const rmid = (rn - 1) / 2;
                    const rd = ci - rmid;
                    const rot = rd * Math.min(2.2, 11 / Math.max(1, rn - 1));
                    const dy = (rd * rd - rmid * rmid) * 0.16;
                    const arrivedAt = fresh.indexOf(card);
                    return (
                      <button
                        key={`${view.round}-${card}-${start + ci}`}
                        type="button"
                        data-card={card}
                        style={{ '--i': start + ci, '--rot': `${rot.toFixed(2)}deg`, '--dy': `${dy.toFixed(1)}px` }}
                        className={`c8-card rl-liftable${sel === card ? ' is-sel' : ''}${can ? ' is-ok' : ''}${myTurn && !can ? ' is-no' : ''}${view.drawnCard === card ? ' is-drawn' : ''}`}
                        disabled={!myTurn}
                        aria-disabled={!can}
                        onClick={() => onCard(card)}
                        aria-label={cardName(card, lang, T)}
                        aria-pressed={sel === card}
                      >
                        {dealing && arrivedAt < 0
                          // Deal turn in pure CSS (compositor only): no per-card React timers and no remount
                          // of the face when the deal ends; the back is a sibling that is simply dropped.
                          ? <span className="c8-turn"><CardFace card={card} wild={rankOf(card) === '8'} /><span className="c8-turn-back"><CardFace faceDown /></span></span>
                          : arrivedAt >= 0
                          ? <Fly dx={0} dy={-220} delay={arrivedAt * 170}><FlipIn delay={arrivedAt * 170 + 260}><CardFace card={card} wild={rankOf(card) === '8'} /></FlipIn></Fly>
                          : <span className="c8-turn"><CardFace card={card} wild={rankOf(card) === '8'} /></span>}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {flights.map((f) => <Flight key={f.key} from={f.from} to={f.to} delay={f.delay} onDone={() => setFlights((l) => l.filter((x) => x.key !== f.key))} />)}

      {picking && (
        <div className="c8-sheet-wrap" role="dialog" aria-label={say(T.pickSuit, lang)} onClick={() => setPicking(null)}>
          <div className="c8-sheet rl-mat rl-wood-dark rl-bevel rl-float" onClick={(e) => e.stopPropagation()}>
            <span className="c8-sheet-title">{say(T.pickSuit, lang)}</span>
            <div className="c8-suits">
              {['S', 'H', 'D', 'C'].map((s) => (
                <button key={s} type="button" className="c8-suit-btn rl-key" onClick={() => chooseSuit(s)} aria-label={suitName(s)}>
                  <SuitIcon suit={s} />
                  <span>{suitName(s)}</span>
                </button>
              ))}
            </div>
            <button type="button" className="c8-btn rl-key is-quiet" onClick={() => setPicking(null)}>{say(T.cancel, lang)}</button>
          </div>
        </div>
      )}
    </div>
  );
}

// Sounds from what changed on the table (play/feel/sound.js): 8s are wild, and with power cards on,
// 2 (draw two), Q (skip) and A (reverse) flip the play.
function tableSounds(p, n, sound) {
  if (n.round !== p.round) { sound('deal'); return; }
  const m = n.lastMove;
  if (!m || m.seq === p.lastMove?.seq) return;
  if (m.type === 'draw') sound('pick');
  else if (m.type === 'play') {
    const rank = String(m.card || '').slice(0, -1);
    sound(rank === '8' ? 'wild' : n.options?.power && ['2', 'Q', 'A'].includes(rank) ? 'flip' : 'card');
  }
}
