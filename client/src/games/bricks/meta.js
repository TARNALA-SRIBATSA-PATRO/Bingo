// Brick Breaker: names, rules, option labels and every player-visible string (en + hi).
import { SHELL, OPTIONS, ERRORS, withText } from '../arcade/metaShared.js';

const meta = {
  id: 'bricks',
  shell: { ...SHELL },
  name: { en: 'Brick Breaker', hi: 'ब्रिक ब्रेकर' },
  tagline: { en: 'Break rangoli, kite and diya walls', hi: 'रंगोली, पतंग और दीये की दीवारें तोड़ें' },
  accent: 'var(--info)',
  players: { min: 1, max: 4 },
  rules: {
    en: [
      'Keep the ball in play with your paddle and break every breakable brick to reach the next level.',
      'Drag anywhere to move the paddle and tap to launch. On a keyboard, use the left and right arrows and press space to launch.',
      'Where the ball lands on the paddle sets its angle: the middle sends it nearly straight up, the edges send it out wide.',
      'Some bricks need two or three hits; their frames show how many are left. Grey metal bricks cannot be broken.',
      'Broken bricks sometimes drop power-ups. Catch them for a wide paddle, more balls, a slower ball, a paddle that holds the ball, a laser (tap or press space to fire) or an extra life.',
      'You have three lives. A life is lost when the last ball falls past the paddle. The ball speeds up slowly as you play.',
      'Race: everyone gets the same levels at the same time and the highest score wins. Today\'s game is the same for everyone all day.',
      'Every game is checked on the server by replaying your moves. There is no real money anywhere.',
    ],
    hi: [
      'पैडल से गेंद को खेल में रखें और अगले स्तर पर पहुँचने के लिए टूटने वाली हर ईंट तोड़ें।',
      'पैडल चलाने के लिए कहीं भी उँगली खींचें और गेंद छोड़ने के लिए टैप करें। कीबोर्ड पर बाएँ और दाएँ एरो दबाएँ और स्पेस से गेंद छोड़ें।',
      'गेंद पैडल पर जहाँ गिरती है, उसी से उसका कोण तय होता है: बीच से लगभग सीधी ऊपर, किनारों से तिरछी।',
      'कुछ ईंटें दो या तीन चोट में टूटती हैं; उनके घेरे बताते हैं कि कितनी चोट बाकी हैं। धूसर धातु की ईंटें नहीं टूटतीं।',
      'टूटी ईंटों से कभी-कभी पावर-अप गिरते हैं। उन्हें पकड़ें: चौड़ा पैडल, ज़्यादा गेंदें, धीमी गेंद, गेंद थामने वाला पैडल, लेज़र (टैप या स्पेस से चलाएँ) या एक और जीवन।',
      'आपके पास तीन जीवन हैं। आखिरी गेंद पैडल से नीचे गिरे तो एक जीवन जाता है। खेलते-खेलते गेंद धीरे-धीरे तेज़ होती है।',
      'रेस: सबको एक साथ एक जैसे स्तर मिलते हैं और सबसे ज़्यादा अंक वाला जीतता है। आज का खेल पूरे दिन सबके लिए एक जैसा रहता है।',
      'हर खेल सर्वर पर आपकी चालें दोहराकर जाँचा जाता है। इसमें कहीं भी असली पैसा नहीं है।',
    ],
  },
  options: {
    ...OPTIONS,
    pace: {
      label: { en: 'Ball speed', hi: 'गेंद की रफ़्तार' },
      values: {
        calm: { en: 'Calm', hi: 'धीमी' },
        normal: { en: 'Normal', hi: 'सामान्य' },
        fast: { en: 'Fast', hi: 'तेज़' },
      },
    },
  },
  errors: ERRORS,
  text: withText(
    { board: 'Brick Breaker field', level: 'Level', lives: 'Lives', hint: 'Drag to move, tap to launch' },
    { board: 'ब्रिक ब्रेकर का मैदान', level: 'स्तर', lives: 'जीवन', hint: 'चलाने के लिए खींचें, छोड़ने के लिए टैप करें' },
  ),
};

export default meta;
