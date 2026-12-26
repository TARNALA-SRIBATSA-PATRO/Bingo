// Gali Runner board: the shared runner board (client/src/games/runner) with this game's track and art.
import RunnerBoard from '../runner/RunnerBoard.jsx';
import art from '../runner/art-gali.js';
import CONFIG from '../../../../games/galirunner/config.js';
import meta from './meta.js';

export default function Board(props) {
  return <RunnerBoard {...props} cfg={CONFIG} art={art} meta={meta} />;
}
