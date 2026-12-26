// Quiz Antakshari board: a game-show question card with a countdown ring, four large answer
// buttons, live player chips, a reveal that lights up the right option, and a topic picker for the
// round winner. Question text and options arrive in the view (room language); the correct
// option arrives only at reveal, so no answer-bearing file ships to the client for online play.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n/index.js';
import meta from './meta.js';
import { useViewSound, useGameSound } from '../../play/feel/sound';
import { haptic } from '../../utils/haptics.js';
import { useStableBox } from '../../play/stableBox.js';
import './Board.css';

function fill(str, vars) {
  return String(str).replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k])));
}

const LETTERS = ['A', 'B', 'C', 'D'];
const Icon = {
  check: <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>,
  cross: <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>,
  dots: <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="3.5" cy="8" r="1.5" fill="currentColor" /><circle cx="8" cy="8" r="1.5" fill="currentColor" /><circle cx="12.5" cy="8" r="1.5" fill="currentColor" /></svg>,
  dash: <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 8h8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>,
  star: <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5l1.9 4.1 4.4.5-3.3 3 .9 4.4L8 11.3l-3.9 2.2.9-4.4-3.3-3 4.4-.5z" fill="currentColor" /></svg>,
};
const ST_ICON = { thinking: Icon.dots, answered: Icon.check, correct: Icon.check, wrong: Icon.cross, missed: Icon.dash, left: Icon.dash };

// Remaining time without trusting that the local clock matches the server's.
function useCountdown(key, startedAt, deadline, active) {
  const endRef = useRef({ key: null, end: 0, total: 1 });
  const total = Math.max(1, (deadline || 0) - (startedAt || 0));
  if (endRef.current.key !== key) {
    const now = Date.now();
    const naive = (deadline || 0) - now;
    const left = naive < -1000 || naive > total + 1000 ? total : Math.min(total, Math.max(0, naive));
    endRef.current = { key, end: now + left, total };
  }
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return undefined;
    let raf = 0;
    let last = 0;
    const tick = (t) => {
      if (t - last > 100) { last = t; setNow(Date.now()); }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active, key]);
  const left = Math.max(0, endRef.current.end - now);
  return { left, frac: Math.min(1, left / endRef.current.total) };
}

export default function Board({ view, me, players = [], onMove, disabled }) {
  useViewSound(view, (p, n, s) => tableSounds(p, n, s, me));
  const sound = useGameSound();
  const uiLang = useLang();
  const tx = meta.text[uiLang] || meta.text.en;
  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  const phase = view?.phase;
  // Answers and the topic picker share one slot that keeps its tallest height, so the card above
  // does not jump between questions.
  const bottomRef = useRef(null);
  useStableBox(bottomRef, phase === 'over');
  const isPlayer = !!me && !!view?.active?.includes(me);
  const qKey = `${view?.round}-${view?.startedAt}-${phase === 'question' ? 'q' : 'r'}`;
  const timerKey = phase === 'question' ? `q${view?.startedAt}` : `p${view?.deadline}`;
  const { left, frac } = useCountdown(timerKey, phase === 'question' ? view?.startedAt : view?.deadline - (phase === 'pick' ? 8000 : 2500), view?.deadline, phase === 'question' || phase === 'pick');
  const canAnswer = phase === 'question' && isPlayer && !view?.mine && !disabled;
  const canPick = phase === 'pick' && view?.pickerId === me && !disabled;

  const answer = useCallback((choice) => { if (canAnswer) { sound('tap'); haptic('move'); onMove?.({ type: 'answer', choice }); } }, [canAnswer, onMove, sound]);
  const answerRef = useRef(answer);
  answerRef.current = answer;
  useEffect(() => {
    const onKey = (e) => {
      const el = e.target;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const i = '1234'.indexOf(e.key) >= 0 && e.key.length === 1 ? Number(e.key) - 1 : ['a', 'b', 'c', 'd'].indexOf(e.key.toLowerCase());
      if (i < 0 || i > 3) return;
      answerRef.current(i);
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!view) return null;
  const order = view.players || [];
  const secs = Math.ceil(left / 1000);
  const urgent = phase === 'question' && secs <= 3;
  const reveal = view.reveal;
  const q = view.q || null;
  const mine = view.mine;
  const myRes = reveal?.results?.[me];
  const showReveal = phase !== 'question' && reveal;
  const R = 24;
  const C = 2 * Math.PI * R;
  const roundNo = showReveal ? reveal.round : view.round;
  const catName = tx.cats[view.cat] || view.cat;

  let msg = null;
  let tone = '';
  if (phase === 'question') {
    if (mine) { msg = tx.locked; tone = 'info'; } else if (!isPlayer) msg = tx.spectating;
  } else if (phase === 'reveal' && showReveal && isPlayer) {
    if (myRes && myRes.points > 0) { msg = fill(tx.youRight, { pts: myRes.points }); tone = 'ok'; }
    else if (myRes) { msg = tx.youWrong; tone = 'bad'; }
    else { msg = tx.youMissed; tone = 'bad'; }
  }

  const ranking = phase === 'over'
    ? [...order].sort((a, b) => (view.scores[b] || 0) - (view.scores[a] || 0))
    : null;

  return (
    <div className={`qz-board qz-ph-${phase}`}>
      <div className="qz-top">
        <span className="qz-cat">{catName}</span>
        <span className="qz-progress">
          {fill(tx.question, { n: Math.min(roundNo, view.total), total: view.total })}
          {view.q && <span className="qz-level"> · {tx.level[view.q.difficulty]}</span>}
        </span>
      </div>

      <ul className={`qz-chips qz-n${order.length}`}>
        {order.map((id) => {
          const p = byId[id] || { name: id, color: 'var(--ink-3)' };
          const st = view.status?.[id] || 'thinking';
          const res = reveal?.results?.[id];
          return (
            <li key={id} className={`qz-chip st-${st}${id === me ? ' is-me' : ''}${view.pickerId === id ? ' is-picker' : ''}`} style={{ '--pc': p.color }}>
              <span className="qz-chip-name">{id === me ? tx.you : p.name}</span>
              <span className="qz-chip-row">
                <span className="qz-chip-score"><span key={view.scores?.[id] ?? 0} className="qz-flip">{view.scores?.[id] ?? 0}</span></span>
                <span className="qz-chip-st" title={tx[st]} aria-label={tx[st]}>
                  {reveal?.winnerId === id && phase !== 'question' ? Icon.star : ST_ICON[st]}
                </span>
              </span>
              {showReveal && res && res.points > 0 && (
                <span key={reveal.round} className="qz-pop">+{res.points}</span>
              )}
            </li>
          );
        })}
      </ul>

      <section className={`qz-card${urgent ? ' is-urgent' : ''}`} aria-live="polite">
        <div className="qz-ring" aria-hidden="true">
          <svg viewBox="0 0 56 56">
            <circle className="qz-ring-bg" cx="28" cy="28" r={R} />
            {(phase === 'question' || phase === 'pick') && (
              <circle className="qz-ring-fg" cx="28" cy="28" r={R}
                strokeDasharray={C} strokeDashoffset={C * (1 - frac)} transform="rotate(-90 28 28)" />
            )}
          </svg>
          <span className="qz-ring-num">{phase === 'question' || phase === 'pick' ? secs : ''}</span>
        </div>
        {view.round === view.total && phase === 'question' && <span className="qz-final">{tx.final}</span>}
        <div className="qz-q" key={qKey}>
          {q ? q.text : <span className="qz-load">{tx.loading}</span>}
        </div>
      </section>

      <div className={`qz-msg ${tone}`}>
        {msg || (phase === 'reveal' && !reveal?.winnerId ? tx.nobodyWon : '')}
        {phase === 'pick' && (canPick ? tx.youPick : fill(tx.winnerPicks, { name: byId[view.pickerId]?.name || '' }))}
        {phase === 'over' && tx.standings}
        {!msg && phase === 'question' && !mine && isPlayer ? '\u00a0' : null}
      </div>

      <div ref={bottomRef} className="qz-bottom">
        {phase === 'pick' ? (
          <div className="qz-picker" role="group">
            {view.offered.map((id) => (
              <button key={id} type="button" className="qz-pick" disabled={!canPick} onClick={() => { sound('tap'); haptic('move'); onMove?.({ type: 'pick-category', id }); }}>
                {tx.cats[id] || id}
              </button>
            ))}
          </div>
        ) : phase === 'over' ? (
          <ol className="qz-rank">
            {ranking.map((id, i) => {
              const p = byId[id] || { name: id, color: 'var(--ink-3)' };
              return (
                <li key={id} className={`qz-rank-row${view.result?.winners?.includes(id) ? ' win' : ''}`} style={{ '--pc': p.color }}>
                  <span className="qz-rank-n">{i + 1}</span>
                  <span className="qz-res-dot" />
                  <span className="qz-rank-name">{id === me ? tx.you : p.name}</span>
                  <span className="qz-rank-pts">{view.scores[id] ?? 0}</span>
                </li>
              );
            })}
          </ol>
        ) : (
          <div className="qz-opts" role="group">
            {[0, 1, 2, 3].map((i) => {
              const isMine = mine ? mine.choice === i : myRes?.choice === i;
              const isRight = showReveal && reveal.answer === i;
              const isWrongPick = showReveal && isMine && !isRight;
              const pickers = showReveal ? order.filter((id) => reveal.results?.[id]?.choice === i) : [];
              return (
                <button key={i} type="button"
                  className={`qz-opt o${i}${isMine ? ' is-mine' : ''}${isRight ? ' is-right' : ''}${isWrongPick ? ' is-wrong' : ''}${showReveal && !isRight && !isWrongPick ? ' is-dim' : ''}`}
                  disabled={!canAnswer} onClick={() => answer(i)} aria-label={fill(tx.option, { l: LETTERS[i] })}>
                  <span className="qz-letter">{LETTERS[i]}</span>
                  <span className="qz-opt-text">{q ? q.options[i] : ''}</span>
                  {pickers.length > 0 && (
                    <span className="qz-dots">
                      {pickers.map((id) => <span key={id} className="qz-dot" style={{ background: byId[id]?.color || 'var(--ink-3)' }} title={byId[id]?.name} />)}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

// Sounds from what changed in the view (play/feel/sound.js).
function tableSounds(p, n, sound, me) {
  if (p.phase !== 'question' || n.phase === 'question') return;
  const st = n.status?.[me];
  if (st === 'correct') sound('match');
  else if (st === 'wrong') sound('miss');
}
