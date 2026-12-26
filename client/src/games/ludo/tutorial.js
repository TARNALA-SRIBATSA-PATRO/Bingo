// Ludo "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// Dice are scripted with rng: [die(n)]; everything else (auto moves, extra rolls, the third-six
// forfeit, the capture) is the rules module's own doing.
import { die } from '../../play/tutorial/script.js';

const ROLL = { sel: '.ludo-roll' };
const TOKEN1 = { sel: '.ludo-hit', label: '(^|\\D)1(\\D|$)' }; // your token 1 (aria-label "Move token 1")
const roll = (by, n, at, tap) => ({ by, move: { type: 'roll' }, rng: [die(n)], at, ...(tap ? { tap: ROLL } : {}) });
const move = (token, at) => ({ by: 'you', move: { type: 'move', token }, at, tap: TOKEN1 });

export default {
  seed: 5,
  options: { mode: 'classic', finish: 'first', turnTime: 30 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'start', title: { en: 'Leaving the base', hi: 'घर से बाहर निकलना' } },
    { id: 'turn', title: { en: 'A turn', hi: 'एक बारी' } },
    { id: 'sixes', title: { en: 'Safe squares and sixes', hi: 'सुरक्षित खाने और छक्के' } },
    { id: 'capture', title: { en: 'Capturing', hi: 'गोटी काटना' } },
    { id: 'win', title: { en: 'Reaching home', hi: 'घर पहुँचना' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 6500,
      caption: {
        en: 'Ludo is a race. Move all four of your tokens out of your base, once round the board and into home.',
        hi: 'लूडो एक दौड़ है। अपनी चारों गोटियाँ घर से निकालिए, पूरे बोर्ड का एक चक्कर लगवाइए और बीच वाले घर तक पहुँचाइए।',
      },
    },
    {
      chapter: 'goal', ms: 6000,
      caption: {
        en: 'Each turn you roll the die, then move one token forward by that many squares.',
        hi: 'हर बारी में पासा फेंकिए, फिर किसी एक गोटी को उतने खाने आगे चलाइए।',
      },
      tap: ROLL,
    },
    {
      chapter: 'start', ms: 6500,
      caption: {
        en: 'A token leaves the base only on a 6. You rolled a 2, so your turn passes.',
        hi: 'गोटी घर से सिर्फ़ 6 आने पर निकलती है। आपका 2 आया, इसलिए बारी आगे चली गई।',
      },
      moves: [roll('you', 2, 1800, true)],
    },
    {
      chapter: 'start', ms: 7000,
      caption: {
        en: 'Asha rolls a 6 and brings a token out. A 6 also gives another roll.',
        hi: 'आशा का 6 आया और उनकी गोटी बाहर आ गई। 6 आने पर एक और बार पासा फेंकने को मिलता है।',
      },
      moves: [roll('asha', 6, 1200), roll('asha', 4, 3600)],
    },
    {
      chapter: 'turn', ms: 7000,
      caption: {
        en: 'Your 6 brings a token onto your start square. Then you roll again, another 6.',
        hi: 'आपके 6 से गोटी अपने शुरू वाले खाने पर आ गई। फिर से पासा फेंका, और फिर 6 आया।',
      },
      moves: [roll('you', 6, 1500, true), roll('you', 6, 4200, true)],
    },
    {
      chapter: 'turn', ms: 7500,
      caption: {
        en: 'When more than one token can move, tap the one you want. When only one can, it moves by itself.',
        hi: 'जब एक से ज़्यादा गोटियाँ चल सकती हों, तो जिसे चलाना है उस पर टैप कीजिए। एक ही चल सकती हो तो वह खुद चलती है।',
      },
      moves: [move(0, 1800), roll('you', 3, 4300, true)],
    },
    {
      chapter: 'turn', ms: 4500,
      caption: {
        en: 'Now it is Asha’s turn again.',
        hi: 'अब फिर से आशा की बारी है।',
      },
      moves: [roll('asha', 1, 1400)],
    },
    {
      chapter: 'sixes', ms: 8000,
      caption: {
        en: 'Two more sixes. Your token stops on a star. Stars and start squares are safe, no token can be captured there.',
        hi: 'दो और छक्के। आपकी गोटी तारे वाले खाने पर रुकी। तारे और शुरू वाले खाने सुरक्षित हैं, वहाँ कोई गोटी नहीं कटती।',
      },
      moves: [roll('you', 6, 1300, true), move(0, 2700), roll('you', 6, 4300, true), move(0, 5700)],
    },
    {
      chapter: 'sixes', ms: 6000,
      caption: {
        en: 'But a third 6 in a row ends your turn at once.',
        hi: 'लेकिन लगातार तीसरा 6 आते ही आपकी बारी वहीं खत्म हो जाती है।',
      },
      moves: [roll('you', 6, 1600, true)],
    },
    {
      chapter: 'capture', ms: 4500,
      caption: {
        en: 'Asha moves a token two squares ahead.',
        hi: 'आशा ने अपनी गोटी दो खाने आगे बढ़ाई।',
      },
      moves: [roll('asha', 2, 1400)],
    },
    {
      chapter: 'capture', ms: 9500,
      caption: {
        en: 'Land exactly on an opponent’s token on a normal square to capture it. It goes back to its base, and you roll again.',
        hi: 'किसी सामान्य खाने पर सामने वाले की गोटी पर ठीक पहुँचें तो वह कट जाती है। वह अपने घर लौटती है और आपको एक और बारी मिलती है।',
      },
      moves: [roll('you', 6, 1300, true), move(0, 2700), roll('you', 6, 4300, true), move(0, 5700), roll('you', 3, 8200, true)],
    },
    {
      chapter: 'win', ms: 7000,
      caption: {
        en: 'After a full lap, a token turns up your own colour’s home column. You need the exact number to reach home.',
        hi: 'पूरा चक्कर लगाकर गोटी आपके रंग वाले रास्ते से घर की ओर मुड़ती है। घर पहुँचने के लिए ठीक उतना ही अंक चाहिए।',
      },
      tap: { sel: '.ludo-board', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'win', ms: 6500,
      caption: {
        en: 'Reaching home gives another roll too. The first player with all four tokens home wins.',
        hi: 'घर पहुँचने पर भी एक और बारी मिलती है। जिसकी चारों गोटियाँ पहले घर पहुँचें, वही जीतता है।',
      },
    },
  ],
};
