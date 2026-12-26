import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n';
import CardFace, { SuitIcon } from '../cards/CardFace.jsx';
import Fly, { FlipIn, tilt } from '../cards/Fly.jsx';
import { useReal } from '../../play/real';
import { useStableBox } from '../../play/stableBox.js';
import meta from './meta.js';
import { useViewSound, useDealSound } from '../../play/feel/sound';
import { useDragPlay, whyNot, LEAD } from '../cards/handfx.js';
import RoundLog from '../cards/RoundLog.jsx';
import './Board.css';

// 29 table. Seats clockwise from the viewer at the bottom; the partner sits at the top.
// The face-down trump card lies next to the bidder and turns over when someone asks for it.
const SLOTS = ['bottom', 'left', 'top', 'right'];
const FROM = { bottom: [0, 60], left: [-70, 0], top: [0, -60], right: [70, 0] };
const FALLBACK_COLORS = ['var(--brass)', 'var(--info)', 'var(--ok)', 'var(--bad)'];
const TEAM_COLOR = ['var(--brass)', 'var(--info)'];

function say(entry, lang, vars) {
  const s = (entry && (entry[lang] || entry.en)) || '';
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k]))) : s;
}
const signed = (n) => (n > 0 ? `+${n}` : String(n || 0));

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

// One overlapping row when every card shows at least 44 px, else two rows of four.
function fanLayout(n, width, short) {
  const W = Math.max(240, width || 340);
  if (short) {
    const sw = Math.min(56, Math.max(42, W / 9));
    return { cw: Math.round(sw), rows: [n], step: n > 1 ? Math.min((W - sw) / (n - 1), sw + 8) : sw };
  }
  const cw = Math.round(Math.min(88, Math.max(56, W / 5.2)));
  const one = n > 1 ? (W - cw) / (n - 1) : cw;
  if (n <= 1 || one >= 44) return { cw, rows: [n], step: Math.min(one, cw + 8) };
  const top = Math.ceil(n / 2);
  const step = Math.min(cw + 8, (W - cw) / Math.max(1, top - 1));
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
  // Every deal ends with eight cards, so the hand area keeps its tallest height for the whole game.
  useStableBox(bottomRef, 'game');
  const ids = Array.isArray(v.players) ? v.players : [];
  const phase = v.phase;
  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  const name = (id) => (id === me ? say(T.you, lang) : byId[id]?.name || '');
  const color = (id) => byId[id]?.color || FALLBACK_COLORS[Math.max(0, ids.indexOf(id))] || 'var(--ink-2)';
  const cardName = (c) => {
    if (!c) return '';
    const r = c.slice(0, -1);
    const s = c.slice(-1);
    return say(T.cardName, lang, { rank: T.ranks[r] ? say(T.ranks[r], lang) : r, suit: say(T.suits[s], lang) });
  };

  const mine = ids.indexOf(me);
  const base = mine >= 0 ? mine : 0;
  const myTeam = mine >= 0 ? mine % 2 : null;
  const seatOf = {};
  ids.forEach((id, i) => { seatOf[id] = SLOTS[(i - base + 4) % 4]; });
  const teamOf = (id) => ids.indexOf(id) % 2;
  const teamName = (t) => (myTeam === null ? say(t === 0 ? T.teamA : T.teamB, lang) : say(t === myTeam ? T.us : T.them, lang));
  const teamNames = (t) => {
    const pair = ids.filter((_, i) => i % 2 === t).map(name);
    return say(T.and, lang, { a: pair[0] || '', b: pair[1] || '' });
  };
  const bottomId = ids[base];
  const hand = Array.isArray(v.hand) ? v.hand : [];
  const legal = new Set(v.legal || []);
  const myTurn = !!me && v.turn === me && !disabled;
  const left = new Set(v.left || []);
  const bidderId = v.bidder || null;
  const trumpKnown = v.trumpSuit || null;

  const timed = ['bid', 'trump', 'double', 'play'].includes(phase) && !!v.deadline;
  const now = useNow(timed);
  const msLeft = v.deadline ? Math.max(0, v.deadline - now) : 0;
  const secs = Math.ceil(msLeft / 1000);

  // Tap to lift, tap the lifted card again to play it (or lay it face down as trump).
  const [lifted, setLifted] = useState(null);
  const handKey = hand.join(',');
  useEffect(() => { setLifted(null); }, [handKey, v.turn, phase]);
  const cardActive = myTurn && (phase === 'play' || phase === 'trump');
  const [why, setWhy] = useState(null);
  useEffect(() => { setWhy(null); }, [handKey, v.turn, phase]);
  useEffect(() => {
    if (!why) return undefined;
    const t = setTimeout(() => setWhy(null), 2600);
    return () => clearTimeout(t);
  }, [why]);
  const play = (c) => {
    setLifted(null);
    onMove?.(phase === 'trump' ? { type: 'trump', card: c } : { type: 'play', card: c });
  };
  const refuse = (c) => { setLifted(null); setWhy({ text: whyNot(c, hand, phase === 'play' ? v.trick : [], lang), at: Date.now() }); };
  const tapCard = (c) => {
    if (!cardActive) return;
    if (!legal.has(c)) { refuse(c); return; }
    setWhy(null);
    if (lifted === c) { play(c); return; }
    setLifted(c);
  };
  const drag = useDragPlay((c) => {
    if (!cardActive) return false;
    if (!legal.has(c)) { refuse(c); return false; }
    play(c);
    return true;
  });

  // Cards that just arrived (a new deal, the second four, the trump card coming back) fly in and turn over.
  const seen = useRef({ deal: null, cards: new Set() });
  const [fresh, setFresh] = useState(() => new Set());
  useLayoutEffect(() => {
    if (seen.current.deal !== v.deal) seen.current = { deal: v.deal, cards: new Set() };
    const add = hand.filter((c) => !seen.current.cards.has(c));
    if (!add.length) return;
    add.forEach((c) => seen.current.cards.add(c));
    setFresh(new Set(add));
  }, [v.deal, handKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!fresh.size) return undefined;
    const t = setTimeout(() => setFresh(new Set()), 2400);
    return () => clearTimeout(t);
  }, [fresh]);
  const freshOrder = hand.filter((c) => fresh.has(c));

  // The trump card turning over: shown face up beside the bidder for a moment after the reveal.
  const [flipShow, setFlipShow] = useState(false);
  const wasRevealed = useRef(!!v.revealed);
  useEffect(() => {
    const was = wasRevealed.current;
    wasRevealed.current = !!v.revealed;
    if (!was && v.revealed && v.trumpCard) {
      setFlipShow(true);
      const t = setTimeout(() => setFlipShow(false), 2600);
      return () => clearTimeout(t);
    }
    if (!v.revealed) setFlipShow(false);
    return undefined;
  }, [v.revealed, v.deal]); // eslint-disable-line react-hooks/exhaustive-deps

  // Last trick, shown on request until tapped away or a few seconds pass.
  const [showLast, setShowLast] = useState(false);
  useEffect(() => { setShowLast(false); }, [v.deal, v.tricks?.length]);
  useEffect(() => {
    if (!showLast) return undefined;
    const t = setTimeout(() => setShowLast(false), 6000);
    return () => clearTimeout(t);
  }, [showLast]);

  // Bid stepper.
  const minBid = Math.max(16, (v.high?.n || 15) + 1);
  const [bidN, setBidN] = useState(minBid);
  useEffect(() => { setBidN(minBid); }, [minBid, v.deal]);
  const bidValue = Math.min(28, Math.max(minBid, bidN));

  const handRef = useRef(null);
  const width = useWidth(handRef);
  const short = useShort();
  const fan = fanLayout(hand.length, width, short);
  // Room for the full eight cards from the start, so the table does not move on the second deal.
  const full = fanLayout(8, width, short);
  const handMin = full.rows.length > 1 ? Math.ceil(full.cw * 2.24) + 14 : undefined;

  // Status line.
  let status = '';
  let tone = '';
  if (phase === 'bid') {
    const fresh0 = v.notice === 'redeal' && ids.every((id) => v.bids?.[id] == null);
    if (v.turn === me) { status = say(T.yourBid, lang); tone = 'brass'; }
    else status = fresh0 ? say(T.redeal, lang) : say(T.bidding, lang, { name: name(v.turn) });
  } else if (phase === 'trump') {
    if (v.turn === me) { status = say(T.yourTrump, lang); tone = 'brass'; } else status = say(T.choosingTrump, lang, { name: name(v.turn) });
  } else if (phase === 'double') {
    if (v.turn === me) { status = say(v.dstage === 'redouble' ? T.yourRedouble : T.yourDouble, lang); tone = 'brass'; }
    else status = say(T.deciding, lang, { name: name(v.turn) });
  } else if (phase === 'play') {
    if (v.turn === me) {
      status = v.mustTrump === me && v.revealed ? say(T.mustTrumpNow, lang) : say(v.trick?.length ? T.yourTurn : T.yourLead, lang);
      tone = 'brass';
    } else if (v.revealed && v.revealedBy && v.trick?.length && v.mustTrump === v.revealedBy && v.turn === v.revealedBy) {
      status = say(T.revealedBy, lang, { name: name(v.revealedBy) });
    } else status = say(T.theirTurn, lang, { name: name(v.turn) });
  } else if (phase === 'trick') {
    status = v.trickWinner === me ? say(T.trickToYou, lang) : say(T.trickTo, lang, { name: name(v.trickWinner) });
    tone = v.trickWinner && teamOf(v.trickWinner) === myTeam ? 'ok' : '';
  } else if (phase === 'handEnd') status = say(T.nextDeal, lang);
  else if (phase === 'over') {
    if (v.draw) status = say(T.drawGame, lang);
    else if (myTeam !== null && v.winnerTeam === myTeam) status = say(T.youWin, lang);
    else status = say(T.teamWins, lang, { names: teamNames(v.winnerTeam ?? 0) });
    tone = 'brass';
  }
  // The pair is big news: show it on the line while the next card is awaited.
  if (phase === 'play' && v.pair && v.turn === v.pair.p && !(v.turn === me)) status = say(T.pairBy, lang, { name: name(v.pair.p), target: v.target });

  const lastHand = v.history?.length ? v.history[v.history.length - 1] : null;
  const teamScores = Array.isArray(v.teamScores) ? v.teamScores : [0, 0];
  const points = Array.isArray(v.points) ? v.points : [0, 0];
  const bidTeam = bidderId ? teamOf(bidderId) : null;
  const inHand = ['double', 'play', 'trick', 'handEnd'].includes(phase) || (phase === 'trump');

  const seatStatus = (id) => {
    if (phase === 'bid') {
      const b = v.bids?.[id];
      if (b === 'pass') return { text: say(T.seatPass, lang), cls: 'is-pass' };
      if (Number.isInteger(b)) return { text: say(T.seatBid, lang, { bid: b }), cls: v.high?.p === id ? 'is-high' : '' };
      return { text: v.turn === id ? say(T.seatThinking, lang) : say(T.seatWaiting, lang), cls: 'is-wait' };
    }
    if (bidderId === id && inHand) return { text: say(T.seatBid, lang, { bid: v.bid }), cls: 'is-high' };
    return null;
  };

  const trumpCardEl = (id) => {
    if (id !== bidderId || !['trump', 'double', 'play', 'trick'].includes(phase)) return null;
    if (v.trumpDown) {
      const own = id === me && v.trumpCard;
      return (
        <span className={`tn-trumpcard${own ? ' is-own' : ''}`} role="img"
          aria-label={own ? say(T.yourTrumpCard, lang, { card: cardName(v.trumpCard) }) : say(T.trumpCardDown, lang, { name: name(id) })}>
          {own ? <CardFace card={v.trumpCard} className="tn-tc-face" /> : <CardFace faceDown className="tn-tc-face" />}
          {own ? <span className="tn-tc-shade" aria-hidden="true" /> : null}
        </span>
      );
    }
    if (flipShow && v.trumpCard) {
      return (
        <span className="tn-trumpcard is-flip" role="img" aria-label={say(T.trumpCardUp, lang, { card: cardName(v.trumpCard) })}>
          <FlipIn delay={60} duration={560}><CardFace card={v.trumpCard} trump /></FlipIn>
        </span>
      );
    }
    return null;
  };

  const seatChip = (id) => {
    const active = v.turn === id && timed;
    const st = seatStatus(id);
    const n = v.handCounts?.[id] || 0;
    const t = teamOf(id);
    return (
      <div
        key={id}
        className={`tn-seat rl-mat rl-wood-dark rl-bevel tn-seat-${seatOf[id]}${active ? ' is-turn' : ''}${left.has(id) ? ' is-left' : ''}${id === me ? ' is-me' : ''}`}
        style={{ '--seat': color(id), '--team': TEAM_COLOR[t] }}
        role="group"
        aria-label={say(T.seatLabel, lang, { name: name(id), team: teamName(t), status: st?.text || '', n })}
      >
        {id !== bottomId && n > 0 && (
          <span className="tn-backs" aria-hidden="true">
            <CardFace faceDown size={22} className="tn-back b1" />
            {n > 1 && <CardFace faceDown size={22} className="tn-back b2" />}
            {n > 2 && <CardFace faceDown size={22} className="tn-back b3" />}
            <span className="tn-count rl-mat rl-brass rl-plaque">{n}</span>
          </span>
        )}
        <span className="tn-avatar rl-disc" aria-hidden="true">{(name(id) || '?').trim().slice(0, 1).toUpperCase()}</span>
        <span className="tn-seat-main">
          <span className="tn-seat-name"><span className="tn-team-dot" aria-hidden="true" /><span className="tn-name-text">{name(id)}</span></span>
          <span className="tn-seat-sub" aria-hidden="true">
            {left.has(id) ? <span className="tn-left-tag">{say(T.left, lang)}</span> : null}
            {st ? <span className={`tn-bidtag ${st.cls}`}>{st.text}</span> : null}
          </span>
        </span>
        {v.dealer === id && <span className="tn-dealer rl-disc rl-emboss" title={say(T.dealer, lang)} aria-hidden="true">D</span>}
        {trumpCardEl(id)}
        {active ? (
          <span className="tn-seat-timer" aria-hidden="true">
            <span key={`${v.deadline}`} className="tn-seat-timer-fill" style={{ animationDuration: `${msLeft}ms` }} />
          </span>
        ) : null}
      </div>
    );
  };

  const plaque = (t) => {
    const isBid = bidTeam === t && inHand && v.target;
    const pts = points[t] || 0;
    return (
      <div key={t} className={`tn-plaque rl-mat rl-wood-dark rl-bevel${myTeam === t ? ' is-mine' : ''}`} style={{ '--team': TEAM_COLOR[t] }}
        role="group" aria-label={say(T.teamLabel, lang, { name: teamName(t), score: signed(teamScores[t]), pts })}>
        <span className="tn-pl-name"><span className="tn-team-dot" aria-hidden="true" />{teamName(t)}</span>
        <span className={`tn-pl-score${teamScores[t] < 0 ? ' is-neg' : ''}`} aria-hidden="true">{signed(teamScores[t])}</span>
        <span className="tn-pl-pts" aria-hidden="true">
          {isBid ? say(T.ofTarget, lang, { pts, target: v.target }) : say(T.cardPts, lang, { pts })}
        </span>
      </div>
    );
  };

  const contract = (
    <>
      <span className="tn-ct-hand">{say(T.hand, lang, { n: v.handNo || 1, total: v.handsCap || 1 })}</span>
      {bidderId && v.bid ? (
        <span className="tn-ct-line">
          <span className="tn-ct-bid">{say(T.contractBy, lang, { bid: v.bid, name: name(bidderId) })}</span>
          {v.mult === 2 ? <span className="tn-ct-x">{say(T.doubled, lang)}</span> : v.mult === 4 ? <span className="tn-ct-x">{say(T.redoubled, lang)}</span> : null}
        </span>
      ) : phase === 'bid' ? <span className="tn-ct-line">{v.high ? say(T.contractBy, lang, { bid: v.high.n, name: name(v.high.p) }) : say(T.noBidYet, lang)}</span> : null}
      {bidderId && v.target && v.target !== v.bid ? <span className="tn-ct-line tn-ct-target">{say(T.targetNow, lang, { target: v.target })}</span> : null}
      {bidderId && ['double', 'play', 'trick'].includes(phase) ? (
        <span className={`tn-ct-trump${v.revealed ? ' is-open' : ''}`}>
          {trumpKnown ? <><SuitIcon suit={trumpKnown} />{say(T.trumpIs, lang)}</> : say(T.trumpHidden, lang)}
        </span>
      ) : null}
    </>
  );

  const trick = Array.isArray(v.trick) ? v.trick : [];
  const winnerSlot = phase === 'trick' && v.trickWinner ? seatOf[v.trickWinner] : null;
  const canAct = !disabled && !!me && v.turn === me;
  const showBidPanel = phase === 'bid' && canAct;
  const showDouble = phase === 'double' && canAct;
  const actions = phase === 'play' && canAct && (v.canReveal || v.canPair);
  const lastTrick = phase === 'play' && v.tricks?.length ? v.tricks[v.tricks.length - 1] : null;
  // Why the game ended: a team reached +6, fell to -6, both partners left, or the hand limit.
  let whyOver = '';
  if (phase === 'over') {
    const wt = v.winnerTeam;
    if (v.draw) whyOver = say(T.whyDraw, lang);
    else if (teamScores[wt] >= 6) whyOver = say(T.whyReached, lang, { names: teamNames(wt) });
    else if (teamScores[1 - wt] <= -6) whyOver = say(T.whyFell, lang, { names: teamNames(1 - wt) });
    else if (ids.filter((_, i) => i % 2 !== wt).every((id) => left.has(id))) whyOver = say(T.whyLeft, lang);
    else whyOver = say(T.whyLimit, lang);
  }
  const iWon = phase === 'over' && !v.draw && myTeam !== null && v.winnerTeam === myTeam;

  return (
    <div className={`tn-root tn-phase-${phase || 'none'}`} aria-label={say(T.boardLabel, lang)}>
      <div className="tn-top">
        {plaque(myTeam === null ? 0 : myTeam)}
        {plaque(myTeam === null ? 1 : 1 - myTeam)}
        <div className="tn-contract-top">{contract}</div>
        {timed ? (
          <span className={`tn-secs${secs <= 5 ? ' is-low' : ''}`} role="timer" aria-live="off">{say(T.secondsLeft, lang, { s: secs })}</span>
        ) : null}
      </div>
      <p className={`tn-status${why ? ' tn-tone-bad' : tone ? ` tn-tone-${tone}` : ''}`} aria-live="polite">{why ? why.text : status}</p>

      <div className="tn-table">
        <div className="tn-felt rl-mat rl-wood rl-frame" aria-hidden="true"><div className="tn-felt-in rl-mat rl-felt rl-surface"><span className="tn-felt-mark">29</span></div></div>
        <div className="tn-contract rl-mat rl-paper">{contract}</div>
        {ids.filter((id) => id !== bottomId).map(seatChip)}
        <div className={`tn-trick${winnerSlot ? ` to-${winnerSlot}` : ''}`} aria-live="polite">
          {trick.map((t, i) => {
            const slot = seatOf[t.p];
            const [fx, fy] = FROM[slot] || [0, 0];
            return (
              <span
                key={`${t.c}-${v.deal}`}
                className={`tn-played tn-at-${slot}${phase === 'trick' && t.p === v.trickWinner ? ' is-win' : ''}`}
                style={{ '--rz': `${tilt(t.c)}deg`, '--k': i, zIndex: i + 1 }}
                role="img"
                aria-label={`${name(t.p)}: ${cardName(t.c)}`}
              >
                <Fly dx={fx} dy={fy}><CardFace card={t.c} trump={!!trumpKnown && v.revealed && t.c.slice(-1) === trumpKnown} className="tn-trick-card" /></Fly>
                {i === 0 && phase === 'play' ? <span className="cf-lead" aria-hidden="true">{say(LEAD, lang)}</span> : null}
              </span>
            );
          })}
        </div>

        {actions && (
          <div className="tn-actions">
            {v.canPair && (
              <button type="button" className="tn-act rl-key rl-key-brass" onClick={() => onMove?.({ type: 'pair' })}>{say(T.showPair, lang)}</button>
            )}
            {v.canReveal && (
              <button type="button" className="tn-act rl-key" onClick={() => onMove?.({ type: 'reveal' })}>{say(T.reveal, lang)}</button>
            )}
          </div>
        )}

        {lastTrick && !actions && !showLast && (
          <button type="button" className="tn-lastbtn rl-key" onClick={() => setShowLast(true)}>{say(T.lastTrick, lang)}</button>
        )}
        {lastTrick && showLast && (
          <div className="tn-sheet-wrap" onClick={() => setShowLast(false)}>
            <div className="tn-sheet tn-lastpanel rl-mat rl-paper rl-float" role="dialog" aria-label={say(T.lastTrick, lang)}>
              <span className="tn-sheet-title">{say(T.lastTrickTo, lang, { name: name(lastTrick.winner) })}</span>
              <div className="tn-lastcards">
                {lastTrick.cards.map((t) => (
                  <span key={t.c} className={`tn-lastcard${t.p === lastTrick.winner ? ' is-win' : ''}`} role="img" aria-label={`${name(t.p)}: ${cardName(t.c)}`}>
                    <CardFace card={t.c} />
                    <span className="tn-lastname" aria-hidden="true">{name(t.p)}</span>
                  </span>
                ))}
              </div>
              <button type="button" className="tn-btn rl-key" onClick={() => setShowLast(false)}>{say(T.close, lang)}</button>
            </div>
          </div>
        )}

        {showBidPanel && (
          <div className="tn-sheet-wrap">
            <div className="tn-sheet tn-bidpanel rl-mat rl-paper rl-float" role="group" aria-label={say(T.bidTitle, lang)}>
              <span className="tn-sheet-title">{say(T.bidTitle, lang)}</span>
              <span className="tn-sheet-sub">{v.high ? say(T.highNow, lang, { bid: v.high.n, name: name(v.high.p) }) : say(T.noBidYet, lang)}</span>
              {minBid <= 28 ? (
                <div className="tn-stepper">
                  <button type="button" className="tn-step rl-key" onClick={() => setBidN(Math.max(minBid, bidValue - 1))} disabled={bidValue <= minBid} aria-label={say(T.lower, lang)}>
                    <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10h12" /></svg>
                  </button>
                  <span className="tn-step-val" aria-live="polite">{bidValue}</span>
                  <button type="button" className="tn-step rl-key" onClick={() => setBidN(Math.min(28, bidValue + 1))} disabled={bidValue >= 28} aria-label={say(T.higher, lang)}>
                    <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10h12M10 4v12" /></svg>
                  </button>
                </div>
              ) : null}
              <div className="tn-row">
                <button type="button" className="tn-btn rl-key" onClick={() => onMove?.({ type: 'pass' })}>{say(T.pass, lang)}</button>
                {minBid <= 28 ? (
                  <button type="button" className="tn-btn tn-bid-go rl-key rl-key-brass" onClick={() => onMove?.({ type: 'bid', n: bidValue })}>{say(T.bidButton, lang, { n: bidValue })}</button>
                ) : null}
              </div>
            </div>
          </div>
        )}

        {showDouble && (
          <div className="tn-sheet-wrap">
            {/* The question is already the status line and the contract is on the table plaque, so the
                panel shows only the answers. */}
            <div className="tn-sheet tn-dblpanel rl-mat rl-paper rl-float" role="group" aria-label={say(v.dstage === 'redouble' ? T.yourRedouble : T.yourDouble, lang)}>
              <div className="tn-row">
                <button type="button" className="tn-btn rl-key" onClick={() => onMove?.({ type: v.dstage, yes: false })}>{say(v.dstage === 'redouble' ? T.noRedouble : T.noDouble, lang)}</button>
                <button type="button" className="tn-btn rl-key rl-key-brass" onClick={() => onMove?.({ type: v.dstage, yes: true })}>{say(v.dstage === 'redouble' ? T.redouble : T.double, lang)}</button>
              </div>
            </div>
          </div>
        )}

        {((phase === 'handEnd' && lastHand) || phase === 'over') && (
          <div className="tn-sheet-wrap">
            <div className={`tn-sheet tn-score rl-mat rl-paper rl-float${iWon ? ' is-win' : ''}`}>
              {iWon ? <span className="tn-burst" aria-hidden="true">{Array.from({ length: 12 }, (_, i) => <i key={i} style={{ '--a': `${i * 30}deg`, '--d': `${(i % 3) * 120}ms` }} />)}</span> : null}
              <span className="tn-sheet-title">{phase === 'over' ? say(T.finalScores, lang) : say(T.handOver, lang, { n: lastHand?.hand || 1 })}</span>
              {lastHand ? <span className="tn-sheet-sub">
                {say(T.handLine, lang, { name: name(lastHand.bidder), bid: lastHand.bid })}
                {lastHand.target !== lastHand.bid ? `, ${say(T.targetNow, lang, { target: lastHand.target })}` : ''}
                {lastHand.trump ? <> <SuitIcon suit={lastHand.trump} /></> : null}
                {lastHand.mult === 2 ? `, ${say(T.doubled, lang)}` : lastHand.mult === 4 ? `, ${say(T.redoubled, lang)}` : ''}
                {'. '}
                <b className={lastHand.made ? 'is-pos' : 'is-neg'}>{say(lastHand.made ? T.made : T.failed, lang)}</b>
              </span> : null}
              <table className="tn-score-table">
                <thead><tr><th>{say(T.team, lang)}</th><th>{say(T.cardPoints, lang)}</th><th>{say(T.change, lang)}</th><th>{say(T.total, lang)}</th></tr></thead>
                <tbody>
                  {[myTeam === null ? 0 : myTeam, myTeam === null ? 1 : 1 - myTeam].map((t) => (
                    <tr key={t} style={{ '--team': TEAM_COLOR[t] }} className={phase === 'over' && v.winnerTeam === t ? 'is-top' : ''}>
                      <td className="tn-td-name"><span className="tn-td-inner"><span className="tn-team-dot" aria-hidden="true" /><span className="tn-name-text">{teamName(t)}</span></span></td>
                      <td>{lastHand ? lastHand.points[t] : '-'}</td>
                      <td className={lastHand?.delta[t] < 0 ? 'is-neg' : lastHand?.delta[t] > 0 ? 'is-pos' : ''}>{lastHand?.delta[t] ? signed(lastHand.delta[t]) : '0'}</td>
                      <td className="tn-td-total">{signed(teamScores[t])}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {phase === 'over' ? <span className="tn-sheet-foot">{whyOver}. {say(T.handsPlayed, lang, { n: v.history?.length || 0 })}</span> : null}
              {phase === 'over' ? <RoundLog lang={lang} cols={[0, 1].map(teamName)} rows={(v.history || []).map((h) => [0, 1].map((t) => `${h.points[t]} (${signed(h.delta[t])})`))} /> : null}
            </div>
          </div>
        )}
      </div>

      <div ref={bottomRef} className="tn-bottom">
        {bottomId ? seatChip(bottomId) : null}
        <div
          ref={handRef}
          {...drag}
          className={`tn-hand${fan.rows.length > 1 ? ' is-two' : ''}`}
          style={{ '--card-w': `${fan.cw}px`, minHeight: handMin }}
          role="group"
          aria-label={say(T.handLabel, lang)}
        >
          {fan.rows.map((count, r) => {
            const startIx = r === 0 ? 0 : fan.rows[0];
            const cards = hand.slice(startIx, startIx + count);
            const rowW = fan.cw + Math.max(0, count - 1) * fan.step;
            return (
              <div key={r} className={`tn-row-cards tn-row-${r}`} style={{ width: `${rowW}px`, zIndex: r + 1 }}>
                {cards.map((c, i) => {
                  const nn = cards.length;
                  const mid = (nn - 1) / 2;
                  const d = i - mid;
                  const rot = d * Math.min(2.6, 12 / Math.max(1, nn - 1));
                  const dy = (d * d - mid * mid) * 0.22;
                  const can = cardActive && legal.has(c);
                  const dim = cardActive && phase === 'play' && !legal.has(c);
                  const up = lifted === c;
                  const fi = freshOrder.indexOf(c);
                  const isTrump = !!trumpKnown && c.slice(-1) === trumpKnown;
                  const label = dim ? say(T.cantPlay, lang, { card: cardName(c) })
                    : up ? say(phase === 'trump' ? T.layCard : T.playCard, lang, { card: cardName(c) }) : cardName(c);
                  return (
                    <button
                      key={`${v.deal}-${c}`}
                      data-card={c}
                      type="button"
                      className={`tn-card rl-liftable${up ? ' is-up is-lifted' : ''}${can ? ' is-legal' : ''}${fi >= 0 ? ' is-fresh' : ''}`}
                      style={{ left: `${i * fan.step}px`, zIndex: up ? 40 : i + 1, '--rot': `${rot.toFixed(2)}deg`, '--dy': `${dy.toFixed(1)}px`, '--fi': Math.max(0, fi) }}
                      onClick={() => tapCard(c)}
                      disabled={!cardActive}
                      aria-pressed={up}
                      aria-label={label}
                    >
                      {fi >= 0
                        ? <FlipIn delay={fi * 110 + 380}><CardFace card={c} dim={dim} trump={isTrump} /></FlipIn>
                        : <CardFace card={c} dim={dim} trump={isTrump} />}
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
  if (n.deal !== p.deal || (n.dealRound === 2 && p.dealRound === 1)) { sound('deal'); return; }
  if (n.revealed && !p.revealed) { sound('flip'); return; }
  if (n.pair && !p.pair) { sound('match'); return; }
  if ((n.tricks?.length || 0) > (p.tricks?.length || 0)) sound('trick');
  else if ((n.trick?.length || 0) > (p.trick?.length || 0)) sound('card');
  else if (n.phase === 'bid' && JSON.stringify(n.bids) !== JSON.stringify(p.bids)) sound('tap');
  else if (n.mult > p.mult) sound('thunk');
}
