// 29 "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// Shown from your seat; Ravi is your partner. Seed 2897 deals (you are the dealer, Asha bids first):
//   you   JC KC QC 8C | 7S 8D AD QH
//   asha  9H KH 9C 10C | JH AC 10D 9S
//   ravi  8S JD 9D 7D | 10H 10S 7C AH
//   meera JS 8H 7H KD | KS AS QD QS
// Cards in the hand are `.tn-card` buttons in hand order (spades, hearts, clubs, diamonds; J 9 A 10
// K Q 8 7 inside a suit), so the index is the card's place in the hand at that moment.
const card = (i) => ({ sel: '.tn-card', i });
const play = (by, c, at, idx) => ({ by, move: { type: 'play', card: c }, at, ...(idx !== undefined ? { tap: card(idx) } : {}) });
const bid = (by, n, at, tap) => ({ by, move: { type: 'bid', n }, at, ...(tap ? { tap } : {}) });
const pass = (by, at) => ({ by, move: { type: 'pass' }, at });
const tick = (at) => ({ tick: true, at });

export default {
  seed: 2897,
  options: { hands: 8, turnSeconds: 30, doubling: false, pair: true },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
    { id: 'ravi', name: { en: 'Ravi', hi: 'रवि' }, isBot: true },
    { id: 'meera', name: { en: 'Meera', hi: 'मीरा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'Teams', hi: 'टीमें' } },
    { id: 'cards', title: { en: 'Card order and points', hi: 'पत्तों का क्रम और अंक' } },
    { id: 'bid', title: { en: 'Bidding', hi: 'बोली' } },
    { id: 'trump', title: { en: 'The hidden trump', hi: 'छुपा तुरुप' } },
    { id: 'play', title: { en: 'Playing a trick', hi: 'एक हाथ खेलना' } },
    { id: 'reveal', title: { en: 'Asking for trump', hi: 'तुरुप खुलवाना' } },
    { id: 'pair', title: { en: 'The pair', hi: 'जोड़ी' } },
    { id: 'score', title: { en: 'Scoring', hi: 'अंक' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 5500,
      caption: {
        en: '29 is played by two teams of two. Ravi, opposite you, is your partner. Asha and Meera play against you.',
        hi: '29 दो-दो की दो टीमों में खेला जाता है। सामने बैठे रवि आपके साथी हैं। आशा और मीरा दूसरी टीम में हैं।',
      },
    },
    {
      chapter: 'cards', ms: 6500,
      caption: {
        en: 'Each suit has J 9 A 10 K Q 8 7. The jack is the highest card, then the nine, then the ace and the ten.',
        hi: 'हर रंग में J 9 A 10 K Q 8 7 होते हैं। गुलाम सबसे बड़ा है, फिर नहला, फिर इक्का और दहला।',
      },
      tap: { sel: '.tn-hand', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'cards', ms: 5500,
      caption: {
        en: 'A jack is worth 3 points, a nine 2, an ace or a ten 1. The rest are worth nothing. 28 points in all.',
        hi: 'गुलाम के 3 अंक, नहले के 2, इक्के और दहले का 1। बाकी पत्तों के कोई अंक नहीं। कुल 28 अंक।',
      },
    },
    {
      chapter: 'bid', ms: 7000,
      caption: {
        en: 'With 4 cards each, players bid the points their team will take, from 16 to 28. Asha bids 16, Ravi passes, Meera bids 19.',
        hi: '4-4 पत्ते मिलने पर बोली लगती है: टीम कितने अंक लेगी, 16 से 28 तक। आशा 16 बोलती हैं, रवि पास, मीरा 19।',
      },
      moves: [bid('asha', 16, 2400), pass('ravi', 3800), bid('meera', 19, 5200)],
    },
    {
      chapter: 'bid', ms: 6500,
      caption: {
        en: 'You hold the jack, king and queen of clubs. Several strong cards in one suit make a good bid, so bid 20.',
        hi: 'आपके पास चिड़ी का गुलाम, बादशाह और बेगम है। एक ही रंग में कई बड़े पत्ते अच्छी बोली हैं, इसलिए 20 बोलिए।',
      },
      moves: [bid('you', 20, 4200, { sel: '.tn-bid-go' })],
    },
    {
      chapter: 'bid', ms: 3500,
      caption: {
        en: 'Asha and Meera pass. The bid is yours: your team needs 20 points.',
        hi: 'आशा और मीरा पास करती हैं। बोली आपकी: आपकी टीम को 20 अंक चाहिए।',
      },
      moves: [pass('asha', 1000), pass('meera', 2200)],
    },
    {
      chapter: 'trump', ms: 7000,
      caption: {
        en: 'Now pick the trump. Lay one card of your strong suit face down, here the 8 of clubs. Only you know that clubs are trump.',
        hi: 'अब तुरुप चुनिए। अपने मज़बूत रंग का एक पत्ता उल्टा रखिए, यहाँ चिड़ी का अट्ठा। सिर्फ़ आपको पता है कि चिड़ी तुरुप है।',
      },
      moves: [{ by: 'you', move: { type: 'trump', card: '8C' }, at: 4000, tap: card(3) }],
    },
    {
      chapter: 'trump', ms: 5500,
      caption: {
        en: 'Everyone gets 4 more cards. Your face-down card stays out of play until someone asks for the trump.',
        hi: 'सबको 4 पत्ते और मिलते हैं। आपका उल्टा पत्ता तब तक अलग रहता है जब तक कोई तुरुप न खुलवाए।',
      },
      tap: { sel: '.tn-trumpcard', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'play', ms: 7000,
      caption: {
        en: 'Asha leads the jack of hearts. You must follow the suit that was led if you can. Ravi plays the 10, Meera the 8.',
        hi: 'आशा पान का गुलाम चलती हैं। जो रंग चला है, हो तो वही डालना होगा। रवि दहला डालते हैं, मीरा अट्ठा।',
      },
      moves: [play('asha', 'JH', 1800), play('ravi', '10H', 3400), play('meera', '8H', 5000)],
    },
    {
      chapter: 'play', ms: 5000,
      caption: {
        en: 'Your only heart is the queen, so it must go. The jack is highest, so Asha wins the trick.',
        hi: 'आपके पास पान की सिर्फ़ बेगम है, वही डालनी होगी। गुलाम सबसे बड़ा है, इसलिए हाथ आशा का।',
      },
      moves: [play('you', 'QH', 2800, 1)],
    },
    {
      chapter: 'reveal', ms: 7500,
      caption: {
        en: 'Asha leads the ace of clubs and Ravi follows. Meera has no clubs, so Meera asks for the trump to be shown.',
        hi: 'आशा चिड़ी का इक्का चलती हैं, रवि भी चिड़ी डालते हैं। मीरा के पास चिड़ी नहीं, इसलिए मीरा तुरुप खुलवाती हैं।',
      },
      moves: [tick(900), play('asha', 'AC', 2500), play('ravi', '7C', 4000), { by: 'meera', move: { type: 'reveal' }, at: 6000 }],
    },
    {
      chapter: 'reveal', ms: 6500,
      caption: {
        en: 'Your 8 turns over: clubs are trump. After asking, Meera must play a trump if Meera has one. With none, any card will do.',
        hi: 'आपका अट्ठा खुल गया: चिड़ी तुरुप है। खुलवाने वाले को तुरुप हो तो तुरुप डालना होता है। मीरा के पास नहीं, तो कोई भी पत्ता।',
      },
      tap: { sel: '.tn-ct-trump', x: 0.5, y: 0.5 },
      moves: [play('meera', 'KD', 4800)],
    },
    {
      chapter: 'reveal', ms: 5900,
      caption: {
        en: 'Play the jack of clubs, the highest trump. You take the trick and its 4 points. You can also drag a card onto the table.',
        hi: 'चिड़ी का गुलाम डालिए, सबसे बड़ा तुरुप। हाथ आपका, और उसके 4 अंक भी। पत्ते को खींचकर टेबल पर भी डाल सकते हैं।',
      },
      moves: [play('you', 'JC', 3200, 1)],
    },
    {
      chapter: 'pair', ms: 8500,
      caption: {
        en: 'You also hold the king and queen of trump, a pair. Your team won a trick after the reveal, so show it: your target drops by 4, to 16.',
        hi: 'आपके पास तुरुप के बादशाह और बेगम भी हैं, यानी जोड़ी। खुलने के बाद आपकी टीम हाथ जीत चुकी है, तो दिखाइए: लक्ष्य 4 घटकर 16।',
      },
      moves: [tick(900), { by: 'you', move: { type: 'pair' }, at: 5000, tap: { sel: '.tn-act', i: 0 } }],
    },
    {
      chapter: 'pair', ms: 4000,
      caption: {
        en: 'If the other team shows the pair instead, the target goes up by 4.',
        hi: 'अगर दूसरी टीम जोड़ी दिखाए, तो लक्ष्य 4 बढ़ जाता है।',
      },
      tap: { sel: '.tn-plaque', i: 0 },
    },
    {
      chapter: 'score', ms: 8500,
      caption: {
        en: 'After 8 tricks the bidding team gets 1 game point for reaching its target, or loses 1 (2 if doubled, 4 if redoubled). First to 6 wins.',
        hi: '8 हाथ के बाद, बोली वाली टीम लक्ष्य पूरा करे तो 1 गेम अंक, न करे तो 1 कटता है (डबल पर 2, रीडबल पर 4)। पहले 6 वाली टीम जीतती है।',
      },
    },
  ],
};
