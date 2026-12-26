import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n';
import Fly, { tilt, stackEdge, useDealing } from '../cards/Fly.jsx';
import { useReal, flipInPlace, calm, landSquash } from '../../play/real';
import RushCard, { RushFlipIn, Motif } from './RushCard.jsx';
import meta from './meta.js';
import { useViewSound } from '../../play/feel/sound';
import { useStableBox } from '../../play/stableBox.js';
import './Board.css';

const COLORS = ['M', 'P', 'R', 'L'];
const ORDER = { M: 0, P: 1, R: 2, L: 3 };
const FACE_ORDER = '123456789SUDH';
const isWild = (c) => c === 'W' || c === 'T';
// Display order: colours together, numbers then actions; wilds at the right end.
const sortHand = (cards) => cards.slice().sort((a, b) => {
  if (isWild(a) || isWild(b)) return isWild(a) - isWild(b) || (a < b ? 1 : a > b ? -1 : 0);
  return ORDER[a[0]] - ORDER[b[0]] || FACE_ORDER.indexOf(a[1]) - FACE_ORDER.indexOf(b[1]);
});

function say(entry, lang, vars) {
  const s = (entry && (entry[lang] || entry.en)) || '';
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k]))) : s;
}

function cardName(card, lang, T) {
  if (isWild(card)) return say(T.faces[card], lang);
  const face = /[1-9]/.test(card[1]) ? card[1] : say(T.faces[card[1]], lang);
  return say(T.cardOf, lang, { color: say(T.colors[card[0]], lang), face });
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

// One overlapping row while every card keeps a 44 px tap slice, else two rows (same width rule as the CSS).
function handRows(n, width) {
  const W = width || 340;
  const cw = Math.min(78, Math.max(46, W * 0.155));
  const one = n > 1 ? (W - cw) / (n - 1) : cw;
  if (n <= 1 || one >= 44 || cw + 44 * 2 > W) return [n];
  const top = Math.ceil(n / 2);
  return [top, n - top];
}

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

// The colour in play: an enamel chip with the colour's motif. When it changes the chip turns over.
function ColorChip({ color, label }) {
  const ref = useRef(null);
  const [shown, setShown] = useState(color);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    flipInPlace(ref.current, { duration: 460, mid: () => setShown(color) });
  }, [color]);
  return (
    <span ref={ref} className={`rr-chip rl-disc rr-c-${shown}`} role="img" aria-label={label}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><Motif color={shown} className="rr-chip-motif" /></svg>
    </span>
  );
}

// A face-down card flying from the stock to an opponent (their draw or penalty).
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
  return <span ref={ref} className="rr-flight" style={{ left: from.x, top: from.y }}><RushCard faceDown size={44} /></span>;
}

function DirArrow({ reversed }) {
  return (
    <svg className={`rr-dir${reversed ? ' is-rev' : ''}`} viewBox="0 0 24 24" aria-hidden="true">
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
  const [armed, setArmed] = useState(false);
  const handRef = useRef(null);
  // The hand and its buttons keep their tallest height, so the table above never jumps.
  const mineRef = useRef(null);
  useStableBox(mineRef, view?.phase === 'play');
  const handW = useWidth(handRef);
  const seq = view?.lastMove?.seq ?? 0;
  const turn = view?.turn ?? null;
  useEffect(() => { setSel(null); setPicking(null); setArmed(false); }, [seq, turn, view?.round]);
  useViewSound(view, tableSounds);
  useReal();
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
    const stock = root?.querySelector('.rr-stock .rr-stack');
    if (!stock) return;
    const sr = stock.getBoundingClientRect();
    const out = [];
    for (const id of Object.keys(counts)) {
      if (id === me) continue;
      const d = (counts[id] || 0) - (prev[id] || 0);
      const dest = root.querySelector(`[data-oid="${CSS.escape(id)}"] .rr-avatar`);
      if (d <= 0 || !dest) continue;
      const dr = dest.getBoundingClientRect();
      if (!dr.width) continue;
      for (let k = 0; k < Math.min(d, 6); k++) out.push({ key: `${id}-${Date.now()}-${k}`, delay: k * 140, from: { x: sr.left + sr.width / 2 - 22, y: sr.top + sr.height / 2 - 31 }, to: { x: dr.left + dr.width / 2 - 22, y: dr.top + dr.height / 2 - 31 } });
    }
    if (out.length) setFlights((f) => f.concat(out));
  }, [view?.counts]); // eslint-disable-line react-hooks/exhaustive-deps
  const short = useShort();
  // Cards that just joined my hand arrive from the stock and turn over.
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
  // The table takes the weight of a heavy card (a penalty, a wild, a shield block).
  const feltRef = useRef(null);
  const lmType = view?.lastMove?.type;
  const lmCard = view?.lastMove?.card;
  useEffect(() => {
    if (lmType === 'play' && (lmCard === 'T' || view?.lastMove?.blockedN > 0) && feltRef.current) landSquash(feltRef.current, { amount: 0.12 });
  }, [seq]); // eslint-disable-line react-hooks/exhaustive-deps

  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  const hand = useMemo(() => sortHand(view?.hand || []), [view?.hand]);
  if (!view || !Array.isArray(view.players)) return null;

  const name = (id) => (id === me ? say(T.you, lang) : byId[id]?.name || '');
  const colorOf = (id) => byId[id]?.color || 'var(--brass)';
  const { phase } = view;
  const last = view.lastMove || lastMove || null;
  const seated = view.players.includes(me) && Array.isArray(view.hand);
  const myTurn = phase === 'play' && turn === me && !disabled;
  const playable = new Set(myTurn ? view.playable : []);
  const colorName = (c) => say(T.colors[c], lang);
  const stacking = view.options?.stacking === 1;

  // Opponents in seating order starting after me.
  const mi = view.players.indexOf(me);
  const order = mi < 0 ? view.players : view.players.slice(mi + 1).concat(view.players.slice(0, mi));
  const opps = order.filter((id) => id !== me);

  let status, tone = '';
  if (phase === 'over') {
    if (view.draw) status = say(T.drawMatch, lang);
    else if (view.winner === me) { status = say(T.youWin, lang); tone = 'good'; }
    else status = say(T.theyWin, lang, { name: name(view.winner) });
  } else if (phase === 'between') {
    status = view.roundWinner === me ? say(T.youWinRound, lang) : say(T.theyWinRound, lang, { name: name(view.roundWinner) });
    if (view.roundWinner === me) tone = 'good';
  } else if (turn === me) {
    status = view.pending > 0 ? say(stacking ? T.yourTurnPenalty : T.yourTurnPenaltyFlat, lang, { n: view.pending })
      : view.drew ? say(T.yourTurnDrew, lang) : say(T.yourTurn, lang);
    tone = 'turn';
  } else {
    status = say(byId[turn]?.isBot ? T.thinking : T.theirTurn, lang, { name: name(turn) });
  }

  // One line describing what just happened.
  let note = null;
  if (phase === 'play' && last) {
    const who = name(last.by);
    if (last.type === 'call') note = say(T.didCall, lang, { name: who });
    else if (last.type === 'catch') note = say(T.didCatch, lang, { name: who, target: name(last.target) });
    else if (last.forgot) note = say(T.forgot, lang, { name: name(last.forgot.id) });
    else if (last.auto) note = say(T.timedOut, lang, { name: who });
    else if (last.type === 'draw') note = last.penalty ? say(T.didPenalty, lang, { name: who, n: last.count }) : say(T.didDrawOne, lang, { name: who });
    else if (last.type === 'pass') note = say(T.didPass, lang, { name: who });
    else if (last.type === 'play') {
      const f = isWild(last.card) ? last.card : last.card[1];
      if (last.blockedN > 0) note = say(T.didBlock, lang, { name: who, n: last.blockedN });
      else if (last.stacked) note = say(T.didStack, lang, { name: who, n: view.pending });
      else if (isWild(last.card)) note = say(T.didWild, lang, { name: who, color: colorName(last.color) });
      else if (f === 'S') note = say(T.didSkip, lang, { name: who });
      else if (f === 'U' && view.players.length > 2) note = say(T.didReverse, lang, { name: who });
      else if (last.call) note = say(T.didCall, lang, { name: who });
      else note = say(T.didPlay, lang, { name: who });
    }
  }

  const play = (card, color) => {
    const move = color ? { type: 'play', card, color } : { type: 'play', card };
    if (armed && view.hand.length === 2) move.call = true;
    setSel(null);
    setArmed(false);
    onMove?.(move);
  };
  const onCard = (card) => {
    if (!myTurn || !playable.has(card)) return;
    if (sel !== card) { setSel(card); return; }
    if (isWild(card)) { setPicking(card); return; }
    play(card);
  };
  const chooseColor = (c) => {
    const card = picking;
    setPicking(null);
    if (card) play(card, c);
  };

  // The Last card key: latch it before a play that leaves one card, or press it to call late.
  const canArm = myTurn && view.hand.length === 2 && playable.size > 0;
  const keyLive = view.canCall || canArm;
  const onKey = () => {
    if (view.canCall) { onMove?.({ type: 'call' }); return; }
    if (canArm) setArmed((a) => !a);
  };

  const remainingMs = view.deadline ? Math.max(0, view.deadline - Date.now()) : 0;
  const showTimer = phase === 'play' && !!view.deadline;
  const top = view.top;
  const fromMe = last?.type === 'play' && last.by === me;
  const n = hand.length;
  const rows = short ? [n] : handRows(n, handW);
  const style = { '--n': Math.max(1, n - 1), '--me': colorOf(me) };
  const summaryRows = view.players.map((id) => ({ id, score: view.scores[id] ?? 0, left: view.reveal?.[id]?.length ?? view.counts[id] ?? 0 }));
  const called = new Set(view.called || []);

  return (
    <div className={`rr${opps.length > 3 ? ' is-many' : ''}`} ref={rootRef} style={style} role="group" aria-label={say(T.boardLabel, lang)}>
      <div className="rr-status" aria-live="polite">
        {(view.target > 0) && <span className="rr-round">{say(T.round, lang, { n: view.round })} · {say(T.playTo, lang, { target: view.target })}{seated ? ` · ${say(T.myScore, lang, { n: view.scores[me] ?? 0 })}` : ''}</span>}
        <span className={`rr-turn ${tone === 'turn' || tone === 'good' ? 'rl-mat rl-brass rl-plaque ' : ''}${tone ? `is-${tone}` : ''}`}>
          {phase === 'play' && <span className="rr-dot" style={{ background: colorOf(turn) }} />}
          <span className="rr-turn-text">{status}</span>
        </span>
      </div>
      <div className="rr-timer" aria-hidden="true">
        {showTimer && <span key={`${view.deadline}-${turn}`} style={{ animationDuration: `${remainingMs}ms`, background: colorOf(turn) }} />}
      </div>

      <div className="rr-opps">
        {opps.map((id) => {
          const count = view.counts[id] ?? 0;
          const active = phase === 'play' && turn === id;
          const exposed = view.exposed === id;
          return (
            <div key={id} data-oid={id} className={`rr-opp rl-mat rl-wood-dark rl-bevel${active ? ' is-active' : ''}${exposed ? ' is-exposed' : ''}`} style={{ '--pc': colorOf(id) }}>
              <span className="rr-avatar rl-disc" aria-hidden="true">{(name(id) || '?').trim().slice(0, 1).toUpperCase()}</span>
              <span className="rr-opp-name">{name(id)}</span>
              <span className="rr-opp-row">
                {!(called.has(id) && count === 1) && (
                  <span className="rr-mini" aria-hidden="true">
                    <RushCard faceDown size={16} />
                    {count > 1 && <RushCard faceDown size={16} />}
                  </span>
                )}
                <span className="rr-opp-count" aria-label={count === 1 ? say(T.cardOne, lang) : say(T.cards, lang, { n: count })}>{count}</span>
                {called.has(id) && count === 1 && <span className="rr-badge rl-mat rl-brass rl-plaque">{say(T.calledBadge, lang)}</span>}
                {view.target > 0 && !called.has(id) && <span className="rr-opp-score">{view.scores[id]}</span>}
              </span>
            </div>
          );
        })}
      </div>

      <div className="rr-table rl-mat rl-wood rl-frame">
        <div ref={feltRef} className="rr-felt rl-mat rl-felt rl-surface">
          {phase === 'play' ? (
            <>
              <button
                type="button"
                className={`rr-stock${view.canDraw && myTurn ? ' is-live' : ''}`}
                disabled={!(view.canDraw && myTurn)}
                onClick={() => onMove?.({ type: 'draw' })}
                aria-label={view.canDraw && myTurn ? say(view.pending > 0 ? T.drawN : T.draw, lang, { n: view.pending }) : say(T.stock, lang, { n: view.stockCount })}
              >
                <span className="rr-stack" aria-hidden="true">
                  <RushCard faceDown className="rr-pile" style={{ '--cf-sh': stackEdge(view.stockCount) }} />
                </span>
                <span className="rr-stock-label">{view.canDraw && myTurn ? say(view.pending > 0 ? T.drawN : T.draw, lang, { n: view.pending }) : ''}</span>
                <span className="rr-stock-n rl-mat rl-brass rl-plaque" aria-hidden="true">{view.stockCount}</span>
              </button>

              <div className="rr-discard" role="img" aria-label={top ? say(T.discardTop, lang, { card: cardName(top, lang, T) }) : ''}>
                {(view.recent || []).slice(0, -1).map((c, i, arr) => (
                  <RushCard key={`u${view.discardCount - arr.length + i}-${c}`} card={c} className="rr-under" style={{ '--rot': `${tilt(`${c}${view.discardCount - arr.length + i}`, 9)}deg`, '--dx': `${(i - arr.length) * 6}px` }} />
                ))}
                {top && (
                  <span key={`${view.discardCount}-${top}`} className="rr-top" style={{ '--rz': `${tilt(`${top}${view.discardCount}`, 7)}deg` }}>
                    <Fly dx={0} dy={view.discardCount > 1 && last?.type === 'play' ? (fromMe ? 130 : -150) : 0}><RushCard card={top} /></Fly>
                  </span>
                )}
                {view.pending > 0 && <span className="rr-pending" aria-hidden="true">+{view.pending}</span>}
              </div>

              <div className="rr-side">
                <ColorChip color={view.color} label={say(T.colorNow, lang, { color: colorName(view.color) })} />
                {view.players.length > 2 && (
                  <span role="img" aria-label={say(view.dir === 1 ? T.reverse : T.reversed, lang)}><DirArrow reversed={view.dir === -1} /></span>
                )}
              </div>
            </>
          ) : (
            <div className="rr-summary rl-mat rl-paper rl-float">
              {phase === 'between' && <span className="rr-sum-head">{view.blocked ? say(T.blocked, lang) : say(T.pointsGained, lang, { pts: view.roundPoints })}</span>}
              {phase === 'over' && view.left?.length > 0 && (
                <span className="rr-sum-head">{say(T.opponentLeft, lang, { name: name(view.left[view.left.length - 1]) })}</span>
              )}
              {phase === 'over' && !view.left?.length && view.roundPoints > 0 && <span className="rr-sum-head">{say(T.pointsGained, lang, { pts: view.roundPoints })}</span>}
              <ul className="rr-sum-list">
                {summaryRows.map((r) => (
                  <li key={r.id} className={r.id === view.roundWinner ? 'is-win' : ''}>
                    <span className="rr-dot" style={{ background: colorOf(r.id) }} />
                    <span className="rr-sum-name">{name(r.id)}</span>
                    <span className="rr-sum-left">{r.left > 0 ? say(T.left, lang, { n: r.left }) : ''}</span>
                    <span className="rr-sum-score">{r.score}</span>
                  </li>
                ))}
              </ul>
              {phase === 'between' && <span className="rr-sum-foot">{say(T.nextRound, lang)}</span>}
            </div>
          )}
        </div>
      </div>

      <div className="rr-note" aria-live="polite">{canArm && !armed && !view.canCall ? say(T.lastCardHint, lang) : note}</div>

      <div ref={mineRef} className="rr-mine">
        {phase === 'play' && seated && (
          <div className="rr-actions">
            {view.canCatch && (
              <button type="button" className="rr-btn rr-catch rl-key" onClick={() => onMove?.({ type: 'catch' })}>
                {say(T.catchName, lang, { name: name(view.exposed) })}
              </button>
            )}
            <button
              type="button"
              className={`rr-btn rr-last rl-key rl-key-brass${armed ? ' is-down' : ''}${view.canCall ? ' is-urgent' : ''}`}
              disabled={!keyLive}
              aria-pressed={view.canCall ? undefined : armed}
              onClick={onKey}
            >
              <span className="rr-led" aria-hidden="true" />
              {view.canCall ? say(T.callNow, lang) : say(T.lastCard, lang)}
            </button>
            {myTurn && view.canPass && (
              <button type="button" className="rr-btn rl-key" onClick={() => onMove?.({ type: 'pass' })}>{say(T.pass, lang)}</button>
            )}
          </div>
        )}
        {phase === 'play' && (
          <div ref={handRef} className={`rr-hand${rows.length > 1 ? ' is-two' : ''}`} style={style} role="group" aria-label={say(T.handLabel, lang)}>
            {rows.map((count, r) => {
              const start = r === 0 ? 0 : rows[0];
              return (
                <div key={r} className={`rr-row rr-row-${r}`} style={{ '--n': Math.max(1, count - 1) }}>
                  {hand.slice(start, start + count).map((card, ci) => {
                    const can = playable.has(card);
                    const rmid = (count - 1) / 2;
                    const rd = ci - rmid;
                    const rot = rd * Math.min(2.2, 11 / Math.max(1, count - 1));
                    const dy = (rd * rd - rmid * rmid) * 0.16;
                    const arrivedAt = fresh.indexOf(card);
                    return (
                      <button
                        key={`${view.round}-${card}-${start + ci}`}
                        type="button"
                        style={{ '--i': start + ci, '--rot': `${rot.toFixed(2)}deg`, '--dy': `${dy.toFixed(1)}px` }}
                        className={`rr-cardbtn rl-liftable${sel === card ? ' is-sel' : ''}${can ? ' is-ok' : ''}${myTurn && !can ? ' is-no' : ''}${view.drawnCard === card ? ' is-drawn' : ''}`}
                        disabled={!myTurn || !can}
                        onClick={() => onCard(card)}
                        aria-label={cardName(card, lang, T)}
                        aria-pressed={sel === card}
                      >
                        {dealing && arrivedAt < 0
                          ? <RushFlipIn delay={(start + ci) * 60 + 320}><RushCard card={card} /></RushFlipIn>
                          : arrivedAt >= 0
                            ? <Fly dx={0} dy={-220} delay={arrivedAt * 170}><RushFlipIn delay={arrivedAt * 170 + 260}><RushCard card={card} /></RushFlipIn></Fly>
                            : <RushCard card={card} />}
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
        <div className="rr-sheet-wrap" role="dialog" aria-label={say(T.pickColor, lang)} onClick={() => setPicking(null)}>
          <div className="rr-sheet rl-mat rl-wood-dark rl-bevel rl-float" onClick={(e) => e.stopPropagation()}>
            <span className="rr-sheet-title">{say(T.pickColor, lang)}</span>
            <div className="rr-swatches">
              {COLORS.map((c) => (
                <button key={c} type="button" className={`rr-swatch rr-c-${c}`} onClick={() => chooseColor(c)} aria-label={colorName(c)}>
                  <span className="rr-swatch-paint" aria-hidden="true">
                    <svg viewBox="0 0 24 24"><Motif color={c} className="rr-swatch-motif" /></svg>
                  </span>
                  <span className="rr-swatch-name">{colorName(c)}</span>
                </button>
              ))}
            </div>
            <button type="button" className="rr-btn rl-key is-quiet" onClick={() => setPicking(null)}>{say(T.cancel, lang)}</button>
          </div>
        </div>
      )}
    </div>
  );
}

// Sounds from what changed on the table (play/feel/sound.js).
function tableSounds(p, n, sound) {
  if (n.round !== p.round) { sound('deal'); return; }
  const m = n.lastMove;
  if (!m || m.seq === p.lastMove?.seq) return;
  if (m.type === 'call') { sound('check'); return; }
  if (m.type === 'catch') { sound('foul'); return; }
  if (m.forgot) sound('foul');
  if (m.type === 'draw') sound(m.penalty ? 'thunk' : 'pick');
  else if (m.type === 'play') {
    const c = String(m.card || '');
    const f = c.length === 2 ? c[1] : c;
    if (f === 'W' || f === 'T') sound('wild');
    else if (m.blockedN > 0) sound('capture');
    else if (f === 'S') sound('strike');
    else if (f === 'U') sound('flip');
    else if (f === 'D') sound('thunk');
    else sound('card');
    if (m.call) sound('check');
  }
}
