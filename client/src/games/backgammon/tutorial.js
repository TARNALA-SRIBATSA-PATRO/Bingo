// Backgammon "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// The opening roll is set with setupRng (you 3, Asha 1); later rolls with rng: [die(a), die(b)].
// Points are board indexes 0..23; your point n is index n - 1 (your home board is points 1 to 6).
import { die } from '../../play/tutorial/script.js';

const ROLL = { sel: '.bg-roll' };
const pt = (n) => ({ sel: '.bg-zone', label: `^(Point|खाना) ${n},` });
const roll = (by, a, b, at, tap) => ({ by, move: { type: 'roll' }, rng: [die(a), die(b)], at, ...(tap ? { tap: ROLL } : {}) });
const step = (by, from, to, at, tap) => ({ by, move: { type: 'move', from, to }, at, ...(tap ? { tap } : {}) });

export default {
  seed: 4,
  setupRng: [die(3), die(1)],
  options: { match: 1, cube: 'off', turnTime: 60 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'move', title: { en: 'Moving', hi: 'चाल चलना' } },
    { id: 'hit', title: { en: 'Hitting and the bar', hi: 'मारना और पट्टी' } },
    { id: 'off', title: { en: 'Bearing off', hi: 'गोटियाँ निकालना' } },
    { id: 'score', title: { en: 'Scoring', hi: 'अंक' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 7500,
      caption: {
        en: 'Each player has fifteen checkers. You move yours round toward your home board, bottom right, then bear them off.',
        hi: 'हर खिलाड़ी की पंद्रह गोटियाँ हैं। आप अपनी गोटियाँ नीचे दाईं ओर अपने घर की तरफ़ ले जाते हैं, फिर बाहर निकालते हैं।',
      },
      tap: { sel: '.bg-board', x: 0.72, y: 0.8 },
    },
    {
      chapter: 'move', ms: 8000,
      caption: {
        en: 'You won the opening roll with 3 and 1. Move one checker 3 and another 1, and both land on your 5 point. Two checkers make it safe.',
        hi: 'शुरुआती पासे में आपके 3 और 1 आए। एक गोटी 3 चलाइए और दूसरी 1, दोनों आपके 5 नंबर खाने पर पहुँचीं। दो गोटियाँ उसे सुरक्षित बनाती हैं।',
      },
      moves: [step('you', 7, 4, 2000, pt(8)), step('you', 5, 4, 4600, pt(6))],
    },
    {
      chapter: 'move', ms: 7000,
      caption: {
        en: 'Asha rolls 6 and 4. A point with two or more of your checkers is closed to Asha, so a single checker is left alone.',
        hi: 'आशा के 6 और 4 आए। जिस खाने पर आपकी दो या ज़्यादा गोटियाँ हों वहाँ आशा नहीं रुक सकतीं, इसलिए एक गोटी अकेली रह गई।',
      },
      moves: [roll('asha', 6, 4, 1200), step('asha', 0, 6, 2600), step('asha', 11, 15, 4000)],
    },
    {
      chapter: 'hit', ms: 8500,
      caption: {
        en: 'You roll 6 and 1. Land on a single checker to hit it. It goes to the bar in the middle.',
        hi: 'आपके 6 और 1 आए। अकेली गोटी पर पहुँचकर उसे मारिए। वह बीच की पट्टी पर चली जाती है।',
      },
      moves: [roll('you', 6, 1, 1500, true), step('you', 12, 6, 3800, pt(13)), step('you', 7, 6, 6200, pt(8))],
    },
    {
      chapter: 'hit', ms: 7500,
      caption: {
        en: 'A checker on the bar must come back in, in your home board, before Asha can move anything else.',
        hi: 'पट्टी वाली गोटी को आपके घर में वापस उतरना होता है, उससे पहले आशा कोई और गोटी नहीं चला सकतीं।',
      },
      moves: [roll('asha', 5, 2, 1200), step('asha', 'bar', 1, 2800), step('asha', 16, 21, 4400)],
    },
    {
      chapter: 'hit', ms: 7000,
      caption: {
        en: 'Doubles give four moves. Made a mistake? Undo takes back the moves of this turn before it ends.',
        hi: 'दोनों पासों पर एक जैसा अंक आए तो चार चालें मिलती हैं। गलती हुई? बारी खत्म होने से पहले वापस लें से चालें लौट जाती हैं।',
      },
      moves: [roll('you', 4, 2, 1400, true), step('you', 12, 8, 3200, pt(13)), { by: 'you', move: { type: 'undo' }, at: 5200, tap: { sel: '.bg-btn' } }],
    },
    {
      chapter: 'off', ms: 8000,
      caption: {
        en: 'When all fifteen of your checkers are in your home board, you bear them off into the tray. You must use both dice when you can.',
        hi: 'जब आपकी पंद्रहों गोटियाँ घर में आ जाएँ, तो उन्हें किनारे की ट्रे में निकालिए। जब हो सके, दोनों पासे इस्तेमाल करने ही होंगे।',
      },
      tap: { sel: '.bg-board', x: 0.95, y: 0.75 },
    },
    {
      chapter: 'score', ms: 8500,
      caption: {
        en: 'Bear off all fifteen first to win one point. Two for a gammon if Asha has borne off none, three for a backgammon.',
        hi: 'सबसे पहले पंद्रहों निकालें तो एक अंक। आशा ने एक भी नहीं निकाली हो तो गैमन के दो, और बैकगैमन के तीन अंक।',
      },
    },
    {
      chapter: 'score', ms: 7000,
      caption: {
        en: 'Play a match to 3 or 5 points, and turn on the doubling cube to raise the stakes before you roll.',
        hi: '3 या 5 अंकों का मैच खेलिए, और पासे से पहले दाँव बढ़ाने के लिए डबलिंग क्यूब चालू कीजिए।',
      },
    },
  ],
};
