// TriPeaks board: the shared solitaire table (../solitaire) with three overlapping peaks, the stock
// and the waste. Tap a card one rank above or below the waste card.
import { useLang } from '../../i18n';
import SolitaireTable from '../solitaire/SolitaireTable.jsx';
import { useBest } from '../solitaire/best.js';
import { say } from '../solitaire/text.js';
import rules from '../../../../games/tripeaks/index.js';
import { bestMove } from '../../../../games/tripeaks/bot.js';
import { TRIPEAKS_SPOTS, coveredBy } from '../../../../games/solitaire/spots.js';
import meta from './meta.js';

const DESC = {
  tableau: [],
  grid: { cols: 10, rowStep: 0.55, spots: TRIPEAKS_SPOTS },
  bottom: [['s', 3.2], ['w', 5.2]],
  left: [['s']],
  right: [['w']],
};
const BY_ID = new Map(TRIPEAKS_SPOTS.map((s) => [s.id, s]));
const covered = (board, id) => !!BY_ID.get(id) && coveredBy(board, BY_ID.get(id));
const movesFrom = (id) => ({ type: 'move', from: id, to: 'w', n: 1 });
const hint = (view) => bestMove(view, 'hard');

function tapMove(board, pile, opts) {
  if (!BY_ID.has(pile)) return null;
  const move = movesFrom(pile);
  return rules.spec.check(board, move, opts) ? null : { move };
}
const stuck = (board, opts) => !board.piles.s.c.length && TRIPEAKS_SPOTS.every((s) => !!rules.spec.check(board, movesFrom(s.id), opts));

export default function Board(props) {
  const lang = useLang();
  const { view } = props;
  const best = useBest(view, `tripeaks-${view?.opts?.wrap ?? 1}`, meta.text, lang);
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
      extraStat={(v) => ({ k: say(meta.text.streak, lang), v: v.mine.info?.streak ?? 0 })}
      footNote={best}
    />
  );
}
