import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n';
import CardFace from '../cards/CardFace.jsx';
import Fly, { FlipIn, tilt, stackEdge, useDealing } from '../cards/Fly.jsx';
import { useReal, calm } from '../../play/real';
import { useViewSound, useDealSound } from '../../play/feel/sound';
import { verifyReveal } from '../../../../games/bluff/index.js';
import { useStableBox } from '../../play/stableBox.js';
import meta from './meta.js';
import './Board.css';

const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const rankOf = (c) => c.slice(0, -1);
const MAX_PLAY = 4;
const FAN = 4; // at most this many cards of one rank are fanned; the badge tells the rest

function say(entry, lang, vars) {
  const s = (entry && (entry[lang] || entry.en)) || '';
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k]))) : s;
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

// The hand is held sorted by rank, each rank a tight fan (suits do not matter in this game). Picks the
// largest card width at which the groups fit in at most two rows (three as a last resort), with every
// group at least 44 px wide to tap.
const GAP = 6;
export function layoutHand(sizes, width, short) {
  const W = Math.max(200, width || 340);
  const top = Math.min(short ? 44 : 66, W * 0.17);
  const wOf = (cw, k) => Math.max(44, cw + (k - 1) * Math.max(6, cw * 0.24));
  const pack = (cw) => {
    const rows = [[]];
    let x = 0;
    sizes.forEach((k, i) => {
      const w = wOf(cw, k);
      if (rows[rows.length - 1].length && x + GAP + w > W) { rows.push([]); x = 0; }
      x += (rows[rows.length - 1].length ? GAP : 0) + w;
      rows[rows.length - 1].push(i);
    });
    return rows;
  };
  for (const limit of [2, 3]) {
    for (let cw = Math.floor(top); cw >= 34; cw -= 2) {
      const rows = pack(cw);
      if (rows.length <= limit) return { cw, rows };
    }
  }
  return { cw: 34, rows: pack(34) };
}

// A face-down card flying from the pile to a seat (a pile picked up, or set aside).
function Flight({ from, to, delay, onDone }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || calm() || !el.animate) { onDone(); return undefined; }
    const dx = to.x - from.x; const dy = to.y - from.y;
    const a = el.animate([
      { transform: 'translate(0, 0) rotate(-4deg) scale(1)', opacity: 1, offset: 0 },
      { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 30}px) rotate(10deg) scale(1.05)`, opacity: 1, offset: 0.5 },
      { transform: `translate(${dx}px, ${dy}px) rotate(0deg) scale(0.6)`, opacity: 0.15, offset: 1 },
    ], { duration: 560, delay, easing: 'cubic-bezier(0.3, 0.7, 0.4, 1)', fill: 'both' });
    a.finished.then(onDone, onDone);
    return () => a.cancel();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <span ref={ref} className="bf-flight" style={{ left: from.x, top: from.y }}><CardFace faceDown size={40} /></span>;
}

const centreOf = (el) => {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
};

export default function Board({ view, me, players = [], onMove, disabled = false }) {
  const lang = useLang();
  const T = meta.text;
  useReal();
  const bottomRef = useRef(null);
  // One deal lasts the whole game, so the hand area keeps its tallest height for all of it.
  useStableBox(bottomRef, 'game');
  useViewSound(view, tableSounds);
  // There is one deal per game, already done when the table first appears.
  useDealSound(view, (x) => !x.moves);
  const short = useShort();
  const rootRef = useRef(null);
  const handRef = useRef(null);
  const pileRef = useRef(null);
  const handW = useWidth(handRef);
  const dealing = useDealing('deal');
  const [pick, setPick] = useState({}); // rank -> number of cards of that rank picked
  const [sheet, setSheet] = useState(false);
  const [flights, setFlights] = useState([]);

  const turn = view?.turn ?? null;
  const moves = view?.moves ?? 0;
  const phase = view?.phase;
  // A new turn or a new state of the table clears the picked cards.
  useEffect(() => { setPick({}); setSheet(false); }, [turn, phase, view?.roundNo]);

  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  const handNow = view?.hand;
  const groups = useMemo(() => {
    const g = {};
    for (const c of handNow || []) (g[rankOf(c)] ||= []).push(c);
    return RANKS.filter((r) => g[r]).map((r) => ({ rank: r, cards: g[r].slice().sort() }));
  }, [handNow]);

  // Cards that just arrived in my hand (a pile picked up) fly in from the pile and turn over.
  const prevHand = useRef(null);
  const [fresh, setFresh] = useState({});
  useEffect(() => {
    if (!handNow) return undefined;
    const prev = prevHand.current;
    prevHand.current = handNow.slice();
    if (!prev || handNow.length <= prev.length) return undefined;
    const have = new Map();
    for (const c of prev) have.set(c, (have.get(c) || 0) + 1);
    const got = {};
    for (const c of handNow) { const k = have.get(c) || 0; if (k > 0) have.set(c, k - 1); else got[rankOf(c)] = (got[rankOf(c)] || 0) + 1; }
    setFresh(got);
    const t = setTimeout(() => setFresh({}), 1600);
    return () => clearTimeout(t);
  }, [handNow]);

  // Pile swept away: to the player who picked it up, or to the set-aside heap.
  const prevView = useRef(null);
  useEffect(() => {
    const p = prevView.current;
    prevView.current = view;
    if (!p || !view || calm()) return;
    const root = rootRef.current;
    const from = centreOf(pileRef.current);
    if (!root || !from) return;
    let to = null; let n = 0;
    const lm = view.lastMove;
    if (p.phase === 'reveal' && view.phase !== 'reveal' && p.reveal) {
      // My own pick-ups already fly into the hand card by card.
      n = p.reveal.taker === me ? 0 : p.reveal.took;
      to = centreOf(root.querySelector(`[data-oid="${CSS.escape(p.reveal.taker)}"] .bf-avatar`));
    } else if (lm && lm.type === 'pass' && lm.aside > 0 && lm.seq !== p.lastMove?.seq) {
      n = lm.aside;
      to = centreOf(root.querySelector('.bf-aside .bf-aside-stack'));
    }
    if (!to || !n) return;
    const out = [];
    for (let k = 0; k < Math.min(n, 6); k++) out.push({ key: `${moves}-${k}`, delay: k * 90, from: { x: from.x - 20, y: from.y - 28 }, to: { x: to.x - 20, y: to.y - 28 } });
    setFlights((f) => f.concat(out));
  }, [view]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!view || !Array.isArray(view.players)) return null;

  const name = (id) => (id === me ? say(T.you, lang) : byId[id]?.name || '');
  const colorOf = (id) => byId[id]?.color || 'var(--brass)';
  const rankName = (r, n) => say((n === 1 ? T.rankOne : T.rankMany)[r], lang);
  const total = 4 * (view.options?.decks || 1);
  const myTurn = phase === 'turn' && turn === me && !disabled;
  const canCall = phase === 'call' && view.canCall && !disabled;
  const pending = view.pending;
  const reveal = view.reveal;
  const picked = Object.values(pick).reduce((a, b) => a + b, 0);
  const hand = view.hand || [];

  // Opponents in seating order starting after me.
  const mi = view.players.indexOf(me);
  const order = (mi < 0 ? view.players : view.players.slice(mi + 1).concat(view.players.slice(0, mi))).filter((id) => id !== me);

  // Who passed since the last play this round (for the chip tags).
  const passed = new Set();
  for (let i = (view.log || []).length - 1; i >= 0; i--) {
    const e = view.log[i];
    if (e.type !== 'pass') break;
    passed.add(e.by);
  }

  // ---- status line ----
  let status; let tone = '';
  if (phase === 'over') {
    if (view.endReason === 'cap') status = say(T.capped, lang);
    else if (view.winner === me) { status = say(T.youWin, lang); tone = 'good'; }
    else status = say(T.theyWin, lang, { name: name(view.winner) });
  } else if (phase === 'reveal' && reveal) {
    status = reveal.taker === me ? say(T.youTake, lang) : say(reveal.bluff ? T.caught : T.honest, lang, { name: name(reveal.taker) });
    tone = reveal.bluff ? 'bad' : 'good';
  } else if (phase === 'call' && pending) {
    if (canCall) { status = say(T.callNow, lang, { name: name(pending.by) }); tone = 'turn'; }
    else if (pending.by === me) status = say(T.waitCalls, lang);
    else status = say(T.watchCalls, lang, { name: name(pending.by) });
  } else if (turn === me) {
    status = view.rank ? say(T.yourTurn, lang, { rank: rankName(view.rank, 2) }) : say(T.yourTurnOpen, lang);
    tone = 'turn';
  } else {
    status = say(byId[turn]?.isBot ? T.thinking : T.theirTurn, lang, { name: name(turn) });
  }

  // ---- one line under the table: a hint while it is my move, else what just happened ----
  let note = null; let noteHint = false;
  const last = view.lastMove;
  if (myTurn) {
    noteHint = true;
    if (!view.rank) note = say(T.hintOpen, lang);
    else {
      const k = groups.find((g) => g.rank === view.rank)?.cards.length || 0;
      if (k) note = say(T.hintHonest, lang, { n: Math.min(k, MAX_PLAY), rank: rankName(view.rank, k) });
      else note = say(view.pileCount >= 8 ? T.hintBluffBig : T.hintBluffSmall, lang, { rank: rankName(view.rank, 2) });
    }
  } else if (canCall && pending) {
    noteHint = true;
    const mine = hand.filter((c) => rankOf(c) === pending.rank).length + (view.myPile || []).filter((c) => rankOf(c) === pending.rank).length;
    if (pending.count + mine > total) note = say(T.hintSure, lang, { k: mine, total, rank: rankName(pending.rank, 2) });
    else if ((view.counts[pending.by] ?? 1) === 0) note = say(T.hintLast, lang, { name: name(pending.by) });
    else note = say(T.hintRisky, lang, { n: view.pileCount });
  } else if (phase === 'call' && pending && pending.by === me && view.lastMine) {
    note = say(T.realCards, lang, { cards: view.lastMine.map((c) => say(T.short[rankOf(c)], lang) || rankOf(c)).join(' ') });
  } else if (last) {
    if (last.type === 'left') note = say(T.opponentLeft, lang, { name: name(last.by) });
    else if (last.auto) note = say(T.timedOut, lang, { name: name(last.by) });
    else if (last.type === 'pass' && last.aside > 0) note = last.starts === me ? say(T.didAsideYou, lang) : say(T.didAside, lang, { name: name(last.starts) });
    else if (last.type === 'pass') note = say(T.didPass, lang, { name: name(last.by) });
    else if (last.type === 'nocall') note = say(T.didNoCall, lang, { name: name(last.by) });
    else if (last.type === 'call') note = say(T.didCall, lang, { name: name(last.by), target: name(last.target) });
    else if (last.type === 'play') note = last.by === me ? say(T.youSay, lang, { n: last.count, rank: rankName(last.rank, last.count) }) : say(T.claimSay, lang, { name: name(last.by), n: last.count, rank: rankName(last.rank, last.count) });
  }

  // Say why the game ended.
  if (phase === 'over') {
    noteHint = false;
    if (view.endReason === 'out') note = view.winner === me ? say(T.whyOutYou, lang) : say(T.whyOut, lang, { name: name(view.winner) });
    else if (view.endReason === 'left') note = say(T.whyLeft, lang);
    else note = null;
  }

  // ---- picking cards ----
  const tapGroup = (g) => {
    if (!myTurn) return;
    const k = pick[g.rank] || 0;
    if (k >= g.cards.length || picked >= MAX_PLAY) {
      if (!k) return;
      const next = { ...pick };
      delete next[g.rank];
      setPick(next);
      return;
    }
    setPick({ ...pick, [g.rank]: k + 1 });
  };
  const chosenCards = () => {
    const out = [];
    for (const g of groups) out.push(...g.cards.slice(0, pick[g.rank] || 0));
    return out;
  };
  const play = (rank) => {
    const cards = chosenCards();
    if (!cards.length || cards.length > MAX_PLAY) return;
    setPick({});
    setSheet(false);
    onMove?.(rank ? { type: 'play', cards, rank } : { type: 'play', cards });
  };
  const onPlay = () => {
    if (!picked) return;
    if (view.rank) play(null);
    else setSheet(true);
  };
  const onlyRank = Object.keys(pick).length === 1 ? Object.keys(pick)[0] : null;

  // ---- timer ----
  const remainingMs = view.deadline ? Math.max(0, view.deadline - Date.now()) : 0;
  const showTimer = (phase === 'turn' || phase === 'call') && !!view.deadline;
  const timerColor = phase === 'call' ? 'var(--brass)' : colorOf(turn);

  // ---- the pile ----
  const claims = view.claims || [];
  const shownClaims = claims.slice(-3);
  const hiddenUnder = Math.max(0, view.pileCount - shownClaims.reduce((a, c) => a + c.count, 0));
  const lastClaim = claims[claims.length - 1] || null;
  const originOf = (id) => {
    // Where a play comes from, relative to the pile: my hand below, an opponent's seat above.
    if (id === me) return { dx: 0, dy: 170 };
    const pr = pileRef.current?.getBoundingClientRect();
    const el = rootRef.current?.querySelector(`[data-oid="${typeof CSS !== 'undefined' ? CSS.escape(id) : id}"]`);
    const r = el?.getBoundingClientRect();
    if (!pr || !r || !r.width) return { dx: 0, dy: -150 };
    return { dx: r.left + r.width / 2 - (pr.left + pr.width / 2), dy: r.top + r.height / 2 - (pr.top + pr.height / 2) };
  };
  const sealOk = reveal ? verifyReveal(reveal) : false;
  const n = view.pileCount;

  const actions = (
    <>
            {myTurn && (
              <>
                {view.canPass && <button type="button" className="bf-btn rl-key" onClick={() => onMove?.({ type: 'pass' })}>{say(T.pass, lang)}</button>}
                <button type="button" className="bf-btn rl-key rl-key-brass is-main" disabled={!picked} onClick={onPlay}>
                  {!picked ? say(T.pickCards, lang) : view.rank ? say(T.playN, lang, { n: picked, rank: rankName(view.rank, picked) }) : say(T.playPick, lang, { n: picked })}
                </button>
              </>
            )}
            {canCall && pending && (
              <>
                <button type="button" className="bf-btn rl-key is-call" onClick={() => onMove?.({ type: 'call', play: pending.id })}>{say(T.call, lang)}</button>
                <button type="button" className="bf-btn rl-key" onClick={() => onMove?.({ type: 'accept', play: pending.id })}>{say(T.letGo, lang)}</button>
              </>
            )}
            {!myTurn && !(canCall && pending) && !short && hand.length > 0 && <span className="bf-hand-label">{`${say(T.handLabel, lang)} · ${hand.length}`}</span>}
    </>
  );

  const { cw, rows } = layoutHand(groups.map((g) => Math.min(FAN, g.cards.length)), handW, short);
  const ch = cw * 1.4;

  return (
    <div className={`bf${short ? ' is-short' : ''}`} ref={rootRef} role="group" aria-label={say(T.boardLabel, lang)}>
      <div className="bf-status" aria-live="polite">
        <span className={`bf-turn ${tone === 'turn' || tone === 'good' ? 'rl-mat rl-brass rl-plaque ' : ''}${tone ? `is-${tone}` : ''}`}>
          {(phase === 'turn' || phase === 'call') && <span className="bf-dot" style={{ background: phase === 'call' && pending ? colorOf(pending.by) : colorOf(turn) }} />}
          <span className="bf-turn-text">{status}</span>
        </span>
      </div>
      <div className="bf-timer" aria-hidden="true">
        {showTimer && <span key={`${view.deadline}-${phase}-${turn}`} style={{ animationDuration: `${remainingMs}ms`, background: timerColor }} />}
      </div>

      <div className={`bf-opps${order.length >= 4 ? ' is-many' : ''}`}>
        {order.map((id) => {
          const count = view.counts[id] ?? 0;
          const active = (phase === 'turn' && turn === id) || (phase === 'call' && pending?.by === id);
          let tag = null;
          if (phase === 'call' && view.declined?.includes(id)) tag = say(T.letWent, lang);
          else if (phase === 'reveal' && reveal?.caller === id) tag = say(T.called, lang);
          else if (phase === 'turn' && passed.has(id)) tag = say(T.passed, lang);
          return (
            <div key={id} data-oid={id} className={`bf-opp rl-mat rl-wood-dark rl-bevel${active ? ' is-active' : ''}${view.winner === id ? ' is-winner' : ''}`} style={{ '--pc': colorOf(id) }}>
              <span className="bf-avatar rl-disc" aria-hidden="true">{(name(id) || '?').trim().slice(0, 1).toUpperCase()}</span>
              <span className="bf-opp-name">{name(id)}</span>
              <span className="bf-opp-row">
                <span className="bf-mini" aria-hidden="true">
                  <CardFace faceDown size={16} />
                  {count > 1 && <CardFace faceDown size={16} />}
                </span>
                <span className="bf-opp-count" aria-label={count === 1 ? say(T.cardOne, lang) : say(T.cards, lang, { n: count })}>{count}</span>
                {tag && <span className="bf-tag">{tag}</span>}
              </span>
            </div>
          );
        })}
      </div>

      <div className="bf-table rl-mat rl-wood rl-frame">
        <div className="bf-felt rl-mat rl-felt rl-surface">
          <div className="bf-aside" aria-label={say(T.aside, lang, { n: view.asideCount })}>
            <span className="bf-aside-stack" aria-hidden="true">
              {view.asideCount > 0 && <CardFace faceDown style={{ '--cf-sh': stackEdge(view.asideCount) }} />}
            </span>
            {view.asideCount > 0 && <span className="bf-aside-n">{view.asideCount}</span>}
          </div>

          <div className="bf-centre">
            <div className="bf-pile" ref={pileRef} aria-label={n || reveal ? say(T.pile, lang, { n: reveal && phase === 'reveal' ? reveal.took : n }) : say(T.pileEmpty, lang)}>
              <span className="bf-pile-spot" aria-hidden="true" />
              {(phase === 'reveal' || phase === 'over') && reveal ? (
                <>
                  {reveal.took > reveal.count && <CardFace faceDown className="bf-under" style={{ '--cf-sh': stackEdge(reveal.took - reveal.count) }} />}
                  <span className="bf-reveal" key={`r${reveal.id}`} style={{ '--k': reveal.cards.length }}>
                    {reveal.cards.map((c, i) => (
                      <span key={`${reveal.id}-${i}`} className={`bf-rcard${rankOf(c) !== reveal.rank ? ' is-lie' : ' is-true'}`} style={{ '--i': i, '--mid': (reveal.cards.length - 1) / 2 }}>
                        <FlipIn delay={200 + i * 160}><CardFace card={c} /></FlipIn>
                      </span>
                    ))}
                  </span>
                  <span className={`bf-stamp ${reveal.bluff ? 'is-bluff' : 'is-true'}`} key={`s${reveal.id}`}>{say(reveal.bluff ? T.verdictBluff : T.verdictTrue, lang)}</span>
                </>
              ) : (
                <>
                  {hiddenUnder > 0 && <CardFace faceDown className="bf-under" style={{ '--cf-sh': stackEdge(hiddenUnder) }} />}
                  {shownClaims.map((c, ci) => {
                    const newest = ci === shownClaims.length - 1;
                    const o = newest ? originOf(c.by) : { dx: 0, dy: 0 };
                    return Array.from({ length: c.count }, (_, k) => (
                      <span key={`${c.id}-${k}`} className="bf-played" style={{ '--rz': `${tilt(`${c.id}:${k}`, 14)}deg`, '--ox': `${tilt(`x${c.id}:${k}`, 6)}px`, '--oy': `${tilt(`y${c.id}:${k}`, 5)}px`, zIndex: 2 + ci * 4 + k }}>
                        {newest ? <Fly dx={o.dx} dy={o.dy} delay={k * 70}><CardFace faceDown /></Fly> : <CardFace faceDown />}
                      </span>
                    ));
                  })}
                </>
              )}
              {n > 0 && phase !== 'reveal' && <span className="bf-pile-n rl-mat rl-brass rl-plaque" aria-hidden="true">{n}</span>}
            </div>
            <div className="bf-claim-row">
              {(phase === 'reveal' || phase === 'over') && reveal ? (
                <span className="bf-claim rl-mat rl-brass rl-plaque">
                  <span className="bf-claim-big">{say(T.claim, lang, { n: reveal.count, rank: say(T.short[reveal.rank], lang) })}</span>
                  {sealOk && <span className="bf-seal" title={say(T.checked, lang)} aria-label={say(T.checked, lang)}><SealIcon /></span>}
                </span>
              ) : view.rank && lastClaim ? (
                <span className="bf-claim rl-mat rl-brass rl-plaque" key={`c${lastClaim.id}`} aria-label={say(T.claimSay, lang, { name: name(lastClaim.by), n: lastClaim.count, rank: rankName(view.rank, lastClaim.count) })}>
                  <span className="bf-claim-dot" style={{ background: colorOf(lastClaim.by) }} />
                  <span className="bf-claim-big">{say(T.claim, lang, { n: lastClaim.count, rank: say(T.short[view.rank], lang) })}</span>
                </span>
              ) : null}
            </div>
          </div>

          {short && <div className="bf-acts">{actions}</div>}
          {phase === 'over' && view.winner === me && (
            <div className="bf-win" aria-hidden="true"><span className="bf-rays" /><span className="bf-win-plaque rl-mat rl-brass rl-plaque">{say(T.youWin, lang)}</span></div>
          )}
        </div>
      </div>

      {!short && <div className={`bf-note${noteHint ? ' is-hint' : ''}`} aria-live="polite">{note}</div>}
      {!short && <div className="bf-acts">{actions}</div>}

      <div ref={bottomRef} className="bf-mine">
        <div
          ref={handRef}
          className={`bf-hand${myTurn ? ' is-live' : ''}`}
          style={{ '--cw': `${cw}px`, minHeight: `${rows.length * ch - (rows.length - 1) * ch * 0.3 + 16}px` }}
          role="group"
          aria-label={`${say(T.handLabel, lang)}, ${say(T.cards, lang, { n: hand.length })}`}
        >
          {rows.map((row, ri) => (
            <div key={ri} className="bf-row" style={{ zIndex: ri + 1 }}>
              {row.map((gi) => {
                const g = groups[gi];
                const k = pick[g.rank] || 0;
                const got = fresh[g.rank] || 0;
                return (
                  <button
                    key={g.rank}
                    type="button"
                    className={`bf-group${k ? ' is-picked' : ''}`}
                    style={{ '--gi': gi }}
                    disabled={!myTurn}
                    onClick={() => tapGroup(g)}
                    aria-label={say(T.groupLabel, lang, { rank: rankName(g.rank, g.cards.length), n: g.cards.length, k })}
                    aria-pressed={k > 0}
                  >
                    {g.cards.slice(0, FAN).map((c, i) => {
                      const isNew = i >= Math.min(FAN, g.cards.length) - got;
                      const face = <CardFace card={c} />;
                      return (
                        <span key={`${c}-${i}`} className={`bf-card${i < k ? ' is-sel' : ''}`} style={{ '--i': i }}>
                          {dealing ? <FlipIn delay={gi * 70 + i * 30 + 260}>{face}</FlipIn>
                            : isNew ? <Fly dx={0} dy={-200} delay={i * 80}><FlipIn delay={i * 80 + 240}>{face}</FlipIn></Fly>
                              : face}
                        </span>
                      );
                    })}
                    {g.cards.length > 1 && <span className="bf-count" aria-hidden="true">{k ? `${k}/${g.cards.length}` : g.cards.length}</span>}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {flights.map((f) => <Flight key={f.key} from={f.from} to={f.to} delay={f.delay} onDone={() => setFlights((l) => l.filter((x) => x.key !== f.key))} />)}

      {sheet && myTurn && (
        <div className="bf-sheet-wrap" role="dialog" aria-label={say(T.pickRank, lang)} onClick={() => setSheet(false)}>
          <div className="bf-sheet rl-mat rl-wood-dark rl-bevel rl-float" onClick={(e) => e.stopPropagation()}>
            <span className="bf-sheet-title">{say(T.pickRank, lang)}</span>
            <div className="bf-ranks">
              {RANKS.map((r) => (
                <button key={r} type="button" className={`bf-rank-btn rl-key${onlyRank === r ? ' is-true' : ''}`} onClick={() => play(r)} aria-label={rankName(r, picked)}>
                  <span className="bf-rank-big">{say(T.short[r], lang)}</span>
                </button>
              ))}
            </div>
            <button type="button" className="bf-btn rl-key is-quiet" onClick={() => setSheet(false)}>{say(T.cancel, lang)}</button>
          </div>
        </div>
      )}
    </div>
  );
}

// A wax seal: the shown cards match the seal published when they were played.
function SealIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="bf-seal-icon">
      <circle cx="12" cy="12" r="9" />
      <path d="M7.5 12.5l3 3 6-6.5" />
    </svg>
  );
}

// Sounds from what changed on the table (play/feel/sound.js).
function tableSounds(p, n, sound) {
  const m = n.lastMove;
  if (!m || m.seq === p.lastMove?.seq) {
    if (p.phase === 'reveal' && n.phase === 'turn') sound('pick');
    return;
  }
  if (m.type === 'play') sound('card');
  else if (m.type === 'pass') sound(m.aside > 0 ? 'trick' : 'tap');
  else if (m.type === 'call') sound(m.bluff ? 'capture' : 'flip');
}
