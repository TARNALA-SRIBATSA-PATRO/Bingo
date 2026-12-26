// Klondike board: the shared solitaire table (../solitaire) with Klondike's piles.
import { useMemo } from 'react';
import { useLang } from '../../i18n';
import SolitaireTable from '../solitaire/SolitaireTable.jsx';
import { SuitIcon } from '../cards/CardFace.jsx';
import { say } from '../solitaire/text.js';
import rules, { isStuck } from '../../../../games/klondike/index.js';
import { bestMove } from '../../../../games/klondike/bot.js';
import meta from './meta.js';

// Portrait: stock, waste (fanned into the next column), gap, four foundations over seven columns.
// Landscape: stock above waste on the left, foundations in two columns on the right.
const DESC = {
  tableau: ['t0', 't1', 't2', 't3', 't4', 't5', 't6'],
  top: [['s', 0], ['w', 1], ['f0', 3], ['f1', 4], ['f2', 5], ['f3', 6]],
  left: [['s', 'w']],
  right: [['f0', 'f1'], ['f2', 'f3']],
};
const MARK = { f0: 'S', f1: 'H', f2: 'D', f3: 'C' };

function hint(view) {
  if (view?.mine?.canAuto) return { type: 'auto' };
  return bestMove(view, 'hard');
}

export default function Board(props) {
  const lang = useLang();
  const draw = props.view?.opts?.draw || 1;
  const slotMark = useMemo(() => (id) => (MARK[id] ? <SuitIcon suit={MARK[id]} /> : id[0] === 't' ? <span>K</span> : null), []);
  return (
    <SolitaireTable
      {...props}
      desc={DESC}
      spec={rules.spec}
      hint={hint}
      text={meta.text}
      label={say(meta.text.boardLabel, lang)}
      wasteFan={draw === 3 ? 3 : 1}
      slotMark={slotMark}
      stuck={isStuck}
    />
  );
}
