import { useEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n';
import meta from './meta.js';
import { useViewSound } from '../../play/feel/sound';
import { withBuzz } from '../../play/feel/buzz';
import { useReal, Flip3D } from '../../play/real';
import './Board.css';

const FALLBACK_COLORS = ['var(--brass)', 'var(--info)', 'var(--ok)', 'var(--bad)'];

function say(entry, lang, vars) {
  const s = (entry && (entry[lang] || entry.en)) || '';
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k]))) : s;
}

// Original line icons on a 48 grid in currentColor.
export function RoleIcon({ role, className = '' }) {
  const cls = `vm-icon ${className}`;
  const p = { className: cls, viewBox: '0 0 48 48', 'aria-hidden': 'true', fill: 'none', stroke: 'currentColor', strokeWidth: 2.6, strokeLinecap: 'round', strokeLinejoin: 'round' };
  if (role === 'thief') {
    return (
      <svg {...p}>
        <path d="M9 22 C9 12 16 7 24 7 C32 7 39 12 39 22 V40 H9 Z" fill="currentColor" fillOpacity="0.2" />
        <path d="M9 24 H39" />
        <circle cx="18" cy="31" r="2.4" fill="currentColor" stroke="none" />
        <circle cx="30" cy="31" r="2.4" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  if (role === 'vaidya') {
    return (
      <svg {...p}>
        <path d="M24 42 C14 34 8 28 8 20 C8 14 12 10 17 10 C20 10 23 12 24 15 C25 12 28 10 31 10 C36 10 40 14 40 20 C40 28 34 34 24 42 Z" fill="currentColor" fillOpacity="0.2" />
        <path d="M24 18 V32 M17 25 H31" />
      </svg>
    );
  }
  if (role === 'kotwal') {
    return (
      <svg {...p}>
        <circle cx="20" cy="20" r="11" fill="currentColor" fillOpacity="0.2" />
        <path d="M28.5 28.5 L40 40" strokeWidth="4" />
        <path d="M15 20 a5 5 0 0 1 5 -5" />
      </svg>
    );
  }
  if (role === 'villager') {
    return (
      <svg {...p}>
        <path d="M6 24 L24 8 L42 24" />
        <path d="M11 21 V40 H37 V21" fill="currentColor" fillOpacity="0.2" />
        <path d="M20 40 V30 H28 V40" />
      </svg>
    );
  }
  if (role === 'moon') {
    return (
      <svg {...p}>
        <path d="M36 30 A15 15 0 1 1 20 10 A12 12 0 0 0 36 30 Z" fill="currentColor" fillOpacity="0.25" />
        <path d="M36 8 V14 M33 11 H39" strokeWidth="2" />
      </svg>
    );
  }
  if (role === 'sun') {
    return (
      <svg {...p}>
        <circle cx="24" cy="24" r="9" fill="currentColor" fillOpacity="0.3" />
        <path d="M24 5 V10 M24 38 V43 M5 24 H10 M38 24 H43 M10.5 10.5 L14 14 M34 34 L37.5 37.5 M37.5 10.5 L34 14 M14 34 L10.5 37.5" />
      </svg>
    );
  }
  if (role === 'fire') {
    return (
      <svg {...p}>
        <path d="M10 40 L38 34 M10 34 L38 40" strokeWidth="3.4" />
        <path className="vm-flame" d="M24 33 C15 33 13 25 18 19 C19 23 22 24 22 20 C22 14 26 10 29 6 C29 14 36 18 34 27 C33 31 29 33 24 33 Z" fill="currentColor" fillOpacity="0.35" />
        <path d="M24 33 C20 33 19 29 22 26 C23 28 25 28 26 25 C28 28 29 33 24 33 Z" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  if (role === 'well') {
    return (
      <svg {...p}>
        <ellipse cx="24" cy="33" rx="14" ry="6" fill="currentColor" fillOpacity="0.2" />
        <path d="M10 33 V26 A14 6 0 0 1 38 26 V33" />
        <path d="M13 24 V10 M35 24 V10 M11 10 H37 L24 3 Z" />
        <path d="M24 10 V20" strokeWidth="1.8" />
        <rect x="21" y="19" width="6" height="5" rx="1" fill="currentColor" fillOpacity="0.4" />
      </svg>
    );
  }
  if (role === 'back') {
    return (
      <svg {...p}>
        <rect x="9" y="5" width="30" height="38" rx="5" fill="currentColor" fillOpacity="0.15" />
        <rect x="13" y="9" width="22" height="30" rx="2.5" strokeWidth="1.4" />
        <path d="M13 17 L35 31 M13 24 L35 38 M13 10 L28 39 M35 17 L13 31 M35 24 L13 38 M35 10 L20 39" strokeWidth="1" strokeOpacity="0.5" />
        <path d="M24 17 L30 24 L24 31 L18 24 Z" fill="currentColor" fillOpacity="0.35" />
      </svg>
    );
  }
  if (role === 'cross') {
    return (<svg {...p}><path d="M12 12 L36 36 M36 12 L12 36" strokeWidth="4" /></svg>);
  }
  if (role === 'check') {
    return (<svg {...p}><path d="M10 25 L20 35 L38 14" strokeWidth="4" /></svg>);
  }
  return null;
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

const initial = (s) => (s ? Array.from(s.trim())[0] || '?' : '?');

export default function Board({ view, me, players = [], onMove, disabled = false }) {
  useViewSound(view, (p, n, s) => tableSounds(p, n, withBuzz(s), me));
  useReal();
  const lang = useLang();
  const T = meta.text;
  const v = view || {};
  const ids = Array.isArray(v.players) ? v.players : [];
  const phase = v.phase || 'night';
  const out = v.out || {};
  const roles = v.roles || {};
  const myRole = v.myRole || null;
  const amIn = !!myRole && !out[me];

  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  const name = (id) => (id === me ? say(T.you, lang) : byId[id]?.name || '');
  const color = (id) => byId[id]?.color || FALLBACK_COLORS[Math.max(0, ids.indexOf(id))] || 'var(--ink-2)';
  const roleName = (r) => say(T.roles[r], lang);

  // Local, tap-to-confirm selection; cleared whenever the phase or day changes.
  const [pick, setPick] = useState(null);
  const [peek, setPeek] = useState(false);
  const stage = `${v.day}-${phase}`;
  useEffect(() => { setPick(null); }, [stage]);
  useEffect(() => { setPeek(false); }, [stage]);
  const peekTimer = useRef(null);
  useEffect(() => () => clearTimeout(peekTimer.current), []);
  const togglePeek = () => {
    clearTimeout(peekTimer.current);
    setPeek((p) => {
      if (!p) peekTimer.current = setTimeout(() => setPeek(false), 4000);
      return !p;
    });
  };

  const timed = phase !== 'over' && !!v.deadline;
  const now = useNow(timed);
  const msLeft = v.deadline ? Math.max(0, v.deadline - now) : 0;
  const secs = Math.ceil(msLeft / 1000);

  const lastNight = [...(v.log || [])].reverse().find((e) => e.kind === 'night' && e.day === v.day);
  const tally = v.tally;
  const votedSet = new Set(v.voted || []);
  const inspections = v.inspections || [];
  const inspected = Object.fromEntries(inspections.map((x) => [x.target, x.thief]));
  const allies = new Set(v.allies || []);
  const aliveIds = ids.filter((id) => !out[id]);

  // What can I do right now?
  const nightActive = phase === 'night' && amIn && ['thief', 'vaidya', 'kotwal'].includes(myRole) && !v.myAct;
  const voteActive = phase === 'vote' && amIn && !v.myVote && !votedSet.has(me);
  const accuse = v.accuse || {};
  const dayActive = phase === 'day' && amIn && !(me in accuse);
  const runoff = Array.isArray(v.runoff) ? v.runoff : null;
  const canPick = (id) => {
    if (disabled || out[id]) return false;
    if (nightActive) {
      if (myRole === 'thief') return !allies.has(id);
      if (myRole === 'kotwal') return id !== me;
      return id !== me || !v.selfProtectUsed;
    }
    if (voteActive) return id !== me && (!runoff || runoff.includes(id));
    if (dayActive) return id !== me;
    return false;
  };

  // Votes per target (tally) and thief picks (night, for thieves only).
  const voteCount = {};
  if (tally?.votes) for (const t of Object.values(tally.votes)) if (t) voteCount[t] = (voteCount[t] || 0) + 1;
  // Suspicion named in today's talk (day and vote), shown as a small count on the seat.
  const suspectCount = {};
  for (const a of Object.values(accuse)) if (a && a.target) suspectCount[a.target] = (suspectCount[a.target] || 0) + 1;
  const talk = Object.entries(accuse).map(([who, a]) => ({ who, target: a?.target || null, why: a?.why || null }));
  const thiefPickCount = {};
  if (phase === 'night' && myRole === 'thief') for (const t of Object.values(v.thiefVotes || {})) thiefPickCount[t] = (thiefPickCount[t] || 0) + 1;

  // Status line.
  let status = '';
  let tone = '';
  if (phase === 'night') {
    if (!amIn) status = say(T.nightOut, lang);
    else if (nightActive) status = say(myRole === 'thief' ? T.nightThief : myRole === 'vaidya' ? T.nightVaidya : T.nightKotwal, lang);
    else if (v.myAct) status = say(T.nightDone, lang);
    else status = say(T.nightSleep, lang);
  } else if (phase === 'dawn' || (phase === 'over' && lastNight && !tally)) {
    const t = lastNight?.taken;
    if (t) {
      status = t === me ? say(T.tookYou, lang) : roles[t] ? say(T.tookSomeoneRole, lang, { name: name(t), role: roleName(roles[t]) }) : say(T.tookSomeone, lang, { name: name(t) });
      tone = 'bad';
    } else status = say(T.tookNobody, lang);
  } else if (phase === 'day') status = dayActive ? say(T.dayAccuse, lang) : say(T.daySay, lang);
  else if (phase === 'vote' && runoff && (voteActive || !amIn)) status = say(T.runoffNow, lang, { names: runoff.map(name).join(', ') });
  else if (phase === 'vote') status = !amIn ? say(T.voteOut, lang) : voteActive ? say(T.voteNow, lang) : say(T.voteCast, lang);
  else if (phase === 'tally' || (phase === 'over' && tally)) {
    const t = tally?.target;
    if (t) {
      status = t === me ? say(T.exiledYou, lang) : roles[t] ? say(T.exiledRole, lang, { name: name(t), role: roleName(roles[t]) }) : say(T.exiled, lang, { name: name(t) });
      tone = 'ok';
    } else status = tally && Object.values(tally.votes || {}).every((x) => !x) ? say(T.noVotes, lang) : say(T.tie, lang);
  }
  if (phase === 'over') {
    status = v.winner === 'thieves' ? say(T.thievesWin, lang) : say(T.villagersWin, lang);
    tone = 'brass';
  }

  const mineWon = phase === 'over' && myRole && (v.winners || []).includes(me);

  // Token layout on an ellipse, the viewer at the bottom.
  const mine = Math.max(0, ids.indexOf(me));
  const n = Math.max(1, ids.length);
  const pos = (id) => {
    const i = ids.indexOf(id);
    const a = Math.PI / 2 + ((i - mine) * 2 * Math.PI) / n;
    return { left: `${50 + 38 * Math.cos(a)}%`, top: `${50 + 33 * Math.sin(a)}%`, '--fx': (-Math.cos(a)).toFixed(2), '--fy': (-Math.sin(a)).toFixed(2) };
  };

  // Confirm / skip buttons.
  const confirmText = pick
    ? say(nightActive ? (myRole === 'thief' ? T.confirmTake : myRole === 'vaidya' ? T.confirmProtect : T.confirmInspect) : dayActive ? T.confirmAccuse : T.confirmVote, lang, { name: name(pick) })
    : say(T.pickFirst, lang);
  const send = () => {
    if (!pick || disabled) return;
    onMove?.(dayActive ? { type: 'accuse', target: pick } : { type: nightActive ? 'night' : 'vote', target: pick });
    setPick(null);
  };
  const ready = () => { if (!disabled) { onMove?.({ type: 'accuse', target: null }); setPick(null); } };
  const skip = () => { if (!disabled) { onMove?.({ type: 'vote', target: null }); setPick(null); } };

  const sky = phase === 'night' ? 'night' : phase === 'dawn' ? 'dawn' : 'day';
  const lastInsp = inspections.length ? inspections[inspections.length - 1] : null;
  const showCard = !!myRole;
  const open = peek || phase === 'over';

  return (
    <div className={`vm-root vm-sky-${sky} vm-phase-${phase}`} aria-label={say(T.boardLabel, lang)}>
      <div className="vm-sky" aria-hidden="true">
        <svg className="vm-skyline" viewBox="0 0 240 40" preserveAspectRatio="none">
          <path className="vm-hill" d="M0 40V30Q40 18 80 28T160 24T240 28V40Z" />
          <g className="vm-houses">
            {[[14, 20, 16, 12], [40, 22, 14, 10], [66, 18, 18, 14], [100, 21, 15, 11], [134, 17, 19, 15], [164, 22, 14, 10], [190, 19, 17, 13], [214, 22, 14, 10]].map(([x, y, w, h], i) => (
              <g key={i}>
                <path d={`M${x - 1} ${y + 31 - 31 + 0} h${w + 2} L${x + w / 2} ${y - 6} Z`} transform={`translate(0 ${0})`} />
                <rect x={x} y={y} width={w} height={h + 10} />
                <rect className="vm-win" x={x + w / 2 - 2} y={y + 3} width="4" height="4" />
              </g>
            ))}
          </g>
        </svg>
        <span className="vm-sky-icon"><RoleIcon role={sky === 'night' ? 'moon' : 'sun'} /></span>
        <span className="vm-stars"><i /><i /><i /><i /><i /></span>
      </div>
      <div className="vm-top">
        <span className="vm-phase">{say(T.phases[phase], lang, { day: v.day || 1 })}</span>
        {phase === 'vote' && <span className="vm-count">{say(T.voteCount, lang, { n: votedSet.size, total: aliveIds.length })}</span>}
        {timed ? (
          <span className={`vm-secs${secs <= 5 && (phase === 'night' || phase === 'vote') ? ' is-low' : ''}`} role="timer" aria-live="off">
            {say(T.secondsLeft, lang, { s: secs })}
          </span>
        ) : null}
      </div>
      <div className="vm-timebar" aria-hidden="true">
        {timed ? <span key={`${v.day}-${phase}-${v.deadline}`} className="vm-timebar-fill" style={{ animationDuration: `${msLeft}ms` }} /> : null}
      </div>
      <p className={`vm-status${tone ? ` vm-tone-${tone}` : ''}`} aria-live="polite" key={`${v.day}-${phase}`}>{status}</p>
      {/* The talk keeps a fixed slot all game (empty at night), so the circle below never resizes. */}
      <ul className={`vm-talk${(phase === 'day' || phase === 'vote') && talk.length > 0 ? '' : ' is-empty'}`} aria-label={say(T.talkTitle, lang)} aria-live="polite">
          {(phase === 'day' || phase === 'vote') && talk.slice(-3).map((t) => (
            <li key={t.who} style={{ '--seat': color(t.who) }}>
              <i className="vm-talk-dot" aria-hidden="true" />
              {t.target
                ? <>{say(T.talkSuspects, lang, { a: name(t.who), b: name(t.target) })}<span className="vm-talk-why">{say(T.why[t.why] || T.why.hunch, lang)}</span></>
                : say(T.talkReady, lang, { a: name(t.who) })}
            </li>
          ))}
      </ul>

      <div className="vm-ring" role="group" aria-label={say(T.boardLabel, lang)}>
        <div className="vm-ground rl-mat rl-stone" aria-hidden="true"><i className="vm-pool" /></div>
        {ids.map((id) => {
          const isOut = !!out[id];
          const role = roles[id] || null;
          const selectable = canPick(id);
          const sel = pick === id;
          const count = voteCount[id] || 0;
          const tp = thiefPickCount[id] || 0;
          const insp = inspected[id];
          const cls = [
            'vm-token',
            isOut ? 'is-out' : '',
            id === me ? 'is-me' : '',
            sel ? 'is-selected' : '',
            selectable ? 'is-pickable' : '',
            role === 'thief' && (allies.has(id) || phase === 'over' || isOut) ? 'is-thief' : '',
            tally?.target === id ? 'is-exiled' : '',
            lastNight?.taken === id && (phase === 'dawn' || phase === 'day') ? 'is-taken' : '',
          ].filter(Boolean).join(' ');
          const base = isOut ? (role ? say(T.seatOutRole, lang, { name: name(id), role: roleName(role) }) : say(T.seatOut, lang, { name: name(id) }))
            : role ? say(T.seatRole, lang, { name: name(id), role: roleName(role) }) : say(T.seatIn, lang, { name: name(id) });
          const sus = (phase === 'day' || phase === 'vote') ? suspectCount[id] || 0 : 0;
          const label = `${base}${allies.has(id) && id !== me ? `, ${say(T.seatThiefMark, lang)}` : ''}${count ? `, ${say(T.seatVotes, lang, { n: count })}` : ''}${sus ? `, ${say(T.seatSuspected, lang, { n: sus })}` : ''}`;
          const face = (
            <>
              <span className="vm-face">
                {role && (isOut || phase === 'over' || id === me || allies.has(id)) ? <RoleIcon role={role} className="vm-face-icon" /> : <span className="vm-init">{initial(name(id) || String(id))}</span>}
              </span>
              {isOut && <span className="vm-x"><RoleIcon role="cross" /></span>}
              {count > 0 && <span className="vm-badge vm-badge-vote" aria-hidden="true">{count}</span>}
              {tp > 0 && <span className="vm-badge vm-badge-thief" aria-hidden="true">{tp}</span>}
              {sus > 0 && count === 0 && <span className="vm-badge vm-badge-sus" aria-hidden="true">{sus}</span>}
              {insp !== undefined && (
                <span className={`vm-mark ${insp ? 'is-bad' : 'is-ok'}`} aria-hidden="true"><RoleIcon role={insp ? 'cross' : 'check'} /></span>
              )}
              {phase === 'vote' && votedSet.has(id) && !isOut && <span className="vm-voted" aria-hidden="true" />}
              {sel && <span key={`m${id}`} className="vm-marker rl-drop-in" aria-hidden="true" />}
            </>
          );
          return (
            <div key={id} className={`vm-seat${isOut ? ' is-out' : ''}`} style={{ ...pos(id), '--seat': color(id) }}>
              <span className="vm-stool" aria-hidden="true" />
              {selectable ? (
                <button type="button" className={cls} aria-pressed={sel} aria-label={`${say(T.pickSeat, lang, { name: name(id) })}`} onClick={() => setPick(sel ? null : id)}>
                  {face}
                </button>
              ) : (
                <span className={cls} role="img" aria-label={label}>{face}</span>
              )}
              <span className="vm-name">{name(id)}{v.out?.[id] === 'left' ? ` (${say(T.left, lang)})` : ''}</span>
            </div>
          );
        })}
        <div className="vm-center" aria-hidden="true">
          <RoleIcon role={sky === 'night' ? 'fire' : 'well'} className="vm-center-icon" />
        </div>
      </div>

      <div className="vm-dock">
        {showCard && (
          <button type="button" className={`vm-card rl-mat rl-wood-dark${open ? ' is-open' : ''} vm-role-${myRole}`} onClick={togglePeek} aria-pressed={open}
            aria-label={open ? `${say(T.yourRole, lang)}: ${roleName(myRole)}` : say(T.cardHidden, lang)}>
            <span className="vm-card-icon">
              <Flip3D flipped={open} style={{ width: '100%', height: '100%' }}
                front={<span className="vm-card-art"><RoleIcon role="back" className="vm-card-back" /></span>}
                back={<span className="vm-card-art"><RoleIcon role={myRole} /></span>} />
            </span>
            <span className="vm-card-text">
              {open ? (
                <>
                  <span className="vm-card-title">{roleName(myRole)}</span>
                  <span className="vm-card-sub">{say(T.roleBlurb[myRole], lang)}</span>
                </>
              ) : (
                <>
                  <span className="vm-card-title">{say(T.yourRole, lang)}</span>
                  <span className="vm-card-sub">{say(T.peek, lang)}</span>
                </>
              )}
            </span>
          </button>
        )}
        <div className="vm-actions">
          {(nightActive || voteActive || dayActive) ? (
            <>
              <button type="button" className="vm-confirm rl-key rl-key-brass" disabled={!pick || disabled} onClick={send}>{confirmText}</button>
              {voteActive && <button type="button" className="vm-skip rl-key" disabled={disabled} onClick={skip}>{say(T.skipVote, lang)}</button>}
              {dayActive && <button type="button" className="vm-skip rl-key" disabled={disabled} onClick={ready}>{say(T.readyNoSuspect, lang)}</button>}
            </>
          ) : v.myAct && v.myAct.target ? (
            <span className="vm-note">{say(T.yourPick, lang, { name: name(v.myAct.target) })}</span>
          ) : v.myVote ? (
            <span className="vm-note">{v.myVote.target ? say(T.yourVote, lang, { name: name(v.myVote.target) }) : say(T.yourSkip, lang)}</span>
          ) : phase === 'over' && myRole ? (
            <span className={`vm-note ${mineWon ? 'is-ok' : ''}`}>{say(mineWon ? T.youWon : T.youLost, lang)}</span>
          ) : null}
          {lastInsp && phase !== 'over' && myRole === 'kotwal' && (
            <span className={`vm-note vm-insp ${lastInsp.thief ? 'is-bad' : 'is-ok'}`}>
              {say(lastInsp.thief ? T.inspectThief : T.inspectClear, lang, { name: name(lastInsp.target) })}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

// Sounds from what changed in the view (play/feel/sound.js).
function tableSounds(p, n, sound) {
  if (n.phase !== p.phase && n.phase === 'night') sound('night');
  else if (n.phase !== p.phase && n.phase === 'dawn') sound('dawn');
  const out = (v) => Object.values(v.out || {}).filter(Boolean).length;
  if (out(n) > out(p)) sound('foul');
  else if ((n.voted?.length || 0) > (p.voted?.length || 0)) sound('tap');
}
