// Word Guess (hangman) "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// The rules module loads its word list on demand, so rules.prepare() must run before setup (the test and player do).
// With seed 7 the first word is "camel" (animals). The word is hidden: the Board only shows what has been guessed.
const key = (ch) => ({ sel: '.hm-key', label: `^${ch}(,|$)` });
const letter = (by, ch, at, tap) => ({ by, move: { type: 'letter', ch }, at, ...(tap ? { tap: key(ch) } : {}) });

export default {
  seed: 7,
  options: { language: 'en', words: 1, turnTime: 25 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'guess', title: { en: 'Guessing letters', hi: 'अक्षर चुनना' } },
    { id: 'lanterns', title: { en: 'Lanterns', hi: 'लालटेनें' } },
    { id: 'solve', title: { en: 'Solving the word', hi: 'शब्द बताना' } },
    { id: 'score', title: { en: 'Scoring', hi: 'अंक' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 6500,
      caption: {
        en: 'Word Guess is a game for two to four players. A hidden word is shown as blank tiles, with a hint about what it is.',
        hi: 'वर्ड गेस दो से चार लोगों का खेल है। छिपा हुआ शब्द खाली खानों में दिखता है, साथ में एक इशारा कि वह किस बारे में है।',
      },
      tap: { sel: '.hm-tiles', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'goal', ms: 6500,
      caption: {
        en: 'Players take turns guessing. Find the word before all seven lanterns go out.',
        hi: 'खिलाड़ी बारी-बारी से अंदाज़ा लगाते हैं। सातों लालटेनें बुझने से पहले शब्द ढूँढ लीजिए।',
      },
      tap: { sel: '.hm-lanterns', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'guess', ms: 7000,
      caption: {
        en: 'On your turn, tap a letter. The hint says animals, so try E. It is in the word, so it shows up, and you score points.',
        hi: 'अपनी बारी में एक अक्षर छुइए। इशारा जानवर का है, तो E आज़माइए। वह शब्द में है, इसलिए दिख गया और आपके अंक बने।',
      },
      moves: [letter('you', 'e', 2800, true)],
    },
    {
      chapter: 'guess', ms: 6500,
      caption: {
        en: 'A right letter means you go again. Try Z, which is not in the word.',
        hi: 'सही अक्षर लगे तो दोबारा आपकी बारी रहती है। अब Z आज़माइए, जो शब्द में नहीं है।',
      },
      moves: [letter('you', 'z', 2400, true)],
    },
    {
      chapter: 'lanterns', ms: 7000,
      caption: {
        en: 'A wrong letter puts out one of the seven lanterns, and the turn passes to the next player.',
        hi: 'गलत अक्षर पर सात में से एक लालटेन बुझ जाती है, और बारी अगले खिलाड़ी को मिलती है।',
      },
      tap: { sel: '.hm-lanterns', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'lanterns', ms: 7000,
      caption: {
        en: 'Asha guesses A and it is right, so she goes again. Her next guess, Q, is wrong, and the turn comes back to you.',
        hi: 'आशा ने A चुना और वह सही निकला, इसलिए उनकी बारी फिर आई। अगला अक्षर Q गलत निकला, और बारी आपके पास लौट आई।',
      },
      moves: [letter('asha', 'a', 1500), letter('asha', 'q', 3600)],
    },
    {
      chapter: 'solve', ms: 7500,
      caption: {
        en: 'You think you know it. Tap Solve, type the whole word, then tap Go. The hint and the letters so far point to camel.',
        hi: 'आपको शब्द समझ आ गया। Solve दबाइए, पूरा शब्द लिखिए, फिर Go दबाइए। इशारे और अब तक के अक्षरों से शब्द camel बनता है।',
      },
      moves: [{ by: 'you', move: { type: 'solve', text: 'camel' }, at: 4200, tap: { sel: '.hm-act' } }],
    },
    {
      chapter: 'solve', ms: 7000,
      caption: {
        en: 'A correct answer wins the word at once. A wrong answer costs two lanterns, so only solve when you are fairly sure.',
        hi: 'सही जवाब देते ही शब्द आपका हो जाता है। गलत जवाब पर दो लालटेनें बुझती हैं, इसलिए पक्का होने पर ही बताइए।',
      },
    },
    {
      chapter: 'score', ms: 8000,
      caption: {
        en: 'Each letter you reveal scores 10 points per tile. Solving the word adds a bonus of 25, plus 10 for every tile still hidden.',
        hi: 'हर खुले खाने पर 10 अंक मिलते हैं। शब्द पूरा करने पर 25 का बोनस मिलता है, और छिपे हुए हर खाने के 10 अंक और।',
      },
    },
    {
      chapter: 'score', ms: 6500,
      caption: {
        en: 'If all lanterns go out, nobody gets the word. If your time runs out, you simply lose that turn.',
        hi: 'सारी लालटेनें बुझ जाएँ तो शब्द किसी को नहीं मिलता। आपका समय खत्म हो तो बस वह बारी चली जाती है।',
      },
    },
  ],
};
