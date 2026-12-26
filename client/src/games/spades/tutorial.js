// Spades "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// Shown from your seat, seed 4. Your dealt hand: 4S 8S JS AS 2H 8H 2C 3C 8C 9C QC 2D AD.
// Ravi sits across from you and is your partner.
const card = (i) => ({ sel: '.tt-card', i });
const play = (by, c, at, idx) => ({ by, move: { type: 'play', card: c }, at, ...(idx !== undefined ? { tap: card(idx) } : {}) });
const bid = (by, n, at, tap) => ({ by, move: { type: 'bid', n }, at, ...(tap ? { tap } : {}) });
const tick = (at) => ({ tick: true, at });

export default {
  seed: 4,
  options: { target: 500, blindNil: 'off', turnSeconds: 30 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
    { id: 'ravi', name: { en: 'Ravi', hi: 'रवि' }, isBot: true },
    { id: 'meera', name: { en: 'Meera', hi: 'मीरा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'Teams', hi: 'टीम' } },
    { id: 'bid', title: { en: 'Bidding', hi: 'बोली' } },
    { id: 'play', title: { en: 'Playing together', hi: 'साथ खेलना' } },
    { id: 'score', title: { en: 'Scoring', hi: 'अंक' } },
    { id: 'nil', title: { en: 'Nil and winning', hi: 'निल और जीत' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 7000,
      caption: {
        en: 'Spades is played in two teams. Ravi sits across from you and is your partner. Spades are trumps.',
        hi: 'स्पेड्स दो टीमों में खेलते हैं। रवि आपके सामने बैठा आपका साथी है। हुकुम तुरुप है।',
      },
    },
    {
      chapter: 'bid', ms: 7000,
      caption: {
        en: 'Each player says how many tricks they will take. You have strong cards, so bid 4.',
        hi: 'हर खिलाड़ी बताता है कि कितने हाथ लेगा। आपके पत्ते मज़बूत हैं, इसलिए 4 बोलिए।',
      },
      tap: { sel: '.sp-more' },
      moves: [bid('you', 4, 3600, { sel: '.sp-bid' })],
    },
    {
      chapter: 'bid', ms: 7000,
      caption: {
        en: 'Your team adds the two bids together. Ravi bids 3, so your team needs 7 tricks.',
        hi: 'टीम की दोनों बोलियाँ जुड़ती हैं। रवि 3 बोलता है, इसलिए आपकी टीम को 7 हाथ चाहिए।',
      },
      moves: [bid('asha', 2, 1200), bid('ravi', 3, 2600), bid('meera', 3, 4000)],
    },
    {
      chapter: 'play', ms: 9000,
      caption: {
        en: 'You lead. The ace of diamonds is the best card of its suit, so it takes the trick. You can also drag a card onto the table.',
        hi: 'पहली चाल आपकी। ईंट का इक्का अपने रंग का सबसे बड़ा पत्ता है, हाथ आपका। पत्ते को खींचकर टेबल पर भी डाल सकते हैं।',
      },
      moves: [play('you', 'AD', 1800, 12), play('asha', '5D', 3100), play('ravi', '4D', 4200), play('meera', '3D', 5300), tick(6900)],
    },
    {
      chapter: 'play', ms: 8000,
      caption: {
        en: 'Now you lead a small heart. Ravi takes it with the ace. Partners win tricks for each other.',
        hi: 'अब आप पान का छोटा पत्ता चलते हैं। रवि इक्के से हाथ ले लेता है। साथी का हाथ भी आपकी टीम का है।',
      },
      moves: [play('you', '2H', 1800, 4), play('asha', '5H', 3200), play('ravi', 'AH', 4400), play('meera', '4H', 5600), tick(7400)],
    },
    {
      chapter: 'play', ms: 8000,
      caption: {
        en: 'Follow the suit that was led. With none of it you may play any card, and a spade will win.',
        hi: 'चला हुआ रंग डालिए। वह रंग न हो तो कोई भी पत्ता डाल सकते हैं, और हुकुम डालने पर हाथ कट जाता है।',
      },
      moves: [play('ravi', 'AC', 1200), play('meera', '6C', 2600), play('you', '2C', 4400, 5), play('asha', '5C', 5800), tick(7500)],
    },
    {
      chapter: 'score', ms: 8500,
      caption: {
        en: 'Make your team total to score 10 a trick. Extra tricks are bags: 1 point each, but ten cost 100.',
        hi: 'टीम की बोली पूरी होने पर हर बोले हाथ के 10 अंक। फ़ालतू हाथ बैग हैं: 1 अंक, पर दस बैग पर 100 कटते हैं।',
      },
    },
    {
      chapter: 'score', ms: 6500,
      caption: {
        en: 'Fall short of the total and your team loses 10 points for every trick bid.',
        hi: 'बोली से कम हाथ रहे तो टीम के हर बोले हाथ के 10 अंक कट जाते हैं।',
      },
    },
    {
      chapter: 'nil', ms: 8000,
      caption: {
        en: 'Bidding 0 is nil. Take no trick and earn 100. Take even one and lose 100.',
        hi: '0 बोलना निल कहलाता है। एक भी हाथ न लिया तो 100 मिलते हैं, एक भी लिया तो 100 कटते हैं।',
      },
    },
    {
      chapter: 'nil', ms: 6000,
      caption: {
        en: 'The first team to reach the target wins the game.',
        hi: 'लक्ष्य तक पहले पहुँचने वाली टीम खेल जीतती है।',
      },
    },
  ],
};
