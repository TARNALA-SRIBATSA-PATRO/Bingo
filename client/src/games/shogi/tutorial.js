// Shogi "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// A short real opening shows moving, capturing into the hand, a drop and promotion.
const sq = (name) => ({ sel: '.sg-sq', label: `^${name},` }); // square by its aria-label "7g, Pawn"
const hand = (p) => ({ sel: `.sg-player-bottom .sg-hand-pc[data-p="${p}"]` });
const mv = (by, from, to, at, promote) => ({
  by,
  move: promote === undefined ? { type: 'move', from, to } : { type: 'move', from, to, promote },
  at,
  ...(by === 'you' ? { tap: { ...sq(from), to: sq(to) } } : {}),
});

export default {
  seed: 5,
  setupRng: [0.1], // below 0.5 the first player (you) is Sente and moves first
  options: { time: '10+30b', impasse: 'on' },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'moves', title: { en: 'Moving pieces', hi: 'मोहरों की चाल' } },
    { id: 'hand', title: { en: 'Captures and drops', hi: 'मारना और रखना' } },
    { id: 'promo', title: { en: 'Promotion', hi: 'प्रमोशन' } },
    { id: 'rules', title: { en: 'More rules', hi: 'कुछ और नियम' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 7000,
      caption: {
        en: 'Shogi is Japanese chess for two players. Trap the other king so it cannot escape. That is checkmate.',
        hi: 'शोगी दो लोगों का जापानी शतरंज है। सामने वाले राजा को ऐसा घेरिए कि वह बच न सके। यही मात है।',
      },
      tap: sq('5a'),
    },
    {
      chapter: 'goal', ms: 7500,
      caption: {
        en: 'Pieces are wooden wedges that point at the opponent. You are Sente at the bottom and move first.',
        hi: 'मोहरे लकड़ी के नुकीले टुकड़े हैं जिनकी नोक सामने वाले की तरफ़ होती है। आप नीचे सेंते हैं और पहले चलते हैं।',
      },
      tap: sq('5i'),
    },
    {
      chapter: 'goal', ms: 7000,
      caption: {
        en: 'New to the kanji? The Letters button shows a letter and dots for the directions each piece can move.',
        hi: 'कांजी नए हैं? अक्षर वाला बटन हर मोहरे पर अक्षर और उसकी चाल की दिशाएँ बिंदुओं से दिखाता है।',
      },
      tap: { sel: '.sg-labels' },
    },
    {
      chapter: 'moves', ms: 6500,
      caption: {
        en: 'Tap a piece, then a highlighted square, or drag it. A pawn steps one square straight ahead.',
        hi: 'मोहरे पर टैप करके चमकते खाने पर टैप कीजिए, या खींचकर रखिए। प्यादा सीधा एक खाना आगे चलता है।',
      },
      moves: [mv('you', '7g', '7f', 2600)],
    },
    {
      chapter: 'moves', ms: 5500,
      caption: {
        en: 'Asha does the same. Now the two bishops face each other on the long diagonal.',
        hi: 'आशा ने भी वैसा ही किया। अब दोनों ऊँट लंबी तिरछी लाइन पर आमने-सामने हैं।',
      },
      moves: [mv('asha', '3c', '3d', 1600)],
      tap: sq('2b'),
    },
    {
      chapter: 'hand', ms: 8000,
      caption: {
        en: 'Your bishop takes Asha\'s bishop and promotes into a horse. The captured bishop now sits in your hand, below the board.',
        hi: 'आपके ऊँट ने आशा का ऊँट मारा और प्रमोट होकर और ताकतवर बन गया। मारा गया ऊँट अब बोर्ड के नीचे आपके हाथ में है।',
      },
      moves: [mv('you', '8h', '2b', 2600, true)],
      tap: hand('B'),
    },
    {
      chapter: 'hand', ms: 6500,
      caption: {
        en: 'Asha\'s silver takes back. Captured pieces change sides, so Asha also has a bishop in hand.',
        hi: 'आशा की चाँदी ने बदला लिया। मारे गए मोहरे पाला बदल लेते हैं, इसलिए आशा के हाथ में भी एक ऊँट है।',
      },
      moves: [mv('asha', '3a', '2b', 1700)],
    },
    {
      chapter: 'hand', ms: 7500,
      caption: {
        en: 'Instead of moving, you can drop a piece from your hand on any empty square. Drag the bishop to 4e.',
        hi: 'चाल चलने की जगह आप हाथ का मोहरा किसी भी खाली खाने पर रख सकते हैं। ऊँट को खींचकर 4e पर रखिए।',
      },
      moves: [{ by: 'you', move: { type: 'drop', piece: 'B', to: '4e' }, at: 2800, tap: { ...hand('B'), to: sq('4e') } }],
    },
    {
      chapter: 'hand', ms: 5000,
      caption: {
        en: 'Asha moves a pawn on the other side.',
        hi: 'आशा ने दूसरी तरफ़ का प्यादा चलाया।',
      },
      moves: [mv('asha', '8c', '8d', 1500)],
    },
    {
      chapter: 'promo', ms: 8500,
      caption: {
        en: 'The far three rows are the promotion zone. Your bishop captures on 6c and you choose to promote it.',
        hi: 'सामने की तीन पंक्तियाँ प्रमोशन का इलाक़ा हैं। आपका ऊँट 6c पर मारता है और आप उसे प्रमोट करना चुनते हैं।',
      },
      moves: [mv('you', '4e', '6c', 2800, true)],
    },
    {
      chapter: 'promo', ms: 7500,
      caption: {
        en: 'Promoted pieces turn over and show red. Pawns, lances and knights that could never move again must promote.',
        hi: 'प्रमोट हुए मोहरे पलट जाते हैं और लाल दिखते हैं। जो प्यादा, भाला या घोड़ा आगे चल ही न सके, उसे प्रमोट होना पड़ता है।',
      },
      tap: sq('6c'),
    },
    {
      chapter: 'rules', ms: 8000,
      caption: {
        en: 'Two of your unpromoted pawns may not share a file, and a dropped pawn may not give checkmate.',
        hi: 'एक कॉलम में आपके दो बिना प्रमोशन वाले प्यादे नहीं हो सकते, और रखा गया प्यादा मात नहीं दे सकता।',
      },
    },
    {
      chapter: 'rules', ms: 8000,
      caption: {
        en: 'The same position four times is a draw, but endless check loses. Watch your clock, and resign or offer a draw if you like.',
        hi: 'एक ही स्थिति चार बार आए तो बराबरी, पर लगातार शह देने वाला हारता है। अपनी घड़ी पर नज़र रखिए, चाहें तो हार मानें या बराबरी माँगें।',
      },
    },
  ],
};
