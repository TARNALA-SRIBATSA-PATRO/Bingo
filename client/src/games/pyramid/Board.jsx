// Pyramid board: the shared solitaire table (../solitaire) with seven overlapping rows, the stock,
// the waste and the cards taken off. Tap two cards that add to 13, or drag one onto the other.
import { useLang } from '../../i18n';
import SolitaireTable from '../solitaire/SolitaireTable.jsx';
import { useBest } from '../solitaire/best.js';
import { say } from '../solitaire/text.js';
import rules, { playable } from '../../../../games/pyramid/index.js';
import { bestMove, removals } from '../../../../games/pyramid/bot.js';
import { PYRAMID_SPOTS, coveredBy } from '../../../../games/solitaire/spots.js';
import { rank } from '../../../../games/solitaire/core.js';
import meta from './meta.js';

const DESC = {
  tableau: [],
  grid: { cols: 7, rowStep: 0.48, spots: PYRAMID_SPOTS },
  bottom: [['s', 1.2], ['w', 2.4], ['f0', 4.8]],
  left: [['s', 'w']],
  right: [['f0']],
};
const BY_ID = new Map(PYRAMID_SPOTS.map((s) => [s.id, s]));
const covered = (board, id) => !!BY_ID.get(id) && coveredBy(board, BY_ID.get(id));
const hint = (view) => bestMove(view, 'hard', () => 0);

// A King goes at once; otherwise the first tap holds a card and the second makes the pair.
function tapMove(board, pile, opts, picked) {
  const card = playable(board, pile);
  if (!card) return null;
  if (rank(card) === 13) return { move: { type: 'move', from: pile, to: 'f0', n: 1 } };
  if (picked === pile) return { pick: null };
  const other = picked ? playable(board, picked) : null;
  if (other && rank(other) + rank(card) === 13) return { move: { type: 'move', from: picked, to: pile, n: 1 } };
  return { pick: pile };
}

export default function Board(props) {
  const lang = useLang();
  const { view } = props;
  const passes = view?.opts?.passes || 3;
  const best = useBest(view, `pyramid-${passes}`, meta.text, lang);
  const stuck = (board, opts) => !removals(board).length && !!rules.spec.check(board, { type: 'draw' }, opts);
  return (
    <SolitaireTable
      {...props}
      desc={DESC}
      spec={rules.spec}
      hint={hint}
      text={meta.text}
      label={say(meta.text.boardLabel, lang)}
      tapMove={tapMove}
      covered={covered}
      stuck={stuck}
      extraStat={(v) => ({ k: say(meta.text.passes, lang), v: v.mine.info?.passesLeft ?? 0 })}
      footNote={best}
    />
  );
}
