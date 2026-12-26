import { useLang } from '../../i18n';
import meta from './meta.js';
import { useViewSound } from '../../play/feel/sound';
import { useReal } from '../../play/real';
import { say, COMMON, namer, useSecs, SandTimer, Teams, Entry, Btn, useStick, useSteady } from '../partykit/kit.jsx';
import './Board.css';

const LAST_SOUND = { got: 'match', buzz: 'foul', skip: 'flip', time: 'strike' };

function sounds(p, n, sound) {
  if (n.last && (p.last?.n !== n.last.n || p.last?.kind !== n.last.kind)) sound(LAST_SOUND[n.last.kind]);
  else if (n.phase === 'turn' && p.phase !== 'turn') sound('deal');
  else if (n.feed.length > p.feed.length) sound(n.feed[n.feed.length - 1].kind === 'clue' ? 'pick' : 'miss');
}

export default function Board({ view, me, players = [], onMove, disabled = false, deadline, myTurn }) {
  useViewSound(view, sounds);
  useReal();
  const lang = useLang();
  const T = meta.text;
  const v = view;
  const name = namer(players, me, lang);
  const mine = me && v.players.includes(me) ? v.teams[me] : null;
  const describer = v.describer === me && !!me;
  const guessing = mine === v.turn && !describer && !v.left.includes(me);
  const rival = mine !== null && mine !== v.turn && !v.left.includes(me);
  const turn = v.phase === 'turn';
  const secs = useSecs(deadline, { live: v.phase !== 'over', myTurn });
  const team = (t) => say(COMMON[`team${t}`], lang);
  const feedRef = useStick(v.feed.length);
  // The table and the button slot keep their tallest height for the game, so nothing jumps between turns.
  const stageRef = useSteady(v.phase === 'over');
  const dockRef = useSteady(v.phase === 'over');
  const last = v.last;
  const lastText = last && say(last.kind === 'got' ? T.got : last.kind === 'buzz' ? T.buzzed : last.kind === 'skip' ? T.skipped : T.time, lang, { name: name(last.id), word: last.word });

  let title;
  if (v.phase === 'over') title = v.winner === null ? say(T.tie, lang) : say(T.won, lang, { team: team(v.winner) });
  else if (v.phase === 'ready') title = describer ? say(T.ready, lang) : say(T.readyOther, lang, { name: name(v.describer), team: team(v.turn) });
  else if (v.phase === 'sum') title = say(T.turnScore, lang, { got: v.got, lost: v.lost });
  else title = say(describer ? T.youDescribe : guessing ? T.youGuess : T.youWatch, lang);

  return (
    <div className="pk-root ds-root">
      <Teams view={v} me={me} players={players} lang={lang} scores={v.scores} active={v.phase === 'over' ? v.winner : v.turn}
        tag={(id) => (v.describer === id ? say(T.describer, lang) : null)} />
      <div className="pk-head">
        <p className={`pk-title${describer || (turn && guessing) ? ' is-mine' : ''}`} aria-live="polite">{title}</p>
        {v.phase !== 'over' && <span className="ds-turn">{say(T.turnNo, lang, { n: v.turnNo + 1, total: v.turnsTotal })}</span>}
        {turn && <SandTimer secs={secs} total={v.turnMs / 1000} lang={lang} />}
      </div>

      <div ref={stageRef} className="ds-table pk-felt rl-mat rl-felt">
        {v.card && (
          <div className="pk-card ds-card" key={v.cardNo}>
            <p className="pk-card-word">{v.card.word}</p>
            <p className="ds-nope">{say(T.notAllowed, lang)}</p>
            <ul>{v.card.banned.map((w) => <li key={w}>{w}</li>)}</ul>
          </div>
        )}
        {turn && !v.card && (
          <div className="ds-back rl-mat rl-wood-dark" key={v.cardNo}><p>{say(T.hidden, lang)}</p></div>
        )}
        {v.phase === 'ready' && describer && <Btn brass className="ds-start" disabled={disabled} onClick={() => onMove({ type: 'start' })}>{say(T.start, lang)}</Btn>}
        {lastText && <p className={`pk-plate ${last.kind === 'got' ? 'pk-good' : last.kind === 'buzz' ? 'pk-bad' : ''}`} aria-live="polite">{lastText}</p>}
      </div>

      <div ref={dockRef} className="pk-dock">
      {turn && describer && <Btn disabled={disabled || v.skipsLeft === 0} onClick={() => onMove({ type: 'skip' })}>{say(T.skip, lang, { n: v.skipsLeft })}</Btn>}
      {turn && rival && (
        <button type="button" className="ds-buzz" disabled={disabled || v.buzzesLeft === 0} onClick={() => onMove({ type: 'buzz', card: v.cardNo })}>{say(T.buzz, lang, { n: v.buzzesLeft })}</button>
      )}

      </div>

      <ul className="pk-feed" ref={feedRef} aria-live="polite">
        {v.feed.length === 0 && <li><em>{say(T.feedEmpty, lang)}</em></li>}
        {v.feed.map((e, i) => (
          <li key={i} className={e.kind === 'clue' ? 'ds-clue' : ''}><b>{name(e.id)}</b> {e.text}{e.kind === 'close' && <span className="pk-good"> ({say(T.close, lang)})</span>}</li>
        ))}
      </ul>

      {turn && (describer || guessing) && (
        <Entry key={describer ? 'c' : 'g'} label={say(describer ? T.clueLabel : T.guessLabel, lang)} button={say(COMMON.send, lang)} disabled={disabled}
          onSend={(text) => onMove({ type: describer ? 'clue' : 'guess', text })} />
      )}
      {mine === null && <p className="pk-note">{say(COMMON.watching, lang)}</p>}
    </div>
  );
}
