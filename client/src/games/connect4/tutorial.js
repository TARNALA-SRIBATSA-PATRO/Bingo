// Connect Four "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// Columns are numbered 0..6, left to right.
const col = (i) => ({ sel: '.c4-col', i });
const drop = (by, c, at) => ({ by, move: { type: 'drop', col: c }, at, ...(by === 'you' ? { tap: col(c) } : {}) });

export default {
  seed: 7,
  options: { rounds: 1, turnTime: 30 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'turn', title: { en: 'Dropping discs', hi: 'गोटी गिराना' } },
    { id: 'threat', title: { en: 'Threats', hi: 'खतरे' } },
    { id: 'win', title: { en: 'Four in a row', hi: 'चार की कतार' } },
    { id: 'match', title: { en: 'Rounds and time', hi: 'राउंड और समय' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 6500,
      caption: {
        en: 'Four in a Row is for two players. Line up four of your discs in a row before your opponent does.',
        hi: 'चार की कतार दो लोगों का खेल है। सामने वाले से पहले अपनी चार गोटियाँ एक सीध में लगाइए।',
      },
    },
    {
      chapter: 'goal', ms: 6000,
      caption: {
        en: 'The board has seven columns and six rows. A row can run across, up and down, or corner to corner.',
        hi: 'बोर्ड में सात कॉलम और छह पंक्तियाँ हैं। कतार आड़ी, खड़ी या तिरछी हो सकती है।',
      },
      tap: { sel: '.c4-board', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'turn', ms: 6500,
      caption: {
        en: 'On your turn, tap a column. Your disc falls to the lowest free spot in it.',
        hi: 'अपनी बारी में किसी कॉलम पर टैप कीजिए। आपकी गोटी उसकी सबसे नीचे की खाली जगह पर गिरेगी।',
      },
      moves: [drop('you', 3, 2400)],
    },
    {
      chapter: 'turn', ms: 5500,
      caption: {
        en: 'Asha answers in a column on the left. Turns go back and forth.',
        hi: 'आशा ने बाईं ओर के एक कॉलम में चाल चली। बारी-बारी से चालें चलती हैं।',
      },
      moves: [drop('asha', 1, 1800)],
    },
    {
      chapter: 'threat', ms: 6500,
      caption: {
        en: 'You build along the bottom row. Two discs side by side.',
        hi: 'आप नीचे की पंक्ति में कतार बना रहे हैं। दो गोटियाँ अगल-बगल हैं।',
      },
      moves: [drop('you', 4, 2000), drop('asha', 4, 4200)],
    },
    {
      chapter: 'threat', ms: 6500,
      caption: {
        en: 'Asha stacks above you. Watch her row too, and block it before it reaches four.',
        hi: 'आशा आपके ऊपर गोटियाँ रख रही हैं। उनकी कतार पर भी नज़र रखिए और चार होने से पहले रोक दीजिए।',
      },
      moves: [drop('you', 5, 1800), drop('asha', 3, 4000)],
    },
    {
      chapter: 'win', ms: 7000,
      caption: {
        en: 'You have three in a row on the bottom, with an open spot at both ends.',
        hi: 'नीचे की पंक्ति में आपकी तीन गोटियाँ एक सीध में हैं, और दोनों सिरों पर जगह खाली है।',
      },
      tap: col(6),
    },
    {
      chapter: 'win', ms: 6500,
      caption: {
        en: 'Asha can block only one end. Drop in the other and four in a row wins the round.',
        hi: 'आशा सिर्फ़ एक सिरा रोक सकती हैं। दूसरे सिरे पर गोटी डालिए, चार की कतार बनते ही राउंड आपका।',
      },
      moves: [drop('you', 2, 2200)],
    },
    {
      chapter: 'match', ms: 8000,
      caption: {
        en: 'A full board with no four is a draw. Who starts swaps each round, and the most rounds won takes the match.',
        hi: 'बोर्ड भर जाए और चार की कतार न बने तो राउंड बराबर। हर राउंड में पहली चाल बदलती है, ज़्यादा राउंड जीतने वाला मैच जीतता है।',
      },
    },
    {
      chapter: 'match', ms: 5500,
      caption: {
        en: 'Watch the timer. If it runs out, a random column is played for you.',
        hi: 'समय पर नज़र रखिए। समय खत्म होने पर आपकी जगह कोई भी कॉलम चल दिया जाता है।',
      },
    },
  ],
};
