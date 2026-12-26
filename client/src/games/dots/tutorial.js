// Dots and Boxes "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// A 3 by 3 board. Lines are { o: 'h' | 'v', r, c }: h(r, c) is the line below dot row r starting at column c,
// v(r, c) is the line right of dot column c starting at row r. The finger points at the middle of the line.
const W = 388; // board width in svg units: 3 boxes of 100 plus 44 of padding on each side
const h = (r, c) => ({ sel: '.dab-svg', x: (94 + c * 100) / W, y: (44 + r * 100) / W });
const v = (r, c) => ({ sel: '.dab-svg', x: (44 + c * 100) / W, y: (94 + r * 100) / W });
const hm = (by, r, c, extra = {}) => ({ by, move: { o: 'h', r, c }, ...extra });
const vm = (by, r, c, extra = {}) => ({ by, move: { o: 'v', r, c }, ...extra });
const fast = (list, from = 700, gap = 450) => list.map(([by, o, r, c], k) => ({ by, move: { o, r, c }, at: from + k * gap }));

export default {
  seed: 5,
  options: { size: 3, turnTime: 45 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'turn', title: { en: 'Drawing a line', hi: 'लाइन खींचना' } },
    { id: 'box', title: { en: 'Closing a box', hi: 'डिब्बा बंद करना' } },
    { id: 'tip', title: { en: 'Third sides', hi: 'तीसरी लाइन' } },
    { id: 'win', title: { en: 'Winning', hi: 'जीत' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 6500,
      caption: {
        en: 'Dots and Boxes is played on a grid of dots. Close more boxes than your rivals.',
        hi: 'डॉट्स एंड बॉक्सेज़ बिंदुओं के जाल पर खेला जाता है। सामने वालों से ज़्यादा डिब्बे बंद कीजिए।',
      },
      tap: { sel: '.dab-svg', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'turn', ms: 6500,
      caption: {
        en: 'On your turn, tap the space between two neighbouring dots to draw one line, across or down.',
        hi: 'अपनी बारी पर दो पास वाले बिंदुओं के बीच टैप करके एक लाइन खींचिए, आड़ी या खड़ी।',
      },
      moves: [hm('you', 0, 0, { tap: h(0, 0), at: 2800 })],
    },
    {
      chapter: 'turn', ms: 5500,
      caption: {
        en: 'Then Asha draws a line far away. Turns pass back and forth.',
        hi: 'फिर आशा दूर कहीं एक लाइन खींचती है। बारी-बारी से चालें चलती हैं।',
      },
      moves: [hm('asha', 3, 2, { at: 1800 })],
    },
    {
      chapter: 'turn', ms: 5500,
      caption: {
        en: 'You draw a second side of the top left box.',
        hi: 'आप ऊपर के बाएँ डिब्बे की दूसरी लाइन खींचते हैं।',
      },
      moves: [vm('you', 0, 0, { tap: v(0, 0), at: 2000 })],
    },
    {
      chapter: 'tip', ms: 7500,
      caption: {
        en: 'Asha draws a third side of that box. Try not to do this, because the next player can close it.',
        hi: 'आशा ने उसी डिब्बे की तीसरी लाइन खींच दी। ऐसा करने से बचिए, क्योंकि अगला खिलाड़ी उसे बंद कर सकता है।',
      },
      moves: [vm('asha', 0, 1, { at: 1800 })],
    },
    {
      chapter: 'box', ms: 7500,
      caption: {
        en: 'Draw the fourth side and the box is yours. It fills with your colour and your initial.',
        hi: 'चौथी लाइन खींचिए और डिब्बा आपका। उसमें आपका रंग और नाम का पहला अक्षर आ जाता है।',
      },
      moves: [hm('you', 1, 0, { tap: h(1, 0), at: 2600 })],
    },
    {
      chapter: 'box', ms: 7000,
      caption: {
        en: 'Closing a box gives you another turn, so you draw again. One line can close two boxes at once.',
        hi: 'डिब्बा बंद करने पर आपको एक और बारी मिलती है, इसलिए आप फिर लाइन खींचते हैं। एक लाइन से दो डिब्बे भी बंद हो सकते हैं।',
      },
      moves: [hm('you', 0, 1, { tap: h(0, 1), at: 2400 })],
    },
    {
      chapter: 'win', ms: 6500,
      caption: {
        en: 'The game goes on like this. Take every box that is free to take, and avoid giving boxes away.',
        hi: 'खेल ऐसे ही चलता रहता है। जो डिब्बे आराम से मिल रहे हों वे लीजिए, और दूसरों को डिब्बे देने से बचिए।',
      },
      moves: fast([
        ['asha', 'v', 1, 3], ['you', 'v', 2, 0], ['asha', 'h', 2, 1], ['you', 'v', 1, 1], ['asha', 'h', 0, 2],
        ['you', 'v', 0, 3], ['asha', 'v', 2, 2], ['you', 'h', 3, 0], ['asha', 'v', 2, 3],
      ]),
    },
    {
      chapter: 'win', ms: 7500,
      caption: {
        en: 'When every line is drawn, the player with the most boxes wins. A tie at the top is a draw.',
        hi: 'सारी लाइनें खिंच जाने पर सबसे ज़्यादा डिब्बों वाला खिलाड़ी जीतता है। सबसे ऊपर बराबरी हो तो खेल बराबर।',
      },
      moves: fast([
        ['you', 'h', 2, 2], ['you', 'h', 1, 2], ['asha', 'v', 1, 2], ['asha', 'h', 1, 1], ['asha', 'v', 0, 2],
        ['asha', 'h', 3, 1], ['you', 'v', 2, 1], ['you', 'h', 2, 0], ['you', 'v', 1, 0],
      ]),
    },
    {
      chapter: 'win', ms: 5500,
      caption: {
        en: 'Watch the timer. If your time runs out, a line is drawn for you.',
        hi: 'समय पर नज़र रखिए। समय खत्म होने पर आपकी जगह एक लाइन खींच दी जाती है।',
      },
    },
  ],
};
