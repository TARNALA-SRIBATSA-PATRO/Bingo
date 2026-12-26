// SERVER ONLY. Quiz rules bound to the online question pool (server/online.json), which holds the
// answers and must never be imported by client code. The platform registry loads this file, not
// ../index.js, for online rooms:
//   quiz: { id: 'quiz', minPlayers: 2, maxPlayers: 6,
//           rules: () => import('./quiz/server/rules.js'), bot: () => import('./quiz/server/bot.js') }
// Offline games on the device keep using games/quiz/index.js (default export, offline pool).
import { createRules } from '../index.js';
import ONLINE from './online.json' with { type: 'json' };

const rules = createRules(ONLINE);
export default rules;
