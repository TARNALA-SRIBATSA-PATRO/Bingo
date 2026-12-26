// Hearts "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// Shown from your seat, seed 7. Your dealt hand: 10S JS 5H 6H QH 2C 3C 8C 10C KC 2D 5D 9D.
// Cards are `.tt-card` buttons in hand order, so the index is the card's place in the hand.
const card = (i) => ({ sel: '.tt-card', i });
const play = (by, c, at, idx) => ({ by, move: { type: 'play', card: c }, at, ...(idx !== undefined ? { tap: card(idx) } : {}) });
const pass = (by, cards, at, tap) => ({ by, move: { type: 'pass', cards }, at, ...(tap ? { tap } : {}) });
const tick = (at) => ({ tick: true, at });

export default {
  seed: 7,
  options: { target: 100, turnSeconds: 30 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
    { id: 'ravi', name: { en: 'Ravi', hi: 'रवि' }, isBot: true },
    { id: 'meera', name: { en: 'Meera', hi: 'मीरा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'pass', title: { en: 'Passing cards', hi: 'पत्ते आगे देना' } },
    { id: 'play', title: { en: 'Playing a trick', hi: 'एक हाथ खेलना' } },
    { id: 'points', title: { en: 'Points', hi: 'अंक' } },
    { id: 'end', title: { en: 'Winning', hi: 'जीत' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 7000,
      caption: {
        en: 'In Hearts you try to score as little as possible. Hearts and the queen of spades give points.',
        hi: 'हार्ट्स में कोशिश होती है कि कम से कम अंक मिलें। पान के पत्ते और हुकुम की बेगम अंक देते हैं।',
      },
    },
    {
      chapter: 'pass', ms: 7500,
      caption: {
        en: 'First everyone passes three cards, without seeing what others give. This time they go to the left.',
        hi: 'पहले सब तीन पत्ते आगे देते हैं, बिना देखे कि बाकी क्या दे रहे हैं। इस बार पत्ते बाईं ओर जाते हैं।',
      },
      tap: card(9),
    },
    {
      chapter: 'pass', ms: 7500,
      caption: {
        en: 'Give away risky high cards. Here you pass the king of clubs, the queen of hearts and the nine of diamonds.',
        hi: 'खतरे वाले बड़े पत्ते निकाल दीजिए। यहाँ आप चिड़ी का बादशाह, पान की बेगम और ईंट का नौ देते हैं।',
      },
      moves: [
        pass('you', ['KC', 'QH', '9D'], 2600, { sel: '.tt-pass' }),
        pass('asha', ['KS', 'AS', 'AD'], 3400),
        pass('ravi', ['KD', 'JD', '8D'], 4200),
        pass('meera', ['QS', 'JC', 'AH'], 5000),
      ],
    },
    {
      chapter: 'play', ms: 9000,
      caption: {
        en: 'Whoever holds the two of clubs starts. You have it, so lead it. Tap once to lift, again to play. You can also drag a card onto the table.',
        hi: 'जिसके पास चिड़ी की दुग्गी है वही शुरू करता है। वह आपके पास है, उसे चलिए। पहली टैप से उठाइए, दूसरी से चलिए। पत्ते को खींचकर टेबल पर भी डाल सकते हैं।',
      },
      moves: [play('you', '2C', 3000, 6)],
    },
    {
      chapter: 'play', ms: 7500,
      caption: {
        en: 'Everyone follows clubs. The highest card of the led suit takes the trick, so Meera wins it.',
        hi: 'सब चिड़ी डालते हैं। चले हुए रंग का सबसे बड़ा पत्ता हाथ लेता है, इसलिए हाथ मीरा का।',
      },
      moves: [play('asha', '6C', 1100), play('ravi', '5C', 2400), play('meera', '7C', 3700), tick(5600)],
    },
    {
      chapter: 'play', ms: 7500,
      caption: {
        en: 'The winner leads next. Meera leads a spade. Follow suit whenever you can.',
        hi: 'हाथ जीतने वाला अगली चाल चलता है। मीरा हुकुम चलती है। रंग हो तो वही डालना होता है।',
      },
      moves: [play('meera', '8S', 1300), play('you', 'JS', 3400, 1), play('asha', '4S', 4600), play('ravi', '9S', 5600), tick(7000)],
    },
    {
      chapter: 'points', ms: 8000,
      caption: {
        en: 'No points on the first trick, and hearts cannot be led until a heart has been thrown on another suit.',
        hi: 'पहले हाथ में अंक वाले पत्ते नहीं डालते, और जब तक किसी दूसरे रंग पर पान न गिरे, पान से चाल नहीं चलते।',
      },
      moves: [play('you', '2D', 2000, 9), play('asha', '9D', 3300), play('ravi', '4D', 4400), play('meera', '8D', 5500), tick(7000)],
    },
    {
      chapter: 'points', ms: 8000,
      caption: {
        en: 'Each heart you take is 1 point and the queen of spades is 13. Void in a suit? Drop them on others.',
        hi: 'हर पान 1 अंक और हुकुम की बेगम 13 अंक। कोई रंग खत्म हो जाए तो ये पत्ते दूसरों पर डाल दीजिए।',
      },
    },
    {
      chapter: 'end', ms: 8000,
      caption: {
        en: 'Take all 26 points and you shoot the moon: you score nothing and everyone else gets 26.',
        hi: 'पूरे 26 अंक ले लिए तो चाँद मार लिया: आपको कुछ नहीं, बाकी सबको 26 अंक।',
      },
    },
    {
      chapter: 'end', ms: 6500,
      caption: {
        en: 'When someone reaches 100, the lowest total wins the game.',
        hi: 'जब किसी के 100 अंक हो जाएँ, सबसे कम कुल अंक वाला खेल जीतता है।',
      },
    },
  ],
};
