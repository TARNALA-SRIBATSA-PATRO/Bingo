// FreeCell: names, rules and every player-visible string (en + hi).
import { SOLITAIRE_TEXT } from '../solitaire/text.js';
import { TIME_OPTION, SOLITAIRE_ERRORS, resultDelayMs } from '../solitaire/meta-common.js';

export default {
  resultDelayMs,
  id: 'freecell',
  name: { en: 'FreeCell', hi: 'फ्रीसेल' },
  tagline: {
    en: 'Every card face up, four free cells. Every deal can be won.',
    hi: 'सारे पत्ते खुले, चार खाली खाने। हर बाज़ी जीती जा सकती है।',
  },
  accent: 'color-mix(in srgb, var(--info) 75%, var(--line-strong))',
  shell: { players: false, turnLine: false, timer: false, immersive: true },
  players: { min: 1, max: 4 },
  rules: {
    en: [
      'Goal: move all 52 cards to the four foundations, each suit built up from Ace to King.',
      'All cards are dealt face up into eight columns. Build columns down in alternating colours, like a red 6 on a black 7. Any card can fill an empty column.',
      'The four free cells each hold one card while you dig for the card you need.',
      'You can move several cards together only as far as the free space allows: free cells plus one, doubled for every empty column.',
      'Cards that nothing on the table still needs go home on their own. Tap a card to send it where it fits best, or drag it; a card that can go home goes there first.',
      'Every deal is numbered and has been checked to be winnable. Each card home scores 10, and clearing the table adds a time bonus.',
      'Play alone, or race up to three others on the same deal: the first to clear wins, otherwise the highest score when the time runs out.',
    ],
    hi: [
      'मकसद: सारे 52 पत्ते चार घरों में पहुँचाएँ, हर रंग इक्के से बादशाह तक।',
      'सारे पत्ते खुले हुए आठ कॉलम में बाँटे जाते हैं। कॉलम में उल्टे क्रम में और बदलते रंग से जमाएँ, जैसे काली सत्ती पर लाल छक्की। खाली कॉलम में कोई भी पत्ता जा सकता है।',
      'चार खाली खानों में एक-एक पत्ता रखा जा सकता है, ताकि आप ज़रूरी पत्ते तक पहुँच सकें।',
      'कई पत्ते एक साथ उतने ही हटते हैं जितनी खाली जगह हो: खाली खाने जोड़ एक, और हर खाली कॉलम पर दोगुना।',
      'जिन पत्तों की मेज़ पर अब ज़रूरत नहीं, वे खुद घर चले जाते हैं। पत्ते पर टैप करें तो वह सबसे अच्छी जगह जाता है, या उसे खींचें; जो पत्ता घर जा सकता है वह पहले वहीं जाता है।',
      'हर बाज़ी का नंबर है और हर बाज़ी जीती जा सकती है, यह जाँचा गया है। हर पत्ता घर पहुँचने पर 10 अंक, और मेज़ साफ़ करने पर समय का बोनस।',
      'अकेले खेलें, या एक ही बाज़ी पर तीन लोगों तक से दौड़ लगाएँ: जो पहले मेज़ साफ़ करे वह जीते, वरना समय खत्म होने पर सबसे ज़्यादा अंक वाला।',
    ],
  },
  options: { time: TIME_OPTION },
  errors: SOLITAIRE_ERRORS,
  text: {
    ...SOLITAIRE_TEXT,
    stuck: { en: 'No moves left. Try Undo, or stop here.', hi: 'कोई चाल नहीं बची। वापस लें, या यहीं रुकें।' },
    boardLabel: { en: 'FreeCell table', hi: 'फ्रीसेल की मेज़' },
  },
};
