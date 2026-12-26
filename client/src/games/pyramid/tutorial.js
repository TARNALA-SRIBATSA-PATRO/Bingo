// Pyramid "how to play" video, replayed through the real rules.
const card = (id) => ({ sel: `.sol-card[data-key="c:${id}"]` });
const pile = (id) => ({ sel: `.sol-slot[data-pile="${id}"]` });
const mv = (from, to, c, at, n = 1) => ({ by: 'you', move: { type: 'move', from, to, n }, tap: card(c), at });
const draw = (at) => ({ by: 'you', move: { type: 'draw' }, tap: pile('s'), at });

export default {
  seed: 1,
  options: { passes: 3 },
  players: [{ id: 'you', name: { en: 'You', hi: 'आप' } }],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'pairs', title: { en: 'Pairs of thirteen', hi: 'तेरह की जोड़ी' } },
    { id: 'stock', title: { en: 'The stock', hi: 'गड्डी' } },
    { id: 'win', title: { en: 'Winning', hi: 'जीत' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 6500,
      caption: {
        en: 'Clear all 28 cards of the pyramid. Only cards with nothing lying on them can be taken.',
        hi: 'पिरामिड के सारे 28 पत्ते हटाइए। सिर्फ वे पत्ते हट सकते हैं जिन पर कोई पत्ता न रखा हो।',
      },
      tap: pile('p24'),
    },
    {
      chapter: 'pairs', ms: 6500,
      caption: {
        en: 'Pairs add to 13. Jack counts 11 and Queen 12. A King is 13 and goes on its own.',
        hi: 'जोड़ी का जोड़ 13 होना चाहिए। गुलाम 11 और बेगम 12 है। बादशाह 13 है और अकेला हटता है।',
      },
      moves: [mv('p23', 'f0', 'KS', 3200)],
    },
    {
      chapter: 'pairs', ms: 7000,
      caption: {
        en: 'Tap one card, then its partner. A 7 and a 6 make 13.',
        hi: 'पहले एक पत्ते पर टैप कीजिए, फिर उसके जोड़ीदार पर। सत्ती और छक्की का जोड़ 13 है।',
      },
      moves: [mv('p21', 'p26', '7H', 2600)],
    },
    {
      chapter: 'pairs', ms: 7500,
      caption: {
        en: 'An Ace pairs with a Queen. Taking pairs uncovers the row above, where a 4 and a 9 are waiting.',
        hi: 'इक्का बेगम के साथ जाता है। जोड़ियाँ हटाने से ऊपर की कतार खुलती है, जहाँ चौकी और नहली तैयार हैं।',
      },
      moves: [mv('p22', 'p25', 'AD', 2000), mv('p15', 'p19', '4C', 4800)],
    },
    {
      chapter: 'stock', ms: 7500,
      caption: {
        en: 'Tap the stock to turn a card. The Jack on the waste pairs with the 2 in the pyramid.',
        hi: 'गड्डी पर टैप करके पत्ता पलटिए। खुली ढेरी का गुलाम पिरामिड की दुक्की के साथ जाता है।',
      },
      moves: [draw(1800), mv('w', 'p16', 'JD', 4200)],
    },
    {
      chapter: 'stock', ms: 7500,
      caption: {
        en: 'A King from the stock goes straight off. The Queen pairs with the Ace.',
        hi: 'गड्डी से निकला बादशाह सीधा हट जाता है। बेगम इक्के के साथ जाती है।',
      },
      moves: [draw(1000), mv('w', 'f0', 'KH', 2400), draw(4000), mv('w', 'p24', 'QH', 5800)],
    },
    {
      chapter: 'win', ms: 6500,
      caption: {
        en: 'The stock can be gone through once or three times. Undo and Hint are always there.',
        hi: 'गड्डी एक या तीन बार देख सकते हैं। वापस और सुझाव हमेशा मौजूद हैं।',
      },
    },
    {
      chapter: 'win', ms: 7000,
      caption: {
        en: 'Race up to three friends on the same deal. The first to clear wins, otherwise the best score when time runs out.',
        hi: 'एक ही बाज़ी पर तीन दोस्तों तक से दौड़ लगाइए। जो पहले पिरामिड साफ़ करे वह जीते, वरना समय खत्म होने पर सबसे अच्छे अंक वाला।',
      },
    },
  ],
};
