// Bagh-Chal "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// Points on the 5x5 board are numbered row by row, 0 top left to 24 bottom right.
const pt = (i) => ({ sel: '.bc-board', x: ((i % 5) + 0.5) / 5, y: (Math.floor(i / 5) + 0.5) / 5 });
const put = (to, at) => ({ by: 'you', move: { type: 'place', to }, at, tap: pt(to) });
const tiger = (from, to, at) => ({ by: 'asha', move: { type: 'move', from, to }, at });

export default {
  seed: 3,
  options: { variant: 'baghchal', side: 'goats', captures: 5, turnTime: 60 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'place', title: { en: 'Placing goats', hi: 'बकरियाँ रखना' } },
    { id: 'jump', title: { en: 'Tiger jumps', hi: 'बाघ की छलाँग' } },
    { id: 'move', title: { en: 'Moving', hi: 'चलना' } },
    { id: 'end', title: { en: 'Winning', hi: 'जीत' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 7500,
      caption: {
        en: 'Four tigers against twenty goats. You play the goats here. Trap every tiger before they take five goats.',
        hi: 'चार बाघ और बीस बकरियाँ। यहाँ आप बकरियाँ खेल रहे हैं। पाँच बकरियाँ जाने से पहले हर बाघ को घेर लीजिए।',
      },
      tap: { sel: '.bc-board', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'place', ms: 7000,
      caption: {
        en: 'Goats move first. Tap any empty point to bring a goat onto the board.',
        hi: 'पहली चाल बकरियों की। किसी भी खाली बिंदु पर टैप करके बकरी बोर्ड पर लाइए।',
      },
      moves: [put(22, 2400), tiger(24, 23, 4800)],
    },
    {
      chapter: 'jump', ms: 8000,
      caption: {
        en: 'The tiger now sits next to your goat with an empty point behind it. Fill that point and the jump is blocked.',
        hi: 'अब बाघ आपकी बकरी के पास है और उसके पीछे खाली बिंदु है। वह बिंदु भर दीजिए, छलाँग रुक जाएगी।',
      },
      moves: [put(21, 3000), tiger(4, 8, 5600)],
    },
    {
      chapter: 'jump', ms: 8500,
      caption: {
        en: 'A goat left alone in front of a tiger is lost. The tiger jumps straight over it and takes it.',
        hi: 'बाघ के सामने अकेली बकरी नहीं बचती। बाघ सीधा उसके ऊपर से कूदकर उसे मार लेता है।',
      },
      moves: [put(12, 2200), tiger(8, 16, 5000)],
    },
    {
      chapter: 'move', ms: 8000,
      caption: {
        en: 'Diagonal moves and jumps only follow the diagonal lines drawn on the board.',
        hi: 'तिरछी चाल और छलाँग सिर्फ़ बोर्ड पर बनी तिरछी लाइनों पर ही चलती हैं।',
      },
      moves: [put(2, 2600), tiger(16, 17, 5200)],
    },
    {
      chapter: 'move', ms: 7500,
      caption: {
        en: 'Once all twenty goats are in, goats move one step along a line instead. Keep them in tight groups.',
        hi: 'बीसों बकरियाँ आ जाने के बाद वे लाइन पर एक कदम चलती हैं। उन्हें पास-पास झुंड में रखिए।',
      },
    },
    {
      chapter: 'end', ms: 8500,
      caption: {
        en: 'Goats win when no tiger can move. Tigers win after five captures. A repeated position is a draw.',
        hi: 'जब कोई बाघ चल न सके तो बकरियाँ जीतती हैं। पाँच शिकार पर बाघ जीतते हैं। वही स्थिति बार-बार आए तो बराबरी।',
      },
    },
  ],
};
