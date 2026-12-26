// Darts "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// 301, one leg. The hand scatter is switched off for the demo through move.rng (u = 0.5, v = 0.25
// makes each gauss() zero), so every dart lands exactly where it is aimed.
// You: 180 (121 left), then T20 T20 leaves 1 = bust (back to 121), then T20 T7 D20 to finish.
// Asha: T20 20 1 (220 left), then T20 T20 T20 (40 left).
const calm = [0.5, 0.25, 0.5, 0.25];
// Segment paths in the sisal bed, four per number in board order (20, 1, 18, ...):
// inner single, treble, outer single, double.
const seg = (numIdx, ring) => ({ sel: '.drt-bed path', i: numIdx * 4 + ring });
const T20 = { x: 0, y: 103 }, S20 = { x: 0, y: 134.5 }, S1 = { x: 41.56, y: 127.92 };
const T7 = { x: -60.54, y: -83.33 }, D20 = { x: 0, y: 166 };
const dart = (by, p, at, tap) => ({ by, move: { type: 'throw', x: p.x, y: p.y }, rng: calm, at, ...(tap ? { tap } : {}) });

export default {
  seed: 5,
  options: { mode: '301', legs: 1, throwSeconds: 20, hand: 'normal' },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'throw', title: { en: 'Throwing', hi: 'डार्ट फेंकना' } },
    { id: 'score', title: { en: 'Scoring', hi: 'अंक' } },
    { id: 'bust', title: { en: 'Bust', hi: 'बस्ट' } },
    { id: 'finish', title: { en: 'Finishing', hi: 'ख़त्म करना' } },
    { id: 'modes', title: { en: 'Other games', hi: 'दूसरे खेल' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 7000,
      caption: {
        en: 'Darts is for 1 to 4 players. In 301 you count down from 301 to exactly zero, three darts a visit.',
        hi: 'डार्ट्स 1 से 4 लोगों का खेल है। 301 में आप 301 से ठीक शून्य तक गिनती घटाते हैं, हर बारी तीन डार्ट।',
      },
      tap: { sel: '.drt-scores', x: 0.8, y: 0.3 },
    },
    {
      chapter: 'throw', ms: 8500,
      caption: {
        en: 'Press on the board to aim and let go to throw. The circle shows how far your hand can stray.',
        hi: 'बोर्ड पर दबाकर निशाना लगाइए और छोड़कर डार्ट फेंकिए। घेरा बताता है कि हाथ कितना भटक सकता है।',
      },
      moves: [dart('you', T20, 4200, seg(0, 1))],
    },
    {
      chapter: 'score', ms: 8500,
      caption: {
        en: 'The thin middle ring trebles the number. Three treble 20s make 180, the best visit there is.',
        hi: 'बीच की पतली पट्टी नंबर को तिगुना करती है। तीन ट्रिपल 20 से 180 बनते हैं, एक बारी का सबसे बड़ा स्कोर।',
      },
      moves: [dart('you', T20, 2000, seg(0, 1)), dart('you', T20, 4800, seg(0, 1))],
    },
    {
      chapter: 'score', ms: 8000,
      caption: {
        en: 'Asha throws next: a treble 20, a single 20 and a 1. The thin outer ring would double the number.',
        hi: 'अब आशा की बारी: ट्रिपल 20, सिंगल 20 और 1। बाहर की पतली पट्टी नंबर को दुगना करती है।',
      },
      moves: [
        { tick: true, at: 400 },
        dart('asha', T20, 1800),
        dart('asha', S20, 3400),
        dart('asha', S1, 5000),
      ],
    },
    {
      chapter: 'bust', ms: 9000,
      caption: {
        en: 'You need 121. Two treble 20s would leave 1, which cannot be finished, so it is a bust and the score goes back.',
        hi: 'आपको 121 चाहिए। दो ट्रिपल 20 के बाद 1 बचता है, जिससे ख़त्म नहीं हो सकता, इसलिए बस्ट और स्कोर वापस।',
      },
      moves: [
        { tick: true, at: 400 },
        dart('you', T20, 3000, seg(0, 1)),
        dart('you', T20, 5600, seg(0, 1)),
      ],
    },
    {
      chapter: 'bust', ms: 7000,
      caption: {
        en: 'Asha hits three treble 20s and leaves 40. Going below zero is a bust too.',
        hi: 'आशा ने तीन ट्रिपल 20 लगाए और 40 बचे। शून्य से नीचे जाना भी बस्ट है।',
      },
      moves: [
        { tick: true, at: 400 },
        dart('asha', T20, 1800),
        dart('asha', T20, 3200),
        dart('asha', T20, 4600),
      ],
    },
    {
      chapter: 'finish', ms: 9000,
      caption: {
        en: 'The last dart must land on a double. Under the board you see a checkout: treble 20, treble 7, double 20.',
        hi: 'आख़िरी डार्ट डबल पर लगना चाहिए। बोर्ड के नीचे ख़त्म करने का रास्ता दिखता है: ट्रिपल 20, ट्रिपल 7, डबल 20।',
      },
      moves: [
        { tick: true, at: 400 },
        dart('you', T20, 5200, seg(0, 1)),
        dart('you', T7, 8200, seg(12, 1)),
      ],
    },
    {
      chapter: 'finish', ms: 6500,
      caption: {
        en: 'Double 20 for the win. The inner bull also counts as a double and is worth 50.',
        hi: 'डबल 20 और जीत। अंदर का बुल भी डबल गिना जाता है और 50 का होता है।',
      },
      moves: [dart('you', D20, 2200, seg(0, 3)), { tick: true, at: 5000 }],
    },
    {
      chapter: 'modes', ms: 8500,
      caption: {
        en: 'You can also play 501, or Around the Clock: hit 1 to 20 in order, then the bull. Any ring of the number counts.',
        hi: 'आप 501 भी खेल सकते हैं, या अराउंड द क्लॉक: 1 से 20 तक क्रम से, फिर बुल। नंबर की कोई भी पट्टी चलेगी।',
      },
    },
    {
      chapter: 'modes', ms: 6000,
      caption: {
        en: 'Watch the timer. If it runs out, a hurried dart is thrown at the middle for you.',
        hi: 'समय पर नज़र रखिए। समय ख़त्म होने पर आपकी ओर से बीच की तरफ़ जल्दबाज़ी का डार्ट चल जाता है।',
      },
    },
  ],
};
