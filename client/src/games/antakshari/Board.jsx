// Antakshari board: the chain of words, the letter to start with inside the clock, lives, and the
// keyboard.
import { useEffect, useMemo, useState } from 'react';
import { useLang } from '../../i18n/index.js';
import { useViewSound } from '../../play/feel/sound';
import { wordList, firstKey, MIN_LEN } from '../../../../games/antakshari/index.js';
import { normalize, split, wellFormed } from '../../../../games/wordkit/akshar.js';
import { fill, show, typeKey, backKey, useCountdown, useHardwareKeys } from '../wordkit/kit.js';
import { Keyboard, Players, useWordBoard, useReject } from '../wordkit/ui.jsx';
import meta from './meta.js';
import './Board.css';

export default function Board({ view, me, players = [], onMove, disabled }) {
  useWordBoard();
  useViewSound(view, (p, n, sound) => {
    if (n.seq === p.seq || !n.event) return;
    if (n.event.type === 'word') sound('place');
    else if (n.event.type !== 'left') sound('foul');
    if (!n.over && n.turn === me) sound('turn');
  });
  const refuse = useReject();
  const ui = useLang();
  const tx = meta.text[ui] || meta.text.en;
  const errText = (code) => meta.errors[code]?.[ui] || meta.errors[code]?.en || code;
  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  const lang = view?.options.lang === 'hi' ? 'hi' : 'en';
  const [letters, setLetters] = useState([]);
  const [problem, setProblem] = useState('');
  const [shake, setShake] = useState(0);
  const myTurn = !!view && !view.over && view.turn === me && !disabled;
  const turnKey = `${view?.seq}-${view?.turn}`;
  const { secs, frac } = useCountdown(turnKey, view?.endsAt, view?.turnMs || 20000, !!view && !view.over);
  useEffect(() => { setLetters([]); setProblem(''); setShake(0); }, [turnKey]);

  const words = view?.words || [];
  const reject = (code) => { setProblem(errText(code)); setShake((n) => n + 1); refuse(); };
  const enter = () => {
    if (!myTurn) return;
    const w = normalize(letters.join(''), lang);
    if (!w || !wellFormed(w, lang)) return reject('bad-chars');
    if (split(w, lang).length < MIN_LEN[lang]) return reject('too-short');
    if (view.key && firstKey(w) !== view.key) return reject('wrong-letter');
    if (words.some((x) => x.text === w)) return reject('already-used');
    if (!wordList(lang, view.options.category).set.has(w)) return reject('not-a-word');
    setProblem('');
    onMove({ type: 'word', text: w });
  };
  const add = (ch) => { setProblem(''); setLetters((l) => typeKey(l, ch, lang, 12)); };
  const back = () => { setProblem(''); setLetters((l) => backKey(l, lang)); };
  useHardwareKeys(lang, myTurn, { key: add, back, enter });

  if (!view) return null;
  const name = (id) => (id === me ? tx.you : byId[id]?.name || '?');
  const ev = view.event;
  let note = '';
  if (ev?.type === 'word') {
    note = fill(tx.played, { name: name(ev.by), word: show(ev.text, lang) });
    if (ev.skipped && view.key) note = `${note}. ${fill(tx.skipped, { a: show(ev.skipped, lang), b: show(view.key, lang) })}`;
  } else if (ev?.type === 'timeout') note = fill(ev.out ? tx.timeoutOut : tx.timeout, { name: name(ev.by) });
  else if (ev?.type === 'pass') note = fill(ev.out ? tx.passOut : tx.pass, { name: name(ev.by) });
  else if (ev?.type === 'left') note = fill(tx.left, { name: name(ev.by) });
  const who = view.over ? (view.winner ? fill(tx.winner, { name: name(view.winner) }) : tx.noWinner) : myTurn ? tx.yourTurn : fill(tx.theirTurn, { name: name(view.turn) });
  const R = 27;
  const C = 2 * Math.PI * R;

  return (
    <div className="wk-board has-side ak-board">
      <div className="wk-main">
        <div className="ak-seats">
          <Players items={view.order.map((id) => ({ id, name: name(id), color: byId[id]?.color, on: view.turn === id, out: view.lives[id] <= 0, sub: view.lives[id] > 0 ? '\u25CF'.repeat(view.lives[id]) : tx.out }))} />
        </div>
        <ol className="ak-chain" aria-label={tx.chain}>
          {words.length === 0 && <li className="ak-empty">{tx.empty}</li>}
          {words.slice(-30).reverse().map((w, i) => (
            <li key={words.length - i} className={`ak-word wk-tile${i === 0 ? ' wk-in' : ''}`} style={{ '--pc': byId[w.by]?.color || 'var(--brass)' }}>
              <b lang={lang}>{show(w.text, lang)}</b>
              <small>{name(w.by)}</small>
            </li>
          ))}
        </ol>
        <div className="ak-now">
          <div className={`ak-ring${!view.over && secs <= 5 ? ' urgent' : ''}`}>
            <svg viewBox="0 0 64 64" aria-hidden="true">
              <circle cx="32" cy="32" r={R} className="ak-ring-bg" />
              <circle cx="32" cy="32" r={R} className="ak-ring-fg" strokeDasharray={C} strokeDashoffset={C * (1 - (view.over ? 0 : frac))} transform="rotate(-90 32 32)" />
            </svg>
            <span lang={lang}>{view.key ? show(view.key, lang) : '?'}</span>
          </div>
          <div className="ak-side">
            <strong>{who}</strong>
            <span className="ak-secs">{view.over ? '' : `${view.key ? fill(tx.startWith, { ch: show(view.key, lang) }) : tx.anyLetter} · ${fill(tx.seconds, { s: secs })}`}</span>
            <span className={`wk-msg${problem ? ' bad' : ''}`} aria-live="polite">{problem || note}</span>
          </div>
        </div>
      </div>
      <div className="wk-side">
        <div className="ak-entry-row">
          <div key={shake} className={`ak-entry${shake ? ' wk-shake' : ''}`} lang={lang}>{letters.length ? show(letters.join(''), lang) : <span>{myTurn ? tx.placeholder : tx.wait}</span>}</div>
          <button type="button" className="wk-btn" disabled={!myTurn} onClick={() => onMove({ type: 'pass' })}>{tx.passBtn}</button>
        </div>
        <Keyboard lang={lang} ui={ui} onKey={add} onBack={back} onEnter={enter} disabled={!myTurn} />
      </div>
    </div>
  );
}
