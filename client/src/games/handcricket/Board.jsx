// Hand Cricket board: a brass scoreboard, two facing hands on the pitch and a pad of numbers.
import { useLang } from '../../i18n';
import { useReal } from '../../play/real';
import { useViewSound } from '../../play/feel/sound';
import meta from './meta.js';
import Hand from './Hand.jsx';
import { crowd } from './crowd.js';
import { haptic } from '../../utils/haptics';
import './Board.css';

const fill = (str, vars) => String(str).replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k])));
const oversText = (balls) => `${Math.floor(balls / 6)}.${balls % 6}`;

function sounds(p, n, sound) {
  if (n.history.length > p.history.length) {
    const ball = n.history[n.history.length - 1];
    sound(ball.out ? 'strike' : 'place');
    crowd(ball.out ? 'groan' : ball.runs >= 4 ? 'cheer' : 'murmur');
    if (ball.out) haptic('alert'); else if (ball.runs === 6) haptic('capture');
  } else if (n.toss && !p.toss) sound('flip');
  if (n.phase === 'over' && p.phase !== 'over') crowd('cheer');
}

export default function Board({ view, me, players = [], onMove, disabled }) {
  useReal();
  useViewSound(view, sounds);
  const lang = useLang();
  const T = meta.text[lang] || meta.text.en;
  if (!view) return null;

  const [a, b] = view.players;
  const mine = view.players.includes(me) ? me : a;
  const theirs = mine === a ? b : a;
  const seat = view.players.includes(me);
  const info = (id) => players.find((p) => p.id === id);
  const name = (id) => (id === me ? T.you : info(id)?.name || T.opp);
  const colour = (id) => info(id)?.color?.solid || info(id)?.color || (id === a ? 'var(--info)' : 'var(--bad)');
  const { phase } = view;
  const last = view.history[view.history.length - 1] || null;
  const showBall = (phase === 'reveal' || phase === 'break' || phase === 'over') && last;
  const showToss = phase === 'decide' && view.toss;
  const shown = (id) => {
    if (showBall) return last.picks[id];
    if (showToss) return view.toss.picks[id];
    if (id === me && view.myPick) return view.myPick;
    return 0;
  };
  const picking = phase === 'toss' || phase === 'play';
  const canPick = seat && picking && !view.picked[me] && !disabled;

  let prompt = '';
  if (phase === 'call') prompt = view.caller === me ? T.callOdd : fill(T.waitCall, { name: name(view.caller) });
  else if (phase === 'toss') {
    const call = view.call === 'odd' ? T.odd : T.even;
    prompt = view.picked[me] ? fill(T.waiting, { name: name(theirs) })
      : view.caller === me ? fill(T.tossPick, { call }) : fill(T.tossPickOther, { name: name(view.caller), call });
  } else if (phase === 'decide') prompt = view.toss.winner === me ? T.choose : fill(T.waitChoose, { name: name(view.toss.winner) });
  else if (phase === 'play') prompt = view.picked[me] ? fill(T.waiting, { name: name(theirs) }) : view.bat === me ? T.batting : view.bowl === me ? T.bowling : '';
  else if (phase === 'reveal' && last) {
    const you = last.bat === me;
    prompt = last.out ? fill(you ? T.wicketYou : T.wicket, { name: name(last.bat) }) : fill(you ? T.scoredYou : T.scored, { name: name(last.bat), n: last.runs });
  }
  else if (phase === 'break') prompt = fill(view.bowl === me ? T.inningsYou : T.innings, { name: name(view.bowl), n: view.runs[view.bat] + 1 });
  else if (phase === 'over') prompt = !view.winner ? T.tied : view.winner === me ? T.won : fill(T.lost, { name: name(view.winner) });

  const balls = view.history.filter((h) => h.inn === view.innings);
  const need = view.target && view.bat ? Math.max(0, view.target - view.runs[view.bat]) : 0;
  // The first batter's wickets are kept in the history once the chase starts.
  const wicketsOf = (id) => view.history.filter((h) => h.bat === id && h.out).length;

  return (
    <div className="hc">
      <div className="hc-score rl-mat rl-wood-dark rl-bevel">
        {[mine, theirs].map((id) => (
          <div key={id} className={`hc-team rl-mat rl-plaque ${view.bat === id ? 'rl-brass is-bat' : 'rl-wood'}`} style={{ '--pc': colour(id) }}>
            <span className="hc-dot" />
            <span className="hc-name">{name(id)}</span>
            {view.bat === id && <span className="hc-role">{T.bat}</span>}
            <b className="hc-runs">{view.runs[id]}<small>/{wicketsOf(id)}</small></b>
          </div>
        ))}
        <div className="hc-meta">
          <span>{view.innings === 1 ? T.chase : T.first}</span>
          <span>{fill(T.overs, { o: oversText(view.bowled), n: view.overs })}</span>
          {view.target && phase !== 'over' ? <span>{fill(T.need, { r: need, b: view.balls - view.bowled })}</span> : null}
        </div>
      </div>

      <div className="hc-pitch rl-mat rl-felt rl-recess">
        <span className="hc-crease" aria-hidden="true" />
        {[mine, theirs].map((id, k) => {
          const n = shown(id);
          return (
            <div key={id} className={`hc-side${k ? ' is-them' : ''}`}>
              <div className={`hc-throw${!n && view.picked[id] ? ' is-locked' : ''}${showBall || showToss ? ' is-shown' : ''}`} key={`${view.history.length}-${n ? 'up' : 'fist'}`}>
                <Hand n={n} color={colour(id)} label={n ? fill(id === me ? T.handYou : T.hand, { name: name(id), n }) : fill(id === me ? T.fistYou : T.fist, { name: name(id) })} />
              </div>
              <span className="hc-num">{n || '?'}</span>
              <span className="hc-who">{name(id)}</span>
            </div>
          );
        })}
        {showBall && <span className={`hc-call rl-mat rl-plaque ${last.out ? 'is-out' : 'rl-brass'}`} key={view.history.length}>{last.out ? T.out : `+${last.runs}`}</span>}
        {showToss && <span className="hc-call rl-mat rl-plaque rl-brass">{fill(T.tossSum, { sum: view.toss.sum, parity: view.toss.sum % 2 ? T.odd : T.even })}</span>}
      </div>

      <div className="hc-balls" aria-label={T.ball}>
        {balls.slice(-6).map((h, i) => <i key={balls.length - Math.min(6, balls.length) + i} className={h.out ? 'out' : h.runs >= 4 ? 'big' : ''}>{h.out ? 'W' : h.runs}</i>)}
      </div>

      <p className="hc-prompt" role="status" aria-live="polite">{prompt}</p>

      <div className={`hc-pad${phase === 'call' || phase === 'decide' ? ' is-choice' : ''}`}>
        {phase === 'call' && view.caller === me && ['odd', 'even'].map((c) => (
          <button key={c} type="button" className="hc-key hc-wide rl-key" data-call={c} disabled={disabled} onClick={() => onMove?.({ call: c })}>{T[c]}</button>
        ))}
        {phase === 'decide' && view.toss.winner === me && ['bat', 'bowl'].map((c) => (
          <button key={c} type="button" className="hc-key hc-wide rl-key rl-key-brass" data-choose={c} disabled={disabled} onClick={() => onMove?.({ choose: c })}>{T[c]}</button>
        ))}
        {(picking || phase === 'reveal') && seat && [1, 2, 3, 4, 5, 6].map((n) => (
          <button key={n} type="button" className={`hc-key rl-key${view.myPick === n ? ' is-on' : ''}`} data-n={n} disabled={!canPick} onClick={() => onMove?.({ n })} aria-label={fill(T.pick, { n })}>
            <Hand n={n} color={colour(mine)} />
            <span>{n}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
