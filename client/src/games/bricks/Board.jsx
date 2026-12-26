import ArcadeBoard from '../arcade/ArcadeBoard.jsx';
import kit from './kit.js';

export default function BricksBoard(props) {
  return <ArcadeBoard {...props} kit={kit} />;
}
