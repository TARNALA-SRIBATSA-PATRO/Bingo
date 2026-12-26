// Pinball: a monsoon carnival table as a race on one seed (games/arcade: everyone plays the same
// table on their own device; the server verifies each game by replaying the inputs).
import { makeArcadeRules } from '../arcade/rules.js';
import DEF from './sim.js';

export { DEF };
export default makeArcadeRules(DEF);
