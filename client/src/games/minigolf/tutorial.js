// Mini Golf "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// A 3-hole round with Asha (seed 5). Every putt below was found with the real simulator: on hole 1
// your first putt stops short and Asha holes in one; on hole 2 (the dogleg) you both bank off the
// rail and hole out in two.
const pull = (dy = 0.22) => ({ sel: '.mg-svg', x: 0.5, y: 0.55, to: { sel: '.mg-svg', x: 0.5, y: 0.55 + dy } });
const putt = (by, angle, power, at = 2400, tap = null) => ({ by, move: { type: 'putt', angle, power }, at, ...(tap ? { tap } : {}) });

export default {
  seed: 5,
  options: { holes: 3, shotTime: 30 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'putt', title: { en: 'Putting', hi: 'पट लगाना' } },
    { id: 'turns', title: { en: 'Taking turns', hi: 'बारी-बारी से' } },
    { id: 'hazards', title: { en: 'Slopes, water, windmill', hi: 'ढलान, पानी, पवनचक्की' } },
    { id: 'score', title: { en: 'Scoring', hi: 'स्कोर' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 7000,
      caption: {
        en: 'Get the ball into the cup in as few strokes as you can. Fewest strokes over the round wins.',
        hi: 'जितने कम स्ट्रोक में हो सके, गेंद को कप में डालिए। पूरे राउंड में सबसे कम स्ट्रोक वाला जीतता है।',
      },
      tap: { sel: '.mg-svg', x: 0.5, y: 0.2 },
    },
    {
      chapter: 'putt', ms: 9500,
      caption: {
        en: 'Press anywhere and pull back, like a slingshot. The ball goes the opposite way, and a longer pull hits harder.',
        hi: 'कहीं भी दबाकर गुलेल की तरह पीछे खींचिए। गेंद उल्टी दिशा में जाती है, और लंबा खिंचाव ज़्यादा ज़ोर देता है।',
      },
      moves: [putt('you', 270, 0.45, 5600, pull(0.18))],
    },
    {
      chapter: 'turns', ms: 7000,
      caption: {
        en: 'That one stopped short. Now Asha putts. Players take turns, one stroke each.',
        hi: 'यह गेंद थोड़ी पहले रुक गई। अब आशा की बारी। खिलाड़ी एक-एक स्ट्रोक बारी-बारी से लगाते हैं।',
      },
      moves: [putt('asha', 270.05, 0.525, 2600)],
    },
    {
      chapter: 'turns', ms: 7000,
      caption: {
        en: 'Asha holed it in one. You finish with a gentle putt. Short putts need only a short pull.',
        hi: 'आशा ने एक ही स्ट्रोक में डाल दी। आप एक हल्के पट से खत्म कीजिए। छोटे पट के लिए छोटा खिंचाव काफ़ी है।',
      },
      moves: [putt('you', 269.99, 0.245, 3800, pull(0.1))],
    },
    {
      chapter: 'turns', ms: 5000,
      caption: {
        en: 'When everyone is in, the next hole starts.',
        hi: 'सबकी गेंद अंदर जाते ही अगला होल शुरू होता है।',
      },
      moves: [{ tick: true, at: 3600 }],
    },
    {
      chapter: 'hazards', ms: 8500,
      caption: {
        en: 'Walls bounce the ball, so you can play off the rail around a corner. Here both of you bank in two.',
        hi: 'दीवार से गेंद टकराकर लौटती है, इसलिए मोड़ पर दीवार से खेल सकते हैं। यहां दोनों ने दो स्ट्रोक में डाली।',
      },
      moves: [putt('you', 301.84, 0.785, 2000), putt('asha', 285.59, 0.47, 3600), putt('you', 325.21, 0.625, 5200), putt('asha', 331.47, 0.295, 7000)],
    },
    {
      chapter: 'hazards', ms: 8500,
      caption: {
        en: 'Later holes have slopes, sand, water and a windmill. Water costs a stroke, and the sails can knock you back.',
        hi: 'आगे के होल में ढलान, रेत, पानी और पवनचक्की है। पानी में एक स्ट्रोक जुड़ता है, और पंखे गेंद को लौटा सकते हैं।',
      },
    },
    {
      chapter: 'score', ms: 8000,
      caption: {
        en: 'Each hole allows 6 strokes. If you are not in by then, you score 7. Lowest total wins.',
        hi: 'हर होल में 6 स्ट्रोक तक की छूट है। तब तक अंदर न जाए तो 7 गिने जाते हैं। सबसे कम कुल वाला जीतता है।',
      },
      tap: { sel: '.mg-players', x: 0.5, y: 0.5 },
    },
  ],
};
