// Brick Breaker: paddle and ball over original Indian-pattern layouts, as a race on one seed
// (games/arcade: everyone plays the same levels on their own device; the server verifies each game
// by replaying the inputs).
import { makeArcadeRules } from '../arcade/rules.js';
import DEF from './sim.js';

export { DEF };
export default makeArcadeRules(DEF);
