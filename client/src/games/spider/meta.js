// Spider Solitaire: names, rules and every player-visible string (en + hi).
import { SOLITAIRE_TEXT } from '../solitaire/text.js';
import { TIME_OPTION, SOLITAIRE_ERRORS, resultDelayMs } from '../solitaire/meta-common.js';

const refused = {
  'fill-first': { en: 'Fill every empty column before dealing.', hi: 'बाँटने से पहले हर खाली कॉलम भरें।' },
  'stock-empty': { en: 'The stock is empty.', hi: 'गड्डी खाली है।' },
};

export default {
  resultDelayMs,
  id: 'spider',
  name: { en: 'Spider Solitaire', hi: 'स्पाइडर सॉलिटेयर' },
  tagline: {
    en: 'Ten columns, two decks. Line up each suit from King to Ace.',
    hi: 'दस कॉलम, दो गड्डियाँ। हर रंग बादशाह से इक्के तक जमाएँ।',
  },
  accent: 'color-mix(in srgb, var(--ink) 55%, var(--line-strong))',
  shell: { players: false, turnLine: false, timer: false, immersive: true },
  players: { min: 1, max: 4 },
  rules: {
    en: [
      'Goal: build eight runs from King down to Ace in one suit. A finished run leaves the table.',
      'Two decks are used, with one, two or four suits as chosen. Ten columns are dealt with the top card face up.',
      'A card can go on any card one rank higher, whatever its suit. Only a run of the same suit moves together. Any card or run can fill an empty column.',
      'Tap the stock to deal one card onto every column. You can deal only while no column is empty.',
      'Tap a card to move it where it fits best, or drag it. Undo and Hint are always there.',
      'Scoring: turning a card over 10, a finished run 100. Clearing the table adds a time bonus.',
      'Play alone, or race up to three others on the same deal: the first to clear wins, otherwise the highest score when the time runs out.',
    ],
    hi: [
      'मकसद: एक ही रंग की आठ कतारें बादशाह से इक्के तक बनाएँ। पूरी कतार मेज़ से हट जाती है।',
      'दो गड्डियाँ लगती हैं, चुने अनुसार एक, दो या चार रंगों की। दस कॉलम बाँटे जाते हैं, हर कॉलम का ऊपर वाला पत्ता खुला होता है।',
      'पत्ता किसी भी रंग के एक बड़े पत्ते पर रखा जा सकता है। पर साथ में सिर्फ एक ही रंग की कतार हटती है। खाली कॉलम में कोई भी पत्ता या कतार आ सकती है।',
      'गड्डी पर टैप करने से हर कॉलम पर एक पत्ता बँटता है। कोई कॉलम खाली हो तो बाँट नहीं सकते।',
      'पत्ते पर टैप करें तो वह सबसे अच्छी जगह जाता है, या उसे खींचें। वापस और सुझाव हमेशा मौजूद हैं।',
      'अंक: पत्ता खोलना 10, पूरी कतार 100। मेज़ साफ़ करने पर समय का बोनस मिलता है।',
      'अकेले खेलें, या एक ही बाज़ी पर तीन लोगों तक से दौड़ लगाएँ: जो पहले मेज़ साफ़ करे वह जीते, वरना समय खत्म होने पर सबसे ज़्यादा अंक वाला।',
    ],
  },
  options: {
    suits: {
      label: { en: 'Suits', hi: 'रंग' },
      values: { 1: { en: 'One suit', hi: 'एक रंग' }, 2: { en: 'Two suits', hi: 'दो रंग' }, 4: { en: 'Four suits', hi: 'चार रंग' } },
    },
    time: TIME_OPTION,
  },
  errors: { ...SOLITAIRE_ERRORS, ...refused, 'no-fit': { en: 'A card goes only on the next rank up.', hi: 'पत्ता सिर्फ एक बड़े पत्ते पर जाता है।' } },
  text: {
    ...SOLITAIRE_TEXT,
    refused,
    stuck: { en: 'No moves left. Try Undo, or stop here.', hi: 'कोई चाल नहीं बची। वापस लें, या यहीं रुकें।' },
    boardLabel: { en: 'Spider table', hi: 'स्पाइडर की मेज़' },
    stock: { en: 'Stock, {n} cards. Tap to deal a row', hi: 'गड्डी, {n} पत्ते। एक कतार बाँटने के लिए टैप करें' },
    hintDraw: { en: 'Deal a row from the stock', hi: 'गड्डी से एक कतार बाँटें' },
    homeLabel: { en: 'Done', hi: 'पूरे' },
    home: { en: '{n} of {total} cards in finished runs', hi: '{total} में से {n} पत्ते पूरी कतारों में' },
    foundation: { en: 'Finished runs', hi: 'पूरी कतारें' },
    unchecked: { en: 'This deal has not been checked for a solution', hi: 'इस बाज़ी का हल जाँचा नहीं गया है' },
    bestScore: { en: 'Best score {n}', hi: 'सबसे अच्छे अंक {n}' },
    bestBoth: { en: 'Best score {n}, fastest {time}', hi: 'सबसे अच्छे अंक {n}, सबसे तेज़ {time}' },
  },
};
