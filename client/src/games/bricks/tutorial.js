// Brick Breaker "how to play" video (see client/src/play/tutorial/README.md). The board notices it
// is inside the tutorial player and plays a demo with the built-in bot on the real simulation. No
// moves are sent.
const stage = (x, y) => ({ sel: '.ar-stage', x, y });

export default {
  seed: 12,
  options: { duration: 0, seed: 'random', pace: 'normal' },
  players: [{ id: 'you', name: { en: 'You', hi: 'आप' } }],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'paddle', title: { en: 'The paddle', hi: 'पैडल' } },
    { id: 'bricks', title: { en: 'Bricks', hi: 'ईंटें' } },
    { id: 'powers', title: { en: 'Power-ups', hi: 'पावर-अप' } },
    { id: 'race', title: { en: 'Lives and racing', hi: 'जीवन और रेस' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 7000,
      caption: { en: 'Break every brick you can to reach the next level. Each level has a new pattern.', hi: 'अगले स्तर पर पहुँचने के लिए सारी ईंटें तोड़ें। हर स्तर पर नया नमूना मिलता है।' },
      tap: stage(0.5, 0.3),
    },
    {
      chapter: 'paddle', ms: 7500,
      caption: { en: 'Drag anywhere and the paddle follows your finger. Tap to launch. On a keyboard use the arrows and space.', hi: 'कहीं भी उँगली खींचें, पैडल साथ चलेगा। गेंद छोड़ने के लिए टैप करें। कीबोर्ड पर एरो और स्पेस दबाएँ।' },
      tap: { ...stage(0.3, 0.85), to: stage(0.7, 0.85) },
    },
    {
      chapter: 'paddle', ms: 7000,
      caption: { en: 'Take the ball with the middle to send it up, or with an edge to send it out wide.', hi: 'गेंद को सीधा ऊपर भेजने के लिए बीच से लें, तिरछा भेजने के लिए किनारे से।' },
      tap: stage(0.5, 0.9),
    },
    {
      chapter: 'bricks', ms: 7000,
      caption: { en: 'Framed bricks need two or three hits. Grey metal bricks never break.', hi: 'घेरे वाली ईंटें दो या तीन चोट में टूटती हैं। धूसर धातु की ईंटें कभी नहीं टूटतीं।' },
    },
    {
      chapter: 'powers', ms: 8000,
      caption: { en: 'Catch falling capsules: wide paddle, more balls, slow ball, holding paddle, laser or an extra life.', hi: 'गिरते कैप्सूल पकड़ें: चौड़ा पैडल, ज़्यादा गेंदें, धीमी गेंद, थामने वाला पैडल, लेज़र या एक और जीवन।' },
    },
    {
      chapter: 'race', ms: 7000,
      caption: { en: 'You have three lives. The ball gets a little faster as you play.', hi: 'आपके पास तीन जीवन हैं। खेलते-खेलते गेंद थोड़ी तेज़ होती जाती है।' },
    },
    {
      chapter: 'race', ms: 7500,
      caption: { en: 'In a race everyone gets the same levels and the highest score wins. There is no real money anywhere.', hi: 'रेस में सबको एक जैसे स्तर मिलते हैं और सबसे ज़्यादा अंक जीतते हैं। इसमें कहीं भी असली पैसा नहीं है।' },
    },
  ],
};
