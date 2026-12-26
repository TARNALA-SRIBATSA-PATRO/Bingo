// Tic Tac Toe "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// Squares are numbered 0..8, left to right, top to bottom.
const cell = (i) => ({ sel: '.ttt-cell', i });

export default {
  seed: 11,
  options: { rounds: 1 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'turn', title: { en: 'Taking turns', hi: 'बारी-बारी से चाल' } },
    { id: 'block', title: { en: 'Blocking', hi: 'रोकना' } },
    { id: 'win', title: { en: 'Winning', hi: 'जीत' } },
    { id: 'match', title: { en: 'Rounds and time', hi: 'राउंड और समय' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 6500,
      caption: {
        en: 'Tic Tac Toe is for two players. Get three of your marks in a row before your opponent does.',
        hi: 'टिक टैक टो दो लोगों का खेल है। सामने वाले से पहले अपने तीन निशान एक सीध में लगाइए।',
      },
    },
    {
      chapter: 'goal', ms: 6000,
      caption: {
        en: 'The board is a 3 by 3 grid. You play X, and X always moves first.',
        hi: 'बोर्ड में 3 गुणा 3 के खाने हैं। आप X हैं, और पहली चाल हमेशा X की होती है।',
      },
      tap: { sel: '.ttt-board', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'turn', ms: 6500,
      caption: {
        en: 'Tap any empty square to place your mark. The centre is a strong start.',
        hi: 'किसी भी खाली खाने पर टैप करके अपना निशान लगाइए। बीच का खाना अच्छी शुरुआत है।',
      },
      moves: [{ by: 'you', move: { cell: 4 }, tap: cell(4), at: 2400 }],
    },
    {
      chapter: 'turn', ms: 5500,
      caption: {
        en: 'Then your opponent places an O. Turns go back and forth until the round ends.',
        hi: 'फिर सामने वाला O लगाता है। राउंड खत्म होने तक बारी-बारी से चालें चलती हैं।',
      },
      moves: [{ by: 'asha', move: { cell: 1 }, at: 1800 }],
    },
    {
      chapter: 'block', ms: 6500,
      caption: {
        en: 'X takes a corner. Now X has two in a line through the centre and needs only the far corner.',
        hi: 'X ने कोना लिया। अब बीच से होकर X के दो निशान एक सीध में हैं, बस सामने वाला कोना बाकी है।',
      },
      moves: [{ by: 'you', move: { cell: 0 }, tap: cell(0), at: 1800 }],
      tap: cell(8),
    },
    {
      chapter: 'block', ms: 6000,
      caption: {
        en: 'Asha blocks by taking that corner. Always look for two in a row, yours and theirs.',
        hi: 'आशा ने वह कोना लेकर रास्ता रोक दिया। हमेशा देखिए कि किसके दो निशान एक सीध में हैं, आपके या उनके।',
      },
      moves: [{ by: 'asha', move: { cell: 8 }, at: 1600 }],
    },
    {
      chapter: 'win', ms: 7000,
      caption: {
        en: 'X now makes two threats at once, down the left side and across the diagonal. Only one can be blocked.',
        hi: 'अब X ने एक साथ दो खतरे बना दिए, बाईं ओर नीचे की तरफ़ और तिरछी लाइन में। सामने वाला एक ही रोक सकता है।',
      },
      moves: [{ by: 'you', move: { cell: 6 }, tap: cell(6), at: 1800 }],
    },
    {
      chapter: 'win', ms: 5000,
      caption: {
        en: 'Asha blocks the left side.',
        hi: 'आशा ने बाईं ओर वाली लाइन रोक दी।',
      },
      moves: [{ by: 'asha', move: { cell: 3 }, at: 1500 }],
    },
    {
      chapter: 'win', ms: 6500,
      caption: {
        en: 'X takes the last corner of the diagonal. Three in a row wins the round.',
        hi: 'X ने तिरछी लाइन का आखिरी कोना ले लिया। एक सीध में तीन निशान, और राउंड आपका।',
      },
      moves: [{ by: 'you', move: { cell: 2 }, tap: cell(2), at: 1800 }],
    },
    {
      chapter: 'match', ms: 8000,
      caption: {
        en: 'A full grid with no line is a draw. In a longer match the first move swaps each round, and most rounds won takes the match.',
        hi: 'सारे खाने भर जाएँ और कोई लाइन न बने तो राउंड बराबर। लंबे मैच में हर राउंड पहली चाल बदलती है, ज़्यादा राउंड जीतने वाला मैच जीतता है।',
      },
    },
    {
      chapter: 'match', ms: 5500,
      caption: {
        en: 'Watch the timer. If your time runs out, a random empty square is filled for you.',
        hi: 'समय पर नज़र रखिए। समय खत्म होने पर आपकी जगह कोई भी खाली खाना भर दिया जाता है।',
      },
    },
  ],
};
