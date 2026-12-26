// Draw and Guess "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// Three players. You draw first (seed 2 offers sink, cup, bucket; you pick "cup"), so the demo is shown from the
// drawer's seat, who is allowed to see the word. Strokes are in 0..1 of the canvas, y down.
const CANVAS = '.dg-canvas';
const spot = (x, y, to) => ({ sel: CANVAS, x, y, ...(to ? { to: { sel: CANVAS, x: to[0], y: to[1] } } : {}) });
const stroke = (pts, color, width, at, tap, cont) => ({
  by: 'you', move: { type: 'stroke', pts, color, width, ...(cont ? { cont: true } : {}) }, at, ...(tap ? { tap } : {}),
});
const guess = (by, text, at) => ({ by, move: { type: 'guess', text }, at });

export default {
  seed: 2,
  options: { rounds: 2, drawSeconds: 60, lang: 'en' },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
    { id: 'ravi', name: { en: 'Ravi', hi: 'रवि' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'pick', title: { en: 'Choosing a word', hi: 'शब्द चुनना' } },
    { id: 'draw', title: { en: 'Drawing', hi: 'चित्र बनाना' } },
    { id: 'guess', title: { en: 'Guessing', hi: 'अंदाज़ा लगाना' } },
    { id: 'score', title: { en: 'Points and rounds', hi: 'अंक और राउंड' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 7000,
      caption: {
        en: 'Draw and Guess is for three to eight players. One player draws a secret word, and everyone else tries to guess it.',
        hi: 'ड्रॉ एंड गेस तीन से आठ लोगों का खेल है। एक खिलाड़ी गुप्त शब्द का चित्र बनाता है, और बाकी सब उसे पहचानने की कोशिश करते हैं।',
      },
    },
    {
      chapter: 'pick', ms: 7500,
      caption: {
        en: 'When it is your turn to draw, you get three words. Tap one you can sketch. Swap gives you a new set once.',
        hi: 'जब आपकी चित्र बनाने की बारी आती है, तो तीन शब्द मिलते हैं। जो बना सकें वह चुनिए। बदलें दबाने पर एक बार नए शब्द मिलते हैं।',
      },
      moves: [{ by: 'you', move: { type: 'pick', index: 1 }, at: 4200, tap: { sel: '.dg-pick', i: 1 } }],
    },
    {
      chapter: 'draw', ms: 8000,
      caption: {
        en: 'Your word is cup. Draw with your finger on the canvas. Start with the rim and the curved sides.',
        hi: 'आपका शब्द कप है। कैनवास पर उँगली से चित्र बनाइए। पहले ऊपर का किनारा और गोल किनारे बनाइए।',
      },
      moves: [
        stroke([[0.3, 0.35], [0.32, 0.6], [0.4, 0.72], [0.5, 0.75], [0.6, 0.72], [0.68, 0.6], [0.7, 0.35]], 0, 1, 1600, spot(0.3, 0.35, [0.7, 0.35])),
        stroke([[0.3, 0.35], [0.5, 0.33], [0.7, 0.35]], 0, 1, 4300, spot(0.3, 0.35, [0.7, 0.35])),
      ],
    },
    {
      chapter: 'draw', ms: 7500,
      caption: {
        en: 'Add a handle. Pick a colour and a brush size from the tools, and use Undo or Clear to fix mistakes.',
        hi: 'एक हैंडल जोड़िए। औज़ारों में से रंग और ब्रश का आकार चुनिए, और गलती सुधारने के लिए पीछे या साफ़ दबाइए।',
      },
      moves: [
        { by: 'you', move: { type: 'stroke', pts: [[0.7, 0.42], [0.8, 0.42], [0.83, 0.5], [0.79, 0.58], [0.69, 0.58]], color: 3, width: 1 }, at: 2800, tap: spot(0.7, 0.42, [0.69, 0.58]) },
      ],
      tap: { sel: '.dg-color', i: 3 },
    },
    {
      chapter: 'guess', ms: 7500,
      caption: {
        en: 'Everyone else types guesses in the box below. Wrong guesses just appear in the chat feed for all to see.',
        hi: 'बाकी सब नीचे वाले डिब्बे में अपना अंदाज़ा लिखते हैं। गलत अंदाज़े चैट फ़ीड में सबको दिख जाते हैं।',
      },
      moves: [guess('asha', 'mug', 1800), guess('ravi', 'glass', 4000)],
    },
    {
      chapter: 'guess', ms: 7500,
      caption: {
        en: 'Asha types cup and gets it. The feed says she guessed it, without showing the word. Faster guesses earn more.',
        hi: 'आशा ने कप लिखा और सही निकला। फ़ीड में बस इतना दिखता है कि उन्होंने पहचान लिया, शब्द नहीं दिखता। जल्दी पहचानने पर ज़्यादा अंक मिलते हैं।',
      },
      moves: [guess('asha', 'cup', 2000)],
    },
    {
      chapter: 'guess', ms: 7000,
      caption: {
        en: 'As time passes, a few letters of the word are revealed as hints, so guessing gets easier.',
        hi: 'समय बीतने के साथ शब्द के कुछ अक्षर इशारे के तौर पर खुलते जाते हैं, जिससे अंदाज़ा लगाना आसान हो जाता है।',
      },
      tap: { sel: '.dg-word', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'score', ms: 8000,
      caption: {
        en: 'Ravi gets it too. When everyone has guessed, or time runs out, the word is shown and the points are added up.',
        hi: 'रवि ने भी पहचान लिया। सबके पहचानते ही, या समय खत्म होने पर, शब्द दिखा दिया जाता है और अंक जुड़ जाते हैं।',
      },
      moves: [guess('ravi', 'cup', 2000)],
    },
    {
      chapter: 'score', ms: 8000,
      caption: {
        en: 'The drawer scores too whenever someone guesses. Then the next player draws, and every player draws once each round.',
        hi: 'किसी के भी पहचानने पर चित्र बनाने वाले को भी अंक मिलते हैं। फिर अगला खिलाड़ी चित्र बनाता है, और हर राउंड में सबकी एक-एक बारी आती है।',
      },
    },
    {
      chapter: 'score', ms: 6000,
      caption: {
        en: 'After the last round, the player with the most points wins.',
        hi: 'आखिरी राउंड के बाद सबसे ज़्यादा अंक वाला खिलाड़ी जीतता है।',
      },
    },
  ],
};
