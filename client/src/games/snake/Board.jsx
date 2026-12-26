import ArcadeBoard from '../arcade/ArcadeBoard.jsx';
import kit from './kit.js';

export default function SnakeBoard(props) {
  return <ArcadeBoard {...props} kit={kit} />;
}
