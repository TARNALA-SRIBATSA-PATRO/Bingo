// Indian Rummy "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// Two players, one deal, shown from your seat. With seed 1 your hand starts: 5S 10S QS KS QH AH 4C 5C 8C AC 6D 7D QD,
// the wild card is 9S (every 9 is a joker) and the open pile starts with JH. Asha later throws 8D, which finishes
// your 6D 7D 8D sequence.
const STOCK = { sel: '.rm-pile-stock' };
const OPEN = { sel: '.rm-pile-open' };
const DISCARD = { sel: '.rm-btn.is-main' };
const draw = (by, from, at, tap) => ({ by, move: { type: 'draw', from }, at, ...(tap ? { tap } : {}) });
const discard = (by, card, at, tap) => ({ by, move: { type: 'discard', card }, at, ...(tap ? { tap } : {}) });

export default {
  seed: 1,
  options: { variant: 'points', turnTime: 45 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'setup', title: { en: 'The wild card', hi: 'वाइल्ड कार्ड' } },
    { id: 'turn', title: { en: 'A turn', hi: 'एक बारी' } },
    { id: 'melds', title: { en: 'Sequences and sets', hi: 'सीक्वेंस और सेट' } },
    { id: 'win', title: { en: 'Declaring', hi: 'डिक्लेयर करना' } },
    { id: 'tips', title: { en: 'Beginner tips', hi: 'शुरुआती सुझाव' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 7000,
      caption: {
        en: 'Indian Rummy uses 13 cards. Arrange all of them into sequences and sets, and be the first to declare.',
        hi: 'इंडियन रमी में 13 पत्ते मिलते हैं। सबको सीक्वेंस और सेट में सजाइए, और सबसे पहले डिक्लेयर कीजिए।',
      },
    },
    {
      chapter: 'setup', ms: 7500,
      caption: {
        en: 'One card is turned face up. Every card of that rank, and the printed joker, is a wild joker that can stand in for any card.',
        hi: 'एक पत्ता सीधा रखा जाता है। उसी नंबर के सारे पत्ते और छपा हुआ जोकर वाइल्ड जोकर होते हैं, जो किसी भी पत्ते की जगह चल जाते हैं।',
      },
      tap: { sel: '.rm-wild-card', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'turn', ms: 7000,
      caption: {
        en: 'Each turn is two steps. First draw a card, either from the closed stock pile or from the top of the open pile.',
        hi: 'हर बारी में दो काम होते हैं। पहले एक पत्ता उठाइए, बंद गड्डी से या खुली ढेरी के ऊपर से।',
      },
      moves: [draw('you', 'stock', 2800, STOCK)],
    },
    {
      chapter: 'turn', ms: 7000,
      caption: {
        en: 'Then discard one card you do not need. The 8 of clubs does not fit anywhere in your hand, so select it and tap Discard.',
        hi: 'फिर एक बेकार पत्ता फेंक दीजिए। क्लब की अट्ठी आपके किसी काम की नहीं, उसे चुनिए और फेंकिए पर टैप कीजिए।',
      },
      moves: [discard('you', '8C', 3200, DISCARD)],
    },
    {
      chapter: 'turn', ms: 7000,
      caption: {
        en: 'Asha draws from the stock and throws the 8 of diamonds onto the open pile.',
        hi: 'आशा ने गड्डी से पत्ता उठाया और ईंट की अट्ठी खुली ढेरी पर फेंक दी।',
      },
      moves: [draw('asha', 'stock', 1400), discard('asha', '8D', 3200)],
    },
    {
      chapter: 'melds', ms: 7500,
      caption: {
        en: 'You hold the 6 and 7 of diamonds, so take the open 8 of diamonds. That makes three in a row of one suit, a sequence.',
        hi: 'आपके पास ईंट की छक्की और सत्ती है, इसलिए खुली अट्ठी उठा लीजिए। एक ही रंग के तीन पत्ते क्रम में, यानी सीक्वेंस।',
      },
      moves: [draw('you', 'discard', 3000, OPEN)],
    },
    {
      chapter: 'melds', ms: 7500,
      caption: {
        en: 'A card taken from the open pile cannot be thrown back that turn, so discard the 6 of hearts you drew earlier.',
        hi: 'खुली ढेरी से उठाया पत्ता उसी बारी में वापस नहीं फेंक सकते, इसलिए पहले उठाई पान की छक्की फेंक दीजिए।',
      },
      moves: [discard('you', '6H', 3000, DISCARD)],
    },
    {
      chapter: 'melds', ms: 8500,
      caption: {
        en: 'A sequence is three or more cards in order in one suit. A set is three or four cards of one rank in different suits. Jokers can fill gaps.',
        hi: 'सीक्वेंस एक ही रंग के क्रम में तीन या ज़्यादा पत्ते हैं। सेट एक ही नंबर के अलग-अलग रंग के तीन या चार पत्ते हैं। जोकर खाली जगह भर देते हैं।',
      },
    },
    {
      chapter: 'win', ms: 9000,
      caption: {
        en: 'To win, group all 13 cards. You need at least two sequences, and at least one of them must be pure, with no jokers.',
        hi: 'जीतने के लिए सारे 13 पत्ते सजाइए। कम से कम दो सीक्वेंस चाहिए, और उनमें एक शुद्ध हो, यानी बिना जोकर के।',
      },
    },
    {
      chapter: 'win', ms: 8500,
      caption: {
        en: 'Then discard your last card by tapping Declare. A correct hand scores 0. A wrong declare costs 80 points.',
        hi: 'फिर आखिरी पत्ता डिक्लेयर पर टैप करके फेंकिए। सही हाथ के 0 अंक होते हैं। गलत डिक्लेयर पर 80 अंक कटते हैं।',
      },
    },
    {
      chapter: 'win', ms: 7500,
      caption: {
        en: 'Everyone else counts the cards left outside their groups, and lower is better. You can also drop early for 20 points.',
        hi: 'बाकी सब अपने समूह से बाहर बचे पत्तों के अंक गिनते हैं, और कम अंक बेहतर हैं। आप शुरू में ही 20 अंक देकर खेल छोड़ भी सकते हैं।',
      },
    },
    {
      chapter: 'tips', ms: 7500,
      caption: {
        en: 'Tip: build your pure sequence first. Without it every card counts against you, even if the rest of your hand is grouped.',
        hi: 'सुझाव: सबसे पहले प्योर सीक्वेंस बनाइए। उसके बिना हर पत्ता गिना जाता है, चाहे बाकी हाथ सजा हो।',
      },
    },
    {
      chapter: 'tips', ms: 7500,
      caption: {
        en: 'Tip: throw high loose cards early. Drag cards to group them, or tap Auto group to see the best arrangement.',
        hi: 'सुझाव: बड़े अकेले पत्ते जल्दी फेंकिए। पत्तों को खींचकर ग्रुप बनाइए, या सबसे अच्छी जमावट के लिए अपने आप ग्रुप पर टैप कीजिए।',
      },
    },
  ],
};
