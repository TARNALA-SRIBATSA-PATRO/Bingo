// Pinball board: the shared arcade board with this game's kit (simulation, painter, controls).
import ArcadeBoard from '../arcade/ArcadeBoard.jsx';
import kit from './kit.js';

export default function Board(props) {
  return <ArcadeBoard {...props} kit={kit} />;
}
