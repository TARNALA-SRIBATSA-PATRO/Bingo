// Word Chain "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// English words, any category. The rules module needs its dictionary prepared before setup; the
// player and the test both call rules.prepare() first.
const input = { sel: '.wc-input' };
const word = (by, text, delay, finger = by === 'you') => ({
  by, move: { type: 'word', text }, at: delay, ...(finger ? { tap: input } : {}),
});

export default {
  seed: 6,
  options: { language: 'en', category: 'any', time: 20, lives: 3 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'turn', title: { en: 'Your word', hi: 'आपका शब्द' } },
    { id: 'chain', title: { en: 'The chain', hi: 'कड़ी' } },
    { id: 'lives', title: { en: 'Time and lives', hi: 'समय और जान' } },
    { id: 'win', title: { en: 'Winning', hi: 'जीत' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 7500,
      caption: {
        en: 'Word Chain is a game of quick thinking. Players take turns, and each word must start with the last letter of the word before it.',
        hi: 'वर्ड चेन तेज़ सोचने का खेल है। खिलाड़ी बारी-बारी से खेलते हैं, और हर शब्द पिछले शब्द के आखिरी अक्षर से शुरू होना चाहिए।',
      },
    },
    {
      chapter: 'turn', ms: 7000,
      caption: {
        en: 'The first word can start with any letter. Type a real word of at least three letters and press enter. Here you play apple.',
        hi: 'पहला शब्द किसी भी अक्षर से शुरू हो सकता है। कम से कम तीन अक्षर का कोई असली शब्द लिखिए और एंटर दबाइए। यहाँ आप apple लिखते हैं।',
      },
      moves: [word('you', 'apple', 3600)],
    },
    {
      chapter: 'chain', ms: 7000,
      caption: {
        en: 'Apple ends in E, so the next word must start with E. The big letter in the middle always shows what is needed. Asha plays elephant.',
        hi: 'Apple का आखिरी अक्षर E है, इसलिए अगला शब्द E से शुरू होना चाहिए। बीच का बड़ा अक्षर हमेशा बताता है कि क्या चाहिए। आशा elephant लिखती है।',
      },
      moves: [word('asha', 'elephant', 2400)],
      tap: { sel: '.wc-letter' },
    },
    {
      chapter: 'chain', ms: 6500,
      caption: {
        en: 'Now it needs a T. You play tiger. A word that was already used in this game cannot be played again.',
        hi: 'अब T चाहिए। आप tiger लिखते हैं। इस खेल में जो शब्द पहले आ चुका हो, उसे दोबारा नहीं लिख सकते।',
      },
      moves: [word('you', 'tiger', 2800)],
    },
    {
      chapter: 'lives', ms: 7500,
      caption: {
        en: 'Watch the ring. If your time runs out, you lose a life. Here Asha runs out of time and loses one of her hearts.',
        hi: 'घेरे पर नज़र रखिए। समय खत्म होने पर एक जान चली जाती है। यहाँ आशा का समय खत्म हो जाता है और उसका एक दिल कम हो जाता है।',
      },
      tap: { sel: '.wc-ring' },
      moves: [{ tick: true, at: 4200 }],
    },
    {
      chapter: 'lives', ms: 7000,
      caption: {
        en: 'The letter stays the same, so it is your turn again with R. A word that is not in the dictionary is not accepted, and you can try again.',
        hi: 'अक्षर वही रहता है, इसलिए फिर आपकी बारी है और R चाहिए। जो शब्द शब्दकोश में नहीं है वह नहीं माना जाता, और आप दोबारा कोशिश कर सकते हैं।',
      },
      moves: [word('you', 'rabbit', 3400)],
    },
    {
      chapter: 'win', ms: 7500,
      caption: {
        en: 'The last player with lives left wins. Longer words earn bonus points, but those only break ties.',
        hi: 'जिसकी जान आखिर तक बची रहे वही जीतता है। लंबे शब्दों पर बोनस अंक मिलते हैं, पर वे सिर्फ़ बराबरी तोड़ते हैं।',
      },
      moves: [word('asha', 'tomato', 1800)],
      tap: { sel: '.wc-players' },
    },
    {
      chapter: 'win', ms: 7000,
      caption: {
        en: 'In Hindi games, the last letter is the last consonant or vowel left after you take away the vowel signs. For example, the last letter of pani is na.',
        hi: 'हिंदी के खेल में आखिरी अक्षर वह आखिरी व्यंजन या स्वर है जो मात्रा हटाने के बाद बचे। जैसे पानी का न, कमल का ल।',
      },
    },
  ],
};
