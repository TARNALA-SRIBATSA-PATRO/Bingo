// Klondike Solitaire: names, rules and every player-visible string (en + hi).
import { SOLITAIRE_TEXT } from '../solitaire/text.js';
import { TIME_OPTION, SOLITAIRE_ERRORS, resultDelayMs } from '../solitaire/meta-common.js';

export default {
  resultDelayMs,
  id: 'klondike',
  name: { en: 'Klondike Solitaire', hi: 'क्लोंडाइक सॉलिटेयर' },
  tagline: {
    en: 'The classic patience. Build every suit from Ace to King.',
    hi: 'पुराना पसंदीदा पेशेंस खेल। हर रंग इक्के से बादशाह तक जमाएँ।',
  },
  accent: 'color-mix(in srgb, var(--ok) 80%, var(--bad))',
  // The table draws its own score, clock and race strip.
  shell: { players: false, turnLine: false, timer: false, immersive: true },
  players: { min: 1, max: 4 },
  rules: {
    en: [
      'Goal: move all 52 cards to the four foundations, each suit built up from Ace to King.',
      'Seven columns are dealt with only the top card face up. Build columns down in alternating colours, like a red 6 on a black 7. You can move a whole ordered run at once.',
      'Only a King, or a run headed by a King, can fill an empty column. A face-down card turns over when it is uncovered.',
      'Tap the stock to turn one card, or three, onto the waste. When the stock runs out, tap it to turn the waste over (unlimited, or three times, as chosen).',
      'Tap a card to send it where it fits best, or drag it; a card that can go home goes there first. Undo and Hint are always there. Once every card is face up the game finishes itself.',
      'Scoring: waste to column 5, any card home 10, turning a card over 5, a card back from home minus 15, turning the waste over minus 100 (draw one) or minus 20 (draw three). Clearing the table adds a time bonus.',
      'Play alone, or race up to three others on the same deal: the first to clear wins, otherwise the highest score when the time runs out.',
    ],
    hi: [
      'मकसद: सारे 52 पत्ते चार घरों में पहुँचाएँ, हर रंग इक्के से बादशाह तक।',
      'सात कॉलम बाँटे जाते हैं, हर कॉलम का सिर्फ ऊपर वाला पत्ता खुला होता है। कॉलम में उल्टे क्रम में और बदलते रंग से जमाएँ, जैसे काली सत्ती पर लाल छक्की। क्रम वाली पूरी कतार एक साथ हटा सकते हैं।',
      'खाली कॉलम में सिर्फ बादशाह, या बादशाह से शुरू होने वाली कतार जा सकती है। उल्टा पत्ता खुलते ही सीधा हो जाता है।',
      'गड्डी पर टैप करके एक या तीन पत्ते खुली ढेरी पर पलटें। गड्डी खत्म हो जाए तो टैप करके ढेरी को फिर गड्डी बनाएँ (जितनी बार चाहें, या तीन बार, जैसा चुना हो)।',
      'पत्ते पर टैप करें तो वह सबसे अच्छी जगह जाता है, या उसे खींचें; जो पत्ता घर जा सकता है वह पहले वहीं जाता है। वापस और सुझाव हमेशा मौजूद हैं। सारे पत्ते खुल जाएँ तो खेल खुद पूरा हो जाता है।',
      'अंक: ढेरी से कॉलम 5, कोई भी पत्ता घर 10, पत्ता खोलना 5, घर से पत्ता वापस लाना माइनस 15, ढेरी पलटना माइनस 100 (एक पत्ता) या माइनस 20 (तीन पत्ते)। मेज़ साफ़ करने पर समय का बोनस मिलता है।',
      'अकेले खेलें, या एक ही बाज़ी पर तीन लोगों तक से दौड़ लगाएँ: जो पहले मेज़ साफ़ करे वह जीते, वरना समय खत्म होने पर सबसे ज़्यादा अंक वाला।',
    ],
  },
  options: {
    draw: {
      label: { en: 'Turn from the stock', hi: 'गड्डी से पलटें' },
      values: { 1: { en: 'One card', hi: 'एक पत्ता' }, 3: { en: 'Three cards', hi: 'तीन पत्ते' } },
    },
    redeals: {
      label: { en: 'Turning the waste over', hi: 'ढेरी पलटना' },
      values: { 0: { en: 'Unlimited', hi: 'जितनी बार चाहें' }, 3: { en: 'Three times', hi: 'तीन बार' } },
    },
    time: TIME_OPTION,
  },
  errors: SOLITAIRE_ERRORS,
  text: {
    ...SOLITAIRE_TEXT,
    stuck: { en: 'No moves left. Try Undo, or stop here.', hi: 'कोई चाल नहीं बची। वापस लें, या यहीं रुकें।' },
    boardLabel: { en: 'Klondike table', hi: 'क्लोंडाइक की मेज़' },
  },
};
