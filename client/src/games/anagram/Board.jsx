// Anagram Race board: wooden letter tiles on a round tray, the word being built, the words found
// and everyone's score.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n/index.js';
import { useViewSound, useGameSound } from '../../play/feel/sound';
import { haptic } from '../../utils/haptics.js';
import { MIN_LEN, points, dictionary } from '../../../../games/anagram/index.js';
import { shuffle } from '../../../../games/wordkit/akshar.js';
import { fill, show, useCountdown, useHardwareKeys } from '../wordkit/kit.js';
import { Players, Clock, useWordBoard, useReject } from '../wordkit/ui.jsx';
import meta from './meta.js';
import './Board.css';

export default function Board({ view, me, players = [], onMove, disabled }) {
  useWordBoard();
  useViewSound(view, (p, n, sound) => {
    if (n.seq === p.seq || !n.last) return;
    if (n.last.by === me) sound(n.last.pts >= 4 ? 'goal' : 'match');
    else sound('move');
  });
  const sound = useGameSound();
  const refuse = useReject();
  const swipe = useRef(null);
  const swiped = useRef(false);
  const ui = useLang();
  const tx = meta.text[ui] || meta.text.en;
  const errText = (code) => meta.errors[code]?.[ui] || meta.errors[code]?.en || code;
  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  const lang = view?.options.lang === 'hi' ? 'hi' : 'en';
  const tiles = view?.tiles || [];
  const tilesKey = tiles.join('.');
  const [order, setOrder] = useState(() => tiles.map((_, i) => i));
  const [picked, setPicked] = useState([]);
  const [problem, setProblem] = useState('');
  const [shake, setShake] = useState(0);
  useEffect(() => { setOrder(tiles.map((_, i) => i)); setPicked([]); setShake(0); }, [tilesKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const canPlay = !!view && !view.over && !!view.players[me] && !disabled;
  const { secs } = useCountdown(`${view?.endsAt}`, view?.endsAt, view?.turnMs || 90000, !!view && !view.over);
  const mine = view?.players[me]?.words || [];
  const word = picked.map((i) => tiles[i]).join('');

  const toggle = (i) => {
    if (!canPlay) return;
    sound('tap'); haptic('move'); setProblem('');
    setPicked((p) => (p[p.length - 1] === i ? p.slice(0, -1) : p.includes(i) ? p : [...p, i]));
  };
  const reject = (code) => { setProblem(errText(code)); setShake((n) => n + 1); setPicked([]); refuse(); };
  const submit = (list = picked) => {
    if (!canPlay || !list.length) return;
    const word = list.map((i) => tiles[i]).join('');
    if (list.length < MIN_LEN[lang]) return reject('too-short');
    if (mine.includes(word)) return reject('already-used');
    if (!dictionary(lang).set.has(word)) return reject('not-a-word');
    setProblem(''); setPicked([]);
    onMove({ type: 'word', word });
  };
  // Sliding over the letters picks them in turn (back over the last one undoes it); lifting adds the word.
  const tileAt = (e) => {
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-tile]');
    return el ? Number(el.dataset.tile) : null;
  };
  const slideStart = (e) => {
    swiped.current = false;
    const i = tileAt(e);
    if (!canPlay || e.button > 0 || i === null) return;
    swipe.current = { id: e.pointerId, first: i, path: null };
    const move = (ev) => {
      const s = swipe.current;
      if (!s || ev.pointerId !== s.id) return;
      const k = tileAt(ev);
      if (k === null || (!s.path && k === s.first)) return;
      if (!s.path) { s.path = [s.first]; swiped.current = true; setProblem(''); }
      if (k === s.path[s.path.length - 2]) s.path.pop();
      else if (!s.path.includes(k)) s.path.push(k);
      else return;
      sound('tap'); haptic('move');
      setPicked([...s.path]);
    };
    const end = (ev) => {
      const s = swipe.current;
      if (!s || ev.pointerId !== s.id) return;
      swipe.current = null;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      if (!s.path) return;
      if (ev.type === 'pointerup' && s.path.length > 1) done.current(s.path); else setPicked([]);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };
  const done = useRef(submit);
  done.current = submit;
  useHardwareKeys(lang, canPlay, {
    key: (ch) => { const i = order.find((k) => tiles[k] === ch && !picked.includes(k)); if (i !== undefined) toggle(i); },
    back: () => setPicked((p) => p.slice(0, -1)),
    enter: () => submit(),
  });

  if (!view) return null;
  const name = (id) => (id === me ? tx.you : byId[id]?.name || '?');
  const n = order.length;
  const spot = (k) => {
    const a = (k / n) * Math.PI * 2 - Math.PI / 2;
    return [50 + 37 * Math.cos(a), 50 + 37 * Math.sin(a)];
  };

  return (
    <div className="wk-board has-side an-board">
      <div className="wk-main">
        <Players items={view.order.map((id) => ({ id, name: name(id), color: byId[id]?.color, on: id === me, out: view.players[id].gone, sub: fill(tx.score, { score: view.players[id].score, count: view.players[id].count }) }))} />
        <div className="wk-bar">
          <span>{fill(tx.found, { n: mine.length, total: view.total })}</span>
          <Clock secs={view.over ? 0 : secs} label={tx.timeLeft} />
        </div>
        <div className="an-words">
          {mine.length === 0 && !view.over && <p className="an-hint">{fill(tx.hint, { n: MIN_LEN[lang] })}</p>}
          <ul lang={lang}>
            {[...mine].reverse().map((w) => <li key={w} className="wk-tile wk-in">{show(w, lang)}<b>+{points(w, lang)}</b></li>)}
          </ul>
          {view.over && view.missed?.length > 0 && (
            <>
              <p className="an-hint">{tx.missed}</p>
              <ul lang={lang}>{view.missed.map((w) => <li key={w} className="an-missed">{show(w, lang)}</li>)}</ul>
            </>
          )}
        </div>
      </div>
      <div className="wk-side">
        <div key={shake} className={`an-entry${shake ? ' wk-shake' : ''}`} lang={lang}>{word ? show(word, lang) : <span>{view.over ? tx.over : tx.pick}</span>}</div>
        <div className={`wk-msg${problem ? ' bad' : ''}`} aria-live="polite">{problem}</div>
        <div className="an-wheel wk-wood" onPointerDown={slideStart}>
          <svg className="an-trail" viewBox="0 0 100 100" aria-hidden="true">
            <polyline points={picked.map((i) => spot(order.indexOf(i)).join(',')).join(' ')} />
          </svg>
          {order.map((i, k) => {
            const [x, y] = spot(k);
            return (
              <button
                key={i} type="button" data-tile={i} disabled={!canPlay} lang={lang}
                onClick={(e) => { if (swiped.current && e.detail) return; toggle(i); }}
                className={`an-tile wk-tile${picked.includes(i) ? ' used' : ''}`}
                style={{ left: `${x}%`, top: `${y}%` }}
                aria-pressed={picked.includes(i)}
              >{show(tiles[i], lang)}</button>
            );
          })}
          <button type="button" className="an-mix wk-btn" disabled={!canPlay} onClick={() => { sound('deal'); setOrder((o) => shuffle(o, Math.random)); }}>{tx.mix}</button>
        </div>
        <div className="an-actions">
          <button type="button" className="wk-btn" disabled={!canPlay || !picked.length} onClick={() => setPicked((p) => p.slice(0, -1))}>{tx.del}</button>
          <button type="button" className="wk-btn main" disabled={!canPlay || !picked.length} onClick={() => submit()}>{tx.send}</button>
        </div>
      </div>
    </div>
  );
}
