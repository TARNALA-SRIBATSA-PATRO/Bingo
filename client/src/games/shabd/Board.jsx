// Shabd board: six rows of paper tiles that turn over with their marks, rivals' progress, a clock
// and the on-screen keyboard.
import { useEffect, useMemo, useState } from 'react';
import { useLang } from '../../i18n/index.js';
import { Flip3D } from '../../play/real';
import { useViewSound } from '../../play/feel/sound';
import { vocabulary, guessError } from '../../../../games/shabd/core.js';
import { normalize, split } from '../../../../games/wordkit/akshar.js';
import { fill, show, typeKey, backKey, useCountdown, useHardwareKeys } from '../wordkit/kit.js';
import { Keyboard, Players, Clock, useWordBoard, useReject } from '../wordkit/ui.jsx';
import meta from './meta.js';
import './Board.css';

const RANK = { miss: 1, near: 2, part: 3, hit: 4 };

function Tile({ ch, mark, lang, delay, label }) {
  // A row that was already marked when the board appeared shows its colours at once.
  const [open, setOpen] = useState(!!mark);
  useEffect(() => {
    if (!mark) { setOpen(false); return undefined; }
    const t = setTimeout(() => setOpen(true), delay);
    return () => clearTimeout(t);
  }, [!!mark, delay]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Flip3D
      className="sh-flip" axis="x" flipped={open} role="img" aria-label={label}
      front={<span className={`sh-face wk-tile${ch ? ' filled' : ' blank'}`} lang={lang}>{show(ch, lang)}</span>}
      back={<span className={`sh-face wk-tile ${mark ? `is-${mark}` : ''}`} lang={lang}>{show(ch, lang)}{mark && <i className={`sh-pip ${mark}`} />}</span>}
    />
  );
}

export default function Board({ view, me, players = [], onMove, disabled }) {
  useWordBoard();
  useViewSound(view, (p, n, sound) => {
    if ((n.boards[me]?.rows.length || 0) > (p.boards[me]?.rows.length || 0)) { sound('flip'); if (n.boards[me].solved) sound('goal'); }
    else if (n.seq !== p.seq) sound('move');
  });
  const reject = useReject();
  const ui = useLang();
  const tx = meta.text[ui] || meta.text.en;
  const errText = (code) => meta.errors[code]?.[ui] || meta.errors[code]?.en || code;
  const [letters, setLetters] = useState([]);
  const [problem, setProblem] = useState('');
  const [shake, setShake] = useState(0);
  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);

  const lang = view?.options.lang === 'hi' ? 'hi' : 'en';
  const mine = view?.boards[me];
  const rows = mine?.rows || [];
  const canPlay = !!view && !view.over && !!mine && !mine.done && !disabled;
  const { secs } = useCountdown(`${view?.endsAt}`, view?.endsAt, view?.turnMs || 300000, !!view && !view.over);
  useEffect(() => { setLetters([]); setProblem(''); setShake(0); }, [rows.length]);
  // The keys take their marks only once the row has finished turning over.
  const [shown, setShown] = useState(rows.length);
  useEffect(() => {
    if (rows.length <= shown) { setShown(rows.length); return undefined; }
    const t = setTimeout(() => setShown(rows.length), (view?.size || 5) * 110 + 250);
    return () => clearTimeout(t);
  }, [rows.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const marks = useMemo(() => {
    const out = {};
    for (const r of rows.slice(0, shown)) {
      split(r.word || '', lang).forEach((ch, i) => {
        // Hindi keys are consonants and vowels, so an akshara colours its base key.
        const k = lang === 'hi' ? [...ch][0] : ch;
        const m = lang === 'hi' && r.marks[i] === 'miss' ? null : r.marks[i];
        if (m && (RANK[m] > (RANK[out[k]] || 0))) out[k] = m;
      });
    }
    return out;
  }, [rows, lang, shown]);

  const enter = () => {
    if (!canPlay) return;
    const word = normalize(letters.join(''), lang);
    let code = guessError(word, lang);
    if (!code && rows.some((r) => r.word === word)) code = 'already-used';
    if (code) { setProblem(errText(code)); setShake((n) => n + 1); reject(); return; }
    setProblem('');
    onMove({ type: 'guess', word });
  };
  const add = (ch) => { setProblem(''); setLetters((l) => typeKey(l, ch, lang, 5)); };
  const back = () => { setProblem(''); setLetters((l) => backKey(l, lang)); };
  useHardwareKeys(lang, canPlay, { key: add, back, enter });
  useEffect(() => { if (view) vocabulary(lang); }, [lang, !!view]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!view) return null;
  const name = (id) => (id === me ? tx.you : byId[id]?.name || '?');
  const grid = Array.from({ length: view.tries }, (_, r) => {
    if (rows[r]) return { cells: split(rows[r].word || '', lang), marks: rows[r].marks };
    return { cells: r === rows.length ? letters : [], marks: null };
  });

  let note = '';
  if (view.over) note = fill(tx.answerWas, { word: show(view.answer, lang) });
  else if (mine?.solved) note = tx.solvedWait;
  else if (mine?.done) note = tx.outWait;

  return (
    <div className="wk-board has-side sh-board">
      <div className="wk-main">
        <Players items={view.order.map((id) => {
          const b = view.boards[id];
          return { id, name: name(id), color: byId[id]?.color, on: id === me, out: b.gone, sub: b.solved ? tx.solved : `${b.rows.length}/${view.tries}` };
        })} />
        <div className="wk-bar">
          <span>{view.day ? fill(tx.daily, { day: view.day.slice(5).split('-').reverse().join('/') }) : tx.random}</span>
          <Clock secs={view.over ? 0 : secs} label={tx.timeLeft} />
        </div>
        <div className="sh-fit">
          <div className="sh-grid" lang={lang}>
            {grid.map((row, r) => (
              <div key={`${r}-${r === rows.length ? shake : 0}`} className={`sh-row${r === rows.length && shake ? ' wk-shake' : ''}${mine?.solved && r === rows.length - 1 ? ' is-won' : ''}`}>
                {Array.from({ length: view.size }, (_, i) => {
                  const ch = row.cells[i] || '';
                  const mark = row.marks?.[i] || null;
                  return <Tile key={i} ch={ch} mark={mark} lang={lang} delay={i * 110} label={ch ? `${show(ch, lang)}${mark ? `, ${tx.marks[mark]}` : ''}` : tx.empty} />;
                })}
              </div>
            ))}
          </div>
        </div>
        <div className={`wk-msg${problem ? ' bad' : ''}`} aria-live="polite">{problem || note}</div>
      </div>
      <div className="wk-side">
        <Keyboard lang={lang} ui={ui} onKey={add} onBack={back} onEnter={enter} disabled={!canPlay} marks={marks} />
      </div>
    </div>
  );
}
