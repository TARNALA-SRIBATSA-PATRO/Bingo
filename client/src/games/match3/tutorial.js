// Gem Match "how to play" video (see client/src/play/tutorial/README.md). The board notices it is
// inside the tutorial player and runs a demo game with the built-in bot on the real simulation, so
// the captions describe what is happening on screen. No moves are sent.
const stage = (x, y) => ({ sel: '.ar-stage', x, y });

export default {
  seed: 7,
  options: { duration: 0, mode: 'levels' },
  players: [{ id: 'you', name: { en: 'You', hi: 'आप' } }],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'swap', title: { en: 'Swapping', hi: 'अदला-बदली' } },
    { id: 'special', title: { en: 'Special pieces', hi: 'खास टुकड़े' } },
    { id: 'modes', title: { en: 'Levels and racing', hi: 'लेवल और रेस' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 7000,
      caption: { en: 'Line up three or more gems or sweets of one kind, across or down. They go away and you score.', hi: 'एक तरह के तीन या ज़्यादा रत्न या मिठाइयाँ आड़ी या खड़ी कतार में लगाएँ। वे हट जाते हैं और अंक मिलते हैं।' },
    },
    {
      chapter: 'swap', ms: 7500,
      caption: { en: 'Swipe a piece towards its neighbour, or tap one and then the other. A swap that makes no line is taken back.', hi: 'किसी टुकड़े को पड़ोसी की तरफ़ स्वाइप करें, या पहले एक फिर दूसरे पर टैप करें। कतार न बने तो अदला-बदली वापस हो जाती है।' },
      tap: { ...stage(0.4, 0.5), to: stage(0.52, 0.5) },
    },
    {
      chapter: 'swap', ms: 7000,
      caption: { en: 'Pieces above fall into the gaps. New lines clear by themselves, and each step of the chain is worth more.', hi: 'ऊपर के टुकड़े खाली जगह में गिरते हैं। नई कतारें अपने आप हटती हैं, और लड़ी का हर कदम ज़्यादा अंक देता है।' },
    },
    {
      chapter: 'special', ms: 7500,
      caption: { en: 'Four in a line makes a striped piece. Clear it and it sweeps away its whole row or column.', hi: 'चार की कतार से धारीदार टुकड़ा बनता है। उसे हटाने पर पूरी पंक्ति या स्तंभ साफ़ हो जाता है।' },
    },
    {
      chapter: 'special', ms: 7000,
      caption: { en: 'Five in a line, or an L or T shape, makes a ringed bomb that clears the square around it.', hi: 'पाँच की कतार, या L या T आकार से घेरे वाला बम बनता है, जो आसपास का चौकोर साफ़ करता है।' },
    },
    {
      chapter: 'modes', ms: 7500,
      caption: { en: 'In Levels, reach the score and collect the shown pieces before the moves run out. Unused moves add a bonus.', hi: 'लेवल में चालें खत्म होने से पहले स्कोर बनाएँ और दिखाए गए टुकड़े जमा करें। बची चालों का बोनस मिलता है।' },
      tap: stage(0.5, 0.92),
    },
    {
      chapter: 'modes', ms: 7000,
      caption: { en: 'Endless gives 40 moves, or a time limit. In a race everyone gets the same board and the top score wins.', hi: 'अंतहीन में 40 चालें या समय सीमा होती है। रेस में सबको एक जैसा बोर्ड मिलता है और सबसे ज़्यादा स्कोर जीतता है।' },
    },
  ],
};
