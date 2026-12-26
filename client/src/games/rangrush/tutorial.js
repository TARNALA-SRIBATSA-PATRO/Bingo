// Rang Rush "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// Two players, shown from your seat. With seed 55 the first card is Rose 6, your hand is
// PD RH M4 R1 R1 R5 W and Asha holds LS L2 MD P5 M5 P7 M3.
const ORDER = { M: 0, P: 1, R: 2, L: 3 };
const FACES = '123456789SUDH';
const isWild = (c) => c === 'W' || c === 'T';
const sortHand = (cards) => cards.slice().sort((a, b) => {
  if (isWild(a) || isWild(b)) return isWild(a) - isWild(b) || (a < b ? 1 : a > b ? -1 : 0);
  return ORDER[a[0]] - ORDER[b[0]] || FACES.indexOf(a[1]) - FACES.indexOf(b[1]);
});

// The board shows your hand sorted; this tracks it so the finger lands on the right card.
let hand = ['PD', 'RH', 'M4', 'R1', 'R1', 'R5', 'W'];
const mine = (card, at, extra = {}) => {
  const i = sortHand(hand).indexOf(card);
  hand.splice(hand.indexOf(card), 1);
  return { by: 'you', move: { type: 'play', card, ...extra }, at, tap: { sel: '.rr-cardbtn', i } };
};
const theirs = (card, at) => ({ by: 'asha', move: { type: 'play', card }, at });
const ashaDraws = (at) => ({ by: 'asha', move: { type: 'draw' }, at });

const steps = [
  {
    chapter: 'goal', ms: 6500,
    caption: {
      en: 'Rang Rush is a race to empty your hand. Match colours, block attacks, and be the first with no cards left.',
      hi: 'रंग रश हाथ खाली करने की दौड़ है। रंग मिलाइए, हमलों को रोकिए, और सबसे पहले सारे पत्ते खत्म कीजिए।',
    },
  },
  {
    chapter: 'setup', ms: 7000,
    caption: {
      en: 'Everyone gets seven cards. There are four colours: marigold, peacock, rose and leaf. A number card starts the pile.',
      hi: 'सबको सात पत्ते मिलते हैं। चार रंग हैं: गेंदा, मोर, गुलाब और पत्ती। ढेरी एक अंक वाले पत्ते से शुरू होती है।',
    },
    tap: { sel: '.rr-discard', x: 0.5, y: 0.5 },
  },
  {
    chapter: 'turn', ms: 6500,
    caption: {
      en: 'Play a card of the same colour or the same number. The top card is Rose 6, so play your Rose 5.',
      hi: 'उसी रंग या उसी अंक का पत्ता चलिए। ऊपर गुलाब 6 है, तो अपना गुलाब 5 चलिए।',
    },
    moves: [mine('R5', 3000)],
  },
  {
    chapter: 'turn', ms: 6500,
    caption: {
      en: 'Asha matches the number with Marigold 5, so marigold is now in play. You follow with Marigold 4.',
      hi: 'आशा ने अंक मिलाकर गेंदा 5 चला, अब गेंदा चालू है। आप गेंदा 4 से जवाब दीजिए।',
    },
    moves: [theirs('M5', 1400), mine('M4', 4200)],
  },
  {
    chapter: 'special', ms: 6500,
    caption: {
      en: 'Asha plays a +2. If nothing stops it, you draw two cards and lose your turn.',
      hi: 'आशा ने +2 चला। अगर इसे कुछ न रोके, तो आपको दो पत्ते उठाने होंगे और बारी भी जाएगी।',
    },
    moves: [theirs('MD', 1600)],
  },
  {
    chapter: 'special', ms: 8000,
    caption: {
      en: 'A Dhaal is a shield. Play any Dhaal to block a +2 or a Toofan, whatever its colour. Asha has no rose card, so she draws.',
      hi: 'ढाल बचाव का पत्ता है। कोई भी ढाल चलकर +2 या तूफ़ान रोकिए, रंग चाहे जो हो। आशा के पास गुलाब नहीं, तो वह पत्ता उठाती हैं।',
    },
    moves: [mine('RH', 2600), ashaDraws(5200)],
  },
  {
    chapter: 'special', ms: 7000,
    caption: {
      en: 'Ruko skips the next player and Ulta turns the direction round. With stacking on, a +2 can be passed on with another.',
      hi: 'रुको अगले खिलाड़ी की बारी छुड़ाता है और उल्टा दिशा पलट देता है। स्टैकिंग चालू हो तो +2 पर +2 चलकर सज़ा आगे भेज सकते हैं।',
    },
    moves: [mine('R1', 2200), ashaDraws(4600)],
  },
  {
    chapter: 'special', ms: 5500,
    caption: {
      en: 'Your second Rose 1 goes down. Asha still has no rose and draws again.',
      hi: 'आपका दूसरा गुलाब 1 भी चल गया। आशा के पास अब भी गुलाब नहीं, वह फिर पत्ता उठाती हैं।',
    },
    moves: [mine('R1', 1800), ashaDraws(4000)],
  },
  {
    chapter: 'last', ms: 8000,
    caption: {
      en: 'Two cards left. Press the Last card key first, then play. Rang Badlo is wild: play it on anything and pick peacock.',
      hi: 'दो पत्ते बचे हैं। पहले आखिरी पत्ता दबाइए, फिर चलिए। रंग बदलो जोकर है: किसी पर भी चलिए और मोर चुनिए।',
    },
    tap: { sel: '.rr-last' },
    moves: [mine('W', 5600, { color: 'P', call: true })],
  },
  {
    chapter: 'last', ms: 7500,
    caption: {
      en: 'If you forget to call, anyone can catch you, and the next move catches you anyway: you draw two.',
      hi: 'बोलना भूल गए तो कोई भी आपको पकड़ सकता है, और अगली चाल पर तो पकड़े ही जाएँगे: दो पत्ते उठाने होंगे।',
    },
    moves: [theirs('P7', 2200)],
  },
  {
    chapter: 'win', ms: 8000,
    caption: {
      en: 'Play your last card, the Peacock +2. You win the round, and Asha still draws two before the cards are counted.',
      hi: 'अपना आखिरी पत्ता, मोर +2, चलिए। राउंड आपका, और गिनती से पहले आशा को दो पत्ते फिर भी उठाने होंगे।',
    },
    moves: [mine('PD', 2000)],
  },
  {
    chapter: 'win', ms: 7000,
    caption: {
      en: 'The winner scores every card left in the other hands. Numbers count their value, action cards 20, wilds 40 and 50.',
      hi: 'जीतने वाले को बाकी हाथों के सारे पत्तों के अंक मिलते हैं। अंक वाले पत्ते जितने छपे हैं, खास पत्ते 20, जोकर 40 और 50।',
    },
  },
];

export default {
  seed: 55,
  options: { target: 0, stacking: 1, turnTime: 30 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'setup', title: { en: 'The deal', hi: 'पत्ते बाँटना' } },
    { id: 'turn', title: { en: 'A turn', hi: 'एक बारी' } },
    { id: 'special', title: { en: 'Action cards and the shield', hi: 'खास पत्ते और ढाल' } },
    { id: 'last', title: { en: 'Last card', hi: 'आखिरी पत्ता' } },
    { id: 'win', title: { en: 'Winning', hi: 'जीत' } },
  ],
  steps,
};
