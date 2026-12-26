// Gadha "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// Shown from your seat. Seed 86 deals (rules order, sorted spades, hearts, clubs, diamonds):
//   you:   3S 4S AS 2H 4H 5H KH 5C 7C JC QC 2D AD
//   asha:  7S 8S 10S QS KS 7H 9H 10H JH 6C 10C 7D 8D
//   ravi:  6S 9S JS 3C 4C 8C 9C KC 4D 5D 6D 9D QD   (no hearts)
//   meera: 2S 5S 3H 6H 8H QH AH 2C AC 3D 10D JD KD
// Cards in the hand are `.gd-card` buttons in hand order, so the index is the card's place in the hand.
const card = (i) => ({ sel: '.gd-card', i });
const play = (by, c, at, idx) => ({ by, move: { type: 'play', card: c }, at, ...(idx !== undefined ? { tap: card(idx) } : {}) });
const tick = (at) => ({ tick: true, at });

export default {
  seed: 86,
  options: { rounds: 3, turnSeconds: 30 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
    { id: 'ravi', name: { en: 'Ravi', hi: 'रवि' }, isBot: true },
    { id: 'meera', name: { en: 'Meera', hi: 'मीरा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'start', title: { en: 'The first card', hi: 'पहला पत्ता' } },
    { id: 'follow', title: { en: 'Following suit', hi: 'रंग मिलाना' } },
    { id: 'thulla', title: { en: 'The thulla', hi: 'थुल्ला' } },
    { id: 'safe', title: { en: 'Safe and the Gadha', hi: 'बचना और गधा' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 8000,
      caption: {
        en: 'Gadha is for three to six players. Get rid of all your cards. The last player still holding cards is the Gadha.',
        hi: 'गधा तीन से छह लोगों का खेल है। अपने सारे पत्ते खत्म कीजिए। आखिर में जिसके पास पत्ते बचें, वही गधा है।',
      },
    },
    {
      chapter: 'goal', ms: 7000,
      caption: {
        en: 'The whole deck is dealt. You hold the ace of spades, so you start the round with it.',
        hi: 'पूरी गड्डी बाँटी जाती है। हुकुम का इक्का आपके पास है, इसलिए राउंड आप उसी से शुरू करेंगे।',
      },
      tap: { sel: '.gd-hand', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'start', ms: 8000,
      caption: {
        en: 'Tap the ace of spades once to lift it, then tap it again to play. You can also drag a card onto the table.',
        hi: 'हुकुम के इक्के को एक बार छूकर उठाइए, फिर चलने के लिए दोबारा छुइए। पत्ते को खींचकर टेबल पर भी डाल सकते हैं।',
      },
      moves: [play('you', 'AS', 3000, 2)],
    },
    {
      chapter: 'follow', ms: 9000,
      caption: {
        en: 'Everyone must follow the suit that was led. Asha gets rid of the king of spades early, while it is still safe.',
        hi: 'सबको चला हुआ रंग ही डालना होता है। आशा ने हुकुम का बादशाह जल्दी निकाल दिया, जब तक यह सुरक्षित है।',
      },
      moves: [play('asha', 'KS', 1600), play('ravi', 'JS', 3400), play('meera', '5S', 5200)],
    },
    {
      chapter: 'follow', ms: 8000,
      caption: {
        en: 'Everyone followed, so the trick is set aside and out of play. Your ace was the highest, so you lead again.',
        hi: 'सबने रंग मिलाया, इसलिए यह हाथ अलग रख दिया गया, खेल से बाहर। आपका इक्का सबसे बड़ा था, इसलिए अगली चाल फिर आपकी।',
      },
      moves: [tick(2200)],
    },
    {
      chapter: 'follow', ms: 9000,
      caption: {
        en: 'Play your high cards early, while everyone still has the suit. You lead the ace of diamonds.',
        hi: 'बड़े पत्ते जल्दी चलिए, जब तक सबके पास वह रंग है। आप ईंट का इक्का चलते हैं।',
      },
      moves: [play('you', 'AD', 2800, 11), play('asha', '8D', 4400), play('ravi', 'QD', 5800), play('meera', 'KD', 7200)],
    },
    {
      chapter: 'thulla', ms: 8000,
      caption: {
        en: 'Set aside again. Now lead a low card, so that someone else is likely to play higher than you.',
        hi: 'यह हाथ भी अलग हुआ। अब छोटा पत्ता चलिए, ताकि कोई और आपसे बड़ा पत्ता डाले।',
      },
      moves: [tick(1200), play('you', '2H', 5000, 2)],
    },
    {
      chapter: 'thulla', ms: 9000,
      caption: {
        en: 'Asha plays the jack of hearts. Ravi has no hearts and cuts with any card. That is a thulla, and the trick stops at once.',
        hi: 'आशा ने पान का गुलाम डाला। रवि के पास पान नहीं है, तो कोई भी पत्ता डाला। यही थुल्ला है, हाथ वहीं रुक जाता है।',
      },
      moves: [play('asha', 'JH', 1600), play('ravi', 'KC', 4200)],
    },
    {
      chapter: 'thulla', ms: 8500,
      caption: {
        en: 'Asha played the highest heart, so Asha picks up all three cards and leads next. Your low card kept you clear.',
        hi: 'सबसे बड़ा पान आशा का था, इसलिए तीनों पत्ते आशा उठाती हैं और अगली चाल चलती हैं। आपका छोटा पत्ता आपको बचा गया।',
      },
      moves: [tick(2200)],
    },
    {
      chapter: 'safe', ms: 8500,
      caption: {
        en: 'When your hand is empty you are safe. The last player still holding cards is the Gadha and gets a gadha point.',
        hi: 'पत्ते खत्म होते ही आप बच गए। आखिर में जिसके पास पत्ते बचें, वह गधा बनता है और उसे एक गधा अंक मिलता है।',
      },
      tap: { sel: '.gd-pile', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'safe', ms: 7500,
      caption: {
        en: 'After the last round the fewest gadha points win. If time runs out on your turn, a card is played for you.',
        hi: 'आखिरी राउंड के बाद सबसे कम गधा अंक वाला जीतता है। आपकी बारी में समय खत्म हुआ तो पत्ता अपने आप चल दिया जाता है।',
      },
    },
  ],
};
