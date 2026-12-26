// Memory Match "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// 16 cards, seed 5. The deck is [6,10,15,6,17,15,0,10,17,4,11,11,16,4,16,0] (card faces, by index), so the pairs are
// 0-3, 1-7, 2-5, 4-8, 6-15, 9-13, 10-11 and 12-14. The view only ever shows the faces that are turned up.
const card = (i) => ({ sel: '.mm-card', i });
const flip = (by, index, at, extra = {}) => ({ by, move: { type: 'flip', index }, tap: card(index), at, ...extra });
const quick = (pairs, from = 1000, gap = 450) => pairs.flat().map((index, k) => ({ by: 'you', move: { type: 'flip', index }, at: from + k * gap }));

export default {
  seed: 5,
  options: { grid: 16, turnTime: 20 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'flip', title: { en: 'Flipping cards', hi: 'पत्ते पलटना' } },
    { id: 'match', title: { en: 'Matching', hi: 'जोड़ी बनाना' } },
    { id: 'remember', title: { en: 'Remembering', hi: 'याद रखना' } },
    { id: 'win', title: { en: 'Winning', hi: 'जीत' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 6500,
      caption: {
        en: 'Memory Match is a card-pairing game. All cards lie face down. Find the most pairs.',
        hi: 'मेमोरी मैच पत्तों की जोड़ियाँ बनाने का खेल है। सारे पत्ते उल्टे रखे होते हैं। सबसे ज़्यादा जोड़ियाँ ढूँढिए।',
      },
      tap: { sel: '.mm-board', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'flip', ms: 8000,
      caption: {
        en: 'On your turn, tap two cards to turn them over. These two pictures are different, so it is a miss.',
        hi: 'अपनी बारी पर दो पत्तों पर टैप करके उन्हें पलटिए। ये दोनों तस्वीरें अलग हैं, इसलिए जोड़ी नहीं बनी।',
      },
      moves: [flip('you', 0, 2400), flip('you', 1, 4200)],
    },
    {
      chapter: 'flip', ms: 7000,
      caption: {
        en: 'Both cards stay up for a moment so everyone can see them, then turn back. The turn passes to Asha.',
        hi: 'दोनों पत्ते थोड़ी देर सबके देखने के लिए खुले रहते हैं, फिर वापस उल्टे हो जाते हैं। बारी आशा की।',
      },
      moves: [{ tick: true, at: 900 }],
    },
    {
      chapter: 'match', ms: 8000,
      caption: {
        en: 'Asha remembers where your first picture was. She flips its twin, then that card. A match stays face up.',
        hi: 'आशा को याद है कि आपकी पहली तस्वीर कहाँ थी। वह उसकी जोड़ी पलटती है, फिर वह पत्ता। जोड़ी बन गई तो पत्ते खुले रहते हैं।',
      },
      moves: [flip('asha', 3, 2000), flip('asha', 0, 3600)],
    },
    {
      chapter: 'match', ms: 7500,
      caption: {
        en: 'A match scores a point and the same player goes again. Asha tries two new cards and misses.',
        hi: 'जोड़ी बनने पर एक अंक मिलता है और वही खिलाड़ी फिर खेलता है। आशा दो नए पत्ते पलटती है और चूक जाती है।',
      },
      moves: [flip('asha', 2, 2000), flip('asha', 4, 3600)],
    },
    {
      chapter: 'remember', ms: 9000,
      caption: {
        en: 'Your turn. You remember where the other cards are, so you flip them in matching pairs and keep your turn.',
        hi: 'आपकी बारी। आपको बाकी पत्तों की जगह याद है, इसलिए आप उनकी जोड़ियाँ बनाते जाते हैं और बारी आपके पास रहती है।',
      },
      moves: [
        { tick: true, at: 400 },
        flip('you', 7, 1800), flip('you', 1, 3200),
        flip('you', 2, 4600), flip('you', 5, 6000),
      ],
    },
    {
      chapter: 'win', ms: 8000,
      caption: {
        en: 'You keep finding pairs while you remember them. When every pair is found, the player with the most pairs wins.',
        hi: 'जब तक जोड़ियाँ याद हैं, आप उन्हें ढूँढते जाते हैं। सारी जोड़ियाँ मिल जाने पर सबसे ज़्यादा जोड़ियों वाला जीतता है।',
      },
      moves: quick([[4, 8], [6, 15], [9, 13], [10, 11], [12, 14]]),
    },
    {
      chapter: 'win', ms: 5500,
      caption: {
        en: 'Watch the timer. If your time runs out, your turn passes to the next player.',
        hi: 'समय पर नज़र रखिए। समय खत्म होने पर बारी अगले खिलाड़ी को चली जाती है।',
      },
    },
  ],
};
