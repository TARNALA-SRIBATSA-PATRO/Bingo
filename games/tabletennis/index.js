// Table Tennis: two players rally a ball over a low net on a table, serve changes every two points.
// All rules live in the shared rally engine (games/racquet/engine.js); design in
// games/racquet/RESEARCH.md.
import { makeRacquetRules } from '../racquet/engine.js';

export default makeRacquetRules('tabletennis');
