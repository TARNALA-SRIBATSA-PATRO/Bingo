import { useEffect, useState } from 'react';
import { useLang } from '../../i18n';
import TrickTable, { say, SuitIcon } from '../tricktable/TrickTable.jsx';
import RoundLog from '../cards/RoundLog.jsx';
import meta from './meta.js';

export default function Board({ view, me, players = [], onMove, disabled = false }) {
  const lang = useLang();
  const T = meta.text;
  const v = view || {};
  const phase = v.phase;
  const ids = v.players || [];
  const name = (id) => (id === me ? say(T.you, lang) : players.find((p) => p.id === id)?.name || '');
  const [picked, setPicked] = useState([]);
  useEffect(() => { setPicked([]); }, [v.round, phase]);

  const passing = phase === 'pass' && !!me && ids.includes(me) && !v.passed?.[me] && !disabled;
  const myTurn = phase === 'play' && !!me && v.turn === me && !disabled;
  const dirKey = v.passOffset === 1 ? 'passLeft' : v.passOffset === ids.length - 1 ? 'passRight' : ids.length === 4 ? 'passAcross' : 'passTo';

  let status = '';
  let tone = '';
  if (phase === 'pass') {
    status = passing ? say(T[dirKey], lang, { name: name(v.passTo) }) : say(T.passWait, lang);
    if (passing) tone = 'brass';
  } else if (phase === 'play') {
    if (v.turn === me) {
      status = say(!v.trick?.length && !v.tricks?.length ? T.leadOpen : v.trick?.length ? T.yourTurn : T.yourLead, lang);
      tone = 'brass';
    } else status = say(T.theirTurn, lang, { name: name(v.turn) });
  } else if (phase === 'trick') {
    status = v.trickWinner === me ? say(T.trickToYou, lang) : say(T.trickTo, lang, { name: name(v.trickWinner) });
  } else if (phase === 'roundEnd') status = say(T.nextDeal, lang);
  else if (phase === 'over') {
    status = v.draw ? say(T.drawGame, lang) : v.winners?.[0] === me ? say(T.youWin, lang) : say(T.theyWin, lang, { name: name(v.winners?.[0]) });
    tone = 'brass';
  }

  const seat = (id) => {
    const total = v.scores?.[id] || 0;
    const taken = v.taken?.[id] || 0;
    const active = (phase === 'play' && v.turn === id) || (phase === 'pass' && !v.passed?.[id]);
    return {
      active: phase === 'play' && v.turn === id,
      label: say(T.seatLabel, lang, { pts: total, taken, n: v.handCounts?.[id] ?? 0 }),
      sub: (
        <>
          <b>{total}</b>
          {phase === 'pass'
            ? <span className={`tt-chip${active ? '' : ' is-good'}`}>{say(active ? T.choosing : T.ready, lang)}</span>
            : <span className={`tt-chip${taken ? ' is-bad' : ''}`}>+{taken}</span>}
        </>
      ),
    };
  };

  const onSelect = (c) => setPicked((p) => (p.includes(c) ? p.filter((x) => x !== c) : p.length < 3 ? [...p, c] : [...p.slice(1), c]));
  const hand = {
    mode: passing ? 'select' : myTurn ? 'play' : 'idle',
    selected: phase === 'pass' ? (passing ? picked : v.sent || []) : [],
    onSelect,
    onPlay: (card) => onMove?.({ type: 'play', card }),
    legal: new Set(v.legal || []),
    marked: new Set(!v.tricks?.length ? v.received || [] : []),
  };

  const actions = passing ? (
    <div className="tt-actions">
      <button type="button" className="tt-btn tt-pass rl-key rl-key-brass" disabled={picked.length !== 3} onClick={() => onMove?.({ type: 'pass', cards: picked })}>
        {say(T.passButton, lang, { n: picked.length })}
      </button>
    </div>
  ) : null;

  const last = v.history?.length ? v.history[v.history.length - 1] : null;
  let sheet = null;
  if ((phase === 'roundEnd' && last) || phase === 'over') {
    sheet = ({ name: nm, color }) => (
      <>
        <span className="tt-sheet-title">{phase === 'over' ? say(T.finalScores, lang) : say(T.roundOver, lang, { n: last.round })}</span>
        <table className="tt-score">
          <thead><tr><th /><th>{say(T.thisHand, lang)}</th><th>{say(T.total, lang)}</th></tr></thead>
          <tbody>
            {[...ids].sort((a, b) => (v.scores?.[a] || 0) - (v.scores?.[b] || 0)).map((id) => (
              <tr key={id} className={v.winners?.includes(id) ? 'is-top' : ''} style={{ '--seat': color(id) }}>
                <td><span className="tt-dot" aria-hidden="true" />{nm(id)}</td>
                <td>{last ? `${last.points[id] < 0 ? '' : '+'}${last.points[id]}` : ''}</td>
                <td>{v.scores?.[id] || 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {last?.moon ? <span className="tt-sheet-note">{say(T.moon, lang, { name: nm(last.moon) })}</span> : null}
        <span className="tt-sheet-note">{say(T.lowWins, lang, { n: v.target })}</span>
        {phase === 'over' ? <RoundLog lang={lang} cols={ids.map(nm)} rows={(v.history || []).map((h) => ids.map((id) => h.points[id]))} /> : null}
      </>
    );
  }

  return (
    <TrickTable
      view={view}
      me={me}
      players={players}
      T={T}
      lang={lang}
      round={say(T.round, lang, { n: v.round || 1 })}
      note={<span className="tt-minor"><SuitIcon suit="H" /> {say(v.broken ? T.heartsBroken : T.heartsClosed, lang)}</span>}
      status={status}
      tone={tone}
      timed={phase === 'pass' || phase === 'play'}
      seat={seat}
      hand={hand}
      actions={actions}
      sheet={sheet}
      won={phase === 'over' && v.winners?.includes(me)}
    />
  );
}
