// SERVER ONLY. Bot for online rooms: looks questions up in the online pool.
import { makeBot } from '../bot.js';
import rules from './rules.js';

export const botMove = makeBot(rules.lookup);
