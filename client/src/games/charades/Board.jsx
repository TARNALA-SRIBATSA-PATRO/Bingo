import { useState } from 'react';
import { useLang } from '../../i18n';
import meta from './meta.js';
import { useViewSound } from '../../play/feel/sound';
import { useReal } from '../../play/real';
import { say, COMMON, namer, useSecs, SandTimer, Teams, Entry, Btn, useStick, useSteady } from '../partykit/kit.jsx';
import './Board.css';

function sounds(p, n, sound) {
  if (n.phase === 'sum' && p.phase !== 'sum') sound(n.last?.kind === 'got' ? 'match' : 'miss');
  else if (n.phase === 'confirm' && p.phase !== 'confirm') sound('check');
  else if (n.phase === 'act' && p.phase === 'ready') sound('deal');
  else if (n.mime.length > p.mime.length) sound('card');
  else if (n.feed.length > p.feed.length) sound('miss');
  else if (n.phase === 'ready' && (p.phase !== 'ready' || n.prompt?.text !== p.prompt?.text)) sound('flip');
}

export default function Board({ view, me, players = [], onMove, disabled = false, deadline, myTurn }) {
  useViewSound(view, sounds);
  useReal();
  const lang = useLang();
  const T = meta.text;
  const v = view;
  const name = namer(players, me, lang);
  const mine = me && v.players.includes(me) ? v.teams[me] : null;
  const actor = v.actor === me && !!me;
  const guessing = mine === v.turn && !actor && !v.left.includes(me);
  const judge = v.judge === me && !!me;
  const [sheet, setSheet] = useState(false);
  const secs = useSecs(deadline, { live: v.phase !== 'over', myTurn });
  const team = (t) => say(COMMON[`team${t}`], lang);
  const feedRef = useStick(v.feed.length);
  // The table and the button slot keep their tallest height for the game, so nothing jumps between turns.
  const stageRef = useSteady(v.phase === 'over');
  const dockRef = useSteady(v.phase === 'over');
  const last = v.last;

  let title;
  if (v.phase === 'over') title = v.winner === null ? say(T.tie, lang) : say(T.won, lang, { team: team(v.winner) });
  else if (v.phase === 'ready') title = actor ? say(T.ready, lang) : say(T.readyOther, lang, { name: name(v.actor), team: team(v.turn) });
  else if (v.phase === 'confirm') title = judge ? say(T.confirmAsk, lang, { team: team(v.turn) }) : say(T.waitingJudge, lang, { name: name(v.judge) });
  else if (v.phase === 'sum') title = team(last.team);
  else title = actor ? say(T.youAct, lang) : guessing ? say(T.youGuess, lang, { name: name(v.actor) }) : say(T.youWatch, lang, { team: team(v.turn) });

  const mimeText = (m) => (m.kind === 'category' ? say(T.cat[m.value], lang) : m.kind === 'words' ? say(m.value === 1 ? T.word1 : T.words, lang, { n: m.value }) : m.value);

  return (
    <div className="pk-root cr-root">
      <Teams view={v} me={me} players={players} lang={lang} scores={v.scores} active={v.phase === 'over' ? v.winner : v.turn}
        tag={(id) => (v.actor === id ? say(T.acting, lang) : v.judge === id && v.phase === 'confirm' ? say(T.judge, lang) : null)} />
      <div className="pk-head">
        <p className={`pk-title${actor || (v.phase === 'act' && guessing) || (v.phase === 'confirm' && judge) ? ' is-mine' : ''}`} aria-live="polite">{title}</p>
        {v.phase !== 'over' && <span className="cr-turn">{say(T.turnNo, lang, { n: v.turnNo + 1, total: v.turnsTotal })}</span>}
        {(v.phase === 'act' || v.phase === 'ready') && <SandTimer secs={secs} total={v.phase === 'act' ? v.turnMs / 1000 : 15} lang={lang} />}
      </div>

      <div ref={stageRef} className="cr-stage pk-felt rl-mat rl-felt-blue">
        {v.prompt && (
          <div className="pk-card cr-card" key={v.prompt.text}>
            <p className="cr-kind">{say(T.cat[v.prompt.cat], lang)}</p>
            <p className="pk-card-word">{v.prompt.text}</p>
          </div>
        )}
        {!v.prompt && v.phase === 'act' && <p className="pk-plate">{say(T.hidden, lang, { name: name(v.actor) })}</p>}
        {v.mime.length > 0 && (
          <ul className="cr-mime" aria-live="polite">{v.mime.map((m) => <li key={m.kind} className={`is-${m.kind}`}>{mimeText(m)}</li>)}</ul>
        )}
        {v.phase === 'sum' && (
          <p className={`pk-plate ${last.kind === 'got' ? 'pk-good' : 'pk-bad'}`}>
            {last.kind !== 'got' ? say(T.missed, lang, { word: last[v.lang] }) : say(last.by === v.actor ? T.claimed : T.right, lang, { name: name(last.by), word: last[v.lang], n: last.points })}
          </p>
        )}
      </div>

      <div ref={dockRef} className="pk-dock">
      {v.phase === 'ready' && actor && (
        <div className="pk-row">
          <Btn brass disabled={disabled} onClick={() => onMove({ type: 'start' })}>{say(T.start, lang)}</Btn>
          <Btn disabled={disabled || v.swapsLeft === 0} onClick={() => onMove({ type: 'swap' })}>{say(T.swap, lang, { n: v.swapsLeft })}</Btn>
        </div>
      )}
      {v.phase === 'act' && actor && (
        <div className="pk-row">
          <Btn brass disabled={disabled} onClick={() => onMove({ type: 'got' })}>{say(T.got, lang)}</Btn>
          <Btn disabled={disabled || v.mime.length >= 3} onClick={() => onMove({ type: 'mime' })}>{say(T.signCard, lang)}</Btn>
          <Btn disabled={disabled} onClick={() => onMove({ type: 'giveup' })}>{say(T.giveUp, lang)}</Btn>
        </div>
      )}
      {v.phase === 'confirm' && judge && (
        <div className="pk-row">
          <Btn brass disabled={disabled} onClick={() => onMove({ type: 'confirm', ok: true })}>{say(T.yes, lang)}</Btn>
          <Btn disabled={disabled} onClick={() => onMove({ type: 'confirm', ok: false })}>{say(T.no, lang)}</Btn>
        </div>
      )}

      </div>

      <Btn className="cr-sheet-btn" aria-expanded={sheet} onClick={() => setSheet((s) => !s)}>{say(T.sheet, lang)}</Btn>
      {sheet ? (
        <ul className="pk-feed cr-signs">{(T.signs[lang] || T.signs.en).map((s) => <li key={s}>{s}</li>)}</ul>
      ) : (
        <ul className="pk-feed" ref={feedRef} aria-live="polite">
          {v.feed.length === 0 && <li><em>{say(T.feedEmpty, lang)}</em></li>}
          {v.feed.map((e, i) => <li key={i}><b>{name(e.id)}</b> {e.text}</li>)}
        </ul>
      )}

      {v.phase === 'act' && guessing && (
        <Entry label={say(T.guessLabel, lang)} maxLength={60} button={say(COMMON.send, lang)} disabled={disabled} onSend={(text) => onMove({ type: 'guess', text })} />
      )}
      {mine === null && <p className="pk-note">{say(COMMON.watching, lang)}</p>}
    </div>
  );
}
