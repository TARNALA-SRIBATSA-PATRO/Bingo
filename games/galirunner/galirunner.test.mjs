// galirunner: rules, engine, verification and bot tests (shared runner suite, games/runner/suite.mjs).
import rules from './index.js';
import CONFIG from './config.js';
import { botMove } from './bot.js';
import { runSuite } from '../runner/suite.mjs';

runSuite({ id: 'galirunner', rules, cfg: CONFIG, botMove });
