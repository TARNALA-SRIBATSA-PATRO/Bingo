// badminton: rules, timing verification, scoring and bot tests (shared suite games/racquet/suite.mjs).
import rules from './index.js';
import { botMove, POLICY } from './bot.js';
import { runSuite } from '../racquet/suite.mjs';

runSuite({ id: 'badminton', rules, botMove, policy: POLICY });
