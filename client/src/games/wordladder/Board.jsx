// Word Ladder board: the rungs climbed so far between the start word and the target, rivals' step
// counts and the keyboard.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n/index.js';
import { useViewSound } from '../../play/feel/sound';
import { graph, WORD_LEN } from '../../../../games/wordladder/index.js';
import { normalize, split, wellFormed } from '../../../../games/wordkit/akshar.js';
import { fill, show, typeKey, backKey, useCountdown, useHardwareKeys } from '../wordkit/kit.js';
import { Keyboard, Players, Clock, useWordBoard, useReject } from '../wordkit/ui.jsx';
import meta from './meta.js';
import './Board.css';

function Word({ word, lang, target, from, className = '', label }) {
  const parts = split(word, lang);
  const prev = from ? split(from, lang) : null;
  const goal = split(target, lang);
  return (
    <div className={`wl-word ${className}`} lang={lang} aria-label={label || show(word, lang)}>
      {goal.map((g, i) => (
        <span key={i} aria-hidden="true" className={`wk-tile wl-tile${parts[i] === g ? ' home' : ''}${prev && prev[i] !== parts[i] ? ' changed' : ''}${parts[i] ? '' : ' blank'}`}>{show(parts[i] || '', lang)}</span>
      ))}
    </div>
  );
}

export default function Board({ view, me, players = [], onMove, disabled }) {
  useWordBoard();
  useViewSound(view, (p, n, sound) => {
    if (n.seq === p.seq || !n.last) return;
    if (n.last.by !== me) sound('move');
    else if (n.last.type === 'arrive') sound('goal');
    else sound(n.last.type === 'undo' ? 'pick' : 'place');
  });
  const refuse = useReject();
  const ui = useLang();
  const tx = meta.text[ui] || meta.text.en;
  const errText = (code) => meta.errors[code]?.[ui] || meta.errors[code]?.en || code;
  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  const lang = view?.options.lang === 'hi' ? 'hi' : 'en';
  const mine = view?.players[me];
  const path = mine?.path || (view ? [view.start] : []);
  const [letters, setLetters] = useState([]);
  const [problem, setProblem] = useState('');
  const [shake, setShake] = useState(0);
  const scroller = useRef(null);
  const canPlay = !!view && !view.over && !!mine && !mine.done && !disabled;
  const { secs } = useCountdown(`${view?.endsAt}`, view?.endsAt, view?.turnMs || 180000, !!view && !view.over);
  useEffect(() => { setLetters([]); setProblem(''); setShake(0); }, [path.length]);
  useLayoutEffect(() => { const el = scroller.current; if (el) el.scrollTop = el.scrollHeight; }, [path.length]);

  const len = view ? WORD_LEN[lang] : 0;
  const reject = (code) => { setProblem(errText(code)); setShake((n) => n + 1); refuse(); };
  const enter = () => {
    if (!canPlay) return;
    const w = normalize(letters.join(''), lang);
    if (!w || !wellFormed(w, lang)) return reject('bad-chars');
    const a = split(w, lang);
    if (a.length !== len) return reject('bad-length');
    const here = split(path[path.length - 1], lang);
    if (a.filter((ch, i) => ch !== here[i]).length !== 1) return reject('one-letter');
    if (path.includes(w)) return reject('already-used');
    if (!graph(lang).next.has(w)) return reject('not-a-word');
    setProblem('');
    onMove({ type: 'step', word: w });
  };
  const add = (ch) => { setProblem(''); setLetters((l) => typeKey(l, ch, lang, len)); };
  const back = () => { setProblem(''); setLetters((l) => backKey(l, lang)); };
  useHardwareKeys(lang, canPlay, { key: add, back, enter });

  if (!view) return null;
  const name = (id) => (id === me ? tx.you : byId[id]?.name || '?');
  let note = problem;
  if (!note && view.over) note = fill(tx.solution, { path: view.solution.map((w) => show(w, lang)).join(' \u2192 ') });
  else if (!note && mine?.done) note = tx.arrived;

  return (
    <div className="wk-board has-side wl-board">
      <div className="wk-main">
        <Players items={view.order.map((id) => ({ id, name: name(id), color: byId[id]?.color, on: id === me, out: view.players[id].gone, sub: view.players[id].done ? fill(tx.done, { n: view.players[id].steps }) : fill(tx.steps, { n: view.players[id].steps }) }))} />
        <div className="wk-bar">
          <span>{fill(view.options.goal === 'fastest' ? tx.fastest : tx.shortest, { n: view.par })}</span>
          <Clock secs={view.over ? 0 : secs} label={tx.timeLeft} />
        </div>
        <div className="wl-goal">
          <span>{tx.target}</span>
          <Word word={view.target} lang={lang} target={view.target} className="is-target" />
        </div>
        <div className="wl-ladder wk-wood" ref={scroller}>
          <div className="wl-rungs">
            {path.map((w, i) => <Word key={`${i}-${w}`} word={w} lang={lang} target={view.target} from={path[i - 1]} className={i ? 'wk-in' : ''} />)}
            {canPlay && <Word key={`entry-${shake}`} word={letters.join('')} lang={lang} target={view.target} className={`is-entry${shake ? ' wk-shake' : ''}`} label={fill(tx.typing, { word: letters.join('') })} />}
          </div>
        </div>
        <div className={`wk-msg${problem ? ' bad' : ''}`} aria-live="polite">{note}</div>
      </div>
      <div className="wk-side">
        <button type="button" className="wk-btn" disabled={!canPlay || path.length < 2} onClick={() => onMove({ type: 'undo' })}>{tx.undo}</button>
        <Keyboard lang={lang} ui={ui} onKey={add} onBack={back} onEnter={enter} disabled={!canPlay} />
      </div>
    </div>
  );
}
