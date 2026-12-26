// Pahadi Dash board: the shared runner board (client/src/games/runner) with this game's track and art.
import RunnerBoard from '../runner/RunnerBoard.jsx';
import art from '../runner/art-pahadi.js';
import CONFIG from '../../../../games/pahadidash/config.js';
import meta from './meta.js';

export default function Board(props) {
  return <RunnerBoard {...props} cfg={CONFIG} art={art} meta={meta} />;
}
