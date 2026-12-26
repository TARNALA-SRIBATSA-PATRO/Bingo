// tabletennis board: the shared racquet board (client/src/games/racquet) with this game's copy.
import RacquetBoard from '../racquet/RacquetBoard.jsx';
import meta from './meta.js';

export default function Board(props) {
  return <RacquetBoard {...props} kind="tabletennis" meta={meta} />;
}
