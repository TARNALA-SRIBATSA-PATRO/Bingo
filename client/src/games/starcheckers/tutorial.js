// Star Checkers "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// Holes are numbered 0..120 row by row from the top of the star. You start at the bottom point.
const hole = (i) => ({ sel: '.sc-hole', i });
const go = (by, path, at, finger = by === 'you') => ({
  by, move: { type: 'move', path }, at,
  ...(finger ? { tap: { ...hole(path[0]), to: hole(path[path.length - 1]) } } : {}),
});

export default {
  seed: 5,
  options: { turnTime: 60 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'step', title: { en: 'Stepping', hi: 'एक कदम' } },
    { id: 'jump', title: { en: 'Jumping', hi: 'छलाँग' } },
    { id: 'chain', title: { en: 'Long chains', hi: 'लगातार छलाँगें' } },
    { id: 'win', title: { en: 'Winning', hi: 'जीत' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 7500,
      caption: {
        en: 'Star Checkers is for two to six players. Your ten marbles start in the bottom point of the star.',
        hi: 'स्टार चेकर्स दो से छह लोग खेल सकते हैं। आपके दस कंचे तारे के नीचे वाले कोने में रखे हैं।',
      },
      tap: { sel: '.sc-svg', x: 0.5, y: 0.82 },
    },
    {
      chapter: 'goal', ms: 7000,
      caption: {
        en: 'Race all of them into the point straight across, marked with a dashed ring. Asha races the other way.',
        hi: 'सब कंचों को ठीक सामने वाले कोने में पहुँचाइए, जिस पर बिंदु वाली रेखा बनी है। आशा उल्टी दिशा में दौड़ती है।',
      },
      tap: { sel: '.sc-svg', x: 0.5, y: 0.18 },
    },
    {
      chapter: 'step', ms: 7000,
      caption: {
        en: 'Tap a marble, then a lit hole. One step moves a marble to a free hole right next to it.',
        hi: 'किसी कंचे पर टैप कीजिए, फिर चमकते छेद पर। एक कदम में कंचा बगल के खाली छेद में जाता है।',
      },
      moves: [go('you', [113, 105], 3800)],
    },
    {
      chapter: 'step', ms: 4500,
      caption: { en: 'Asha steps forward too.', hi: 'आशा भी एक कदम आगे बढ़ती है।' },
      moves: [go('asha', [7, 15], 1500)],
    },
    {
      chapter: 'jump', ms: 9000,
      caption: {
        en: 'Jump over a marble next to you into the free hole behind it. Any colour can be jumped, and nothing is captured.',
        hi: 'बगल के कंचे के ऊपर से उसके पीछे वाले खाली छेद में कूदिए। किसी भी रंग पर कूद सकते हैं, कोई कंचा पकड़ा नहीं जाता।',
      },
      moves: [go('you', [118, 113, 93], 4800)],
    },
    {
      chapter: 'jump', ms: 6000,
      caption: {
        en: 'After a jump you may jump again with the same marble, or tap End turn to stop.',
        hi: 'एक छलाँग के बाद उसी कंचे से फिर कूद सकते हैं, या रुकने के लिए बारी खत्म दबाइए।',
      },
      moves: [go('asha', [2, 7, 27], 2000)],
    },
    {
      chapter: 'chain', ms: 8500,
      caption: {
        en: 'Line marbles up like stepping stones. Here one marble makes three jumps in a single turn.',
        hi: 'कंचों को सीढ़ी की तरह जमाइए। यहाँ एक ही कंचा एक बारी में तीन छलाँगें लगाता है।',
      },
      moves: [go('you', [115, 104, 106, 81], 4800)],
    },
    {
      chapter: 'chain', ms: 5500,
      caption: { en: 'Asha uses your marbles as stepping stones too.', hi: 'आशा भी आपके कंचों को सीढ़ी बना लेती है।' },
      moves: [go('asha', [5, 16, 14, 39], 1800)],
    },
    {
      chapter: 'win', ms: 8500,
      caption: {
        en: 'You win when every hole of the far point is filled and one of them is yours. Marbles others leave there count for you.',
        hi: 'सामने वाले कोने के सारे छेद भर जाएँ और एक भी आपका हो, तो आप जीते। वहाँ छोड़े गए दूसरों के कंचे भी आपके गिने जाते हैं।',
      },
      tap: { sel: '.sc-svg', x: 0.5, y: 0.15 },
    },
    {
      chapter: 'win', ms: 8000,
      caption: {
        en: 'Leave home in time: a marble still at home after 30 turns puts you out. Three missed turns in a row do too.',
        hi: 'समय पर घर छोड़िए: 30 बारियों के बाद भी घर में कंचा रहा तो आप बाहर। लगातार तीन बारी छूटने पर भी।',
      },
      tap: { sel: '.sc-svg', x: 0.5, y: 0.85 },
    },
  ],
};
