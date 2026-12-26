// FreeCell "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// Seed 3: every card is dealt face up into eight columns; four free cells and four foundations sit on top.
const card = (id) => ({ sel: `.sol-card[data-key="c:${id}"]` });
const pile = (id) => ({ sel: `.sol-slot[data-pile="${id}"]` });
const mv = (from, to, n, c, at) => ({ by: 'you', move: { type: 'move', from, to, n }, tap: card(c), at });

export default {
  seed: 3,
  options: {},
  players: [{ id: 'you', name: { en: 'You', hi: 'आप' } }],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'cells', title: { en: 'Free cells', hi: 'खाली खाने' } },
    { id: 'build', title: { en: 'Building columns', hi: 'कॉलम जमाना' } },
    { id: 'runs', title: { en: 'Moving runs', hi: 'कतार हटाना' } },
    { id: 'win', title: { en: 'Winning and racing', hi: 'जीत और दौड़' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 7000,
      caption: {
        en: 'FreeCell is played alone, and every card is face up. Move all 52 cards to the foundations, each suit from Ace up to King.',
        hi: 'फ्रीसेल अकेले खेला जाता है और सारे पत्ते खुले होते हैं। सारे 52 पत्ते घरों में पहुँचाइए, हर रंग इक्के से बादशाह तक।',
      },
      tap: pile('f0'),
    },
    {
      chapter: 'cells', ms: 7500,
      caption: {
        en: 'The four free cells each hold one card. Park the 8 of clubs there, and the Aces under it go home by themselves.',
        hi: 'चार खाली खानों में एक-एक पत्ता रखा जा सकता है। चिड़ी की अट्ठी वहाँ रखिए, नीचे के इक्के खुद घर चले जाते हैं।',
      },
      tap: pile('c0'),
      moves: [mv('t7', 'c0', 1, '8C', 2800)],
    },
    {
      chapter: 'build', ms: 7000,
      caption: {
        en: 'Build down in alternate colours. The red 9 goes on the black 10, then the black Queen on the red King.',
        hi: 'उल्टे क्रम में बदलते रंग से जमाइए। लाल नहली काले दहले पर, फिर काली बेगम लाल बादशाह पर।',
      },
      moves: [mv('t6', 't1', 1, '9H', 2200), mv('t6', 't3', 1, 'QC', 4600)],
    },
    {
      chapter: 'build', ms: 6500,
      caption: {
        en: 'The black 8 goes on the red 9, and the Ace of clubs is free to go home.',
        hi: 'काली अट्ठी लाल नहली पर जाती है, और चिड़ी का इक्का घर जा सकता है।',
      },
      moves: [mv('t6', 't1', 1, '8S', 2600)],
    },
    {
      chapter: 'build', ms: 7000,
      caption: {
        en: 'Keep building. The black 9 goes on the red 10, and the red Jack on the black Queen.',
        hi: 'जमाते रहिए। काली नहली लाल दहले पर, और लाल गुलाम काली बेगम पर।',
      },
      moves: [mv('t2', 't7', 1, '9S', 2200), mv('t2', 't3', 1, 'JD', 4600)],
    },
    {
      chapter: 'runs', ms: 8000,
      caption: {
        en: 'An ordered run moves together when there are enough free cells. Drag it, or tap its first card. Three cards go on the Jack.',
        hi: 'खाली खाने हों तो क्रम में लगी कतार एक साथ हटती है। उसे खींचिए, या पहले पत्ते पर टैप कीजिए। तीन पत्ते गुलाम पर जाते हैं।',
      },
      moves: [{ by: 'you', move: { type: 'move', from: 't1', to: 't3', n: 3 }, tap: { ...card('10S'), to: card('JD') }, at: 3400 }],
    },
    {
      chapter: 'win', ms: 7000,
      caption: {
        en: 'Almost every deal can be won with careful planning. Undo and Hint are always there.',
        hi: 'सोच-समझकर खेलें तो लगभग हर बाज़ी जीती जा सकती है। वापस और सुझाव हमेशा मौजूद हैं।',
      },
    },
    {
      chapter: 'win', ms: 7500,
      caption: {
        en: 'Race up to three friends on the same deal. The first to clear wins, otherwise the best score when time runs out.',
        hi: 'एक ही बाज़ी पर तीन दोस्तों तक से दौड़ लगाइए। जो पहले मेज़ साफ़ करे वह जीते, वरना समय खत्म होने पर सबसे अच्छे अंक वाला।',
      },
    },
  ],
};
