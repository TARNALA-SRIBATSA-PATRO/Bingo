// Reversi "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// Squares are numbered 0..63, row by row (index = row * 8 + column). You play the first colour and move first.
const cell = (i) => ({ sel: '.rv-cell', i });
const mv = (by, i, delay, finger = by === 'you') => ({ by, move: { cell: i }, at: delay, ...(finger ? { tap: cell(i) } : {}) });

export default {
  seed: 3,
  options: { turnTime: 60 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'setup', title: { en: 'The start', hi: 'शुरुआत' } },
    { id: 'turn', title: { en: 'Flipping discs', hi: 'गोटियाँ पलटना' } },
    { id: 'more', title: { en: 'Bigger flips', hi: 'ज़्यादा पलटना' } },
    { id: 'end', title: { en: 'Passing and the end', hi: 'पास और खेल का अंत' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 6500,
      caption: {
        en: 'Reversi is for two players. When the game ends, the player with more discs of their colour wins.',
        hi: 'रिवर्सी दो लोगों का खेल है। खेल खत्म होने पर जिसके रंग की गोटियाँ ज़्यादा हों, वही जीतता है।',
      },
    },
    {
      chapter: 'setup', ms: 6500,
      caption: {
        en: 'Each side starts with two discs in the middle. You move first. The dots show every square where you may play.',
        hi: 'हर तरफ़ की दो गोटियाँ बीच में रखी होती हैं। पहली चाल आपकी है। बिंदु उन सभी खानों को दिखाते हैं जहाँ आप चल सकते हैं।',
      },
      tap: { sel: '.rv-board', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'turn', ms: 7500,
      caption: {
        en: 'Place a disc so that it traps opposing discs in a straight line against another disc of yours. Trapped discs flip to your colour.',
        hi: 'अपनी गोटी ऐसे रखिए कि सामने वाले की गोटियाँ सीधी रेखा में आपकी दूसरी गोटी के बीच फँस जाएँ। फँसी हुई गोटियाँ आपके रंग की हो जाती हैं।',
      },
      moves: [mv('you', 19, 3800)],
    },
    {
      chapter: 'turn', ms: 5500,
      caption: {
        en: 'Asha does the same with her colour. Every move must flip at least one disc.',
        hi: 'आशा अपने रंग से यही करती है। हर चाल में कम से कम एक गोटी पलटनी ज़रूरी है।',
      },
      moves: [mv('asha', 18, 1600)],
    },
    {
      chapter: 'turn', ms: 5500,
      caption: {
        en: 'Tap a marked square to play it. Squares without a dot are not allowed.',
        hi: 'निशान वाले खाने पर टैप करके चाल चलिए। बिना बिंदु वाले खानों पर चलना मना है।',
      },
      moves: [mv('you', 37, 2400)],
    },
    {
      chapter: 'more', ms: 5000,
      caption: {
        en: 'Asha takes a disc back.',
        hi: 'आशा एक गोटी वापस ले लेती है।',
      },
      moves: [mv('asha', 29, 1400)],
    },
    {
      chapter: 'more', ms: 7500,
      caption: {
        en: 'One move can flip several discs, in more than one direction at once. Here two discs flip together.',
        hi: 'एक चाल में कई गोटियाँ पलट सकती हैं, एक साथ कई दिशाओं में भी। यहाँ दो गोटियाँ साथ पलटती हैं।',
      },
      moves: [mv('you', 21, 2800)],
    },
    {
      chapter: 'end', ms: 7500,
      caption: {
        en: 'If you have no legal move, your turn is passed automatically. Corners can never be flipped, so they are worth taking.',
        hi: 'अगर कोई चाल न बन सके तो आपकी बारी अपने आप छूट जाती है। कोने की गोटी कभी नहीं पलटती, इसलिए कोने कीमती हैं।',
      },
      tap: { sel: '.rv-board', x: 0.06, y: 0.06 },
    },
    {
      chapter: 'end', ms: 7500,
      caption: {
        en: 'The game ends when the board is full or neither player can move. Watch the timer: after three timeouts in a row you forfeit.',
        hi: 'बोर्ड भर जाने या दोनों की चाल बंद होने पर खेल खत्म होता है। समय का ध्यान रखिए, लगातार तीन बार चूकने पर हार मानी जाती है।',
      },
    },
  ],
};
