// Nine Men's Morris "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// Points are numbered 0..23 row by row on the 7x7 lattice (games/morris/index.js POINTS).
const RC = [[0, 0], [0, 3], [0, 6], [1, 1], [1, 3], [1, 5], [2, 2], [2, 3], [2, 4], [3, 0], [3, 1], [3, 2], [3, 4], [3, 5], [3, 6], [4, 2], [4, 3], [4, 4], [5, 1], [5, 3], [5, 5], [6, 0], [6, 3], [6, 6]];
const pt = (i) => ({ sel: '.mo-board', x: (RC[i][1] + 0.5) / 7, y: (RC[i][0] + 0.5) / 7 });
const put = (by, to, at, finger = by === 'you') => ({ by, move: { type: 'place', to }, at, ...(finger ? { tap: pt(to) } : {}) });
const take = (by, at0, at, finger = by === 'you') => ({ by, move: { type: 'remove', at: at0 }, at, ...(finger ? { tap: pt(at0) } : {}) });
const go = (by, from, to, at, finger = by === 'you') => ({ by, move: { type: 'move', from, to }, at, ...(finger ? { tap: { ...pt(from), to: pt(to) } } : {}) });

export default {
  seed: 5,
  options: { flying: true, turnTime: 60 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'place', title: { en: 'Placing', hi: 'गोटी रखना' } },
    { id: 'mill', title: { en: 'Mills', hi: 'मिल' } },
    { id: 'move', title: { en: 'Moving', hi: 'गोटी चलाना' } },
    { id: 'end', title: { en: 'Winning and draws', hi: 'जीत और बराबरी' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 7000,
      caption: {
        en: 'Nine Men\u2019s Morris is for two players with nine pieces each. Leave your opponent with two pieces, or with no move.',
        hi: 'नौ गोटी दो लोगों का खेल है, हर किसी के पास नौ गोटियाँ। सामने वाले के पास बस दो गोटियाँ छोड़िए, या उसकी चाल बंद कर दीजिए।',
      },
      tap: { sel: '.mo-board', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'place', ms: 7000,
      caption: {
        en: 'First you take turns placing pieces on the empty points. Tap a point to place one there.',
        hi: 'पहले बारी-बारी से खाली बिंदुओं पर गोटियाँ रखी जाती हैं। किसी बिंदु पर टैप करके गोटी रखिए।',
      },
      moves: [put('you', 4, 2600), put('asha', 13, 4600)],
    },
    {
      chapter: 'place', ms: 7000,
      caption: {
        en: 'Asha blocks the line you start. Every line of three points can become a mill.',
        hi: 'आशा आपकी शुरू की हुई लाइन रोकती है। तीन बिंदुओं वाली हर लाइन मिल बन सकती है।',
      },
      moves: [put('you', 10, 1400), put('asha', 16, 2600, false), put('you', 3, 3900), put('asha', 5, 5200, false)],
    },
    {
      chapter: 'mill', ms: 8000,
      caption: {
        en: 'Three of your pieces in a line is a mill. Close one and you remove an opposing piece.',
        hi: 'एक लाइन में आपकी तीन गोटियाँ मिल कहलाती हैं। मिल बनते ही सामने वाले की एक गोटी उठा लीजिए।',
      },
      moves: [put('you', 18, 2400), take('you', 16, 5400)],
    },
    {
      chapter: 'mill', ms: 8000,
      caption: {
        en: 'Asha closes a mill too. Pieces inside a mill are safe, so she can only take your lone piece.',
        hi: 'आशा ने भी मिल बना ली। मिल में खड़ी गोटियाँ सुरक्षित हैं, इसलिए वह सिर्फ़ आपकी अकेली गोटी उठा सकती है।',
      },
      moves: [put('asha', 20, 1600), take('asha', 4, 4200)],
    },
    {
      chapter: 'place', ms: 9000,
      caption: {
        en: 'Placing goes on until both hands are empty. Block every two in a row that your opponent builds.',
        hi: 'दोनों के हाथ खाली होने तक गोटियाँ रखी जाती हैं। सामने वाले की हर दो-की-कतार को रोकिए।',
      },
      moves: [
        put('you', 22, 700, false), put('asha', 21, 1500), put('you', 7, 2300, false), put('asha', 23, 3100),
        put('you', 15, 3900, false), put('asha', 0, 4700), put('you', 9, 5500, false), put('asha', 11, 6300),
        put('you', 17, 7100, false), put('asha', 16, 7900),
      ],
    },
    {
      chapter: 'move', ms: 8000,
      caption: {
        en: 'Now move one piece along a line to the next empty point. Open your mill by stepping out of it.',
        hi: 'अब एक गोटी लाइन पर अगले खाली बिंदु तक चलाइए। अपनी मिल से एक गोटी बाहर निकालकर उसे खोलिए।',
      },
      moves: [go('you', 3, 4, 3400), go('asha', 23, 14, 6000)],
    },
    {
      chapter: 'move', ms: 8000,
      caption: {
        en: 'Step back in and the mill closes again, so you take another piece.',
        hi: 'वापस अंदर आते ही मिल फिर बन जाती है, और आप एक और गोटी उठाते हैं।',
      },
      moves: [go('you', 4, 3, 2400), take('you', 14, 5200)],
    },
    {
      chapter: 'end', ms: 8500,
      caption: {
        en: 'With only three pieces left, a player may fly a piece to any empty point. Two pieces, or no move, loses.',
        hi: 'सिर्फ़ तीन गोटियाँ बचें तो खिलाड़ी किसी भी खाली बिंदु पर गोटी उड़ा सकता है। दो गोटियाँ बचें या चाल न हो तो हार।',
      },
    },
    {
      chapter: 'end', ms: 8000,
      caption: {
        en: 'The same position three times, or fifty moves without a capture, is a draw. Watch the timer on every turn.',
        hi: 'वही स्थिति तीन बार, या पचास चालें बिना कोई गोटी उठाए, बराबरी है। हर बारी पर समय का ध्यान रखिए।',
      },
    },
  ],
};
