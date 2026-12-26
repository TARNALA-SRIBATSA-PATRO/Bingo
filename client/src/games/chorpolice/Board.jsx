import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n';
import meta from './meta.js';
import { useViewSound } from '../../play/feel/sound';
import { withBuzz } from '../../play/feel/buzz';
import { useReal, Flip3D } from '../../play/real';
import './Board.css';

// Seats around the table, starting with the viewer at the bottom and going clockwise.
const SLOTS = ['bottom', 'left', 'top', 'right'];
// Centre of each slot inside the table (percent), for the 800 token that moves on a wrong guess.
const SLOT_XY = { bottom: [50, 80], left: [16.7, 47], top: [50, 14], right: [83.3, 47] };
const POINTS = { raja: 1000, mantri: 800, sipahi: 500, chor: 0 };
const FALLBACK_COLORS = ['var(--brass)', 'var(--info)', 'var(--ok)', 'var(--bad)'];

function say(entry, lang, vars) {
  const s = (entry && (entry[lang] || entry.en)) || '';
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k]))) : s;
}

const fmt = (n) => (Number.isFinite(n) ? n.toLocaleString('en-IN') : '0');

// Original line-art icons, drawn on a 48 grid in currentColor.
export function RoleIcon({ role, className = '' }) {
  const cls = `cp-icon ${className}`;
  if (role === 'raja') {
    return (
      <svg className={cls} viewBox="0 0 48 48" aria-hidden="true">
        <path d="M8 33 L6 14 L16.5 22 L24 9 L31.5 22 L42 14 L40 33 Z" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="2.6" strokeLinejoin="round" />
        <rect x="8" y="35.5" width="32" height="5" rx="1.5" fill="currentColor" />
        <circle cx="24" cy="9" r="2.6" fill="currentColor" />
        <circle cx="6" cy="14" r="2.3" fill="currentColor" />
        <circle cx="42" cy="14" r="2.3" fill="currentColor" />
        <circle cx="24" cy="27" r="2.8" fill="currentColor" />
      </svg>
    );
  }
  if (role === 'mantri') {
    return (
      <svg className={cls} viewBox="0 0 48 48" aria-hidden="true">
        <path d="M13 9 H36 a4 4 0 0 1 4 4 V37 a3 3 0 0 1 -3 3 H15 a4 4 0 0 1 -4 -4 V12" fill="currentColor" fillOpacity="0.18" stroke="currentColor" strokeWidth="2.6" strokeLinejoin="round" />
        <path d="M11 12 a3 3 0 0 1 6 0 V36 a4 4 0 0 1 -4 4" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
        <path d="M21 18 H34 M21 24 H34 M21 30 H29" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
      </svg>
    );
  }
  if (role === 'sipahi') {
    return (
      <svg className={cls} viewBox="0 0 48 48" aria-hidden="true">
        <path d="M24 5 L39 10.5 V23 C39 32.5 32.5 39 24 43 C15.5 39 9 32.5 9 23 V10.5 Z" fill="currentColor" fillOpacity="0.18" stroke="currentColor" strokeWidth="2.6" strokeLinejoin="round" />
        <path d="M24 14.5 L26.6 20.2 L32.8 20.8 L28.1 24.9 L29.5 31 L24 27.8 L18.5 31 L19.9 24.9 L15.2 20.8 L21.4 20.2 Z" fill="currentColor" />
      </svg>
    );
  }
  if (role === 'chor') {
    return (
      <svg className={cls} viewBox="0 0 48 48" aria-hidden="true">
        <path d="M4 21 C10 15 17 16 24 19 C31 16 38 15 44 21 C44 29 38 33 31 32 C28 31.5 26 29 24 29 C22 29 20 31.5 17 32 C10 33 4 29 4 21 Z" fill="currentColor" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
        <ellipse cx="15" cy="24" rx="4.6" ry="3" fill="var(--bg)" />
        <ellipse cx="33" cy="24" rx="4.6" ry="3" fill="var(--bg)" />
        <path d="M4 21 L1 16 M44 21 L47 16" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      </svg>
    );
  }
  return null;
}

function ChitBack() {
  const pid = 'cp-lat' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  return (
    <svg className="cp-back-art" viewBox="0 0 60 80" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
      <defs>
        <pattern id={pid} width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <path d="M0 6 H12 M6 0 V12" stroke="currentColor" strokeOpacity="0.16" strokeWidth="1.2" />
        </pattern>
      </defs>
      <rect width="60" height="80" fill={`url(#${pid})`} />
      <rect x="4" y="4" width="52" height="72" rx="5" fill="none" stroke="currentColor" strokeOpacity="0.4" strokeWidth="1.2" />
      <path d="M4 40 H56" stroke="currentColor" strokeOpacity="0.25" strokeWidth="1" strokeDasharray="2 2" />
      <circle cx="30" cy="40" r="11" fill="none" stroke="currentColor" strokeOpacity="0.55" strokeWidth="1.6" />
      <path d="M30 32 L37 40 L30 48 L23 40 Z" fill="currentColor" fillOpacity="0.55" />
    </svg>
  );
}

// Ticks while a deadline is running, so the countdown re-renders.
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

export default function Board({ view, me, players = [], onMove, disabled = false }) {
  useViewSound(view, (p, n, s) => tableSounds(p, n, withBuzz(s), me));
  useReal();
  const lang = useLang();
  const T = meta.text;
  const v = view || {};
  const ids = Array.isArray(v.players) ? v.players : [];
  const phase = v.phase;

  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  const name = (id) => (id === me ? say(T.you, lang) : byId[id]?.name || '');
  const color = (id) => byId[id]?.color || FALLBACK_COLORS[Math.max(0, ids.indexOf(id))] || 'var(--ink-2)';
  const roleName = (r) => say(T.roles[r], lang);

  // Seat order: the viewer at the bottom; spectators see the first player at the bottom.
  const mine = ids.indexOf(me);
  const base = mine >= 0 ? mine : 0;
  const seatOf = {};
  ids.forEach((id, i) => { seatOf[id] = SLOTS[(i - base + 4) % 4]; });

  // Keep the last role shown on each card so a card flipping face down does not go blank mid-turn.
  const lastRole = useRef({});
  for (const id of ids) if (v.roles?.[id]) lastRole.current[id] = v.roles[id];

  const timed = phase === 'guess' || phase === 'call';
  const now = useNow(timed && !!v.deadline);
  const msLeft = v.deadline ? Math.max(0, v.deadline - now) : 0;
  const secs = Math.ceil(msLeft / 1000);

  const last = v.history?.length ? v.history[v.history.length - 1] : null;
  const showResult = (phase === 'reveal' || phase === 'over') && last && last.round === v.round;
  // The chit I tapped lifts off the table for a moment before the guess goes in.
  const [lifted, setLifted] = useState(null);
  const guessTimer = useRef(null);
  useEffect(() => () => clearTimeout(guessTimer.current), []);
  useEffect(() => { setLifted(null); }, [v.round, phase]);
  const pickChit = (id) => {
    if (lifted) return;
    setLifted(id);
    guessTimer.current = setTimeout(() => onMove?.({ type: 'guess', target: id }), 260);
  };
  const [sheetOpen, setSheetOpen] = useState(false);
  // Who looks for the Chor: the Mantri (default) or the Sipahi (room option).
  const seekRole = v.guesser === 'sipahi' ? 'sipahi' : 'mantri';
  const seekerId = v.seeker !== undefined ? v.seeker : v.mantri;
  const seekPts = POINTS[seekRole];
  const iAmRaja = phase === 'call' && v.raja === me;
  const iAmMantri = phase === 'guess' && seekerId === me;
  // The score sheet never covers the table when it is this player's move.
  useEffect(() => { if (iAmRaja || iAmMantri) setSheetOpen(false); }, [iAmRaja, iAmMantri]);
  const suspects = new Set(v.suspects || []);
  const left = new Set(v.left || []);
  const chorId = showResult ? ids.find((id) => last.roles[id] === 'chor') : null;
  const mantriId = showResult ? ids.find((id) => last.roles[id] === seekRole) : null;

  // Status line under the round counter.
  let status = '';
  let tone = '';
  if (phase === 'call') status = iAmRaja ? say(T.youAreRaja, lang, { role: roleName(seekRole) }) : say(T.rajaCalling, lang, { name: name(v.raja) });
  else if (phase === 'guess') status = iAmMantri ? say(T.youAreMantri, lang) : say(T.mantriThinking, lang, { role: roleName(seekRole), name: name(seekerId) });
  else if (showResult && phase === 'reveal') {
    if (last.correct) { status = chorId === me ? say(T.caughtYou, lang) : say(T.caught, lang, { name: name(chorId) }); tone = 'ok'; }
    else { status = chorId === me ? say(T.escapedYou, lang, { pts: fmt(seekPts) }) : say(T.escaped, lang, { name: name(chorId), pts: fmt(seekPts) }); tone = 'bad'; }
  } else if (phase === 'over') {
    if (v.draw) status = say(T.drawGame, lang);
    else if (v.winners?.[0] === me) status = say(T.youWin, lang);
    else status = say(T.theyWin, lang, { name: name(v.winners?.[0]) });
    tone = 'brass';
  }

  const myRole = v.myRole;
  const standings = phase === 'over' ? [...ids].sort((a, b) => (v.scores?.[b] || 0) - (v.scores?.[a] || 0)) : [];
  const flyFrom = SLOT_XY[seatOf[mantriId]];
  const flyTo = SLOT_XY[seatOf[chorId]];

  return (
    <div className={`cp-root cp-phase-${phase || 'none'}`} aria-label={say(T.boardLabel, lang)}>
      <div className="cp-top">
        <span className="cp-round">{say(T.round, lang, { n: v.round || 1, total: v.rounds || 1 })}</span>
        {v.lastRound && phase !== 'over' && <span className="cp-final">{say(T.finalRound, lang)}</span>}
        {(v.history?.length || 0) > 0 && phase !== 'over' && (
          <button type="button" className="cp-sheet-btn rl-key" onClick={() => setSheetOpen(true)} aria-haspopup="dialog">{say(T.scoresButton, lang)}</button>
        )}
        {timed && v.deadline ? (
          <span className={`cp-secs${phase === 'guess' && secs <= 5 ? ' is-low' : ''}`} role="timer" aria-live="off">
            {say(T.secondsLeft, lang, { s: secs })}
          </span>
        ) : null}
      </div>
      <div className="cp-timebar" aria-hidden="true">
        {timed && v.deadline ? (
          <span
            key={`${v.round}-${phase}-${v.deadline}`}
            className={`cp-timebar-fill cp-timebar-${phase}`}
            style={{ animationDuration: `${msLeft}ms` }}
          />
        ) : null}
      </div>
      <p className={`cp-status${tone ? ` cp-tone-${tone}` : ''}`} aria-live="polite" key={`${v.round}-${phase}`}>
        {status}
      </p>

      <div className="cp-table" role="group" aria-label={say(T.boardLabel, lang)}>
        <div className="cp-felt rl-mat rl-wood" aria-hidden="true"><span className="cp-felt-in rl-mat rl-felt" /></div>
        {ids.map((id) => {
          const slot = seatOf[id];
          const role = v.roles?.[id] || null;
          const faceRole = role || lastRole.current[id] || null;
          const pts = v.scores?.[id] || 0;
          const pickable = iAmMantri && suspects.has(id) && !disabled;
          const isSuspect = phase === 'guess' && suspects.has(id);
          const isTarget = showResult && last.target === id;
          const delta = showResult && phase === 'reveal' ? last.points[id] : null;
          const label = role
            ? say(T.seatShown, lang, { name: name(id), role: roleName(role), pts: fmt(pts) })
            : say(T.seatHidden, lang, { name: name(id), pts: fmt(pts) });
          const chitClass = [
            'cp-chit',
            role ? 'is-open' : '',
            faceRole ? `cp-role-${faceRole}` : '',
            isSuspect ? 'is-suspect' : '',
            lifted === id ? 'is-lifted' : '',
            pickable ? 'is-pickable' : '',
            isTarget ? (last.correct ? 'is-caught' : 'is-missed') : '',
          ].filter(Boolean).join(' ');
          const inner = (
            <Flip3D
              axis="x"
              duration={620}
              className="cp-chit-inner"
              flipped={!!role}
              front={<span className="cp-chit-back rl-mat rl-paper"><ChitBack /></span>}
              back={(
                <span className="cp-chit-face rl-mat rl-paper">
                  {faceRole && <span className="cp-medal"><RoleIcon role={faceRole} /></span>}
                  {faceRole && <span className="cp-chit-role">{roleName(faceRole)}</span>}
                  {faceRole && <span className="cp-chit-pts">{fmt(POINTS[faceRole])}</span>}
                  {isTarget && last.correct && <span className="cp-stamp">{roleName('chor')}</span>}
                </span>
              )}
            />
          );
          return (
            <div
              key={id}
              className={`cp-seat cp-seat-${slot}${left.has(id) ? ' is-left' : ''}${id === me ? ' is-me' : ''}`}
              style={{ '--seat': color(id) }}
            >
              {pickable ? (
                <button
                  type="button"
                  key={`c${v.round}`}
                  className={chitClass}
                  onClick={() => pickChit(id)}
                  aria-label={say(T.pickSeat, lang, { name: name(id) })}
                >
                  {inner}
                </button>
              ) : (
                <span key={`c${v.round}`} className={chitClass} role="img" aria-label={label}>
                  {inner}
                  {isSuspect && !role && <span className="cp-suspect-tag" aria-hidden="true">{say(T.suspectHint, lang)}</span>}
                </span>
              )}
              <span className="cp-seat-name">
                <span className="cp-dot" aria-hidden="true" />
                <span className="cp-seat-text">{name(id)}</span>
              </span>
              <span className="cp-seat-score rl-mat rl-brass rl-plaque">
                {left.has(id) ? <span className="cp-left-tag">{say(T.left, lang)}</span> : null}
                {fmt(pts)}
                {delta != null && (
                  <span className={`cp-delta${delta === 0 ? ' is-zero' : ''}`} aria-hidden="true">+{fmt(delta)}</span>
                )}
              </span>
            </div>
          );
        })}

        <div className="cp-center" aria-hidden="true">
          {phase === 'call' && (
            <span className="cp-center-call">
              <RoleIcon role="raja" className="cp-center-icon cp-c-raja" />
            </span>
          )}
          {phase === 'guess' && (
            <span className="cp-bubble">{say(T.rajaCalled, lang, { role: roleName(seekRole) })}</span>
          )}
          {showResult && phase === 'reveal' && (
            <span className={`cp-verdict ${last.correct ? 'is-ok' : 'is-bad'}`}>
              <RoleIcon role={last.correct ? 'sipahi' : 'chor'} className="cp-center-icon" />
            </span>
          )}
        </div>

        {showResult && phase === 'reveal' && !last.correct && flyFrom && flyTo && (
          <span
            key={`fly${v.round}`}
            className="cp-flyer rl-disc"
            aria-hidden="true"
            style={{ '--x0': `${flyFrom[0]}%`, '--y0': `${flyFrom[1]}%`, '--x1': `${flyTo[0]}%`, '--y1': `${flyTo[1]}%` }}
          >
            {seekPts}
          </span>
        )}

        {phase === 'over' && (
          <div className="cp-final-wrap"><div className="cp-final-board rl-mat rl-paper rl-float">
            <span className="cp-final-title">{say(T.finalScores, lang)}</span>
            <ol className="cp-standings">
              {standings.map((id, i) => (
                <li key={id} className={(v.top || v.winners || []).includes(id) ? 'is-top' : ''} style={{ '--seat': color(id) }}>
                  <span className="cp-rank">{i + 1}</span>
                  <span className="cp-dot" aria-hidden="true" />
                  <span className="cp-st-name">{name(id)}</span>
                  <span className="cp-st-pts">{fmt(v.scores?.[id] || 0)}</span>
                </li>
              ))}
            </ol>
            <ScoreSheet v={v} ids={ids} name={name} color={color} roleName={roleName} lang={lang} />
          </div></div>
        )}

        {sheetOpen && phase !== 'over' && (
          <div className="cp-final-wrap cp-sheet-wrap" role="dialog" aria-modal="true" aria-label={say(T.scoresTitle, lang)} onClick={() => setSheetOpen(false)} onKeyDown={(e) => { if (e.key === 'Escape') setSheetOpen(false); }}>
            <div className="cp-final-board rl-mat rl-paper rl-float" onClick={(e) => e.stopPropagation()}>
              <span className="cp-final-title">{say(T.scoresTitle, lang)}</span>
              <ScoreSheet v={v} ids={ids} name={name} color={color} roleName={roleName} lang={lang} />
              {/* eslint-disable-next-line jsx-a11y/no-autofocus */}
              <button type="button" autoFocus className="cp-sheet-close rl-key" onClick={() => setSheetOpen(false)}>{say(T.closeSheet, lang)}</button>
            </div>
          </div>
        )}
      </div>

      <div className="cp-action">
        {iAmRaja ? (
          <button type="button" className="cp-call-btn rl-key rl-key-brass" disabled={disabled} onClick={() => onMove?.({ type: 'call' })}>
            <RoleIcon role="raja" className="cp-btn-icon" />
            <span>{say(T.callButton, lang, { role: roleName(seekRole) })}</span>
          </button>
        ) : myRole && phase !== 'over' ? (
          <span className={`cp-mychit rl-mat rl-wood-dark rl-bevel cp-role-${myRole}`}>
            <RoleIcon role={myRole} className="cp-mychit-icon" />
            <span className="cp-mychit-text">
              <span>{say(T.yourChit, lang, { role: roleName(myRole) })}</span>
              {(phase === 'call' || phase === 'guess') && (myRole === 'chor' || myRole === 'sipahi') && (
                <span className="cp-mychit-hint">{say(T.hideHint, lang)}</span>
              )}
              {phase === 'reveal' && last?.auto && <span className="cp-mychit-hint">{say(T.autoGuess, lang)}</span>}
            </span>
          </span>
        ) : phase === 'reveal' ? (
          <span className="cp-mychit-hint">{say(T.nextRound, lang)}</span>
        ) : null}
      </div>
    </div>
  );
}

// Round-by-round table: one row per round, each cell the chit (short) and the points it scored.
// A wrong guess shows in the cells of the seeker (0) and the Chor (the seeker's points).
function ScoreSheet({ v, ids, name, color, roleName, lang }) {
  const T = meta.text;
  const hist = v.history || [];
  if (!hist.length) return <p className="cp-sheet-empty">{say(T.noRounds, lang)}</p>;
  return (
    <div className="cp-sheet-scroll">
      <table className="cp-sheet">
        <thead>
          <tr>
            <th scope="col">{say(T.roundCol, lang)}</th>
            {ids.map((id) => (
              <th key={id} scope="col" style={{ '--seat': color(id) }}><span className="cp-dot" aria-hidden="true" /><span className="cp-sheet-name">{name(id)}</span></th>
            ))}
          </tr>
        </thead>
        <tbody>
          {hist.map((h) => (
            <tr key={h.round}>
              <th scope="row">{h.round}</th>
              {ids.map((id) => {
                const r = h.roles?.[id];
                const p = h.points?.[id] ?? 0;
                const swapped = !h.correct && r === 'chor';
                return (
                  <td key={id} className={`cp-role-${r}${p === 0 ? ' is-zero' : ''}${swapped ? ' is-swap' : ''}`} aria-label={say(T.sheetCell, lang, { n: h.round, name: name(id), role: r ? roleName(r) : '', pts: fmt(p) })}>
                    <span className="cp-sheet-role" aria-hidden="true">{r ? roleName(r) : ''}</span>
                    <span className="cp-sheet-pts" aria-hidden="true">{fmt(p)}</span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">{say(T.totalRow, lang)}</th>
            {ids.map((id) => <td key={id} className="cp-sheet-total">{fmt(v.scores?.[id] || 0)}</td>)}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

// Sounds from what changed in the view (play/feel/sound.js).
function tableSounds(p, n, sound) {
  if (n.round !== p.round || (n.phase !== p.phase && n.phase === 'guess')) sound('flip');
  if (n.guess && !p.guess) sound(n.guess.correct ? 'match' : 'miss');
}
