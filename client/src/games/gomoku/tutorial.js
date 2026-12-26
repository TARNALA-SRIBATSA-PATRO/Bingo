// Five in a Row "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// A 13 by 13 grid; (r, c) are zero-based row and column. You play X and move first.
const N = 13;
const at = (r, c) => ({ sel: '.gmk-svg', x: (c + 0.5) / N, y: (r + 0.5) / N });
const put = (by, r, c, delay, finger = by === 'you') => ({
  by, move: { type: 'place', r, c }, at: delay, ...(finger ? { tap: at(r, c) } : {}),
});

export default {
  seed: 5,
  options: { size: 13, rounds: 1, turnTime: 40 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'turn', title: { en: 'Placing stones', hi: 'गोटी रखना' } },
    { id: 'three', title: { en: 'Open threes', hi: 'खुली तीन' } },
    { id: 'four', title: { en: 'Open four', hi: 'खुली चार' } },
    { id: 'win', title: { en: 'Five wins', hi: 'पाँच पर जीत' } },
    { id: 'rules', title: { en: 'Draws and time', hi: 'बराबरी और समय' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 6500,
      caption: {
        en: 'Five in a Row is for two players. Be the first to line up five of your stones.',
        hi: 'पांच की कतार दो लोगों का खेल है। सबसे पहले अपनी पाँच गोटियाँ एक कतार में लगाइए।',
      },
    },
    {
      chapter: 'goal', ms: 6500,
      caption: {
        en: 'Stones go on the crossings of the grid, not inside the squares. You play X and move first.',
        hi: 'गोटियाँ ग्रिड के कटाव वाली जगहों पर रखी जाती हैं, खानों के अंदर नहीं। आप X हैं और पहली चाल आपकी है।',
      },
      tap: { sel: '.gmk-svg', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'turn', ms: 6500,
      caption: {
        en: 'Tap any empty crossing to place a stone. The middle gives you room to grow in every direction.',
        hi: 'किसी भी खाली कटाव पर टैप करके गोटी रखिए। बीच की जगह से हर तरफ़ बढ़ने का मौका मिलता है।',
      },
      moves: [put('you', 6, 6, 2600)],
    },
    {
      chapter: 'turn', ms: 5500,
      caption: {
        en: 'Asha answers next to your stone. Then you place another beside your first.',
        hi: 'आशा आपकी गोटी के पास जवाब देती है। फिर आप पहली गोटी के बगल में दूसरी रखते हैं।',
      },
      moves: [put('asha', 4, 4, 1500), put('you', 6, 7, 3000)],
    },
    {
      chapter: 'three', ms: 7500,
      caption: {
        en: 'A third stone in the row makes an open three: three in a line with both ends free.',
        hi: 'कतार में तीसरी गोटी से खुली तीन बनती है, यानी तीन गोटियाँ एक सीध में और दोनों सिरे खाली।',
      },
      moves: [put('asha', 4, 5, 1400), put('you', 6, 8, 3000)],
    },
    {
      chapter: 'three', ms: 5500,
      caption: {
        en: 'Asha does not block it. Be ready to block an open three of your own opponent too.',
        hi: 'आशा इसे नहीं रोकती। सामने वाले की खुली तीन को रोकना भी याद रखिए।',
      },
      moves: [put('asha', 3, 9, 1500)],
    },
    {
      chapter: 'four', ms: 7000,
      caption: {
        en: 'Now add a fourth stone. Four in a row with both ends free is an open four, and it cannot be stopped.',
        hi: 'अब चौथी गोटी लगाइए। दोनों सिरे खुले हों तो चार की कतार रोकी नहीं जा सकती।',
      },
      moves: [put('you', 6, 9, 2800)],
    },
    {
      chapter: 'four', ms: 4500,
      caption: {
        en: 'Asha can block only one end.',
        hi: 'आशा सिर्फ़ एक सिरा रोक सकती है।',
      },
      moves: [put('asha', 6, 10, 1500)],
    },
    {
      chapter: 'win', ms: 7000,
      caption: {
        en: 'Play the other end. Five stones in an unbroken line, across, down or diagonally, win the round.',
        hi: 'दूसरे सिरे पर गोटी रखिए। बिना टूटी पाँच गोटियाँ, आड़ी, खड़ी या तिरछी, और राउंड आपका।',
      },
      moves: [put('you', 6, 5, 2800)],
    },
    {
      chapter: 'rules', ms: 8000,
      caption: {
        en: 'A full board with no five is a draw. In a longer match the first move swaps each round.',
        hi: 'बोर्ड भर जाए और पाँच न बनें तो राउंड बराबर। लंबे मैच में हर राउंड पहली चाल बदलती है।',
      },
    },
    {
      chapter: 'rules', ms: 6000,
      caption: {
        en: 'Watch the timer. If it runs out, a good move near the last stone is played for you.',
        hi: 'समय पर नज़र रखिए। समय खत्म होने पर आख़िरी गोटी के पास आपकी जगह एक चाल चल दी जाती है।',
      },
    },
  ],
};
