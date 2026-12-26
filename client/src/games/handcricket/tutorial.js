// Hand Cricket "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// setupRng 0.1 makes "you" the caller. One over, one wicket.
const num = (n) => ({ sel: '.hc-key', i: n - 1 });
const you = (n, at) => ({ by: 'you', move: { n }, at, tap: num(n) });
const asha = (n, at) => ({ by: 'asha', move: { n }, at });
const next = (at) => ({ tick: true, at });

export default {
  seed: 5,
  setupRng: [0.1],
  options: { overs: 1, wickets: 1, pickSeconds: 30 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'toss', title: { en: 'The toss', hi: 'टॉस' } },
    { id: 'bat', title: { en: 'Batting', hi: 'बल्लेबाज़ी' } },
    { id: 'out', title: { en: 'Out', hi: 'आउट' } },
    { id: 'chase', title: { en: 'The chase', hi: 'पीछा' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 6000,
      caption: {
        en: 'Hand Cricket is played by two. Score more runs than your opponent by showing 1 to 6 fingers.',
        hi: 'हैंड क्रिकेट दो खिलाड़ियों का खेल है। 1 से 6 उंगलियाँ दिखाकर सामने वाले से ज़्यादा रन बनाइए।',
      },
    },
    {
      chapter: 'toss', ms: 5500,
      caption: { en: 'First the toss. You call odd or even.', hi: 'पहले टॉस। आप विषम या सम बोलते हैं।' },
      moves: [{ by: 'you', move: { call: 'odd' }, at: 2600, tap: { sel: '.hc-key', i: 0 } }],
    },
    {
      chapter: 'toss', ms: 7000,
      caption: {
        en: 'Both show fingers. 3 and 2 make 5, which is odd, so you choose first.',
        hi: 'दोनों उंगलियाँ दिखाते हैं। 3 और 2 मिलकर 5, यानी विषम, इसलिए चुनाव आपका।',
      },
      moves: [you(3, 2200), asha(2, 3600)],
    },
    {
      chapter: 'bat', ms: 5500,
      caption: { en: 'Choose to bat or to bowl. Here you bat.', hi: 'बल्लेबाज़ी या गेंदबाज़ी चुनिए। यहाँ आप बल्लेबाज़ी करते हैं।' },
      moves: [{ by: 'you', move: { choose: 'bat' }, at: 2400, tap: { sel: '.hc-key', i: 0 } }],
    },
    {
      chapter: 'bat', ms: 7500,
      caption: {
        en: 'Each ball both pick in secret. The numbers differ, so you score your own number: 4 runs.',
        hi: 'हर गेंद पर दोनों छिपाकर अंक चुनते हैं। अंक अलग हैं, तो आपको अपने अंक के 4 रन मिलते हैं।',
      },
      moves: [you(4, 2200), asha(2, 3600)],
    },
    {
      chapter: 'bat', ms: 7000,
      caption: {
        en: 'A thumb alone is 6, the biggest score. The other hand shows 1, so you take all six.',
        hi: 'अकेला अंगूठा 6 है, सबसे बड़ा स्कोर। सामने 1 है, तो पूरे छह रन आपके।',
      },
      moves: [next(600), you(6, 2400), asha(1, 3800)],
    },
    {
      chapter: 'out', ms: 8000,
      caption: {
        en: 'Now both show 5. Same number means out. With one wicket, your innings ends at 10.',
        hi: 'अब दोनों ने 5 दिखाया। एक जैसा अंक यानी आउट। एक ही विकेट है, तो पारी 10 रन पर खत्म।',
      },
      moves: [next(600), you(5, 2400), asha(5, 3800)],
    },
    {
      chapter: 'chase', ms: 8000,
      caption: {
        en: 'Now Asha bats and needs 11 to win. You bowl: try to pick the same number.',
        hi: 'अब आशा की बल्लेबाज़ी, जीत के लिए 11 चाहिए। आप गेंद डालते हैं: वही अंक पकड़ने की कोशिश कीजिए।',
      },
      moves: [next(600), next(2200), you(2, 4200), asha(6, 5400)],
    },
    {
      chapter: 'chase', ms: 8000,
      caption: {
        en: 'You match the 4. Asha is out on 6 runs and you win the match.',
        hi: 'आपने 4 पकड़ लिया। आशा 6 रन पर आउट, और मैच आपका।',
      },
      moves: [next(600), you(4, 2400), asha(4, 3800), next(5600)],
    },
  ],
};
