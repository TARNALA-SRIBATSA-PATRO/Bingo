import { useEffect, useState } from 'react';
import { useLang } from '../../i18n/index.js';
import meta from './meta.js';
import { useViewSound } from '../../play/feel/sound';
import { withBuzz } from '../../play/feel/buzz';
import { useReal } from '../../play/real';
import './Board.css';

const PICKS = ['rock', 'paper', 'scissors'];
const SHAKE_MS = 700;

// Hand illustrations, drawn pointing up. Every part is filled with currentColor, outlined in the edge
// colour and given a soft top-to-bottom shade, painted back to front so the outlines separate the
// fingers. One shared <defs> holds the three hands; every Hand is a <use> of one of them.
const SHAPES = {
  rock: [
    { x: 14, y: 22, w: 38, h: 34, rx: 11 },
    { x: 14, y: 16, w: 10.5, h: 17, rx: 5.2 },
    { x: 23.5, y: 14, w: 10.5, h: 18, rx: 5.2 },
    { x: 33, y: 14, w: 10.5, h: 18, rx: 5.2 },
    { x: 42.5, y: 16, w: 10, h: 17, rx: 5 },
    { x: 8, y: 33, w: 27, h: 10, rx: 5 },
  ],
  paper: [
    { x: 7, y: 27, w: 10, h: 24, rx: 5, tf: 'rotate(-38 12 39)', nail: 1 },
    { x: 17, y: 8, w: 8.5, h: 32, rx: 4.2, nail: 1 },
    { x: 25.5, y: 4, w: 8.5, h: 34, rx: 4.2, nail: 1 },
    { x: 34, y: 5, w: 8.5, h: 33, rx: 4.2, nail: 1 },
    { x: 42.5, y: 10, w: 8, h: 29, rx: 4, nail: 1 },
    { x: 16, y: 28, w: 35, h: 31, rx: 10 },
  ],
  scissors: [
    { x: 18, y: 3, w: 11, h: 34, rx: 5.5, tf: 'rotate(-14 23 34)', nail: 1 },
    { x: 32, y: 3, w: 11, h: 34, rx: 5.5, tf: 'rotate(14 37 34)', nail: 1 },
    { x: 15, y: 28, w: 37, h: 29, rx: 10 },
    { x: 34, y: 24, w: 10, h: 14, rx: 5 },
    { x: 43, y: 26, w: 9.5, h: 13, rx: 4.7 },
    { x: 9, y: 38, w: 25, h: 10, rx: 5 },
  ],
};
const part = { fill: 'currentColor', stroke: 'var(--edge)', strokeWidth: 1.7, strokeLinejoin: 'round' };

function HandDefs() {
  return (
    <svg className="rps-defs" width="0" height="0" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="rps-shade" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.42" />
          <stop offset="0.38" stopColor="#fff" stopOpacity="0.05" />
          <stop offset="0.6" stopColor="#000" stopOpacity="0.12" />
          <stop offset="1" stopColor="#000" stopOpacity="0.5" />
        </linearGradient>
        {PICKS.map((k) => (
          <symbol key={k} id={`rps-h-${k}`} viewBox="0 0 64 64" overflow="visible">
            {SHAPES[k].map((s, i) => (
              <g key={i} transform={s.tf}>
                <rect x={s.x} y={s.y} width={s.w} height={s.h} rx={s.rx} {...part} />
                <rect x={s.x} y={s.y} width={s.w} height={s.h} rx={s.rx} fill="url(#rps-shade)" />
                <rect x={s.x + s.w * 0.62} y={s.y + 2} width={s.w * 0.3} height={Math.max(2, s.h - 4)} rx={s.w * 0.15} fill="#000" opacity="0.13" />
                <rect x={s.x + 1.6} y={s.y + 1.6} width={Math.max(1.4, s.w * 0.16)} height={Math.max(2, s.h * 0.5)} rx={s.w * 0.08} fill="#fff" opacity="0.22" />
                {s.nail && <rect x={s.x + s.w * 0.2} y={s.y + 1.8} width={s.w * 0.6} height={Math.min(7, s.h * 0.22)} rx={s.w * 0.3} fill="#fff" opacity="0.3" />}
              </g>
            ))}
            {k === 'rock' && <path d="M23.5 18 V29 M33 17 V29 M42.5 18 V29" fill="none" stroke="var(--edge)" strokeWidth="1.6" strokeLinecap="round" opacity="0.7" />}
            {k === 'paper' && <path d="M24 44 Q33 49 44 44" fill="none" stroke="var(--edge)" strokeWidth="1.6" strokeLinecap="round" opacity="0.6" />}
          </symbol>
        ))}
      </defs>
    </svg>
  );
}

function Hand({ pick, className = '' }) {
  return (
    <svg className={`rps-hand ${className}`} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <use href={`#rps-h-${pick}`} width="64" height="64" />
    </svg>
  );
}

function Lock({ open }) {
  return (
    <svg className="rps-lock" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d={open ? 'M5 7V5a3 3 0 0 1 5.8-1' : 'M5 7V5a3 3 0 0 1 6 0v2'} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <rect x="3" y="7" width="10" height="7.5" rx="1.8" fill="currentColor" />
    </svg>
  );
}

const reducedMotion = () => {
  try {
    return document.documentElement.classList.contains('lite') || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch { return false; }
};

export default function Board({ view, me, players = [], onMove, disabled = false }) {
  useViewSound(view, (p, n, s) => tableSounds(p, n, withBuzz(s), me));
  useReal();
  const lang = useLang() === 'hi' ? 'hi' : 'en';
  const tx = (key, vars = {}) => {
    const s = meta.text[key]?.[lang] ?? meta.text[key]?.en ?? key;
    return s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
  };

  const ids = Array.isArray(view?.players) ? view.players : [];
  const isPlayer = ids.includes(me);
  const myId = isPlayer ? me : ids[0];
  const oppId = ids.find(id => id !== myId);
  const info = id => players.find(p => p.id === id) || { id, name: String(id ?? ''), color: 'var(--ink-2)' };
  const meP = info(myId);
  const opP = info(oppId);
  const nameOf = p => (p.id === me ? tx('you') : p.name);

  const history = Array.isArray(view?.history) ? view.history : [];
  const last = history[history.length - 1];
  const phase = view?.phase;
  const showingResult = (phase === 'reveal' || (phase === 'over' && (view?.endedBy === 'score' || view?.endedBy === 'afk'))) && !!last;

  // Reveal animation: shake both fists, then flip to the picks.
  // shownLen = history entries whose reveal animation has finished. A new entry shakes first.
  const [shownLen, setShownLen] = useState(history.length);
  const calm = reducedMotion();
  const pending = history.length > shownLen && !calm;
  useEffect(() => {
    if (history.length === shownLen) return undefined;
    const wait = history.length < shownLen || calm ? 0 : SHAKE_MS;
    const t = setTimeout(() => setShownLen(history.length), wait);
    return () => clearTimeout(t);
  }, [history.length, shownLen, calm]);
  const stage = pending ? 'shake' : 'show';

  const revealing = showingResult && stage === 'shake';
  const revealed = showingResult && stage === 'show';
  const roundWinner = revealed ? last.winner : undefined;
  const sideClass = id => {
    if (!revealed) return '';
    if (roundWinner === null) return 'is-draw';
    return roundWinner === id ? 'is-win' : 'is-lose';
  };

  // While the fists shake, keep the new round's score and history entry out of sight.
  const scoreOf = id => (view?.scores?.[id] ?? 0) - (revealing && last.winner === id ? 1 : 0);
  const shownHistory = revealing ? history.slice(0, -1) : history;

  const myPick = isPlayer ? view?.myPick : null;
  const canPick = isPlayer && phase === 'pick' && !disabled && typeof onMove === 'function';

  // What each hand shows
  const handFor = (id) => {
    if (showingResult) return revealing ? 'rock' : last.picks?.[id];
    if (id === myId && myPick) return myPick;
    return 'rock';
  };

  let status;
  if (phase === 'over') {
    if (view?.endedBy === 'left') status = tx('opponentLeft', { name: view.winner === myId ? opP.name : meP.name });
    else if (view?.endedBy === 'afk' && stage !== 'shake') status = view.away?.length === 1 ? tx('awayLost', { name: nameOf(info(view.away[0])) }) : tx('bothAway');
    else if (view?.endedBy === 'afk') status = '';
    else if (!view?.winner) status = tx('drawMatch');
    else if (stage === 'shake') status = '';
    else status = view.winner === me ? tx('youWin') : tx('theyWin', { name: info(view.winner).name });
  } else if (phase === 'reveal') {
    if (revealing) status = '';
    else if (last?.winner == null) status = tx('drawRound');
    else status = last.winner === me ? tx('youWinRound') : tx('theyWinRound', { name: info(last.winner).name });
  } else if (!isPlayer) {
    status = tx('round', { n: view?.round ?? 1 });
  } else if (myPick) {
    status = view?.picked?.[oppId] ? tx('youPicked') : tx('waiting', { name: opP.name });
  } else {
    status = tx('pickNow');
  }

  const beatsLine = revealed && last.winner
    ? tx('beats', { a: tx(last.picks[last.winner]), b: tx(last.picks[ids.find(i => i !== last.winner)]) })
    : '';

  const playerBar = (p, pos) => {
    const picked = phase === 'pick' && !!view?.picked?.[p.id];
    const autoed = showingResult && revealed && last.auto?.[p.id];
    return (
      <div className={`rps-bar rps-bar-${pos} ${sideClass(p.id)}`} style={{ '--pc': p.color }}>
        <span className="rps-dot" aria-hidden="true" />
        <span className="rps-name">{nameOf(p)}</span>
        {phase === 'pick' && (
          <span className={`rps-state ${picked ? 'is-picked' : ''}`}>
            {picked ? <Lock /> : <span className="rps-dots" aria-hidden="true"><i /><i /><i /></span>}
            <span>{picked ? tx('picked') : tx('choosing')}</span>
          </span>
        )}
        {autoed && <span className="rps-state">{tx('auto')}</span>}
        <span className="rps-score" aria-label={`${nameOf(p)} ${scoreOf(p.id)}`}>
          {scoreOf(p.id)}
        </span>
      </div>
    );
  };

  const handKey = showingResult ? `${history.length}-${stage}` : 'idle';

  return (
    <div className="rps-board" data-phase={phase}>
      <HandDefs />
      {playerBar(opP, 'top')}

      <div className="rps-arena rl-mat rl-felt">
        <div className={`rps-side rps-side-top ${sideClass(oppId)}`} style={{ '--pc': opP.color }}>
          <div className={`rps-handwrap ${revealing ? 'is-shaking' : ''} ${revealed ? 'is-popped' : ''}`} key={`o${handKey}`}>
            <Hand pick={handFor(oppId)} className={`${!showingResult && view?.picked?.[oppId] ? 'is-ready' : ''}${revealing ? ' rps-morph-out' : ''}`} />
            {revealing && <Hand pick={last.picks?.[oppId] || 'rock'} className="rps-morph-in" />}
          </div>
        </div>

        <div className="rps-mid">
          <span className="rps-round">
            {tx('round', { n: view?.round ?? 1 })}
            <span className="rps-sep" aria-hidden="true" />
            {tx('firstTo', { total: view?.firstTo ?? 3 })}
          </span>
          <p className="rps-status" role="status" aria-live="polite">{status || '\u00a0'}</p>
          <span className="rps-beats">{beatsLine || '\u00a0'}</span>
        </div>

        <div className={`rps-side rps-side-bottom ${sideClass(myId)}`} style={{ '--pc': meP.color }}>
          <div className={`rps-handwrap ${revealing ? 'is-shaking' : ''} ${revealed ? 'is-popped' : ''}`} key={`m${handKey}`}>
            <Hand pick={handFor(myId)} className={`${!showingResult && myPick ? 'is-ready' : ''}${revealing ? ' rps-morph-out' : ''}`} />
            {revealing && <Hand pick={last.picks?.[myId] || 'rock'} className="rps-morph-in" />}
          </div>
        </div>
      </div>

      <ol className="rps-history" aria-label={tx('history')}>
        {shownHistory.length === 0 && <li className="rps-history-empty">{tx('noRounds')}</li>}
        {shownHistory.slice(-9).map(h => {
          const w = h.winner == null ? 'draw' : h.winner === myId ? 'me' : 'opp';
          const color = h.winner == null ? undefined : info(h.winner).color;
          return (
            <li key={h.round} className={`rps-h rps-h-w-${w}`} style={color ? { '--pc': color } : undefined}
              title={`${tx('round', { n: h.round })}: ${tx(h.picks?.[myId])} / ${tx(h.picks?.[oppId])}`}>
              <Hand pick={h.picks?.[oppId]} className="rps-h-top" />
              <Hand pick={h.picks?.[myId]} className="rps-h-bot" />
            </li>
          );
        })}
      </ol>

      {playerBar(meP, 'bottom')}

      {isPlayer && (
        <div className="rps-choices" role="group" aria-label={tx('choices')}>
          {PICKS.map(p => (
            <button
              key={p}
              type="button"
              className={`rps-choice rl-key rl-liftable ${myPick === p ? 'is-selected is-lifted' : ''}`}
              aria-pressed={myPick === p}
              disabled={!canPick}
              onClick={() => { if (canPick && myPick !== p) onMove({ pick: p }); }}
            >
              <Hand pick={p} />
              <span className="rps-choice-label">{tx(p)}</span>
              {myPick === p && phase === 'pick' && <span className="rps-choice-lock"><Lock /></span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// Sounds from what changed in the view (play/feel/sound.js).
function tableSounds(p, n, sound, me) {
  if ((n.history?.length || 0) <= (p.history?.length || 0)) return;
  sound('flip');
  const w = n.history[n.history.length - 1]?.winner;
  if (w) setTimeout(() => sound(w === me ? 'match' : 'miss'), 280);
}
