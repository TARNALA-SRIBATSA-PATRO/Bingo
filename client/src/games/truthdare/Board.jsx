import { useEffect, useRef, useState } from 'react';
import { useLang } from '../../i18n';
import meta from './meta.js';
import { useViewSound, useGameSound } from '../../play/feel/sound';
import { useReal, calm } from '../../play/real';
import { say, COMMON, namer, useSecs, SandTimer, Entry, Btn } from '../partykit/kit.jsx';
import { useStableBox } from '../../play/stableBox.js';
import './Board.css';

const SPIN_MS = 3600;
const FALLBACK = ['var(--brass)', 'var(--info)', 'var(--ok)', 'var(--bad)'];

function sounds(p, n, sound) {
  if (n.phase === 'do' && p.phase !== 'do') sound('flip');
  else if (n.spinsDone > p.spinsDone) sound(n.last?.done ? 'match' : 'miss');
  else if (n.waiting > p.waiting) sound('drop');
}

// Turns the bottle from where it was to where the server stopped it, losing speed like a real one,
// with a soft click each time the neck passes a seat. Calm mode shows the final position.
function useSpin(bottle, seats) {
  const ref = useRef(null);
  const sound = useGameSound();
  const seen = useRef(bottle.n);
  const [spinning, setSpinning] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const set = (a) => { el.style.transform = `rotate(${a}deg)`; };
    if (bottle.n === seen.current) { set(bottle.angle); return undefined; }
    seen.current = bottle.n;
    if (calm()) { set(bottle.angle); sound('place'); return undefined; }
    setSpinning(true);
    sound('dice');
    const t0 = performance.now();
    let raf = 0;
    let seg = 0;
    const step = 360 / seats;
    const frame = (t) => {
      const k = Math.min(1, (t - t0) / SPIN_MS);
      const a = bottle.from + (bottle.angle - bottle.from) * (1 - (1 - k) ** 3);
      set(a);
      const s = Math.floor(a / step);
      if (s !== seg) { if (k > 0.45) sound('tick'); seg = s; }
      if (k < 1) raf = requestAnimationFrame(frame);
      else { setSpinning(false); sound('place'); }
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); set(bottle.angle); setSpinning(false); };
  }, [bottle.n]); // eslint-disable-line react-hooks/exhaustive-deps
  return [ref, spinning];
}

export default function Board({ view, me, players = [], onMove, disabled = false, deadline, myTurn }) {
  useViewSound(view, sounds);
  useReal();
  const lang = useLang();
  const T = meta.text;
  const v = view;
  const name = namer(players, me, lang);
  const byId = Object.fromEntries(players.map((p) => [p.id, p]));
  const [ref, spinning] = useSpin(v.bottle, v.players.length);
  const [adding, setAdding] = useState(false);
  const [kind, setKind] = useState('truth');
  const dockRef = useRef(null);
  useStableBox(dockRef, v.phase === 'over');
  const secs = useSecs(deadline, { live: v.phase !== 'over' && !spinning, myTurn });
  const spinner = v.spinner === me && !!me;
  const target = v.target === me && !!me;
  const seated = !!me && v.players.includes(me) && !v.left.includes(me);

  let title;
  if (v.phase === 'over') title = v.winners.length === 1 ? say(T.won, lang, { name: name(v.winners[0]) }) : say(T.tie, lang);
  else if (spinning) title = say(T.spinning, lang);
  else if (v.phase === 'spin') title = say(spinner ? T.youSpin : T.theySpin, lang, { name: name(v.spinner) });
  else if (v.phase === 'choose') title = say(target ? T.youChoose : T.theyChoose, lang, { name: name(v.target) });
  else title = say(target ? T.youDo : T.theyDo, lang, { name: name(v.target) });

  return (
    <div className="pk-root td-root">
      <div className="pk-head">
        <p className={`pk-title${(v.phase === 'spin' && spinner) || (v.phase !== 'spin' && target) ? ' is-mine' : ''}`} aria-live="polite">{title}</p>
        {v.phase !== 'over' && <span className="td-turn">{say(T.spinNo, lang, { n: Math.min(v.spinsDone + 1, v.spinsTotal), total: v.spinsTotal })}</span>}
        {v.phase !== 'over' && !spinning && <SandTimer secs={secs} total={v.phase === 'do' ? 90 : 60} lang={lang} />}
      </div>

      <div className="td-stage">
        <div className="td-table rl-mat rl-wood rl-drop">
          <div className="td-bottle" ref={ref} aria-hidden="true">
            <svg viewBox="0 0 60 160">
              <ellipse cx="34" cy="92" rx="19" ry="60" className="td-shadow" />
              <path className="td-glass" d="M25 8h10v32c0 9 13 14 13 30v72c0 8-6 10-18 10s-18-2-18-10V70c0-16 13-21 13-30z" />
              <rect x="24" y="4" width="12" height="9" rx="2" className="td-cork" />
              <rect x="12" y="92" width="36" height="34" className="td-label" />
              <path className="td-shine" d="M18 74v66M28 14v24" />
            </svg>
          </div>
        </div>
        {v.players.map((id, i) => {
          const a = (i * 2 * Math.PI) / v.players.length;
          return (
            <div key={id} className={`td-seat${id === v.target && !spinning && v.phase !== 'spin' ? ' is-target' : ''}${v.left.includes(id) ? ' is-left' : ''}`}
              style={{ left: `${50 + 37 * Math.sin(a)}%`, top: `${50 - 40 * Math.cos(a)}%`, '--pc': byId[id]?.color || FALLBACK[i % 4] }}>
              <span>{name(id)}</span>
              <b>{v.scores[id]}</b>
            </div>
          );
        })}
      </div>

      {/* Everything under the table shares one dock that keeps its tallest height, so the table
          does not shrink and grow as cards, buttons and the add form come and go. */}
      <div ref={dockRef} className="td-dock">
      {v.prompt && !spinning && (
        <div className="pk-card td-card" key={v.spinsDone}>
          <p className="td-kind">{say(T[v.prompt.kind], lang)}</p>
          <p className="td-prompt">{v.prompt.text}</p>
          {v.prompt.by && <p className="td-kind">{say(T.from, lang, { name: name(v.prompt.by) })}</p>}
        </div>
      )}
      {v.phase === 'spin' && v.last && !spinning && <p className={`pk-note ${v.last.done ? 'pk-good' : ''}`}>{say(v.last.done ? T.did : T.skipped, lang, { name: name(v.last.id) })}</p>}

      {v.phase === 'spin' && spinner && <div className="pk-row"><Btn brass disabled={disabled} onClick={() => onMove({ type: 'spin' })}>{say(T.spin, lang)}</Btn></div>}
      {v.phase === 'choose' && target && !spinning && (
        <div className="pk-row">
          <Btn brass disabled={disabled} onClick={() => onMove({ type: 'choose', kind: 'truth' })}>{say(T.truth, lang)}</Btn>
          <Btn brass disabled={disabled} onClick={() => onMove({ type: 'choose', kind: 'dare' })}>{say(T.dare, lang)}</Btn>
        </div>
      )}
      {v.phase === 'do' && target && (
        <div className="pk-row">
          <Btn brass disabled={disabled} onClick={() => onMove({ type: 'done' })}>{say(T.done, lang)}</Btn>
          <Btn disabled={disabled || v.skipsLeft[me] === 0} onClick={() => onMove({ type: 'skip' })}>{say(T.skip, lang, { n: v.skipsLeft[me] })}</Btn>
        </div>
      )}

      {seated && v.phase !== 'over' && v.canAdd > 0 && !adding && <Btn className="td-add" onClick={() => setAdding(true)}>{say(T.add, lang)}</Btn>}
      {seated && adding && v.phase !== 'over' && (
        <div className="td-form">
          <div className="pk-row">
            {['truth', 'dare'].map((k) => <Btn key={k} brass={kind === k} aria-pressed={kind === k} onClick={() => setKind(k)}>{say(T[k], lang)}</Btn>)}
            <Btn onClick={() => setAdding(false)}>{say(T.close, lang)}</Btn>
          </div>
          <Entry label={say(T.addLabel, lang)} maxLength={100} button={say(T.addSend, lang)} disabled={disabled || v.canAdd <= 0} onSend={(text) => onMove({ type: 'add', kind, text })} />
        </div>
      )}
      {v.waiting > 0 && <p className="pk-note">{say(T.added, lang, { n: v.waiting })}</p>}
      {!seated && <p className="pk-note">{say(COMMON.watching, lang)}</p>}
      </div>
    </div>
  );
}
