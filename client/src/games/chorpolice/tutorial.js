// Chor Police "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// Shown from You's seat: You hold the Mantri chit in both rounds, so the demo sees the guess. Chits are dealt from
// setupRng and from the rng of the tick that starts round 2.
//   round 1: You mantri, Asha raja, Ravi chor, Meera sipahi   (the guess is right)
//   round 2: You mantri, Asha chor, Ravi sipahi, Meera raja   (the guess is wrong)
const suspect = (i) => ({ sel: '.cp-chit.is-suspect', i });

export default {
  seed: 13,
  setupRng: [0.625, 0.8333333333333334, 0.25],
  options: { rounds: 5, guessSeconds: 30 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
    { id: 'ravi', name: { en: 'Ravi', hi: 'रवि' }, isBot: true },
    { id: 'meera', name: { en: 'Meera', hi: 'मीरा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'chits', title: { en: 'The four chits', hi: 'चार पर्चियाँ' } },
    { id: 'guess', title: { en: 'Finding the Chor', hi: 'चोर को पकड़ना' } },
    { id: 'wrong', title: { en: 'A wrong guess', hi: 'गलत अंदाज़ा' } },
    { id: 'win', title: { en: 'Winning', hi: 'जीत' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 7000,
      caption: {
        en: 'Chor Police is for four players. Each round, secret chits are dealt: Raja, Mantri, Sipahi and Chor.',
        hi: 'चोर पुलिस चार लोगों का खेल है। हर राउंड में गुप्त पर्चियाँ बँटती हैं: राजा, मंत्री, सिपाही और चोर।',
      },
    },
    {
      chapter: 'chits', ms: 8500,
      caption: {
        en: 'Raja scores 1000, Mantri 800, Sipahi 500 and Chor 0. You see only your own chit, here the Mantri. The Raja is open to all.',
        hi: 'राजा के 1000, मंत्री के 800, सिपाही के 500 और चोर के 0 अंक। आपको सिर्फ़ अपनी पर्ची दिखती है, यहाँ मंत्री। राजा सबको दिखता है।',
      },
      tap: { sel: '.cp-mychit', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'chits', ms: 6500,
      caption: {
        en: 'Asha is the Raja. She calls out, Mantri, find the Chor.',
        hi: 'आशा राजा है। वह पुकारती है, मंत्री, चोर को ढूँढो।',
      },
      moves: [{ by: 'asha', move: { type: 'call' }, at: 2000 }],
    },
    {
      chapter: 'guess', ms: 8500,
      caption: {
        en: 'Now you are the Mantri. Two players are hidden: the Sipahi and the Chor. Tap the one you think is the Chor.',
        hi: 'अब आप मंत्री हैं। दो खिलाड़ी छिपे हैं: सिपाही और चोर। जिसे आप चोर समझते हैं, उस पर टैप कीजिए।',
      },
      moves: [{ by: 'you', move: { type: 'guess', target: 'ravi' }, tap: suspect(0), at: 4200 }],
    },
    {
      chapter: 'guess', ms: 8500,
      caption: {
        en: 'Right guess. Ravi was the Chor. Everyone keeps the points of their own chit, and the Chor gets nothing.',
        hi: 'सही अंदाज़ा। रवि ही चोर था। सबको अपनी पर्ची के अंक मिलते हैं, और चोर को कुछ नहीं।',
      },
    },
    {
      chapter: 'wrong', ms: 8500,
      caption: {
        en: 'New round, new chits. You are the Mantri again, but this time you guess Ravi, and the Chor was Asha.',
        hi: 'नया राउंड, नई पर्चियाँ। आप फिर मंत्री हैं, पर इस बार आपने रवि को चुना, और चोर आशा थी।',
      },
      moves: [
        { tick: true, rng: [0.125, 0.8333333333333334, 0.25], at: 400 },
        { by: 'meera', move: { type: 'call' }, at: 2400 },
        { by: 'you', move: { type: 'guess', target: 'ravi' }, tap: suspect(1), at: 5600 },
      ],
    },
    {
      chapter: 'wrong', ms: 8000,
      caption: {
        en: 'A wrong guess hands the Mantri\'s 800 points to the Chor. You get 0 and Asha takes 800.',
        hi: 'गलत अंदाज़ा लगे तो मंत्री के 800 अंक चोर को मिल जाते हैं। आपको 0 मिला और आशा को 800।',
      },
    },
    {
      chapter: 'win', ms: 7500,
      caption: {
        en: 'After the last round, the player with the highest total wins. If you run out of time, the guess is made at random.',
        hi: 'आखिरी राउंड के बाद सबसे ज़्यादा कुल अंक वाला जीतता है। समय खत्म हो जाए तो अंदाज़ा अपने आप लगा दिया जाता है।',
      },
    },
  ],
};
