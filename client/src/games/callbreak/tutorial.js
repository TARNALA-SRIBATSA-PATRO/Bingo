// Call Break "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// Shown from your seat. Your hand (seed 4, dealt in rules order): 4S 8S JS AS 2H 8H 2C 3C 8C 9C QC 2D AD.
// Cards in the hand are `.cb-card` buttons in hand order, so the index is the card's place in the hand.
const card = (i) => ({ sel: '.cb-card', i });
const bidBtn = (n) => ({ sel: '.cb-bid-btn', i: n - 1 });
const bid = (by, n, at) => ({ by, move: { type: 'bid', n }, at, ...(by === 'you' ? { tap: bidBtn(n) } : {}) });
const play = (by, c, at, idx) => ({ by, move: { type: 'play', card: c }, at, ...(idx !== undefined ? { tap: card(idx) } : {}) });
const tick = (at) => ({ tick: true, at });

export default {
  seed: 4,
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
    { id: 'bid', title: { en: 'Bidding', hi: 'बोली' } },
    { id: 'play', title: { en: 'Playing a trick', hi: 'एक हाथ खेलना' } },
    { id: 'rules', title: { en: 'Following and trumps', hi: 'पत्ता मिलाना और तुरुप' } },
    { id: 'score', title: { en: 'Scoring', hi: 'अंक' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 6500,
      caption: {
        en: 'Call Break is for four players. Each round, you say how many tricks you will win, then try to win at least that many.',
        hi: 'कॉल ब्रेक चार लोगों का खेल है। हर राउंड में आप बताते हैं कि कितने हाथ जीतेंगे, फिर कम से कम उतने जीतने की कोशिश करते हैं।',
      },
    },
    {
      chapter: 'goal', ms: 6500,
      caption: {
        en: 'Everyone gets 13 cards from one deck. Spades are always the trump suit, so any spade beats the other suits.',
        hi: 'सबको एक ही गड्डी से 13 पत्ते मिलते हैं। हुकुम हमेशा तुरुप है, इसलिए कोई भी हुकुम बाकी रंगों को काट देता है।',
      },
      tap: { sel: '.cb-hand', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'bid', ms: 7000,
      caption: {
        en: 'First, bidding. Count your strong cards, like aces and high spades. You have four, so tap 4.',
        hi: 'पहले बोली। अपने मज़बूत पत्ते गिनिए, जैसे इक्के और बड़े हुकुम। आपके पास चार हैं, इसलिए 4 पर टैप कीजिए।',
      },
      moves: [bid('you', 4, 2800)],
    },
    {
      chapter: 'bid', ms: 7000,
      caption: {
        en: 'Asha, Ravi and Meera bid in turn. Bids are open for everyone to see, from 1 to 8.',
        hi: 'आशा, रवि और मीरा बारी-बारी से बोली लगाते हैं। बोलियाँ सबको दिखती हैं, 1 से 8 तक।',
      },
      moves: [bid('asha', 2, 1200), bid('ravi', 3, 2800), bid('meera', 3, 4400)],
    },
    {
      chapter: 'play', ms: 9000,
      caption: {
        en: 'Now play. You lead the first trick. Lead the ace of diamonds, the highest card in that suit. You can also drag a card onto the table.',
        hi: 'अब खेल शुरू। पहला हाथ आप चलते हैं। ईंट का इक्का चलिए, उस रंग का सबसे बड़ा पत्ता। पत्ते को खींचकर टेबल पर भी डाल सकते हैं।',
      },
      moves: [play('you', 'AD', 2600, 12)],
    },
    {
      chapter: 'play', ms: 7500,
      caption: {
        en: 'Each player puts down one card, and everyone must follow the suit that was led. The highest card wins the trick.',
        hi: 'हर खिलाड़ी एक पत्ता डालता है, और जो रंग चला गया है वही डालना ज़रूरी है। सबसे बड़ा पत्ता हाथ जीतता है।',
      },
      moves: [play('asha', '5D', 1200), play('ravi', '4D', 2700), play('meera', '3D', 4200)],
    },
    {
      chapter: 'play', ms: 6500,
      caption: {
        en: 'Your ace wins. The winner of a trick leads the next one. This time you lead the ace of spades.',
        hi: 'आपका इक्का जीत गया। हाथ जीतने वाला अगला हाथ चलता है। इस बार आप हुकुम का इक्का चलिए।',
      },
      moves: [tick(1300), play('you', 'AS', 3600, 3)],
    },
    {
      chapter: 'rules', ms: 8000,
      caption: {
        en: 'If you hold the led suit you must play it, and a higher card if you have one. Cards you cannot play are dimmed.',
        hi: 'जो रंग चला है वह आपके पास हो तो वही डालना होगा, और बड़ा पत्ता हो तो बड़ा ही। जो पत्ते नहीं चल सकते वे फीके दिखते हैं।',
      },
      moves: [play('asha', '2S', 1300), play('ravi', '9S', 2900), play('meera', '5S', 4500)],
    },
    {
      chapter: 'rules', ms: 8000,
      caption: {
        en: 'With none of the led suit you must play a spade if you have one. A spade beats every other suit, and a higher spade beats a lower one.',
        hi: 'चला हुआ रंग न हो तो हुकुम डालना ज़रूरी है, अगर हो। हुकुम हर दूसरे रंग को काटता है, और बड़ा हुकुम छोटे को।',
      },
      moves: [tick(1400)],
    },
    {
      chapter: 'score', ms: 8500,
      caption: {
        en: 'After 13 tricks, you score your bid if you made it, plus 0.1 for each extra trick. Fall short and you lose your bid.',
        hi: '13 हाथ के बाद, बोली पूरी होने पर बोली के बराबर अंक मिलते हैं, और हर ज़्यादा हाथ पर 0.1 और। बोली से कम रहे तो बोली के बराबर अंक कट जाते हैं।',
      },
    },
    {
      chapter: 'score', ms: 6000,
      caption: {
        en: 'After the last round, the highest total wins. If time runs out on your turn, a card is played for you.',
        hi: 'आखिरी राउंड के बाद सबसे ज़्यादा अंक वाला जीतता है। आपकी बारी में समय खत्म हुआ तो आपकी जगह एक पत्ता चल दिया जाता है।',
      },
    },
  ],
};
