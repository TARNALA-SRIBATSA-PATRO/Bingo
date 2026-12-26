// Number Merge Race "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// setupRng picks the shared starting tiles, so the same board is shown every time. Everyone plays at
// once, so every move names its player.
const board = (x, y) => ({ sel: '.nm-board', x, y });
const SWIPE = {
  left: { ...board(0.75, 0.5), to: board(0.25, 0.5) },
  right: { ...board(0.25, 0.5), to: board(0.75, 0.5) },
  up: { ...board(0.5, 0.75), to: board(0.5, 0.25) },
  down: { ...board(0.5, 0.25), to: board(0.5, 0.75) },
};
const slide = (by, dir, delay, finger = by === 'you') => ({
  by, move: { type: 'slide', dir }, at: delay, ...(finger ? { tap: SWIPE[dir] } : {}),
});

export default {
  seed: 4,
  setupRng: [0.9],
  options: { duration: 3, target: 512 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'swipe', title: { en: 'Swiping', hi: 'स्वाइप करना' } },
    { id: 'merge', title: { en: 'Merging tiles', hi: 'टाइल जोड़ना' } },
    { id: 'race', title: { en: 'The race', hi: 'दौड़' } },
    { id: 'end', title: { en: 'Winning and time', hi: 'जीत और समय' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 7500,
      caption: {
        en: 'Number Merge Race is played by everyone at the same time. Build the target tile, here 512, before anyone else does.',
        hi: 'नंबर मर्ज रेस में सभी एक ही समय पर खेलते हैं। लक्ष्य टाइल, यहाँ 512, सबसे पहले बनाइए।',
      },
      tap: { sel: '.nm-target' },
    },
    {
      chapter: 'goal', ms: 7000,
      caption: {
        en: 'You play on your own 4 by 4 board. The small boards at the top are your opponents, with the same new tiles as you.',
        hi: 'आप अपने 4 गुणा 4 बोर्ड पर खेलते हैं। ऊपर के छोटे बोर्ड सामने वालों के हैं, जिन पर आपके जैसे ही नए टाइल आते हैं।',
      },
      tap: { sel: '.nm-mini' },
    },
    {
      chapter: 'swipe', ms: 7500,
      caption: {
        en: 'Swipe in any direction. Every tile slides as far as it can. Here the two 2 tiles slide left and join.',
        hi: 'किसी भी दिशा में स्वाइप कीजिए। हर टाइल जितना हो सके खिसकता है। यहाँ दोनों 2 बाईं ओर खिसककर जुड़ जाते हैं।',
      },
      moves: [slide('you', 'left', 3200)],
    },
    {
      chapter: 'merge', ms: 7500,
      caption: {
        en: 'Two equal tiles that meet become one tile with double the value, and the new value is added to your score.',
        hi: 'दो बराबर टाइल मिलने पर एक टाइल बन जाते हैं जिसका मान दोगुना होता है, और वह नया मान आपके अंकों में जुड़ता है।',
      },
      tap: { sel: '.nm-stat.r' },
      moves: [slide('you', 'down', 2000)],
    },
    {
      chapter: 'merge', ms: 6500,
      caption: {
        en: 'After each swipe a new tile appears. Keep swiping to line up equal tiles.',
        hi: 'हर स्वाइप के बाद एक नया टाइल आता है। बराबर टाइल पास-पास लाने के लिए स्वाइप करते रहिए।',
      },
      moves: [slide('you', 'left', 1800), slide('you', 'down', 3600)],
    },
    {
      chapter: 'race', ms: 7500,
      caption: {
        en: 'Nobody waits for anyone. Asha swipes on her own board at the same time, so keep an eye on the scores.',
        hi: 'यहाँ कोई किसी का इंतज़ार नहीं करता। आशा अपने बोर्ड पर उसी समय स्वाइप करती है, इसलिए अंकों पर नज़र रखिए।',
      },
      moves: [slide('asha', 'down', 1500), slide('you', 'right', 3200), slide('asha', 'right', 4800)],
    },
    {
      chapter: 'end', ms: 8000,
      caption: {
        en: 'The first player to build the target tile wins at once. If time runs out, the highest score wins, then the highest tile.',
        hi: 'लक्ष्य टाइल बनाने वाला पहला खिलाड़ी तुरंत जीतता है। समय खत्म हो जाए तो सबसे ज़्यादा अंक वाला जीतता है, फिर सबसे बड़ा टाइल।',
      },
      tap: { sel: '.nm-time' },
    },
    {
      chapter: 'end', ms: 6500,
      caption: {
        en: 'If your board has no move left, you are out of the race, but you keep your score.',
        hi: 'अगर आपके बोर्ड पर कोई चाल नहीं बची तो आप दौड़ से बाहर हो जाते हैं, पर आपके अंक बने रहते हैं।',
      },
    },
  ],
};
