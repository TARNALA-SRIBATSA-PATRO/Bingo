// Secret Words "how to play", replayed through the real rules. The board is dealt from the seed, so
// the clue and the taps are read from that deal. You are a guesser for the Tigers.
import rules from '../../../../games/secretwords/index.js';
import { WORDS, THEMES } from '../../../../games/secretwords/words.js';
import { clueProblem } from '../../../../games/secretwords/index.js';
import { FOUR, step, stateAfter } from '../partykit/demo.js';

// A seed on which the Tigers (your team) start and one clue covers two of their words.
function deal() {
  for (let seed = 1; seed < 400; seed++) {
    const base = { seed, options: {}, players: FOUR, me: 'you' };
    const s = stateAfter(base, rules, []);
    if (s.turn !== 0) continue;
    for (const theme of THEMES) {
      const own = s.cells.map((c, i) => (s.key[i] === 0 && theme.members.includes(c) ? i : -1)).filter((i) => i >= 0);
      const bad = s.cells.some((c, i) => s.key[i] !== 0 && theme.members.includes(c));
      if (own.length >= 2 && !bad && !clueProblem(s, theme.en[0])) return { base, s, theme, own };
    }
  }
  throw new Error('no demo deal');
}
const { base, s, theme, own } = deal();
const miss = s.key.findIndex((k, i) => k === 2 && !own.includes(i));
const tile = (i) => ({ sel: '.sw-tile', i });
const word = (i) => WORDS[s.cells[i]];

export default {
  ...base,
  chapters: [
    { id: 'goal', title: { en: 'Two teams', hi: 'दो टीमें' } },
    { id: 'clue', title: { en: 'The clue', hi: 'इशारा' } },
    { id: 'guess', title: { en: 'Guessing', hi: 'अंदाज़ा' } },
    { id: 'win', title: { en: 'Winning', hi: 'जीत' } },
  ],
  steps: [
    step('goal', 6500, 'Two teams share twenty-five words. You and Ravi are the Tigers, Asha and Meena the Parrots.',
      'पच्चीस शब्द और दो टीमें। आप और रवि टाइगर हैं, आशा और मीना तोते।'),
    step('goal', 6500, 'Only each team\'s Guide can see which words belong to whom. Ravi is your Guide.',
      'कौन सा शब्द किसका है, यह सिर्फ़ मार्गदर्शक देखता है। आपके मार्गदर्शक रवि हैं।'),
    step('clue', 7000, `Ravi gives one word and a number: ${theme.en[0]}, ${own.length}. So ${own.length} of your words fit that clue.`,
      `रवि एक शब्द और एक संख्या देते हैं: ${theme.hi[0]}, ${own.length}। यानी आपके ${own.length} शब्द इससे जुड़ते हैं।`,
      { moves: [{ by: 'ravi', move: { type: 'clue', word: theme.en[0], count: own.length }, at: 2200 }] }),
    step('guess', 7000, `Tap a word that fits. ${word(own[0]).en} is yours, so you may go on.`,
      `मेल खाता शब्द दबाइए। ${word(own[0]).hi} आपका निकला, तो आप आगे बढ़ सकते हैं।`,
      { moves: [{ by: 'you', move: { type: 'tap', cell: own[0] }, tap: tile(own[0]), at: 2400 }] }),
    step('guess', 7000, `${word(own[1]).en} fits too. Each of your words found brings the Tigers closer to winning.`,
      `${word(own[1]).hi} भी मेल खाता है। हर अपना शब्द मिलने से टाइगर जीत के करीब आते हैं।`,
      { moves: [{ by: 'you', move: { type: 'tap', cell: own[1] }, tap: tile(own[1]), at: 2200 }] }),
    step('guess', 7000, 'A word that belongs to nobody ends your turn. You can also press End turn when you are unsure.',
      'किसी का भी न होने वाला शब्द बारी खत्म कर देता है। शक हो तो खुद भी बारी खत्म कर सकते हैं।',
      { moves: [{ by: 'you', move: { type: 'tap', cell: miss }, tap: tile(miss), at: 2400 }] }),
    step('win', 7500, 'One word is the Trap. Tap it and your team loses at once, so think before you tap.',
      'एक शब्द जाल है। उसे दबाते ही आपकी टीम तुरंत हार जाती है, इसलिए सोचकर दबाइए।'),
    step('win', 6000, 'The first team to uncover all its words wins.',
      'जो टीम पहले अपने सारे शब्द खोल ले, वही जीतती है।'),
  ],
};
