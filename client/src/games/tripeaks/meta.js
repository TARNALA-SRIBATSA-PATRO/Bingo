// TriPeaks Solitaire: names, rules and every player-visible string (en + hi).
import { SOLITAIRE_TEXT } from '../solitaire/text.js';
import { TIME_OPTION, SOLITAIRE_ERRORS, resultDelayMs } from '../solitaire/meta-common.js';

const refused = { 'stock-empty': { en: 'The stock is empty.', hi: 'गड्डी खाली है।' } };

export default {
  resultDelayMs,
  id: 'tripeaks',
  name: { en: 'TriPeaks Solitaire', hi: 'ट्राइपीक्स सॉलिटेयर' },
  tagline: {
    en: 'Climb three peaks one card up or down. Long streaks score big.',
    hi: 'एक ऊपर या एक नीचे का पत्ता उठाकर तीन चोटियाँ साफ़ करें। लंबी लड़ी, ज़्यादा अंक।',
  },
  accent: 'var(--info)',
  shell: { players: false, turnLine: false, timer: false, immersive: true },
  players: { min: 1, max: 4 },
  rules: {
    en: [
      'Goal: clear all 28 cards of the three peaks.',
      'Take an uncovered card that is one rank above or below the card on the waste. Suits do not matter.',
      'With wrap on, a King and an Ace are next to each other too.',
      'A face-down card turns over when nothing lies on it. Tap the stock for a new waste card. The stock is used only once.',
      'Scoring: each card in a streak is worth one more than the last. Turning the stock ends the streak. A peak top adds 25, and a clear adds a bonus.',
      'Tap a card to take it. Undo and Hint are always there.',
      'Play alone, or race up to three others on the same deal: the first to clear wins, otherwise the highest score when the time runs out.',
    ],
    hi: [
      'मकसद: तीनों चोटियों के सारे 28 पत्ते हटाएँ।',
      'ऐसा खुला पत्ता उठाएँ जो खुली ढेरी के पत्ते से एक बड़ा या एक छोटा हो। रंग मायने नहीं रखता।',
      'घूमकर गिनती चालू हो तो बादशाह और इक्का भी पड़ोसी हैं।',
      'उल्टा पत्ता तब खुलता है जब उस पर कुछ न रखा हो। नए पत्ते के लिए गड्डी पर टैप करें। गड्डी एक ही बार चलती है।',
      'अंक: लड़ी का हर अगला पत्ता पिछले से एक अंक ज़्यादा देता है। गड्डी पलटने से लड़ी टूटती है। चोटी के पत्ते पर 25, और पूरी मेज़ साफ़ करने पर बोनस।',
      'पत्ता उठाने के लिए उस पर टैप करें। वापस और सुझाव हमेशा मौजूद हैं।',
      'अकेले खेलें, या एक ही बाज़ी पर तीन लोगों तक से दौड़ लगाएँ: जो पहले मेज़ साफ़ करे वह जीते, वरना समय खत्म होने पर सबसे ज़्यादा अंक वाला।',
    ],
  },
  options: {
    wrap: {
      label: { en: 'King and Ace wrap round', hi: 'बादशाह से इक्के पर' },
      values: { 1: { en: 'On', hi: 'चालू' }, 0: { en: 'Off', hi: 'बंद' } },
    },
    time: TIME_OPTION,
  },
  errors: {
    ...SOLITAIRE_ERRORS,
    covered: { en: 'Another card is lying on it.', hi: 'इस पर दूसरा पत्ता रखा है।' },
    'not-next': { en: 'Pick a card one higher or one lower.', hi: 'एक बड़ा या एक छोटा पत्ता चुनें।' },
  },
  text: {
    ...SOLITAIRE_TEXT,
    refused,
    boardLabel: { en: 'TriPeaks table', hi: 'ट्राइपीक्स की मेज़' },
    cantMove: { en: 'Not one higher or lower', hi: 'यह एक बड़ा या छोटा नहीं' },
    noHint: { en: 'No card fits. Try Undo, or stop here.', hi: 'कोई पत्ता नहीं लगता। वापस लें, या रुकें।' },
    stuck: { en: 'No moves left. Undo, or stop here.', hi: 'कोई चाल नहीं बची। वापस लें, या रुकें।' },
    streak: { en: 'Streak', hi: 'लड़ी' },
    homeLabel: { en: 'Cleared', hi: 'हटे' },
    home: { en: '{n} of {total} cleared', hi: '{total} में से {n} हटे' },
    column: { en: 'Peak card {n}', hi: 'चोटी पत्ता {n}' },
    race: { en: 'Same deal for everyone. First to clear the peaks wins.', hi: 'सबकी बाज़ी एक जैसी। जो पहले चोटियाँ साफ़ करे, वह जीते।' },
    bestScore: { en: 'Best score {n}', hi: 'सबसे अच्छे अंक {n}' },
    bestBoth: { en: 'Best score {n}, fastest {time}', hi: 'सबसे अच्छे अंक {n}, सबसे तेज़ {time}' },
  },
};
