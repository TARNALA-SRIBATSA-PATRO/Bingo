// The frame every race puzzle board sits in: clock, moves, best, the other racers' progress, the play
// surface, the game's own controls and the undo / hint / give up row.
import { useEffect, useRef, useState } from 'react';
import { useLang } from '../../i18n/index.js';
import { useReal } from '../../play/real';
import { useViewSound } from '../../play/feel/sound';
import { COMMON_TEXT } from './text.js';
import { readBest, saveBest } from './best.js';
import './puzzle.css';

export const fill = (str, vars) => String(str).replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k])));

export const fmt = (ms) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export function useText(meta) {
  const lang = useLang();
  return { ...COMMON_TEXT[lang] || COMMON_TEXT.en, ...(meta.text[lang] || meta.text.en) };
}

// Solo counts up; a race counts down. Falls back to "since first seen" when the device clock and the
// server's disagree.
function useClock(view) {
  const ref = useRef({ key: null, offset: 0 });
  const running = view.phase === 'play';
  if (ref.current.key !== view.startedAt) {
    const age = Date.now() - view.startedAt;
    ref.current = { key: view.startedAt, offset: age > -2000 && age < 86400000 && (view.solo || age < 5000) ? 0 : age };
  }
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return undefined;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [running, view.startedAt]);
  const elapsed = Math.max(0, now - view.startedAt - ref.current.offset);
  return view.deadline ? Math.max(0, view.deadline - view.startedAt - elapsed) : elapsed;
}

export default function PuzzleShell({
  view, me, players = [], onMove, disabled, tx, bestKey, className = '', controls = null, extra = null, racerText = null, children,
}) {
  useReal();
  useViewSound(view, (p, n, sound) => {
    if (!p.mine || !n.mine) return;
    if (n.status[me] === 'done' && p.status[me] !== 'done') sound('goal');
    else if ((n.mine.board.lines || 0) > (p.mine.board.lines || 0)) sound('match');
    else if (n.mine.moves > p.mine.moves) sound('place');
    else if (n.mine.hints > p.mine.hints) sound('tap');
  });
  const clock = useClock(view);
  const mine = view.mine;
  const myStatus = view.status[me];
  const playing = view.phase === 'play' && myStatus === 'playing' && !!mine;
  const canAct = playing && !disabled;
  const [sure, setSure] = useState(false);
  useEffect(() => {
    if (!sure) return undefined;
    const id = setTimeout(() => setSure(false), 3000);
    return () => clearTimeout(id);
  }, [sure]);

  // Record a finished game once; hinted solves are not records.
  const [record, setRecord] = useState(null);
  const saved = useRef(null);
  useEffect(() => {
    if (!mine || !bestKey) return;
    const solved = myStatus === 'done';
    const scored = view.scoring && (view.phase === 'over' || myStatus === 'out');
    if (!solved && !scored) { if (saved.current !== view.startedAt) setRecord(null); return; }
    if (saved.current === view.startedAt || disabled) return;
    saved.current = view.startedAt;
    setRecord(saveBest(bestKey, {
      time: solved && !mine.hints ? mine.at : 0,
      moves: solved && !mine.hints ? mine.moves : 0,
      score: view.scoring ? view.progress[me] : 0,
    }));
  }, [view, me, mine, myStatus, bestKey, disabled]);

  const best = bestKey ? readBest(bestKey) : {};
  const byId = Object.fromEntries(players.map((p) => [p.id, p]));
  const banner = (() => {
    if (!mine) return tx.watching;
    const r = view.result;
    if (r && !view.solo) {
      if (r.winners.includes(me) && !r.draw) return tx.youWon;
      return r.draw ? tx.draw : tx.youLost;
    }
    if (myStatus === 'done') return record?.time ? fill(tx.newBest, { time: fmt(mine.at) }) : fill(tx.solved, { time: fmt(mine.at) });
    if (view.scoring && record?.score) return fill(tx.newScore, { n: view.progress[me] });
    if (view.phase === 'over') return tx.stopped;
    if (myStatus === 'out') return tx.youOut;
    return '';
  })();
  const won = myStatus === 'done' || (!view.solo && !!view.result?.winners.includes(me));
  const unit = view.scoring ? '' : '%';

  return (
    <div className={`pk ${className}${won ? ' pk-won' : ''}`}>
      <div className="pk-head">
        <div className="pk-stats">
          <span className="pk-stat"><small>{tx.time}</small><b>{fmt(mine?.at ?? clock)}</b></span>
          <span className="pk-stat"><small>{view.scoring ? tx.score : tx.moves}</small><b>{view.scoring ? view.progress[me] ?? 0 : mine?.moves ?? 0}</b></span>
          <span className="pk-stat"><small>{tx.best}</small><b>{view.scoring ? best.score || '-' : best.time ? fmt(best.time) : '-'}</b></span>
          {extra}
        </div>
        {!view.solo && (
          <ul className="pk-racers">
            {view.players.map((id) => {
              const p = byId[id] || {};
              const st = view.status[id];
              const value = view.progress[id] || 0;
              const max = view.scoring ? Math.max(1, ...Object.values(view.progress)) : 100;
              return (
                <li key={id} className={`pk-racer${id === me ? ' me' : ''}${st === 'out' || st === 'left' ? ' gone' : ''}`}>
                  <span className="pk-name">{id === me ? tx.you : p.name || id}</span>
                  <span className="pk-val">{st === 'out' ? tx.out : st === 'left' ? tx.left : st === 'done' ? tx.done : racerText ? racerText(value) : `${value}${unit}`}</span>
                  <span className="pk-bar"><i style={{ width: `${Math.min(100, (100 * value) / max)}%` }} /></span>
                </li>
              );
            })}
          </ul>
        )}
        {banner ? <div className="pk-banner" role="status">{banner}</div> : null}
      </div>
      <div className="pk-stage">{children}</div>
      <div className="pk-foot">
        {controls}
        {mine && (
          <div className="pk-tools">
            {view.solo && (
              <>
                <button type="button" className="pk-btn pk-undo" disabled={!canAct || !mine.canUndo} onClick={() => onMove({ type: 'undo' })}>{tx.undo}</button>
                <button type="button" className="pk-btn pk-hint" disabled={!canAct || !!mine.hint} onClick={() => onMove({ type: 'hint' })}>{tx.hint}</button>
              </>
            )}
            <button
              type="button"
              className={`pk-btn pk-quit${sure ? ' sure' : ''}`}
              disabled={!canAct}
              onClick={() => { if (!sure) { setSure(true); return; } setSure(false); onMove({ type: 'resign' }); }}
            >
              {sure ? tx.sure : tx.giveUp}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
