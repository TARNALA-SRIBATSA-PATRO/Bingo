// Badminton: two players rally a shuttle over a high net, rally scoring.
// All rules live in the shared rally engine (games/racquet/engine.js); design in
// games/racquet/RESEARCH.md.
import { makeRacquetRules } from '../racquet/engine.js';

export default makeRacquetRules('badminton');
