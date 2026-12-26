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
  const mySeat = ids.indexOf(me);
  const us = mySeat >= 0 ? mySeat % 2 : 0;
  const teams = v.teams || [];
  const teamName = (t) => (mySeat >= 0 ? say(t === us ? T.us : T.them, lang) : `${name(ids[t])} + ${name(ids[t + 2])}`);

  const bidding = phase === 'bid' && !!me && v.turn === me && !disabled;
  const myTurn = phase === 'play' && !!me && v.turn === me && !disabled;
  const [n, setN] = useState(3);
  // Nil is a 100 or 200 point promise, so it takes a second tap.
  const [armed, setArmed] = useState(null);
  useEffect(() => { setArmed(null); }, [v.round, v.turn, v.handHidden]);
  useEffect(() => {
    if (!armed) return undefined;
    const t = setTimeout(() => setArmed(null), 3000);
    return () => clearTimeout(t);
  }, [armed]);
  const confirm = (key, move) => { if (armed === key) { setArmed(null); onMove?.(move); } else setArmed(key); };
  useEffect(() => {
    if (bidding && !v.handHidden && v.hand?.length) {
      // Start the stepper near a plain count of the strong cards.
      const strong = v.hand.filter((c) => /^[AK]/.test(c)).length + Math.max(0, v.hand.filter((c) => c.endsWith('S')).length - 3);
      setN(Math.min(13, Math.max(1, strong)));
    }
  }, [bidding, v.round, v.handHidden]); // eslint-disable-line react-hooks/exhaustive-deps

  let status = '';
  let tone = '';
  if (phase === 'bid') {
    if (v.turn === me) { status = say(v.blindChoice ? T.blindAsk : T.yourBid, lang); tone = 'brass'; }
    else status = say(T.bidding, lang, { name: name(v.turn) });
  } else if (phase === 'play') {
    if (v.turn === me) { status = say(v.trick?.length ? T.yourTurn : T.yourLead, lang); tone = 'brass'; }
    else status = say(T.theirTurn, lang, { name: name(v.turn) });
  } else if (phase === 'trick') {
    status = v.trickWinner === me ? say(T.trickToYou, lang) : say(T.trickTo, lang, { name: name(v.trickWinner) });
  } else if (phase === 'roundEnd') status = say(T.nextDeal, lang);
  else if (phase === 'over') {
    const won = v.winners?.includes(me);
    status = v.draw ? say(T.drawGame, lang) : mySeat < 0 ? say(T.theyWin, lang, { name: `${name(v.winners?.[0])} + ${name(v.winners?.[1])}` }) : say(won ? T.youWin : T.youLose, lang);
    tone = 'brass';
  }

  const seat = (id) => {
    const bid = v.bids?.[id];
    const won = v.won?.[id] || 0;
    const i = ids.indexOf(id);
    const partner = mySeat >= 0 && i === (mySeat + 2) % 4;
    const nil = bid === 0;
    const state = bid == null ? '' : nil ? (won ? ' is-bad' : ' is-good') : won >= bid ? ' is-good' : '';
    const text = bid == null ? say(v.turn === id ? T.noCall : T.waitCall, lang) : nil ? `${say(T.nil, lang)} ${won || ''}`.trim() : `${won}/${bid}`;
    return {
      active: (phase === 'bid' || phase === 'play') && v.turn === id,
      label: say(T.seatLabel, lang, { bid: bid ?? '-', won }),
      sub: (
        <>
          {partner ? <span>{say(T.partner, lang)}</span> : null}
          <span className={bid == null ? '' : `tt-chip${state}`}>{text}</span>
        </>
      ),
    };
  };

  const hand = {
    mode: myTurn ? 'play' : 'idle',
    selected: [],
    onPlay: (card) => onMove?.({ type: 'play', card }),
    legal: new Set(v.legal || []),
    hidden: v.handHidden ? 13 : 0,
  };

  let actions = null;
  if (bidding && v.blindChoice) {
    actions = (
      <div className="tt-actions">
        <button type="button" className="tt-btn rl-key" onClick={() => onMove?.({ type: 'look' })}>{say(T.look, lang)}</button>
        <button type="button" className="tt-btn rl-key rl-key-brass" onClick={() => confirm('blind', { type: 'bid', n: 0, blind: true })}>{say(armed === 'blind' ? T.blindSure : T.blindNil, lang)}</button>
      </div>
    );
  } else if (bidding) {
    actions = (
      <div className="tt-actions">
        <button type="button" className="tt-btn sp-nil rl-key" onClick={() => confirm('nil', { type: 'bid', n: 0 })}>{say(armed === 'nil' ? T.nilSure : T.nil, lang)}</button>
        <button type="button" className="tt-btn sp-less rl-key" disabled={n <= 1} onClick={() => setN(n - 1)} aria-label={say(T.fewer, lang)}>-</button>
        <span className="tt-num" aria-live="polite">{n}</span>
        <button type="button" className="tt-btn sp-more rl-key" disabled={n >= 13} onClick={() => setN(n + 1)} aria-label={say(T.more, lang)}>+</button>
        <button type="button" className="tt-btn sp-bid rl-key rl-key-brass" onClick={() => onMove?.({ type: 'bid', n })}>{say(T.bidButton, lang, { n })}</button>
      </div>
    );
  }

  const last = v.history?.length ? v.history[v.history.length - 1] : null;
  let sheet = null;
  if ((phase === 'roundEnd' && last) || phase === 'over') {
    sheet = ({ color }) => (
      <>
        <span className="tt-sheet-title">{phase === 'over' ? say(T.finalScores, lang) : say(T.roundOver, lang, { n: last.round })}</span>
        <table className="tt-score">
          <thead><tr><th /><th>{say(T.tricks, lang)}</th><th>{say(T.points, lang)}</th><th>{say(T.bags, lang)}</th><th>{say(T.total, lang)}</th></tr></thead>
          <tbody>
            {teams.map((t, i) => {
              const r = last?.teams[i];
              return (
                <tr key={i} className={v.winners?.includes(t.ids[0]) ? 'is-top' : ''} style={{ '--seat': color(t.ids[0]) }}>
                  <td><span className="tt-dot" aria-hidden="true" />{teamName(i)}</td>
                  <td>{r ? `${r.won}/${r.contract}` : ''}</td>
                  <td>{r ? `${r.points > 0 ? '+' : ''}${r.points}` : ''}</td>
                  <td>{t.bags}</td>
                  <td>{t.total}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {last?.teams.some((t) => t.penalty) ? <span className="tt-sheet-note">{say(T.bagPenalty, lang)}</span> : null}
        <span className="tt-sheet-note">{say(T.playTo, lang, { n: v.target })}</span>
        {phase === 'over' ? <RoundLog lang={lang} cols={teams.map((_, i) => teamName(i))} rows={(v.history || []).map((h) => h.teams.map((t) => `${t.won}/${t.contract} ${t.points > 0 ? '+' : ''}${t.points}`))} /> : null}
      </>
    );
  }

  const note = (
    <>
      <SuitIcon suit="S" />
      {teams.length === 2 ? say(T.scoreBags, lang, { a: teamName(us), x: teams[us].total, b: teamName(1 - us), y: teams[1 - us].total, p: teams[us].bags, q: teams[1 - us].bags }) : ''}
    </>
  );

  return (
    <TrickTable
      view={view}
      me={me}
      players={players}
      T={T}
      lang={lang}
      round={say(T.round, lang, { n: v.round || 1 })}
      note={note}
      status={status}
      tone={tone}
      timed={phase === 'bid' || phase === 'play'}
      seat={seat}
      hand={hand}
      actions={actions}
      sheet={sheet}
      won={phase === 'over' && v.winners?.includes(me)}
    />
  );
}
