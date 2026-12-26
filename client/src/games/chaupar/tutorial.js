// Chaupar "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// Throws are scripted with rng: shells(v): each of the six shells reads one rng value and lands
// mouth up when it is below 0.5. Entries, extra throws, auto moves and the capture are the rules' own.
const VALUES = [25, 10, 2, 3, 4, 5, 6]; // six shells: mouths up -> value
const shells = (v) => { const up = VALUES.indexOf(v); return [0, 1, 2, 3, 4, 5].map((i) => (i < up ? 0.1 : 0.9)); };

const THROW = { sel: '.cp-throw' };
const PIECE1 = { sel: '.cp-hit', label: '(^|\\D)1(\\D|$)' };
const thr = (by, v, at, tap) => ({ by, move: { type: 'throw' }, rng: shells(v), at, ...(tap ? { tap: THROW } : {}) });
const mv = (by, piece, at, tap) => ({ by, move: { type: 'move', piece }, at, ...(tap ? { tap } : {}) });

export default {
  seed: 3,
  options: { pieces: 2, shells: 6, teams: 'off', turnTime: 30 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'shells', title: { en: 'Cowrie throws', hi: 'कौड़ियों के दाँव' } },
    { id: 'grace', title: { en: 'Grace throws', hi: 'दान वाले दाँव' } },
    { id: 'capture', title: { en: 'Capturing', hi: 'गोटी काटना' } },
    { id: 'home', title: { en: 'Castles and home', hi: 'किले और घर' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 7000,
      caption: {
        en: 'Chaupar is a race on a cross-shaped cloth. Your pieces wait in the corner by your arm of the cross.',
        hi: 'चौपड़ क्रॉस जैसे कपड़े पर दौड़ का खेल है। आपकी गोटियाँ आपकी बाँह के पास वाले कोने में इंतज़ार करती हैं।',
      },
      tap: { sel: '.cp-board', x: 0.2, y: 0.82 },
    },
    {
      chapter: 'goal', ms: 7500,
      caption: {
        en: 'Each piece goes down the middle of your arm, all the way round the cloth, and back up into the middle square.',
        hi: 'हर गोटी आपकी बाँह के बीच से नीचे जाती है, पूरे कपड़े का चक्कर लगाती है, और फिर बीच वाले घर में लौटती है।',
      },
      tap: { sel: '.cp-board', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'shells', ms: 7500,
      caption: {
        en: 'Throw six cowries and count the mouths facing up. Three up is a 3. But you have no piece on the cloth yet, so the turn passes.',
        hi: 'छह कौड़ियाँ फेंकिए और ऊपर मुँह वाली गिनिए। तीन ऊपर तो 3। पर अभी कपड़े पर आपकी कोई गोटी नहीं है, इसलिए बारी आगे गई।',
      },
      moves: [thr('you', 3, 1800, true)],
    },
    {
      chapter: 'shells', ms: 7500,
      caption: {
        en: 'Asha throws one mouth up, which counts 10. A 10 is a grace throw: a piece enters, and Asha throws again.',
        hi: 'आशा की एक कौड़ी का मुँह ऊपर आया, यानी 10। 10 दान वाला दाँव है: गोटी उतरती है और आशा फिर फेंकती हैं।',
      },
      moves: [thr('asha', 10, 1300), thr('asha', 3, 4200)],
    },
    {
      chapter: 'grace', ms: 7000,
      caption: {
        en: 'Your turn. A 10 brings your first piece onto the cloth, and you throw again.',
        hi: 'आपकी बारी। 10 आया, आपकी पहली गोटी कपड़े पर उतरी, और आप फिर फेंकते हैं।',
      },
      moves: [thr('you', 10, 1600, true)],
    },
    {
      chapter: 'grace', ms: 9000,
      caption: {
        en: 'No shell up counts 25, another grace throw. Enter a second piece or move the first one 25. Here you move it.',
        hi: 'एक भी कौड़ी ऊपर नहीं तो 25, फिर दान वाला दाँव। दूसरी गोटी उतारिए या पहली को 25 चलाइए। यहाँ आप उसे चलाते हैं।',
      },
      moves: [thr('you', 25, 1500, true), mv('you', 0, 4200, PIECE1), thr('you', 4, 7200, true)],
    },
    {
      chapter: 'capture', ms: 7000,
      caption: {
        en: 'Asha throws 25 twice and races ahead round the cloth.',
        hi: 'आशा ने दो बार 25 फेंका और कपड़े पर तेज़ी से आगे बढ़ गईं।',
      },
      moves: [thr('asha', 25, 1200), mv('asha', 0, 2600), thr('asha', 25, 4000), mv('asha', 0, 5400)],
    },
    {
      chapter: 'capture', ms: 8500,
      caption: {
        en: 'A 10 lands Asha on your piece. It is captured and goes back to wait, and Asha earns another throw.',
        hi: '10 से आशा ठीक आपकी गोटी पर पहुँचीं। आपकी गोटी कट गई और वापस इंतज़ार में चली गई, आशा को एक और दाँव मिला।',
      },
      moves: [thr('asha', 10, 1200), mv('asha', 0, 2600), thr('asha', 3, 6200)],
    },
    {
      chapter: 'home', ms: 8000,
      caption: {
        en: 'Squares with a cross are castles. No piece is captured there, and you cannot land on a castle an opponent holds.',
        hi: 'क्रॉस वाले खाने किले हैं। वहाँ गोटी नहीं कटती, और विरोधी के किले पर आप नहीं रुक सकते।',
      },
      tap: { sel: '.cp-board', x: 0.45, y: 0.82 },
    },
    {
      chapter: 'home', ms: 8000,
      caption: {
        en: 'You need the exact throw to go home. The first player with every piece home wins. Four players can also play as partners.',
        hi: 'घर पहुँचने के लिए ठीक उतना दाँव चाहिए। जिसकी सारी गोटियाँ पहले घर पहुँचें वह जीतता है। चार खिलाड़ी जोड़ी में भी खेल सकते हैं।',
      },
      tap: { sel: '.cp-board', x: 0.5, y: 0.5 },
    },
  ],
};
