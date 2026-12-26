// Online Shabd: the same rules with answers that are never sent to the client.
import { makeRules } from '../core.js';
import { words } from '../../wordkit/akshar.js';
import ANSWERS from './answers.json' with { type: 'json' };

const lists = { en: words(ANSWERS.en), hi: words(ANSWERS.hi) };
export default makeRules((lang) => lists[lang]);
