// FreeCell board: the shared solitaire table (../solitaire) with four cells, four foundations and
// eight columns.
import { useCallback, useMemo, useRef } from 'react';
import { useLang } from '../../i18n';
import SolitaireTable from '../solitaire/SolitaireTable.jsx';
import { SuitIcon } from '../cards/CardFace.jsx';
import { say } from '../solitaire/text.js';
import rules, { isStuck } from '../../../../games/freecell/index.js';
import { boardKey } from '../../../../games/solitaire/core.js';
import { fromBoard, solve, toGameMove } from '../../../../games/freecell/solver.js';
import meta from './meta.js';

const DESC = {
  tableau: ['t0', 't1', 't2', 't3', 't4', 't5', 't6', 't7'],
  top: [['c0', 0], ['c1', 1], ['c2', 2], ['c3', 3], ['f0', 4], ['f1', 5], ['f2', 6], ['f3', 7]],
  left: [['c0', 'c1'], ['c2', 'c3']],
  right: [['f0', 'f1'], ['f2', 'f3']],
  waste: [],
};
const MARK = { f0: 'S', f1: 'H', f2: 'D', f3: 'C' };

// A hint is the first move of a short solver search from the table as it is (about 50 ms).
function hint(view) {
  const mine = view?.mine;
  if (!mine) return null;
  if (mine.canAuto) return { type: 'auto' };
  const board = { piles: mine.piles, x: {} };
  const r = solve(fromBoard(board), { budget: 3000, timeMs: 60 });
  const m = r.path[0];
  if (!m) return null;
  const mv = toGameMove(m, board);
  return rules.spec.check(board, mv) ? null : mv;
}

export default function Board(props) {
  const lang = useLang();
  const slotMark = useMemo(() => (id) => (MARK[id] ? <SuitIcon suit={MARK[id]} /> : null), []);
  // The table asks on every clock tick, so the answer is kept until the cards move.
  const seen = useRef({ key: '', stuck: false });
  const stuck = useCallback((board) => {
    const key = boardKey(board);
    if (seen.current.key !== key) seen.current = { key, stuck: isStuck(board) };
    return seen.current.stuck;
  }, []);
  return (
    <SolitaireTable
      {...props}
      desc={DESC}
      spec={rules.spec}
      hint={hint}
      text={meta.text}
      label={say(meta.text.boardLabel, lang)}
      slotMark={slotMark}
      stuck={stuck}
    />
  );
}
