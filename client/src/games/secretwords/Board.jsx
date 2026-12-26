import { useState } from 'react';
import { useLang } from '../../i18n';
import meta from './meta.js';
import { useViewSound } from '../../play/feel/sound';
import { useReal } from '../../play/real';
import { say, COMMON, namer, useSecs, SandTimer, Teams, Entry, Btn, useStick } from '../partykit/kit.jsx';
import './Board.css';

// Small marks so a key colour is never the only cue: paw, feather, dot, cross.
const MARKS = [
  <path key="0" d="M12 13c3 0 5 3 4 5s-3 1-4 1-3 1-4-1 1-5 4-5zM6.5 9.5h.1M10 6.5h.1M14 6.5h.1M17.5 9.5h.1" />,
  <path key="1" d="M5 19L15 9M19 5c-6 0-10 4-10 10 6 0 10-4 10-10z" />,
  <path key="2" d="M8 12h8" />,
  <path key="3" d="M6 6l12 12M18 6L6 18" />,
];
const Mark = ({ k }) => <svg className="sw-mark" viewBox="0 0 24 24" aria-hidden="true">{MARKS[k]}</svg>;

function sounds(p, n, sound, me) {
  if (n.phase === 'over' && p.phase !== 'over') { if (n.reason === 'trap') sound('explosion'); return; }
  const opened = n.open.findIndex((o, i) => o && !p.open[i]);
  if (opened >= 0) {
    const k = n.key[opened];
    sound(k === n.teams[me] ? 'match' : k === 2 ? 'miss' : 'foul');
  } else if (n.history.length > p.history.length) sound('card');
  else if (n.turn !== p.turn) sound('turn');
}

export default function Board({ view, me, players = [], onMove, disabled = false, deadline, myTurn }) {
  useViewSound(view, (p, n, s) => sounds(p, n, s, me));
  useReal();
  const lang = useLang();
  const T = meta.text;
  const v = view;
  const name = namer(players, me, lang);
  const mine = me && v.players.includes(me) ? v.teams[me] : null;
  const isGuide = v.guides.includes(me);
  const canClue = !disabled && v.phase === 'clue' && isGuide && v.turn === mine;
  const canTap = !disabled && v.phase === 'guess' && !isGuide && v.turn === mine && !v.left.includes(me);
  const [count, setCount] = useState(1);
  const secs = useSecs(deadline, { live: v.phase !== 'over', myTurn });
  const team = (t) => say(COMMON[`team${t}`], lang);
  const logRef = useStick(v.history.length);

  let title;
  if (v.phase === 'over') title = say(v.reason === 'trap' ? T.wonTrap : v.reason === 'left' ? T.wonLeft : T.wonAll, lang, { team: team(v.winner ?? 0) });
  else if (v.phase === 'clue') title = canClue ? say(T.yourClue, lang) : say(T.thinking, lang, { name: name(v.guides[v.turn]) });
  else title = canTap ? say(T.yourGuess, lang) : say(T.theyGuess, lang, { team: team(v.turn) });

  return (
    <div className="pk-root sw-root">
      <div className="sw-side">
        <Teams view={v} me={me} players={players} lang={lang} scores={v.remaining} active={v.phase === 'over' ? v.winner : v.turn}
          tag={(id) => (v.guides.includes(id) ? say(T.guide, lang) : null)} />
        <div className="pk-head">
          <p className={`pk-title${canClue || canTap ? ' is-mine' : ''}`} aria-live="polite">{title}</p>
          {v.phase !== 'over' && <SandTimer secs={secs} total={v.turnMs / 1000} lang={lang} />}
        </div>
      </div>

      <div className="sw-main">
        <div className="sw-grid rl-mat rl-felt">
          {v.words.map((w, i) => {
            const k = v.key[i];
            const open = v.open[i];
            const cls = `sw-tile${Array.from(w).length > 5 ? ' is-long' : ''}${open ? ` is-open k${k}` : k !== null ? ` is-hint k${k}` : ''}`;
            const label = k !== null ? `${w}, ${say(T.kinds, lang)[k].replace('{team}', team(k))}` : w;
            return (
              <button key={`${i}-${w}`} type="button" className={cls} aria-label={label} disabled={!canTap || open} onClick={() => onMove({ type: 'tap', cell: i })}>
                <span>{w}</span>
                {k !== null && <Mark k={k} />}
              </button>
            );
          })}
        </div>
      </div>

      <div className="sw-foot">
        {v.clue && v.phase === 'guess' && (
          <p className={`sw-clue pk-t${v.turn}`} key={v.history.length}><b>{v.clue.word}</b><span>{v.clue.count}</span></p>
        )}
        {canTap && <Btn className="sw-pass" onClick={() => onMove({ type: 'pass' })}>{say(T.pass, lang)}</Btn>}
        {canClue && (
          <Entry label={say(T.clueLabel, lang)} maxLength={24} button={say(T.give, lang)} onSend={(word) => onMove({ type: 'clue', word: word.replace(/\s+/g, ''), count })}>
            <span className="sw-count" role="group" aria-label={say(T.count, lang)}>
              <Btn aria-label={say(T.less, lang)} onClick={() => setCount((c) => Math.max(1, c - 1))}>−</Btn>
              <b aria-live="polite">{count}</b>
              <Btn aria-label={say(T.more, lang)} onClick={() => setCount((c) => Math.min(8, c + 1))}>+</Btn>
            </span>
          </Entry>
        )}
        <ul className="pk-feed sw-log" ref={logRef} aria-label={say(T.log, lang)}>
          {v.history.length === 0 && <li><em>{say(T.noClues, lang)}</em></li>}
          {v.history.map((h, i) => (
            <li key={i} className={`pk-t${h.team}`}><b className="sw-log-team">{team(h.team)}</b> {h.word} {h.count}{h.picks.length > 0 && `: ${h.picks.map((p) => v.words[p.cell]).join(', ')}`}</li>
          ))}
        </ul>
        {mine === null && <p className="pk-note">{say(COMMON.watching, lang)}</p>}
      </div>
    </div>
  );
}
