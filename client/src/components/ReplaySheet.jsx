import { useEffect, useMemo, useRef, useState } from 'react';
import { checkBingoLines, ALL_LINES } from '../utils/botEngine';
import { patternIndexSet } from '../utils/gameModes';
import useBackClosable from '../hooks/useBackClosable';
import useModalA11y from '../hooks/useModalA11y';
import { PlayIcon } from './Icons';
import { useT } from '../i18n';
import './ReplaySheet.css';

const STEP_MS = 1100;

export { OPEN_REPLAY_EVENT, openReplay } from '../utils/replayEvents';

function PauseGlyph({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M7 5h4v14H7zM13 5h4v14h-4z" />
    </svg>
  );
}

// Step through last round's calls on your own card. Only your card and the public call order are
// used; in a bot game the bot's final card may be passed as a second card (it is shown after a bot
// round anyway). Nobody else's card is ever available here.
//
// props: board (5x5), calls [{ number, calledById }], nameOf(id), colorOf(id), settings,
//        extraCard { title, board } (bot games only), onClose
export default function ReplaySheet({ board, calls, nameOf, colorOf, settings, extraCard = null, onClose }) {
  const panelRef = useRef(null);
  const tr = useT();
  const [step, setStep] = useState(0); // calls shown so far
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const total = calls.length;

  useBackClosable(true, onClose);
  useModalA11y(panelRef, onClose);

  useEffect(() => {
    if (!playing) return undefined;
    if (step >= total) { setPlaying(false); return undefined; }
    const t = setTimeout(() => setStep(s => Math.min(total, s + 1)), STEP_MS / speed);
    return () => clearTimeout(t);
  }, [playing, step, total, speed]);

  const marked = useMemo(() => new Set(calls.slice(0, step).map(c => c.number)), [calls, step]);
  const pattern = useMemo(() => patternIndexSet(settings || {}), [settings]);
  const current = step > 0 ? calls[step - 1] : null;

  function renderCard(cardBoard, key) {
    const lineKeys = checkBingoLines(cardBoard, marked);
    const inLine = new Set();
    for (const line of ALL_LINES) {
      if (lineKeys.includes(line.key || line.id)) line.cells.forEach(([r, c]) => inLine.add(r * 5 + c));
    }
    return (
      <div className="replay-card" key={key}>
        <div className="replay-grid" role="grid" aria-label={tr('replay.gridLabel', { lines: lineKeys.length, step })}>
          {cardBoard.map((row, r) => row.map((val, c) => {
            const idx = r * 5 + c;
            const isMarked = marked.has(val);
            const isNew = current && current.number === val;
            const caller = isMarked ? colorOf(calls.find(x => x.number === val)?.calledById) : null;
            return (
              <span
                key={idx}
                className={['replay-cell', isMarked && 'marked', isNew && 'is-new', inLine.has(idx) && 'in-line', pattern.has(idx) && 'in-pattern'].filter(Boolean).join(' ')}
                style={caller ? { '--caller': caller.solid, '--caller-bg': caller.bg } : undefined}
              >
                {val}
              </span>
            );
          }))}
        </div>
        <span className="replay-lines">{tr('replay.lines', { count: lineKeys.length })}</span>
      </div>
    );
  }

  return (
    <div className="modal-overlay replay-overlay" role="dialog" aria-modal="true" aria-labelledby="replay-title" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal-content replay-sheet" ref={panelRef}>
        <div className="replay-head">
          <h2 id="replay-title">{tr('replay.title')}</h2>
          <button type="button" className="btn btn-sm btn-ghost" onClick={onClose}>{tr('common.close')}</button>
        </div>

        <div className="replay-status" aria-live="polite">
          {current
            ? <>{tr('replay.callOf', { step, total })} <strong>{current.number}</strong> {tr('replay.by')} <span style={{ color: colorOf(current.calledById)?.text }}>{nameOf(current.calledById)}</span></>
            : <>{tr('replay.ready', { total })}</>}
        </div>

        <div className={`replay-cards ${extraCard ? 'two' : ''}`}>
          <div>
            {extraCard && <span className="eyebrow">{tr('replay.yourCard')}</span>}
            {renderCard(board, 'mine')}
          </div>
          {extraCard && (
            <div>
              <span className="eyebrow">{extraCard.title}</span>
              {renderCard(extraCard.board, 'extra')}
            </div>
          )}
        </div>

        <input
          className="replay-scrub"
          type="range"
          min="0"
          max={total}
          value={step}
          onChange={e => { setPlaying(false); setStep(Number(e.target.value)); }}
          aria-label={tr('replay.call')}
        />

        <div className="replay-controls">
          <button type="button" className="btn btn-sm btn-outline" onClick={() => { setPlaying(false); setStep(s => Math.max(0, s - 1)); }} disabled={step === 0} aria-label={tr('replay.prev')}>{tr('replay.back')}</button>
          <button
            type="button"
            className="btn btn-sm btn-primary replay-play"
            onClick={() => { if (step >= total) setStep(0); setPlaying(p => !(p && step < total)); }}
            aria-label={playing ? tr('replay.pause') : tr('replay.play')}
          >
            {playing ? <PauseGlyph /> : <PlayIcon size={16} />}
            <span>{playing ? tr('replay.pause') : step >= total ? tr('replay.again') : tr('replay.play')}</span>
          </button>
          <button type="button" className="btn btn-sm btn-outline" onClick={() => { setPlaying(false); setStep(s => Math.min(total, s + 1)); }} disabled={step >= total} aria-label={tr('replay.nextCall')}>{tr('replay.next')}</button>
          <button type="button" className="btn btn-sm btn-ghost replay-speed" onClick={() => setSpeed(s => (s === 1 ? 2 : 1))} aria-label={tr('replay.speed', { n: speed })}>
            {speed}x
          </button>
        </div>
      </div>
    </div>
  );
}
