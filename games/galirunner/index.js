// Gali Runner: a 3-lane endless run through a bazaar lane at dusk.
// All rules live in the shared runner engine (games/runner): same seeded track for everyone, runs
// verified on the server by replaying each player's inputs. See games/runner/RESEARCH.md.
import { makeRunnerRules } from '../runner/rules.js';
import CONFIG from './config.js';

export { CONFIG };
export default makeRunnerRules(CONFIG);
