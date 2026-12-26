// Crossword board: the grid on a wooden tray, the current clue, check and reveal, and the keyboard.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n/index.js';
import { useViewSound } from '../../play/feel/sound';
import { fill, show, addSign, useCountdown, useHardwareKeys, MATRAS, SIGNS, CONSONANTS } from '../wordkit/kit.js';
import { Keyboard, Players, Clock, useWordBoard } from '../wordkit/ui.jsx';
import meta from './meta.js';
import ZoomBoard from '../../play/ZoomBoard';
import './Board.css';

export default function Board({ view, me, players = [], onMove, disabled }) {
  useWordBoard();
  useViewSound(view, (p, n, sound) => {
    if (n.seq === p.seq) return;
    if (n.last?.type === 'reveal') sound('flip');
    else if (n.last?.type === 'check') sound(n.last.bad ? 'miss' : 'match');
    else sound('place');
  });
  const ui = useLang();
  const tx = meta.text[ui] || meta.text.en;
  const [sel, setSel] = useState({ entry: 0, pos: 0 });
  const [draft, setDraft] = useState({});
  const [list, setList] = useState(false);
  const written = useRef(null);
  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  const lang = view?.options.lang === 'hi' ? 'hi' : 'en';
  const size = view?.options.size || 7;
  const canPlay = !!view && !view.over && !!view.cells && !disabled;
  const { secs } = useCountdown(`${view?.endsAt}`, view?.endsAt, view?.turnMs || 600000, !!view && !view.over);

  // Forget typed letters once the game confirms them.
  useEffect(() => {
    setDraft((d) => {
      const left = Object.fromEntries(Object.entries(d).filter(([i, ch]) => view?.cells?.[i] !== ch));
      return Object.keys(left).length === Object.keys(d).length ? d : left;
    });
  }, [view]);

  const entries = view?.entries || [];
  const entry = entries[sel.entry] || entries[0];
  const cell = entry?.cells[Math.min(sel.pos, entry.cells.length - 1)];
  const textAt = (i) => (view.over ? view.solution[i] : draft[i] ?? view.cells?.[i] ?? '');

  const choose = (i) => {
    written.current = null;
    const here = entries.map((e, k) => ({ k, pos: e.cells.indexOf(i), down: e.down })).filter((x) => x.pos >= 0);
    if (!here.length) return;
    const same = i === cell;
    const next = (same ? here.find((x) => x.k !== sel.entry) : here.find((x) => x.down === entry.down)) || here[0];
    setSel({ entry: next.k, pos: next.pos });
  };
  const jump = (step) => { written.current = null; setSel({ entry: (sel.entry + step + entries.length) % entries.length, pos: 0 }); };

  const put = (i, ch) => {
    if (view.fixed.includes(i)) return;
    setDraft((d) => ({ ...d, [i]: ch }));
    if (ch !== view.cells[i] || draft[i] !== undefined) onMove({ type: 'set', cell: i, ch });
  };
  const type = (ch) => {
    if (!canPlay || !entry) return;
    let pos = sel.pos;
    if (lang === 'hi') {
      const have = textAt(entry.cells[pos]);
      if (MATRAS.includes(ch) || SIGNS.includes(ch)) {
        const next = addSign(have, ch);
        if (next) { put(entry.cells[pos], next); written.current = entry.cells[pos]; }
        return;
      }
      if (written.current === entry.cells[pos] && have.endsWith('\u094D') && CONSONANTS.includes(ch)) { put(entry.cells[pos], have + ch); return; }
      // Hindi stays on the cell for its matra; the next letter moves on.
      if (written.current === entry.cells[pos] && pos < entry.cells.length - 1) pos += 1;
      written.current = entry.cells[pos];
      setSel({ ...sel, pos });
      put(entry.cells[pos], ch);
      return;
    }
    put(entry.cells[pos], ch);
    if (pos < entry.cells.length - 1) setSel({ ...sel, pos: pos + 1 });
  };
  const back = () => {
    if (!canPlay || !entry) return;
    written.current = null;
    let pos = sel.pos;
    if ((!textAt(entry.cells[pos]) || view.fixed.includes(entry.cells[pos])) && pos > 0) pos -= 1;
    setSel({ ...sel, pos });
    put(entry.cells[pos], '');
  };
  useHardwareKeys(lang, canPlay, { key: type, back, enter: () => jump(1) });

  if (!view) return null;
  const name = (id) => (id === me ? tx.you : byId[id]?.name || '?');
  const nums = {};
  for (const e of entries) nums[e.cells[0]] = e.n;
  const clueOf = (e) => `${e.n} ${e.down ? tx.down : tx.across}. ${e.clue}`;
  const filled = view.cells ? view.block.filter((b, i) => !b && textAt(i)).length : 0;
  let note = '';
  if (view.over) note = view.solved ? tx.solved : tx.timeUp;
  else if (view.cells && filled === view.total) note = tx.notRight;

  return (
    <div className="wk-board has-side cw-board">
      <div className="wk-main">
        <Players items={view.order.map((id) => ({ id, name: name(id), color: byId[id]?.color, on: id === me, out: view.gone.includes(id), sub: `${view.progress[id]}/${view.total}` }))} />
        <div className="cw-tools">
          <button type="button" className="wk-btn" disabled={!canPlay || view.helps <= 0} onClick={() => onMove({ type: 'check', entry: entries.indexOf(entry) })}>{tx.check}</button>
          <button type="button" className="wk-btn" disabled={!canPlay || view.helps <= 0} onClick={() => { setDraft((d) => { const n = { ...d }; delete n[cell]; return n; }); onMove({ type: 'reveal', cell }); }}>{tx.reveal}</button>
          <span className={`cw-helps${note ? ' is-note' : ''}`} aria-live="polite">{note || fill(tx.helps, { n: view.helps })}</span>
          <Clock secs={view.over ? 0 : secs} label={tx.timeLeft} />
        </div>
        <div className="cw-fit">
          <ZoomBoard cols={size}>
          <div className="cw-grid wk-wood" style={{ '--n': size }} lang={lang}>
            {view.block.map((block, i) => {
              if (block) return <span key={i} className="cw-block" />;
              const inWord = entry?.cells.includes(i);
              const ch = textAt(i);
              return (
                <button
                  key={i} type="button" onClick={() => choose(i)}
                  className={`cw-cell wk-tile${inWord ? ' in-word' : ''}${i === cell && !view.over ? ' active' : ''}${view.wrong.includes(i) ? ' wrong' : ''}${view.fixed.includes(i) ? ' fixed' : ''}`}
                  aria-label={fill(tx.cell, { row: Math.floor(i / size) + 1, col: (i % size) + 1, ch: ch ? show(ch, lang) : tx.blank })}
                >
                  {nums[i] ? <small>{nums[i]}</small> : null}
                  {show(ch, lang)}
                </button>
              );
            })}
          </div>
          </ZoomBoard>
        </div>
      </div>
      <div className="wk-side">
        <div className="cw-clue">
          <button type="button" className="wk-btn" onClick={() => jump(-1)} aria-label={tx.prev}>&lsaquo;</button>
          <button type="button" className="cw-clue-text" onClick={() => setList(true)} title={tx.allClues}>{entry ? clueOf(entry) : ''}</button>
          <button type="button" className="wk-btn" onClick={() => jump(1)} aria-label={tx.next}>&rsaquo;</button>
        </div>
        <Keyboard lang={lang} ui={ui} onKey={type} onBack={back} disabled={!canPlay} />
      </div>
      {list && (
        <div className="cw-list" role="dialog" aria-label={tx.allClues}>
          <strong>{view.options.mode === 'together' ? tx.together : tx.race}</strong>
          <div className="cw-list-scroll">
            {entries.map((e, k) => (
              <button type="button" key={k} className={`cw-item${k === sel.entry ? ' on' : ''}`} onClick={() => { written.current = null; setSel({ entry: k, pos: 0 }); setList(false); }}>{clueOf(e)}</button>
            ))}
          </div>
          <button type="button" className="wk-btn main" onClick={() => setList(false)}>{tx.close}</button>
        </div>
      )}
    </div>
  );
}
