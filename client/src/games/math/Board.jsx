// Math Duel board: a game-show question card with a countdown ring, an on-screen number pad
// (the phone keyboard never opens), live player chips and a reveal panel.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n/index.js';
import meta from './meta.js';
import { useViewSound } from '../../play/feel/sound';
import { useStableBox } from '../../play/stableBox.js';
import './Board.css';

const MAX_DIGITS = 5;

function fill(str, vars) {
  return String(str).replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k])));
}

// Question tokens to display pieces. '%' reads "25% of 80".
function Expr({ expr, of }) {
  if (!expr) return null;
  const out = [];
  expr.forEach((t, i) => {
    if (t === '²') out.push(<sup key={i} className="md-sq">2</sup>);
    else if (t === '%') out.push(<span key={i} className="md-pct">%<span className="md-of"> {of} </span></span>);
    else if (t === '(' || t === ')') out.push(<span key={i} className="md-paren">{t}</span>);
    else if (typeof t === 'string') out.push(<span key={i} className="md-op"> {t} </span>);
    else out.push(<span key={i}>{t}</span>);
  });
  return <>{out}</>;
}

const Icon = {
  check: <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>,
  star: <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5l1.9 4.1 4.4.5-3.3 3 .9 4.4L8 11.3l-3.9 2.2.9-4.4-3.3-3 4.4-.5z" fill="currentColor" /></svg>,
  lock: <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="7" width="10" height="7" rx="1.5" fill="currentColor" /><path d="M5.5 7V5a2.5 2.5 0 015 0v2" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>,
  dots: <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="3.5" cy="8" r="1.5" fill="currentColor" /><circle cx="8" cy="8" r="1.5" fill="currentColor" /><circle cx="12.5" cy="8" r="1.5" fill="currentColor" /></svg>,
  dash: <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 8h8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>,
  back: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5h11v14H9l-6-7z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" /><path d="M12 9.5l5 5M17 9.5l-5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>,
  bolt: <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M9.5 1L3 9h4l-1 6 6.5-8h-4z" fill="currentColor" /></svg>,
};
const STATUS_ICON = { thinking: Icon.dots, answered: Icon.check, first: Icon.star, locked: Icon.lock, missed: Icon.dash, left: Icon.dash };

// Remaining time without trusting that the local clock matches the server's: the question's own
// length (deadline - startedAt) is clock-free; the local clock is used only if it agrees.
function startClock(key, startedAt, deadline) {
  const total = Math.max(1, (deadline || 0) - (startedAt || 0));
  const now = Date.now();
  const naive = (deadline || 0) - now;
  const left = naive < -1000 || naive > total + 1000 ? total : Math.min(total, Math.max(0, naive));
  return { key, end: now + left, total };
}

function useCountdown(key, startedAt, deadline, active) {
  const [clock, setClock] = useState(() => startClock(key, startedAt, deadline));
  if (clock.key !== key) setClock(startClock(key, startedAt, deadline));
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
  const left = Math.max(0, clock.end - now);
  return { left, frac: Math.min(1, left / clock.total) };
}

export default function Board({ view, me, players = [], onMove, disabled }) {
  useViewSound(view, (p, n, s) => tableSounds(p, n, s, me));
  const lang = useLang();
  const tx = meta.text[lang] || meta.text.en;
  const [entry, setEntry] = useState('');
  // The pad and the reveal list swap places each round; the area keeps its tallest height so the
  // question card above never jumps.
  const bottomRef = useRef(null);
  useStableBox(bottomRef, view?.total);
  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  const roundKey = `${view?.round}-${view?.startedAt}`;
  const phase = view?.phase;
  const isPlayer = !!me && !!view?.active?.includes(me);
  const canAnswer = phase === 'question' && isPlayer && !view?.mine && !disabled;
  const { left, frac } = useCountdown(roundKey, view?.startedAt, view?.deadline, phase === 'question');

  // A fresh question clears the entry.
  const [entryRound, setEntryRound] = useState(roundKey);
  if (entryRound !== roundKey) { setEntryRound(roundKey); setEntry(''); }

  const press = (k) => {
    if (!canAnswer) return;
    setEntry((e) => {
      if (k === 'del') return e.slice(0, -1);
      if (k === '-') return e.startsWith('-') ? e.slice(1) : `-${e}`;
      const digits = e.replace('-', '');
      if (digits.length >= MAX_DIGITS) return e;
      if (digits === '0') return e.replace('0', '') + k;
      return e + k;
    });
  };
  const submit = () => {
    if (!canAnswer) return;
    const n = Number(entry);
    if (!entry || entry === '-' || !Number.isSafeInteger(n)) return;
    onMove?.({ answer: n });
  };

  // Physical keyboard on desktop. Ignored while typing in a text field (room chat).
  const pressRef = useRef(press);
  const submitRef = useRef(submit);
  useEffect(() => {
    pressRef.current = press;
    submitRef.current = submit;
  });
  useEffect(() => {
    const onKey = (e) => {
      const el = e.target;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^[0-9]$/.test(e.key)) pressRef.current(e.key);
      else if (e.key === '-' || e.key === 'Subtract') pressRef.current('-');
      else if (e.key === 'Backspace') pressRef.current('del');
      else if (e.key === 'Enter') submitRef.current();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!view) return null;
  const order = view.players || [];
  const secs = Math.ceil(left / 1000);
  const urgent = phase === 'question' && secs <= 3;
  const reveal = phase !== 'question' ? view.reveal : null;
  const mine = view.mine;

  let entryMsg = null;
  let entryTone = '';
  if (phase === 'question' && mine) {
    if (mine.status === 'correct') { entryMsg = mine.points === 3 ? tx.correctFirst : tx.correctLater; entryTone = 'ok'; }
    else { entryMsg = mine.points < 0 ? tx.wrong : tx.wrongNoLoss; entryTone = 'bad'; }
  } else if (phase === 'question' && !isPlayer) {
    entryMsg = tx.spectating;
  }

  const R = 24;
  const C = 2 * Math.PI * R;

  return (
    <div className={`md-board md-${phase}`}>
      <div className="md-top">
        <span className="md-progress">
          {fill(tx.question, { n: Math.min(view.round, view.total), total: view.total })}
        </span>
        <span className="md-level">{tx.level[view.level] || view.level}</span>
      </div>

      <ul className={`md-chips md-n${order.length}`}>
        {order.map((id) => {
          const p = byId[id] || { name: id, color: 'var(--ink-3)' };
          const st = view.status?.[id] || 'thinking';
          const res = reveal?.results?.[id];
          const streak = view.streaks?.[id] || 0;
          return (
            <li key={id} className={`md-chip st-${st}${id === me ? ' is-me' : ''}`} style={{ '--pc': p.color }}>
              <span className="md-chip-head">
                <span className="md-av" aria-hidden="true">{(p.name || '?').trim().charAt(0).toUpperCase()}</span>
                <span className="md-chip-name">{p.name}</span>
              </span>
              <span className="md-chip-row">
                <span className="md-chip-score"><span key={view.scores?.[id] ?? 0} className="md-flip">{view.scores?.[id] ?? 0}</span></span>
                <span className="md-chip-st" title={tx[st]} aria-label={tx[st]}>{STATUS_ICON[st]}</span>
                {streak >= 2 && (
                  <span className="md-streak" title={fill(tx.streak, { n: streak })}>{Icon.bolt}{streak}</span>
                )}
              </span>
              {res && res.points !== 0 && (
                <span key={`${view.reveal.round}`} className={`md-pop ${res.points > 0 ? 'up' : 'down'}`}>
                  {res.points > 0 ? `+${res.points}` : `−${-res.points}`}
                </span>
              )}
            </li>
          );
        })}
      </ul>

      <section className={`md-card${urgent ? ' is-urgent' : ''}${phase !== 'question' ? ' no-ring' : ''}${entryTone ? ` is-${entryTone}` : ''}`} aria-live="polite">
        {phase === 'question' && (
        <div className="md-ring" aria-hidden="true">
          <svg viewBox="0 0 56 56">
            <circle className="md-ring-bg" cx="28" cy="28" r={R} />
            <circle className="md-ring-fg" cx="28" cy="28" r={R}
              strokeDasharray={C} strokeDashoffset={C * (1 - frac)} transform="rotate(-90 28 28)" />
          </svg>
          <span className="md-ring-num">{secs}</span>
        </div>
        )}
        {view.round === view.total && phase === 'question' && <span className="md-final">{tx.final}</span>}
        <div className={`md-q${(view.q?.expr?.length || 0) >= 6 ? ' is-long' : ''}`} key={roundKey}>
          <Expr expr={view.q?.expr} of={tx.of} />
          <span className="md-eq"> = </span>
          {reveal ? <span className="md-ans">{reveal.answer}</span> : <span className="md-qm">?</span>}
        </div>
        {entryTone && (
          <svg key={`${roundKey}-${entryTone}`} className={`md-chalk ${entryTone}`} viewBox="0 0 40 40" aria-hidden="true" focusable="false">
            {entryTone === 'ok'
              ? <path d="M7 21 L16 30 L34 9" pathLength="1" />
              : <><path d="M9 9 L31 31" pathLength="1" /><path d="M31 9 L9 31" pathLength="1" className="md-chalk-2" /></>}
          </svg>
        )}
      </section>

      <div className={`md-entry ${entryTone}`}>
        {phase === 'question' && !entryMsg && (
          <>
            <span className="md-entry-label">{tx.typeAnswer}</span>
            <span className="md-entry-val">{entry || '\u00a0'}<span className="md-caret" /></span>
          </>
        )}
        {phase === 'question' && entryMsg && (
          <span className="md-entry-msg">
            {entryMsg}{isPlayer && <span className="md-entry-sub">{mine ? ` · ${mine.value}` : ''}</span>}
          </span>
        )}
        {reveal && (
          <span className="md-entry-msg">
            {reveal.firstId
              ? fill(tx.firstBy, { name: byId[reveal.firstId]?.name || reveal.firstId, s: ((reveal.results[reveal.firstId]?.ms || 0) / 1000).toFixed(1) })
              : tx.nobody}
          </span>
        )}
      </div>

      <div className="md-bottom" ref={bottomRef}>
        {phase === 'question' ? (
          <div className="md-pad" role="group" aria-label={tx.typeAnswer}>
            {['1', '2', '3'].map((k) => <Key key={k} k={k} onPress={press} off={!canAnswer} />)}
            <button type="button" className="md-key md-key-fn" onClick={() => press('del')} disabled={!canAnswer} aria-label={tx.clear}>{Icon.back}</button>
            {['4', '5', '6'].map((k) => <Key key={k} k={k} onPress={press} off={!canAnswer} />)}
            <button type="button" className="md-key md-key-fn" onClick={() => press('-')} disabled={!canAnswer} aria-label={tx.minus}>−</button>
            {['7', '8', '9'].map((k) => <Key key={k} k={k} onPress={press} off={!canAnswer} />)}
            <button type="button" className="md-key md-key-go" onClick={submit}
              disabled={!canAnswer || !entry || entry === '-'}>{tx.submit}</button>
            <button type="button" className="md-key md-key-zero" onClick={() => press('0')} disabled={!canAnswer}>0</button>
          </div>
        ) : (
          <ol className="md-results">
            {[...order]
              .sort((a, b) => rankOf(reveal, a) - rankOf(reveal, b))
              .map((id) => {
                const p = byId[id] || { name: id, color: 'var(--ink-3)' };
                const r = reveal?.results?.[id];
                const st = !r ? 'missed' : r.status === 'correct' ? (reveal.firstId === id ? 'first' : 'answered') : 'locked';
                return (
                  <li key={id} className={`md-res st-${st}`} style={{ '--pc': p.color }}>
                    <span className="md-res-dot" />
                    <span className="md-res-name">{p.name}</span>
                    <span className="md-res-val">{r ? r.value : '–'}</span>
                    <span className="md-res-ms">{r ? fill(tx.seconds, { s: (r.ms / 1000).toFixed(1) }) : tx.missed}</span>
                    <span className={`md-res-pts ${r && r.points > 0 ? 'up' : r && r.points < 0 ? 'down' : ''}`}>
                      {r ? (r.points > 0 ? `+${r.points}` : r.points < 0 ? `−${-r.points}` : '0') : '0'}
                    </span>
                  </li>
                );
              })}
          </ol>
        )}
      </div>
    </div>
  );
}

function rankOf(reveal, id) {
  const r = reveal?.results?.[id];
  if (!r) return 1e9;
  if (r.status !== 'correct') return 1e8 + r.ms;
  return r.ms;
}

function Key({ k, onPress, off }) {
  return (
    <button type="button" className="md-key" onClick={() => onPress(k)} disabled={off}>{k}</button>
  );
}

// Sounds from what changed in the view (play/feel/sound.js).
function tableSounds(p, n, sound) {
  const a = n.mine?.status;
  if (a && a !== p.mine?.status) sound(a === 'wrong' ? 'miss' : 'match');
}
