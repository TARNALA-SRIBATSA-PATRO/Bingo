// Bot for badminton: the shared racquet bot (games/racquet/bot.js) with this game's self-play policy
// (tools/train-badminton.mjs).
import { makeBot } from '../racquet/bot.js';
import POLICY from './policy.json' with { type: 'json' };

export { POLICY };
export const { botMove } = makeBot('badminton', POLICY);
