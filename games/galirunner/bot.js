// Bot for galirunner: the shared runner planner (games/runner/bot.js) with this game's tuned policy.
import { makeRunnerBot } from '../runner/bot.js';
import CONFIG from './config.js';
import POLICY from './policy.json' with { type: 'json' };

export { POLICY };
export const { botMove } = makeRunnerBot(CONFIG, POLICY);
