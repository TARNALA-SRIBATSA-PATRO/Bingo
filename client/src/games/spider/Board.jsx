// Spider board: the shared solitaire table (../solitaire) with ten columns, the stock and one pile
// for finished runs.
import { useLang } from '../../i18n';
import SolitaireTable from '../solitaire/SolitaireTable.jsx';
import { useBest } from '../solitaire/best.js';
import { say } from '../solitaire/text.js';
import rules from '../../../../games/spider/index.js';
import { bestMove } from '../../../../games/spider/bot.js';
import meta from './meta.js';

const DESC = {
  tableau: ['t0', 't1', 't2', 't3', 't4', 't5', 't6', 't7', 't8', 't9'],
  top: [['s', 0], ['f0', 9]],
  left: [['s']],
  right: [['f0']],
  waste: [],
};
const hint = (view) => bestMove(view, 'hard');

// Nothing left: no row can be dealt and no card moves anywhere new.
function stuck(board) {
  if (!rules.spec.check(board, { type: 'draw' })) return false;
  return DESC.tableau.every((from) => {
    const p = board.piles[from];
    for (let n = 1; n <= p.c.length - p.d; n++) {
      for (const to of DESC.tableau) {
        if (to === from || (n === p.c.length && !board.piles[to].c.length)) continue;
        if (!rules.spec.check(board, { type: 'move', from, to, n })) return false;
      }
    }
    return true;
  });
}

export default function Board(props) {
  const lang = useLang();
  const { view } = props;
  const best = useBest(view, `spider-${view?.opts?.suits || 1}`, meta.text, lang);
  const unchecked = view?.mine && !view.mine.info?.checked ? say(meta.text.unchecked, lang) : '';
  return (
    <SolitaireTable {...props} desc={DESC} spec={rules.spec} hint={hint} stuck={stuck} text={meta.text} label={say(meta.text.boardLabel, lang)} footNote={best || unchecked} />
  );
}
