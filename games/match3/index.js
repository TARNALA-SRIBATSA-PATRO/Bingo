// Gem Match: swap neighbouring gems and sweets to make lines, as a race on one seed
// (games/arcade: everyone plays the same seeded board on their own device; the server verifies each
// game by replaying the inputs).
import { makeArcadeRules } from '../arcade/rules.js';
import DEF from './sim.js';

export { DEF };
export default makeArcadeRules(DEF);
