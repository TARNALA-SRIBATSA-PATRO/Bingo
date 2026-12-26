// Pyramid Solitaire: names, rules and every player-visible string (en + hi).
import { SOLITAIRE_TEXT } from '../solitaire/text.js';
import { TIME_OPTION, SOLITAIRE_ERRORS, resultDelayMs } from '../solitaire/meta-common.js';

const refused = {
  'stock-empty': { en: 'The stock is empty.', hi: 'गड्डी खाली है।' },
  'no-redeals': { en: 'No more turns of the waste.', hi: 'ढेरी अब और नहीं पलटी जा सकती।' },
};

export default {
  resultDelayMs,
  id: 'pyramid',
  name: { en: 'Pyramid Solitaire', hi: 'पिरामिड सॉलिटेयर' },
  tagline: {
    en: 'Take off pairs that make thirteen until the pyramid is gone.',
    hi: 'तेरह बनाने वाली जोड़ियाँ हटाकर पूरा पिरामिड साफ़ करें।',
  },
  accent: 'color-mix(in srgb, var(--brass-deep) 55%, var(--ink))',
  shell: { players: false, turnLine: false, timer: false, immersive: true },
  players: { min: 1, max: 4 },
  rules: {
    en: [
      'Goal: clear all 28 cards of the pyramid.',
      'Take off two cards that add to 13. Ace counts 1, Jack 11, Queen 12. A King is 13 and goes on its own.',
      'Only cards with nothing lying on them can be taken, along with the top card of the waste.',
      'Tap the stock to turn a card onto the waste. The stock can be gone through once or three times, as chosen.',
      'Tap one card, then its partner, or drag one onto the other. Undo and Hint are always there.',
      'Scoring: 5 for each pyramid card, a bonus for each cleared row, and a time bonus for clearing the pyramid.',
      'Play alone, or race up to three others on the same deal: the first to clear wins, otherwise the highest score when the time runs out.',
    ],
    hi: [
      'मकसद: पिरामिड के सारे 28 पत्ते हटाएँ।',
      'ऐसे दो पत्ते हटाएँ जिनका जोड़ 13 हो। इक्का 1, गुलाम 11, बेगम 12 गिना जाता है। बादशाह 13 है और अकेला हटता है।',
      'सिर्फ वे पत्ते हट सकते हैं जिन पर कोई पत्ता न रखा हो, और खुली ढेरी का ऊपर वाला पत्ता।',
      'गड्डी पर टैप करके पत्ता खुली ढेरी पर पलटें। गड्डी चुने अनुसार एक बार या तीन बार देख सकते हैं।',
      'एक पत्ते पर टैप करें, फिर उसके जोड़ीदार पर, या एक को दूसरे पर खींचें। वापस और सुझाव हमेशा मौजूद हैं।',
      'अंक: पिरामिड का हर पत्ता 5, हर साफ़ कतार का बोनस, और पूरा पिरामिड साफ़ करने पर समय का बोनस।',
      'अकेले खेलें, या एक ही बाज़ी पर तीन लोगों तक से दौड़ लगाएँ: जो पहले पिरामिड साफ़ करे वह जीते, वरना समय खत्म होने पर सबसे ज़्यादा अंक वाला।',
    ],
  },
  options: {
    passes: {
      label: { en: 'Times through the stock', hi: 'गड्डी कितनी बार' },
      values: { 1: { en: 'Once', hi: 'एक बार' }, 3: { en: 'Three times', hi: 'तीन बार' } },
    },
    time: TIME_OPTION,
  },
  errors: {
    ...SOLITAIRE_ERRORS,
    covered: { en: 'Another card is lying on it.', hi: 'इस पर दूसरा पत्ता रखा है।' },
    'not-13': { en: 'Those do not add to 13.', hi: 'इनका जोड़ 13 नहीं होता।' },
  },
  text: {
    ...SOLITAIRE_TEXT,
    refused,
    boardLabel: { en: 'Pyramid table', hi: 'पिरामिड की मेज़' },
    cantMove: { en: 'That card is covered', hi: 'यह पत्ता दबा हुआ है' },
    noHint: { en: 'No pair to take. Try Undo, or stop here.', hi: 'कोई जोड़ी नहीं। वापस लें, या यहीं रुकें।' },
    stuck: { en: 'No moves left. Undo, or stop here.', hi: 'कोई चाल नहीं बची। वापस लें, या रुकें।' },
    passes: { en: 'Redeals', hi: 'बची पलट' },
    homeLabel: { en: 'Cleared', hi: 'हटे' },
    home: { en: '{n} of {total} cleared', hi: '{total} में से {n} हटे' },
    foundation: { en: 'Cards taken off', hi: 'हटाए गए पत्ते' },
    column: { en: 'Pyramid card {n}', hi: 'पिरामिड पत्ता {n}' },
    race: { en: 'Same deal for everyone. First to clear the pyramid wins.', hi: 'सबकी बाज़ी एक जैसी। जो पहले पिरामिड साफ़ करे, वह जीते।' },
    bestScore: { en: 'Best score {n}', hi: 'सबसे अच्छे अंक {n}' },
    bestBoth: { en: 'Best score {n}, fastest {time}', hi: 'सबसे अच्छे अंक {n}, सबसे तेज़ {time}' },
  },
};
