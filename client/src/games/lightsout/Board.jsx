// Lights Out: a brass panel with 25 glass lamps.
import PuzzleShell, { useText, fill } from '../puzzlekit/PuzzleShell.jsx';
import meta from './meta.js';
import './Board.css';

export default function Board(props) {
  const { view, onMove, disabled } = props;
  const tx = useText(meta);
  if (!view) return null;
  const mine = view.mine;
  const lights = mine ? mine.board.lights : view.puzzle.start;
  const canAct = !!mine && !disabled && view.phase === 'play' && lights !== 0;
  return (
    <PuzzleShell {...props} tx={tx} bestKey={`lightsout:${view.options.difficulty}`} className="lo" extra={<span className="pk-stat"><small>{tx.target}</small><b>{view.puzzle.best}</b></span>}>
      <div className="lo-panel rl-mat rl-brass">
        {Array.from({ length: 25 }, (_, i) => {
          const on = !!(lights & (1 << i));
          return (
            <button
              key={i}
              type="button"
              className={`lo-lamp${on ? ' on' : ''}${mine?.hint?.i === i ? ' is-hint' : ''}`}
              aria-label={fill(tx.lamp, { r: Math.floor(i / 5) + 1, c: (i % 5) + 1, s: on ? tx.on : tx.off })}
              aria-pressed={on}
              disabled={!canAct}
              onClick={() => onMove({ type: 'press', i })}
            />
          );
        })}
      </div>
    </PuzzleShell>
  );
}
