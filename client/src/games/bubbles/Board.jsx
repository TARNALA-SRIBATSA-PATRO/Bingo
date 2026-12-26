// Bubble Pop board: the shared arcade board (client/src/games/arcade) with this game's kit.
import ArcadeBoard from '../arcade/ArcadeBoard.jsx';
import kit from './kit.js';

export default function Board(props) {
  return <ArcadeBoard {...props} kit={kit} />;
}
