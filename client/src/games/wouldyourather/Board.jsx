import { useEffect, useState } from 'react';
import { useLang } from '../../i18n';
import meta from './meta.js';
import { useViewSound, useGameSound } from '../../play/feel/sound';
import { useReal } from '../../play/real';
import { say, COMMON, namer, useSecs, SandTimer, Btn } from '../partykit/kit.jsx';
import './Board.css';

function sounds(p, n, sound, me) {
  if (n.phase === 'reveal' && p.phase !== 'reveal') sound(n.last?.gained.includes(me) ? 'match' : 'flip');
  else if (n.round !== p.round) sound('deal');
  else if (n.voted.length > p.voted.length) sound('drop');
}

export default function Board({ view, me, players = [], onMove, disabled = false, deadline, myTurn }) {
  useViewSound(view, (p, n, s) => sounds(p, n, s, me));
  useReal();
  const sound = useGameSound();
  const lang = useLang();
  const T = meta.text;
  const v = view;
  const name = namer(players, me, lang);
  const [pick, setPick] = useState(null);
  useEffect(() => setPick(null), [v.round]);
  const seated = !!me && v.players.includes(me) && !v.left.includes(me);
  const voting = v.phase === 'vote' && seated && !v.mine && !disabled;
  const open = v.phase !== 'vote';
  const secs = useSecs(deadline, { live: v.phase !== 'over', myTurn });
  const total = v.players.filter((id) => !v.left.includes(id)).length;

  const choose = (i) => {
    if (pick === null) { sound('pick'); setPick(i); } else onMove({ type: 'vote', pick, guess: i });
  };

  let title;
  if (v.phase === 'over') title = v.winners.length === 1 ? say(T.won, lang, { name: name(v.winners[0]) }) : say(T.tie, lang);
  else if (open) title = v.last.majority === null ? say(T.even, lang) : say(T.result, lang, { choice: v.options[v.last.majority] });
  else if (v.mine) title = say(T.waiting, lang);
  else title = say(!seated ? T.rather : pick === null ? T.step1 : T.step2, lang);

  const sorted = [...v.players].sort((a, b) => v.scores[b] - v.scores[a]);

  return (
    <div className="pk-root wy-root">
      <div className="pk-head">
        <p className="pk-title">{say(T.roundNo, lang, { n: v.round, total: v.rounds })}</p>
        {v.phase !== 'over' && <SandTimer secs={secs} total={v.phase === 'vote' ? 30 : 7} lang={lang} />}
      </div>
      <p className={`wy-ask${voting ? ' is-mine' : ''}`} aria-live="polite">{title}</p>

      <div className="wy-cards pk-felt rl-mat rl-felt" key={v.round}>
        {v.options.map((text, i) => {
          const chosen = v.mine ? v.mine.pick === i : pick === i;
          const voters = open ? v.players.filter((id) => v.votes[id]?.pick === i) : [];
          return (
            <button key={i} type="button" className={`pk-card wy-card${chosen ? ' is-mine' : ''}${open && v.last.majority === i ? ' is-top' : ''}`}
              disabled={!voting} onClick={() => choose(i)}>
              <span className="wy-text">{text}</span>
              {chosen && <span className="wy-tag">{say(T.yourPick, lang)}</span>}
              {open && (
                <span className="wy-voters">
                  <b>{v.last.count[i]}</b>
                  {voters.map((id) => <span key={id}>{name(id)}</span>)}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {voting && pick !== null && <div className="pk-row"><Btn onClick={() => setPick(null)}>{say(T.back, lang)}</Btn></div>}
      {v.phase === 'vote' && <p className="pk-note">{say(T.voted, lang, { n: v.voted.length, total })}</p>}

      <ul className="wy-scores">
        {sorted.map((id) => (
          <li key={id} className={`${v.left.includes(id) ? 'is-left' : ''}${open && v.last.gained.includes(id) ? ' is-up' : ''}`}>
            <span>{name(id)}</span>
            {v.voted.includes(id) && v.phase === 'vote' && <i aria-hidden="true" />}
            <b>{v.scores[id]}</b>
          </li>
        ))}
      </ul>
      {!seated && <p className="pk-note">{say(COMMON.watching, lang)}</p>}
    </div>
  );
}
