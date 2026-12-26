// Don't Say It "how to play", replayed through the real rules. You describe first.
import rules from '../../../../games/dontsayit/index.js';
import { CARDS } from '../../../../games/dontsayit/cards.js';
import { FOUR, step, stateAfter } from '../partykit/demo.js';

const base = { seed: 5, options: {}, players: FOUR, me: 'you' };
const start = step('card', 6500, 'You go first. Press the button and a card appears: a word to get across, and words you must not say.',
  'पहली बारी आपकी। बटन दबाइए, कार्ड आएगा: एक शब्द समझाना है और कुछ शब्द बोलना मना है।',
  { moves: [{ by: 'you', move: { type: 'start' }, tap: { sel: '.ds-start' }, at: 2600 }] });
const card = CARDS[stateAfter(base, rules, [start]).card];

export default {
  ...base,
  chapters: [
    { id: 'card', title: { en: 'The card', hi: 'कार्ड' } },
    { id: 'clue', title: { en: 'Clues', hi: 'इशारे' } },
    { id: 'buzz', title: { en: 'The buzzer', hi: 'बज़र' } },
    { id: 'end', title: { en: 'Winning', hi: 'जीत' } },
  ],
  steps: [
    step('card', 6000, 'Two teams take turns. One player describes a word, the teammate guesses it.',
      'दो टीमें बारी-बारी से खेलती हैं। एक समझाता है और साथी पहचानता है।'),
    start,
    step('clue', 7000, 'Type a clue, or say it on a call. A typed clue that uses a listed word is refused.',
      'इशारा लिखिए या कॉल पर बोलिए। मना किए शब्द वाला लिखा इशारा नहीं लिया जाता।',
      { moves: [{ by: 'you', move: { type: 'clue', text: card.clueEn[0] }, at: 2200 }] }),
    step('clue', 7000, `Ravi types a guess. ${card.en} is right: a point, and the next card comes at once.`,
      `रवि अंदाज़ा लिखते हैं। ${card.hi} सही है: एक अंक और तुरंत अगला कार्ड।`,
      { moves: [{ by: 'ravi', move: { type: 'guess', text: card.en }, at: 2200 }] }),
    step('clue', 6000, 'Stuck on a card? You may skip up to three in a turn.',
      'कोई कार्ड मुश्किल लगे तो एक बारी में तीन तक छोड़ सकते हैं।',
      { moves: [{ by: 'you', move: { type: 'skip' }, at: 2400 }] }),
    step('buzz', 7500, 'The other team sees your card too. Say a listed word aloud and they buzz: you lose a point and the card.',
      'दूसरी टीम भी आपका कार्ड देखती है। मना किया शब्द बोला तो वे बज़र दबाएँगे: एक अंक और कार्ड गया।'),
    step('end', 6500, 'When the sand runs out the other team plays. After all turns, more points wins.',
      'रेत खत्म होते ही दूसरी टीम की बारी। सारी बारियों के बाद ज़्यादा अंक वाली टीम जीतती है।',
      { moves: [{ tick: true, at: 2400 }] }),
  ],
};
