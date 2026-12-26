// TriPeaks "how to play" video, replayed through the real rules.
const card = (id) => ({ sel: `.sol-card[data-key="c:${id}"]` });
const pile = (id) => ({ sel: `.sol-slot[data-pile="${id}"]` });
const mv = (from, to, c, at, n = 1) => ({ by: 'you', move: { type: 'move', from, to, n }, tap: card(c), at });
const draw = (at) => ({ by: 'you', move: { type: 'draw' }, tap: pile('s'), at });

export default {
  seed: 2,
  options: { wrap: 1 },
  players: [{ id: 'you', name: { en: 'You', hi: 'आप' } }],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'take', title: { en: 'Taking cards', hi: 'पत्ते उठाना' } },
    { id: 'streak', title: { en: 'Streaks', hi: 'लड़ी' } },
    { id: 'win', title: { en: 'Winning', hi: 'जीत' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 6500,
      caption: {
        en: 'Clear the three peaks. A face-down card turns over when nothing lies on it.',
        hi: 'तीनों चोटियाँ साफ़ कीजिए। उल्टा पत्ता तब खुलता है जब उस पर कुछ न रखा हो।',
      },
      tap: pile('p0'),
    },
    {
      chapter: 'take', ms: 7000,
      caption: {
        en: 'Take a card one higher or one lower than the waste card. The 7 goes on the 8.',
        hi: 'खुली ढेरी के पत्ते से एक बड़ा या एक छोटा पत्ता उठाइए। अट्ठी पर सत्ती जाती है।',
      },
      moves: [mv('p26', 'w', '7S', 3200)],
    },
    {
      chapter: 'take', ms: 7500,
      caption: {
        en: 'No card fits? Tap the stock for a new one. The Queen goes on the Jack.',
        hi: 'कोई पत्ता नहीं लगता? नए पत्ते के लिए गड्डी पर टैप कीजिए। गुलाम पर बेगम जाती है।',
      },
      moves: [draw(1800), mv('p24', 'w', 'QH', 4200)],
    },
    {
      chapter: 'take', ms: 7500,
      caption: {
        en: 'Suits do not matter. Keep going, a card at a time.',
        hi: 'रंग मायने नहीं रखता। एक-एक पत्ता करके आगे बढ़िए।',
      },
      moves: [draw(800), mv('p18', 'w', '7C', 2400), draw(4000), mv('p25', 'w', '9S', 5600)],
    },
    {
      chapter: 'streak', ms: 6500,
      caption: {
        en: 'Turning the stock ends your streak, so look for the longest chain before you turn.',
        hi: 'गड्डी पलटते ही लड़ी टूट जाती है, इसलिए पलटने से पहले सबसे लंबी कतार देखिए।',
      },
      moves: [draw(800), draw(1800), draw(2800), draw(3800)],
    },
    {
      chapter: 'streak', ms: 9000,
      caption: {
        en: 'Now a long chain: 3, 2, 3, 4, 5, 4. Each card in a streak is worth one more than the last.',
        hi: 'अब लंबी लड़ी: 3, 2, 3, 4, 5, 4। लड़ी का हर अगला पत्ता पिछले से एक अंक ज़्यादा देता है।',
      },
      moves: [mv('p27', 'w', '3S', 1000), mv('p21', 'w', '2H', 2300), mv('p22', 'w', '3C', 3600), mv('p20', 'w', '4H', 4900), mv('p16', 'w', '5D', 6200), mv('p19', 'w', '4S', 7500)],
    },
    {
      chapter: 'win', ms: 6500,
      caption: {
        en: 'With wrap on, a King and an Ace are next to each other too. A peak top adds 25 points.',
        hi: 'घूमकर गिनती चालू हो तो बादशाह और इक्का भी पड़ोसी हैं। चोटी के पत्ते पर 25 अंक मिलते हैं।',
      },
    },
    {
      chapter: 'win', ms: 7000,
      caption: {
        en: 'Race up to three friends on the same deal. The first to clear wins, otherwise the best score when time runs out.',
        hi: 'एक ही बाज़ी पर तीन दोस्तों तक से दौड़ लगाइए। जो पहले चोटियाँ साफ़ करे वह जीते, वरना समय खत्म होने पर सबसे अच्छे अंक वाला।',
      },
    },
  ],
};
