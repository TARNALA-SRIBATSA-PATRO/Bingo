// Sudoku Duel "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// A mini 6x6 puzzle (boxes are 2 rows by 3 columns), seeded so the same puzzle is generated every time.
// (r, c) are zero-based. Everyone plays at once, so every move names its player.
const N = 6;
const cell = (r, c) => ({ sel: '.sd-cell', i: r * N + c });
const key = (d) => ({ sel: '.sd-key', i: d - 1 });
const place = (by, r, c, d, delay, finger = by === 'you') => ({
  by, move: { type: 'place', r, c, d }, at: delay, ...(finger ? { tap: key(d) } : {}),
});

export default {
  seed: 1,
  options: { size: 'mini', difficulty: 'easy', time: 10 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'rule', title: { en: 'The rule', hi: 'नियम' } },
    { id: 'turn', title: { en: 'Filling a cell', hi: 'खाना भरना' } },
    { id: 'mistake', title: { en: 'Mistakes', hi: 'गलतियाँ' } },
    { id: 'win', title: { en: 'Winning', hi: 'जीत' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 7000,
      caption: {
        en: 'Sudoku Duel is a race. Everyone solves the same puzzle at the same time, each on their own grid.',
        hi: 'सुडोकू ड्यूल एक दौड़ है। सभी एक ही पहेली एक साथ हल करते हैं, हर कोई अपनी ग्रिड पर।',
      },
    },
    {
      chapter: 'rule', ms: 8000,
      caption: {
        en: 'Fill every empty cell so that each row, each column and each box holds the digits 1 to 6 exactly once.',
        hi: 'हर खाली खाना ऐसे भरिए कि हर पंक्ति, हर स्तंभ और हर डिब्बे में 1 से 6 तक के अंक ठीक एक बार आएँ।',
      },
      tap: { sel: '.sd-grid', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'turn', ms: 6500,
      caption: {
        en: 'Tap an empty cell. This row already has 1, 2, 3, 4 and 5, so only a 6 can go here.',
        hi: 'किसी खाली खाने पर टैप कीजिए। इस पंक्ति में 1, 2, 3, 4 और 5 पहले से हैं, इसलिए यहाँ सिर्फ़ 6 आ सकता है।',
      },
      tap: cell(2, 3),
    },
    {
      chapter: 'turn', ms: 6500,
      caption: {
        en: 'Then tap the digit. A correct digit locks in and cannot be changed.',
        hi: 'फिर अंक पर टैप कीजिए। सही अंक वहीं टिक जाता है और बदला नहीं जा सकता।',
      },
      moves: [place('you', 2, 3, 6, 2400)],
    },
    {
      chapter: 'turn', ms: 6500,
      caption: {
        en: 'Look at columns too. The first column already has 1, 2, 3, 4 and 6, so the top cell must be 5. Asha fills a cell on her own grid.',
        hi: 'स्तंभ भी देखिए। पहले स्तंभ में 1, 2, 3, 4 और 6 पहले से हैं, इसलिए सबसे ऊपर 5 ही आएगा। आशा अपनी ग्रिड में एक खाना भरती है।',
      },
      moves: [place('you', 0, 0, 5, 2600), place('asha', 1, 2, 1, 4600)],
    },
    {
      chapter: 'mistake', ms: 8000,
      caption: {
        en: 'A digit that does not belong turns red, costs one mistake and is cleared after a second. Only you see your mistakes.',
        hi: 'जो अंक वहाँ नहीं आना चाहिए वह लाल हो जाता है, एक गलती गिनी जाती है और एक सेकंड बाद हट जाता है। आपकी गलतियाँ सिर्फ़ आपको दिखती हैं।',
      },
      moves: [place('you', 0, 2, 1, 2600)],
    },
    {
      chapter: 'mistake', ms: 7000,
      caption: {
        en: 'Three mistakes and you are out of the race, so think before you tap. Here the right digit is 3.',
        hi: 'तीन गलतियों पर आप दौड़ से बाहर हो जाते हैं, इसलिए टैप करने से पहले सोचिए। यहाँ सही अंक 3 है।',
      },
      moves: [place('you', 0, 2, 3, 2400), place('asha', 3, 2, 6, 4400)],
    },
    {
      chapter: 'win', ms: 8000,
      caption: {
        en: 'The bars show how full each grid is, but never the digits. The first to complete the grid wins.',
        hi: 'ऊपर की पट्टियाँ दिखाती हैं कि किसकी ग्रिड कितनी भरी है, अंक कभी नहीं दिखते। ग्रिड सबसे पहले पूरी करने वाला जीतता है।',
      },
      tap: { sel: '.sd-racers', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'win', ms: 7000,
      caption: {
        en: 'If time runs out first, the player with the most correct cells wins. A tie is a draw.',
        hi: 'अगर समय पहले खत्म हो जाए तो सबसे ज़्यादा सही खाने वाला जीतता है। बराबरी पर ड्रॉ।',
      },
    },
  ],
};
