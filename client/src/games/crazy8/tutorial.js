// Crazy Eights "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// Two players, shown from your seat. With seed 1 your hand starts 8D 2D 9C 4D 7H 8H 7S and the first card is JS.
const SUIT_ORDER = { S: 0, H: 1, C: 2, D: 3 };
const SUIT_BTN = { S: 0, H: 1, D: 2, C: 3 };
const rv = (c) => ({ J: 11, Q: 12, K: 13, A: 14 }[c.slice(0, -1)] || Number(c.slice(0, -1)));
const sortHand = (h) => h.slice().sort((a, b) => SUIT_ORDER[a.slice(-1)] - SUIT_ORDER[b.slice(-1)] || rv(a) - rv(b));

// The Board shows your hand sorted by suit then rank; this tracks it so the finger lands on the card.
let hand = ['8D', '2D', '9C', '4D', '7H', '8H', '7S'];
const mine = (card, at, suit) => {
  const i = sortHand(hand).indexOf(card);
  hand = hand.filter((c) => c !== card);
  if (suit) return { by: 'you', move: { type: 'play', card, suit }, at, tap: { sel: '.c8-suit-btn', i: SUIT_BTN[suit] } };
  return { by: 'you', move: { type: 'play', card }, at, tap: { sel: '.c8-card', i } };
};
const theirs = (card, at) => ({ by: 'asha', move: { type: 'play', card }, at });
const STOCK = { sel: '.c8-stock' };

const steps = [
  {
    chapter: 'goal', ms: 6500,
    caption: {
      en: 'Crazy Eights is a race to empty your hand. Be the first to play all of your cards.',
      hi: 'क्रेज़ी एट्स अपना हाथ खाली करने की दौड़ है। अपने सारे पत्ते सबसे पहले चल दीजिए।',
    },
  },
  {
    chapter: 'setup', ms: 7000,
    caption: {
      en: 'Everyone gets seven cards. One card is turned face up to start the pile, and the rest wait in the stock.',
      hi: 'सबको सात पत्ते मिलते हैं। एक पत्ता सीधा रखकर ढेरी शुरू होती है, और बाकी गड्डी में रहते हैं।',
    },
    tap: { sel: '.c8-discard', x: 0.5, y: 0.5 },
  },
  {
    chapter: 'turn', ms: 8500,
    caption: {
      en: 'On your turn, match the suit or the number of the top card. The top card is a spade, so play the 7 of spades. Tap it, or drag it onto the table.',
      hi: 'अपनी बारी में ऊपर वाले पत्ते से रंग या नंबर मिलाइए। ऊपर हुकुम है, इसलिए हुकुम की सत्ती चलिए। उसे छुइए, या खींचकर टेबल पर डालिए।',
    },
    moves: [mine('7S', 3000)],
  },
  {
    chapter: 'special', ms: 7500,
    caption: {
      en: 'Asha plays a 2. A 2 is a power card: the next player draws two cards, unless they answer with a 2 of their own.',
      hi: 'आशा ने 2 चला। 2 खास पत्ता है। अगले खिलाड़ी को दो पत्ते उठाने पड़ते हैं, जब तक वह अपना 2 न चल दे।',
    },
    moves: [theirs('2S', 1500)],
  },
  {
    chapter: 'special', ms: 7500,
    caption: {
      en: 'You have a 2 too, so you pass the penalty back. Now Asha faces four cards, and she draws them.',
      hi: 'आपके पास भी 2 है, इसलिए सज़ा वापस भेज दीजिए। अब आशा को चार पत्ते उठाने हैं, और उन्होंने उठा लिए।',
    },
    moves: [mine('2D', 1800), { by: 'asha', move: { type: 'draw' }, at: 4200 }],
  },
  {
    chapter: 'special', ms: 8500,
    caption: {
      en: 'An 8 is wild. Play it on anything and name the suit that must come next. Here you play the 8 of hearts and choose clubs.',
      hi: '8 जोकर की तरह है। इसे किसी भी पत्ते पर चलिए और बताइए कि आगे कौन-सा रंग चलेगा। यहाँ पान की अट्ठी चलकर चिड़ी चुनिए।',
    },
    moves: [mine('8H', 3600, 'C')],
  },
  {
    chapter: 'special', ms: 6500,
    caption: {
      en: 'Asha has to follow clubs. Queens skip the next player and aces reverse the direction.',
      hi: 'आशा को चिड़ी ही चलनी होगी। बेगम अगले खिलाड़ी की बारी छोड़ देती है और इक्का दिशा पलट देता है।',
    },
    moves: [theirs('5C', 1500)],
  },
  {
    chapter: 'turn', ms: 6500,
    caption: {
      en: 'Keep matching and playing. If you have nothing to play, tap the stock to draw a card.',
      hi: 'मिलाते और चलते रहिए। चलने को कुछ न हो तो गड्डी पर टैप करके एक पत्ता उठाइए।',
    },
    moves: [mine('9C', 1600)],
    tap: STOCK,
  },
  {
    chapter: 'turn', ms: 6500,
    caption: {
      en: 'Asha matches the nine with a nine of hearts, so hearts are in force. You answer with your 7 of hearts.',
      hi: 'आशा ने नौ से नौ मिलाकर पान का नौ चला, अब पान चलेगा। आप पान की सत्ती से जवाब दीजिए।',
    },
    moves: [theirs('9H', 1500), mine('7H', 3500)],
  },
  {
    chapter: 'win', ms: 7500,
    caption: {
      en: 'Asha plays a heart. Your last two cards are a wild 8 and the 4 of diamonds.',
      hi: 'आशा ने पान चला। आपके आखिरी दो पत्ते जोकर वाली अट्ठी और ईंट का चौका हैं।',
    },
    moves: [theirs('4H', 1800)],
  },
  {
    chapter: 'win', ms: 7500,
    caption: {
      en: 'Play the 8 and call diamonds. Asha has none, so she draws a card and her turn ends.',
      hi: 'अट्ठी चलकर ईंट बोलिए। आशा के पास ईंट नहीं है, इसलिए वह पत्ता उठाती हैं और उनकी बारी खत्म हो जाती है।',
    },
    moves: [mine('8D', 1600, 'D'), { by: 'asha', move: { type: 'draw' }, at: 4200 }],
  },
  {
    chapter: 'win', ms: 7000,
    caption: {
      en: 'Now play your last card, the 4 of diamonds. An empty hand wins the round, and the other hands are counted as points.',
      hi: 'अब अपना आखिरी पत्ता, ईंट का चौका, चलिए। हाथ खाली होते ही राउंड आपका, और बाकी हाथों के अंक गिने जाते हैं।',
    },
    moves: [mine('4D', 2000)],
  },
];

export default {
  seed: 1,
  options: { rounds: 1, turnTime: 30, power: 1 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'setup', title: { en: 'The deal', hi: 'पत्ते बाँटना' } },
    { id: 'turn', title: { en: 'A turn', hi: 'एक बारी' } },
    { id: 'special', title: { en: 'Power cards and 8s', hi: 'खास पत्ते और 8' } },
    { id: 'win', title: { en: 'Winning', hi: 'जीत' } },
  ],
  steps,
};
