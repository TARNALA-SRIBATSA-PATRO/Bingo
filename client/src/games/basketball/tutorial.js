// Basketball Shootout "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// Race mode, so both shooters work through their racks at the same time. setupRng fixes the game's hidden
// hand-wobble seed, so the scripted shots land as the captions say: your first ball is a swish, the next one
// goes in off the glass, a long one misses off the glass, and the money ball drops for 2.
const field = (x, y) => ({ sel: '.bb-field', x, y });
// Swipe from low on the court up and toward the hoop.
const swipe = (len) => ({ ...field(0.3, 0.72), to: field(0.3 + len * 0.6, 0.72 - len) });
const shot = (by, angle, power, extra = {}) => ({ by, move: { type: 'shoot', angle, power }, ...extra });

export default {
  seed: 5,
  setupRng: [0.25],
  options: { mode: 'race', rounds: 1, roundSeconds: 90 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'shoot', title: { en: 'Shooting', hi: 'शॉट लगाना' } },
    { id: 'money', title: { en: 'Money ball', hi: 'मनी बॉल' } },
    { id: 'clock', title: { en: 'The clock', hi: 'घड़ी' } },
    { id: 'win', title: { en: 'Winning', hi: 'जीत' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 7000,
      caption: {
        en: 'Basketball Shootout is for 1 to 4 players. Make as many baskets as you can from five spots around the arc.',
        hi: 'बास्केटबॉल शूटआउट 1 से 4 लोगों का खेल है। आर्क के आस-पास की पाँच जगहों से जितनी हो सकें, उतनी बास्केट कीजिए।',
      },
    },
    {
      chapter: 'goal', ms: 7000,
      caption: {
        en: 'Each spot has a rack of five balls, from the left corner to the right corner. That is 25 shots in a rack.',
        hi: 'हर जगह पाँच गेंदों का रैक है, बाएँ कोने से दाएँ कोने तक। यानी एक रैक में 25 शॉट।',
      },
      moves: [{ tick: true, at: 600 }],
      tap: { sel: '.bb-spotchip', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'shoot', ms: 8500,
      caption: {
        en: 'Swipe up toward the hoop and let go. The direction sets the arc and the length sets the strength. A clean swish.',
        hi: 'हूप की ओर ऊपर स्वाइप करके छोड़िए। दिशा से घुमाव और लंबाई से ताकत तय होती है। सीधे जाली में।',
      },
      moves: [shot('you', 52, 0.408, { tap: swipe(0.34), at: 3200 })],
    },
    {
      chapter: 'shoot', ms: 7500,
      caption: {
        en: 'Off the glass counts too. Asha is shooting her own rack at the same time, and her row fills in below.',
        hi: 'बोर्ड से टकराकर गई गेंद भी गिनी जाती है। आशा भी साथ-साथ अपना रैक फेंक रही हैं, उनकी लाइन नीचे भरती है।',
      },
      moves: [
        shot('you', 52.1, 0.467, { tap: swipe(0.38), at: 1800 }),
        shot('asha', 52.1, 0.467, { at: 3000 }),
      ],
      tap: { sel: '.bb-scores', x: 0.5, y: 0.6 },
    },
    {
      chapter: 'shoot', ms: 6500,
      caption: {
        en: 'Too much strength sends the ball long, off the glass and out. A miss scores nothing.',
        hi: 'ज़्यादा ताकत से गेंद लंबी जाती है और बोर्ड से टकराकर बाहर। चूके तो कोई अंक नहीं।',
      },
      moves: [shot('you', 52.1, 0.527, { tap: swipe(0.46), at: 1800 })],
    },
    {
      chapter: 'money', ms: 9000,
      caption: {
        en: 'Every made ball scores 1. The last ball at each spot is the money ball, marked in gold, and it scores 2.',
        hi: 'हर बास्केट पर 1 अंक। हर जगह की आख़िरी गेंद सुनहरी मनी बॉल है, उस पर 2 अंक।',
      },
      moves: [
        shot('you', 52.1, 0.467, { tap: swipe(0.38), at: 1800 }),
        shot('you', 52, 0.384, { tap: swipe(0.32), at: 5200 }),
      ],
    },
    {
      chapter: 'money', ms: 6500,
      caption: {
        en: 'Then you move on to the next spot. A perfect rack of all 25 is worth 30 points.',
        hi: 'फिर आप अगली जगह पर जाते हैं। सभी 25 सही हों तो पूरे रैक के 30 अंक।',
      },
      tap: { sel: '.bb-spotchip', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'clock', ms: 7500,
      caption: {
        en: 'The rack is timed. Balls you have not shot when the clock runs out score nothing, so keep a steady rhythm.',
        hi: 'रैक पर घड़ी चलती है। घड़ी ख़त्म होने पर बची गेंदों के कोई अंक नहीं, इसलिए लय बनाए रखिए।',
      },
      tap: { sel: '.bb-clock', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'win', ms: 8000,
      caption: {
        en: 'In a race everyone shoots at once. Taking turns, each player shoots a whole rack while the others watch.',
        hi: 'रेस में सब एक साथ फेंकते हैं। बारी-बारी वाले खेल में एक खिलाड़ी पूरा रैक फेंकता है और बाकी देखते हैं।',
      },
    },
    {
      chapter: 'win', ms: 6500,
      caption: {
        en: 'The highest total wins. Play alone to chase your best score.',
        hi: 'सबसे ज़्यादा कुल अंक वाला जीतता है। अकेले खेलकर अपना सबसे अच्छा स्कोर तोड़िए।',
      },
    },
  ],
};
