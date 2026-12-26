// Klondike "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// Seed 4 deals: 7C | . QC | . . AC | . . . KC | . . . . 2C | . . . . . 6S | . . . . . . 10H.
const card = (id) => ({ sel: `.sol-card[data-key="c:${id}"]` });
const pile = (id) => ({ sel: `.sol-slot[data-pile="${id}"]` });
const mv = (from, to, n, c, at) => ({ by: 'you', move: { type: 'move', from, to, n }, tap: card(c), at });
const draw = (at) => ({ by: 'you', move: { type: 'draw' }, tap: pile('s'), at });

export default {
  seed: 4,
  options: { draw: 1, redeals: 0 },
  players: [{ id: 'you', name: { en: 'You', hi: 'आप' } }],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'home', title: { en: 'Sending cards home', hi: 'पत्ते घर भेजना' } },
    { id: 'build', title: { en: 'Building columns', hi: 'कॉलम जमाना' } },
    { id: 'stock', title: { en: 'The stock', hi: 'गड्डी' } },
    { id: 'win', title: { en: 'Winning and racing', hi: 'जीत और दौड़' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 7000,
      caption: {
        en: 'Klondike is played alone. Move all 52 cards to the four foundations at the top, each suit from Ace up to King.',
        hi: 'क्लोंडाइक अकेले खेला जाता है। सारे 52 पत्ते ऊपर के चार घरों में पहुँचाइए, हर रंग इक्के से बादशाह तक।',
      },
      tap: pile('f0'),
    },
    {
      chapter: 'goal', ms: 6500,
      caption: {
        en: 'Seven columns are dealt. Only the top card of each is face up. The rest wait in the stock.',
        hi: 'सात कॉलम बाँटे जाते हैं। हर कॉलम का सिर्फ ऊपर वाला पत्ता खुला होता है। बाकी पत्ते गड्डी में रहते हैं।',
      },
      tap: pile('t6'),
    },
    {
      chapter: 'home', ms: 6500,
      caption: {
        en: 'An Ace is showing. Tap it and it goes home, and the card under it turns over.',
        hi: 'एक इक्का दिख रहा है। उस पर टैप कीजिए, वह घर चला जाता है और नीचे का पत्ता खुल जाता है।',
      },
      moves: [mv('t2', 'f0', 1, 'AC', 2600)],
    },
    {
      chapter: 'home', ms: 6000,
      caption: {
        en: 'The 2 of clubs follows the Ace. Each foundation grows one card at a time, in its own suit.',
        hi: 'चिड़ी की दुक्की इक्के के ऊपर जाती है। हर घर अपने ही रंग में एक-एक पत्ता बढ़ता है।',
      },
      moves: [mv('t4', 'f0', 1, '2C', 2400)],
    },
    {
      chapter: 'build', ms: 7000,
      caption: {
        en: 'On the columns, build down in alternate colours. The red 5 goes on the black 6, and another card turns over.',
        hi: 'कॉलम में उल्टे क्रम में और बदलते रंग से जमाइए। लाल पंजी काली छक्की पर जाती है, और एक और पत्ता खुलता है।',
      },
      moves: [mv('t4', 't5', 1, '5D', 2600)],
    },
    {
      chapter: 'build', ms: 7000,
      caption: {
        en: 'The black 7 goes on the red 8. That empties a column, and only a King may fill it.',
        hi: 'काली सत्ती लाल अट्ठी पर जाती है। इससे एक कॉलम खाली होता है, जिसमें सिर्फ बादशाह आ सकता है।',
      },
      moves: [mv('t0', 't2', 1, '7C', 2400), mv('t3', 't0', 1, 'KC', 5000)],
    },
    {
      chapter: 'stock', ms: 7500,
      caption: {
        en: 'Stuck on the table? Tap the stock to turn a card. A card that fits can be played from the waste.',
        hi: 'मेज़ पर कोई चाल नहीं? गड्डी पर टैप करके पत्ता पलटिए। जो पत्ता फिट हो, उसे खुली ढेरी से चलिए।',
      },
      moves: [draw(1800), draw(3400), mv('w', 't2', 1, '6H', 5800)],
    },
    {
      chapter: 'stock', ms: 7000,
      caption: {
        en: 'The Queen of hearts goes on the King, and the 9 of clubs on the 10 of hearts.',
        hi: 'पान की बेगम बादशाह पर जाती है, और चिड़ी की नहली पान के दहले पर।',
      },
      moves: [draw(1200), mv('w', 't0', 1, 'QH', 2800), draw(4200), mv('w', 't6', 1, '9C', 5800)],
    },
    {
      chapter: 'build', ms: 7500,
      caption: {
        en: 'A whole ordered run moves together. Drag it, or tap its first card. Three cards move onto the 9.',
        hi: 'क्रम में लगी पूरी कतार एक साथ हटती है। उसे खींचिए, या पहले पत्ते पर टैप कीजिए। तीन पत्ते नहली पर चले जाते हैं।',
      },
      moves: [{ by: 'you', move: { type: 'move', from: 't2', to: 't6', n: 3 }, tap: { ...card('8D'), to: card('9C') }, at: 3200 }],
    },
    {
      chapter: 'win', ms: 7500,
      caption: {
        en: 'Undo and Hint are always there. Once every card is face up, the game finishes itself.',
        hi: 'वापस और सुझाव हमेशा मौजूद हैं। सारे पत्ते खुल जाएँ तो खेल खुद पूरा हो जाता है।',
      },
      moves: [mv('t5', 't2', 2, '6S', 2400)],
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
