// Village Mystery (mafia) "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// Five players, shown from the Kotwal's seat. With seed 2: you are the Kotwal, Ravi is the thief, Kiran the Vaidya,
// Asha and Meera are villagers. Night 1 the thief takes Asha, the village votes Ravi out on day 1.
const seat = (en, hi) => ({ sel: '.vm-seat button', label: `${en}|${hi}` });
const RAVI = seat('Ravi', 'रवि');
const night = (by, target, at, tap) => ({ by, move: { type: 'night', target }, at, ...(tap ? { tap } : {}) });
const vote = (by, target, at, tap) => ({ by, move: { type: 'vote', target }, at, ...(tap ? { tap } : {}) });
const tick = (at) => ({ tick: true, at });
const accuse = (by, target, why, at, tap) => ({ by, move: { type: 'accuse', target, ...(why ? { why } : {}) }, at, ...(tap ? { tap } : {}) });

export default {
  seed: 2,
  options: { nightSeconds: 45, daySeconds: 90, voteSeconds: 30, reveal: true },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
    { id: 'ravi', name: { en: 'Ravi', hi: 'रवि' }, isBot: true },
    { id: 'meera', name: { en: 'Meera', hi: 'मीरा' }, isBot: true },
    { id: 'kiran', name: { en: 'Kiran', hi: 'किरण' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'roles', title: { en: 'Secret roles', hi: 'गुप्त भूमिकाएँ' } },
    { id: 'night', title: { en: 'Night', hi: 'रात' } },
    { id: 'day', title: { en: 'Day and voting', hi: 'दिन और वोट' } },
    { id: 'win', title: { en: 'Winning', hi: 'जीत' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 7500,
      caption: {
        en: 'Village Mystery is for five to ten players. A few thieves hide among the villagers, and nobody knows who is who.',
        hi: 'विलेज मिस्ट्री पाँच से दस लोगों का खेल है। गाँव वालों के बीच कुछ चोर छिपे हैं, और किसी को पता नहीं कि कौन क्या है।',
      },
    },
    {
      chapter: 'goal', ms: 7500,
      caption: {
        en: 'Villagers win when every thief is out. Thieves win when they are as many as everyone else left.',
        hi: 'सारे चोर बाहर होते ही गाँव वाले जीतते हैं। बाकी लोगों के बराबर चोर बचते ही चोर जीत जाते हैं।',
      },
    },
    {
      chapter: 'roles', ms: 8000,
      caption: {
        en: 'Everyone gets a secret role. Tap your card to peek, and tap again to hide it. You are the Kotwal, who can inspect one player each night.',
        hi: 'सबको एक गुप्त भूमिका मिलती है। देखने के लिए अपना कार्ड छुइए, छिपाने के लिए फिर छुइए। आप कोतवाल हैं, जो हर रात एक खिलाड़ी की जाँच कर सकता है।',
      },
      tap: { sel: '.vm-card' },
    },
    {
      chapter: 'night', ms: 8500,
      caption: {
        en: 'The game starts at night. Pick a player and confirm. You inspect Ravi, and the Kotwal learns whether that player is a thief.',
        hi: 'खेल रात से शुरू होता है। एक खिलाड़ी चुनिए और पक्का कीजिए। आप रवि की जाँच करते हैं, और कोतवाल को पता चल जाता है कि वह चोर है या नहीं।',
      },
      moves: [night('you', 'ravi', 4200, RAVI)],
    },
    {
      chapter: 'night', ms: 8500,
      caption: {
        en: 'At the same time the thieves choose someone to take, and the Vaidya chooses someone to protect. Here Kiran protects Meera, and Ravi takes Asha.',
        hi: 'उसी समय चोर किसी को चुनते हैं, और वैद्य किसी को बचाने के लिए चुनता है। यहाँ किरण मीरा को बचाते हैं, और रवि आशा को चुनता है।',
      },
      moves: [night('kiran', 'meera', 1500), night('ravi', 'asha', 3500)],
    },
    {
      chapter: 'night', ms: 7500,
      caption: {
        en: 'At dawn the village learns the result. Asha was taken, and she is out of the game. Her role is shown to everyone.',
        hi: 'सुबह गाँव को नतीजा पता चलता है। आशा को चोर ने ले लिया, और वे खेल से बाहर हैं। उनकी भूमिका सबको दिखा दी जाती है।',
      },
    },
    {
      chapter: 'day', ms: 8000,
      caption: {
        en: 'Now it is day. Everyone talks in the room chat. Your inspection showed Ravi is a thief, but you have to convince the others.',
        hi: 'अब दिन है। सब रूम चैट में बातचीत करते हैं। आपकी जाँच में रवि चोर निकला, पर बाकी सबको यकीन दिलाना आपका काम है।',
      },
      moves: [tick(1000)],
      tap: { sel: '.vm-ring', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'day', ms: 8000,
      caption: {
        en: 'You can also name a suspect and give a reason. Everyone sees it, bots too. When all have spoken, voting opens early.',
        hi: 'आप किसी संदिग्ध का नाम और वजह भी बता सकते हैं। यह सबको दिखता है, बॉट भी ऐसे ही बोलते हैं। सबके बोल लेने पर वोट जल्दी खुलता है।',
      },
      moves: [accuse('you', 'ravi', null, 2600, RAVI), accuse('kiran', 'ravi', 'votes', 4400), accuse('ravi', 'meera', 'quiet', 6000)],
    },
    {
      chapter: 'day', ms: 8000,
      caption: {
        en: 'When the talking time ends, everyone votes. Tap the player you want out, then confirm. You can also skip your vote.',
        hi: 'बातचीत का समय खत्म होते ही सब वोट देते हैं। जिसे बाहर करना है उसे छुइए, फिर पक्का कीजिए। आप वोट छोड़ भी सकते हैं।',
      },
      moves: [tick(800), vote('you', 'ravi', 4800, RAVI)],
    },
    {
      chapter: 'day', ms: 8000,
      caption: {
        en: 'Kiran and Meera trust you and vote for Ravi too. Ravi votes for Meera. Most votes is exiled. On a tie there is one runoff vote between the tied players.',
        hi: 'किरण और मीरा आप पर भरोसा करके रवि को वोट देते हैं। रवि मीरा को वोट देता है। सबसे ज़्यादा वोट वाला बाहर होता है। बराबरी पर उन्हीं के बीच फिर वोट होता है।',
      },
      moves: [vote('kiran', 'ravi', 1400), vote('meera', 'ravi', 2800), vote('ravi', 'meera', 4200)],
    },
    {
      chapter: 'win', ms: 8000,
      caption: {
        en: 'Ravi is exiled and he was the only thief, so the villagers win. The Vaidya can protect themselves only once.',
        hi: 'रवि बाहर हो गया और वही अकेला चोर था, इसलिए गाँव वाले जीत गए। वैद्य अपने आप को सिर्फ़ एक बार बचा सकता है।',
      },
      moves: [tick(1200)],
    },
    {
      chapter: 'win', ms: 6500,
      caption: {
        en: 'If time runs out at night or on the vote, that action is simply skipped. Play again and try a different role.',
        hi: 'रात या वोट में समय खत्म हो जाए तो वह काम बस छूट जाता है। दोबारा खेलिए और कोई और भूमिका आज़माइए।',
      },
    },
  ],
};
