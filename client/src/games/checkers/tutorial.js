// Checkers "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// Squares are numbered 0..63, row by row (row 0 at the top). You play the first side and move up the board.
const sq = (i) => ({ sel: '.ck-sq', i });
const go = (by, path, delay, finger = by === 'you') => ({
  by, move: { type: 'move', path }, at: delay,
  ...(finger ? { tap: { ...sq(path[0]), to: sq(path[1]) } } : {}),
});

export default {
  seed: 7,
  options: { forced: true, turnTime: 60 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'move', title: { en: 'Moving', hi: 'चलना' } },
    { id: 'jump', title: { en: 'Capturing', hi: 'पकड़ना' } },
    { id: 'king', title: { en: 'Kings', hi: 'राजा' } },
    { id: 'end', title: { en: 'Winning and draws', hi: 'जीत और बराबरी' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 7000,
      caption: {
        en: 'Checkers is for two players with 12 pieces each. Capture all of your opponent pieces, or leave them with no move.',
        hi: 'चेकर्स दो लोगों का खेल है, हर किसी के पास 12 गोटियाँ। सामने वाले की सारी गोटियाँ पकड़िए, या उसकी चाल बंद कर दीजिए।',
      },
      tap: { sel: '.ck-board', x: 0.5, y: 0.8 },
    },
    {
      chapter: 'move', ms: 7500,
      caption: {
        en: 'Pieces sit on the dark squares and move one square diagonally forward. You start at the bottom. Tap a piece, then tap its new square.',
        hi: 'गोटियाँ गहरे खानों पर रहती हैं और तिरछे एक खाना आगे चलती हैं। आप नीचे से शुरू करते हैं। गोटी पर टैप कीजिए, फिर नए खाने पर।',
      },
      moves: [go('you', [42, 35], 3600)],
    },
    {
      chapter: 'move', ms: 5000,
      caption: {
        en: 'Asha steps forward, right next to your piece.',
        hi: 'आशा आगे बढ़कर आपकी गोटी के ठीक सामने आ गई।',
      },
      moves: [go('asha', [21, 28], 1500)],
    },
    {
      chapter: 'jump', ms: 8000,
      caption: {
        en: 'Jump over an opposing piece into the empty square behind it to capture it. With forced capture on, you must jump when you can.',
        hi: 'सामने वाले की गोटी के ऊपर से, उसके पीछे के खाली खाने में कूदकर उसे पकड़िए। अनिवार्य पकड़ चालू हो तो कूदना ज़रूरी है।',
      },
      moves: [go('you', [35, 21], 3800)],
    },
    {
      chapter: 'jump', ms: 5500,
      caption: {
        en: 'Asha jumps back and takes your piece. Captures work the same way for both sides.',
        hi: 'आशा ने कूदकर आपकी गोटी ले ली। पकड़ना दोनों तरफ़ से एक ही तरह होता है।',
      },
      moves: [go('asha', [14, 28], 1600)],
    },
    {
      chapter: 'jump', ms: 4500,
      caption: {
        en: 'Keep your pieces together so they cannot be jumped.',
        hi: 'अपनी गोटियाँ साथ-साथ रखिए ताकि कोई उन पर कूद न सके।',
      },
      moves: [go('you', [40, 33], 1600), go('asha', [5, 14], 3000, false)],
    },
    {
      chapter: 'jump', ms: 5000,
      caption: {
        en: 'Asha leaves a gap in her back rows.',
        hi: 'आशा ने अपनी पिछली पंक्तियों में जगह खाली छोड़ दी।',
      },
      moves: [go('you', [44, 37], 1500), go('asha', [19, 26], 3000, false)],
    },
    {
      chapter: 'king', ms: 9000,
      caption: {
        en: 'Now one piece can chain two jumps in a single turn. You must finish the chain, and the last jump lands on the far row.',
        hi: 'अब एक ही गोटी एक बारी में लगातार दो छलाँगें लगा सकती है। श्रृंखला पूरी करनी होती है, और आखिरी छलाँग सबसे दूर की पंक्ति में पहुँचती है।',
      },
      moves: [go('you', [33, 19, 5], 4200)],
    },
    {
      chapter: 'king', ms: 7500,
      caption: {
        en: 'A piece that reaches the far row becomes a king, marked with a crown. A king moves and jumps both forward and backward.',
        hi: 'सबसे दूर की पंक्ति में पहुँची गोटी राजा बन जाती है, जिस पर ताज बना होता है। राजा आगे और पीछे दोनों तरफ़ चल और कूद सकता है।',
      },
      tap: sq(5),
    },
    {
      chapter: 'end', ms: 8500,
      caption: {
        en: 'You win when your opponent has no pieces or no legal move. Forty moves each without a capture, or the same position three times, is a draw.',
        hi: 'सामने वाले की गोटियाँ खत्म हों या कोई चाल न बचे तो आप जीतते हैं। चालीस चालें बिना पकड़ के, या वही स्थिति तीन बार, बराबरी है।',
      },
    },
    {
      chapter: 'end', ms: 6000,
      caption: {
        en: 'Watch the timer. A random move is played if it runs out, and three missed turns in a row lose the game.',
        hi: 'समय पर नज़र रखिए। समय खत्म होने पर कोई भी चाल चल दी जाती है, और लगातार तीन बारी छूटने पर खेल हार जाते हैं।',
      },
    },
  ],
};
