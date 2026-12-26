// Pinball "how to play" video (see client/src/play/tutorial/README.md). The board notices it is
// inside the tutorial player and plays a demo game with the built-in bot on the real table and
// simulation, so the captions describe what is happening on screen. No moves are sent.
const stage = (x, y) => ({ sel: '.ar-stage', x, y });

export default {
  seed: 21,
  options: { duration: 0, seed: 'random' },
  players: [{ id: 'you', name: { en: 'You', hi: 'आप' } }],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'flip', title: { en: 'Flippers and launch', hi: 'फ़्लिपर और गेंद छोड़ना' } },
    { id: 'score', title: { en: 'Scoring', hi: 'अंक कैसे बनते हैं' } },
    { id: 'multi', title: { en: 'Lock and multiball', hi: 'लॉक और मल्टीबॉल' } },
    { id: 'tilt', title: { en: 'Nudge and racing', hi: 'धक्का और रेस' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 7000,
      caption: { en: 'Keep the ball on the monsoon carnival table and score as many points as you can. You have three balls.', hi: 'बरसाती मेले की टेबल पर गेंद को बनाए रखें और जितने हो सकें उतने अंक बनाएँ। आपके पास तीन गेंदें हैं।' },
      tap: { sel: '.ar-score' },
    },
    {
      chapter: 'flip', ms: 7500,
      caption: { en: 'Hold the left or right half of the screen to raise that flipper. Both thumbs work at once.', hi: 'स्क्रीन का बायाँ या दायाँ आधा हिस्सा दबाए रखें, उस तरफ़ का फ़्लिपर उठेगा। दोनों अंगूठे साथ चलते हैं।' },
      tap: stage(0.3, 0.85),
    },
    {
      chapter: 'flip', ms: 6500,
      caption: { en: 'Pull the plunger down at the bottom right and let go to launch, or tap it for a good launch.', hi: 'नीचे दाईं ओर प्लंजर को खींचकर छोड़ें, या अच्छे शॉट के लिए उसे टैप करें।' },
      tap: stage(0.93, 0.92),
    },
    {
      chapter: 'score', ms: 7500,
      caption: { en: 'Umbrella bumpers and slingshots kick the ball. Roll through all three rain lamps at the top to raise the bonus up to 5x.', hi: 'छाते वाले बंपर और स्लिंगशॉट गेंद उछालते हैं। ऊपर के तीनों बारिश लैंप से गुज़रें तो बोनस 5 गुना तक बढ़ता है।' },
      tap: stage(0.42, 0.18),
    },
    {
      chapter: 'score', ms: 6500,
      caption: { en: 'A fast shot up the giant wheel ramp rides over the table and comes back to the left flipper.', hi: 'बड़े झूले वाली ढलान पर तेज़ शॉट गेंद को टेबल के ऊपर घुमाकर बाएँ फ़्लिपर तक लाता है।' },
      tap: stage(0.72, 0.28),
    },
    {
      chapter: 'multi', ms: 7500,
      caption: { en: 'Knock down the three kite targets to light the lock, then hit the kite saucer. Two locks start a three ball multiball.', hi: 'तीनों पतंग वाले निशाने गिराकर लॉक जलाएँ, फिर पतंग वाली कटोरी में गेंद भेजें। दो लॉक पर तीन गेंदों का मल्टीबॉल।' },
      tap: stage(0.06, 0.42),
    },
    {
      chapter: 'multi', ms: 6000,
      caption: { en: 'In multiball a ramp shot collects the jackpot, and the saucer lights it again.', hi: 'मल्टीबॉल में ढलान का शॉट जैकपॉट दिलाता है, और कटोरी उसे फिर जला देती है।' },
      tap: stage(0.72, 0.55),
    },
    {
      chapter: 'tilt', ms: 7000,
      caption: { en: 'Press N or T to nudge the table. Nudge too often and it tilts: the flippers stop and the ball is lost.', hi: 'टेबल को धक्का देने के लिए N या T दबाएँ। बहुत बार धक्का दिया तो टिल्ट: फ़्लिपर रुकते हैं और गेंद चली जाती है।' },
    },
    {
      chapter: 'tilt', ms: 7000,
      caption: { en: 'In a race everyone plays the same table and the most points wins. Every game is checked on the server. No real money.', hi: 'रेस में सब एक ही टेबल खेलते हैं और सबसे ज़्यादा अंक वाला जीतता है। हर खेल सर्वर पर जाँचा जाता है। कोई असली पैसा नहीं।' },
    },
  ],
};
