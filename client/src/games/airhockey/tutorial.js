// Air Hockey "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// A 3-kick shootout with Asha, the way rooms play it. Every kick was checked with the real kick
// physics: your corner shots beat a keeper in the middle, straight shots at the middle are saved.
const pull = { sel: '.ah-svg', x: 0.5, y: 0.66, to: { sel: '.ah-svg', x: 0.47, y: 0.86 } };
const keep = { sel: '.ah-svg', x: 0.5, y: 0.9 };
const shoot = (by, x, angle, at, tap = null) => ({ by, move: { type: 'shoot', x, angle, power: 0.85 }, at, ...(tap ? { tap } : {}) });
const guard = (by, x, at, tap = null) => ({ by, move: { type: 'guard', x }, at, ...(tap ? { tap } : {}) });
const tick = (at) => ({ tick: true, at });

export default {
  seed: 2,
  options: { mode: 'shootout', kicks: 3, pickTime: 15 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The game', hi: 'खेल' } },
    { id: 'shoot', title: { en: 'Shooting', hi: 'शॉट लेना' } },
    { id: 'keep', title: { en: 'Keeping goal', hi: 'गोल बचाना' } },
    { id: 'win', title: { en: 'Winning', hi: 'जीत' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 8000,
      caption: {
        en: 'On one device you play live: move your mallet with your finger and strike the puck into the far goal.',
        hi: 'एक ही डिवाइस पर लाइव खेल होता है: उंगली से मैलेट चलाइए और पक को सामने के गोल में मारिए।',
      },
      tap: { sel: '.ah-svg', x: 0.5, y: 0.8 },
    },
    {
      chapter: 'goal', ms: 7000,
      caption: {
        en: 'Online rooms play a penalty shootout. You take turns to shoot and to keep goal.',
        hi: 'ऑनलाइन रूम में पेनल्टी शूटआउट होता है। बारी-बारी से शॉट लेते हैं और गोल बचाते हैं।',
      },
    },
    {
      chapter: 'shoot', ms: 10000,
      caption: {
        en: 'Slide the puck to a spot, then press on it and pull back. The puck goes the opposite way. Let go to shoot.',
        hi: 'पक को किसी जगह खिसकाइए, फिर उस पर दबाकर पीछे खींचिए। पक उल्टी दिशा में जाती है। छोड़ते ही शॉट।',
      },
      moves: [guard('asha', 0.5, 2000), shoot('you', 0.5, 263.29, 6200, pull)],
    },
    {
      chapter: 'shoot', ms: 6000,
      caption: {
        en: 'Asha guessed the middle, and your shot went into the corner. Goal.',
        hi: 'आशा ने बीच चुना था, और आपका शॉट कोने में गया। गोल।',
      },
      moves: [tick(4600)],
    },
    {
      chapter: 'keep', ms: 9000,
      caption: {
        en: 'Now you keep goal. Tap where to stand on the crease, then confirm. The shooter cannot see your pick.',
        hi: 'अब आप कीपर हैं। क्रीज़ पर खड़े होने की जगह टैप करें, फिर पक्का करें। शूटर आपका चुनाव नहीं देख सकता।',
      },
      moves: [guard('you', 0.5, 3200, keep), shoot('asha', 0.5, 270, 5200)],
    },
    {
      chapter: 'keep', ms: 6000,
      caption: {
        en: 'Asha shot at the middle and you were there. Saved.',
        hi: 'आशा ने बीच में मारा और आप वहीं थे। बचा लिया।',
      },
      moves: [tick(4600)],
    },
    {
      chapter: 'win', ms: 12000,
      caption: {
        en: 'The kicks go on in turn. Corners beat a keeper in the middle, so mix up where you shoot and where you stand.',
        hi: 'शॉट बारी-बारी से चलते रहते हैं। कोने के शॉट बीच वाले कीपर को हराते हैं, इसलिए शॉट और जगह बदलते रहिए।',
      },
      moves: [
        guard('asha', 0.5, 1200), shoot('you', 0.5, 276.71, 2200), tick(5000),
        shoot('asha', 0.35, 284.83, 6200), guard('you', 0.4, 7000), tick(10000),
      ],
    },
    {
      chapter: 'win', ms: 9000,
      caption: {
        en: 'Most goals after the kicks wins. If you are level, sudden death decides it.',
        hi: 'सारे शॉट के बाद ज़्यादा गोल वाला जीतता है। बराबरी हो तो सडन डेथ से फ़ैसला होता है।',
      },
      moves: [guard('asha', 0.5, 1200), shoot('you', 0.5, 270, 2400), tick(5200), guard('you', 0.5, 6000), shoot('asha', 0.5, 270, 6800)],
    },
  ],
};
