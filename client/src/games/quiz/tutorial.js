// Quiz Antakshari "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// Uses the offline question pool only (games/quiz/index.js); the seed makes the questions the same every time.
// Round 1 is "What is 7 + 8?" (answer B); you win it and pick History; round 2 is the Akbar question (answer D).
const opt = (i) => ({ sel: '.qz-opt', i });
const answer = (by, choice, delay, finger = by === 'you') => ({
  by, move: { type: 'answer', choice }, at: delay, ...(finger ? { tap: opt(choice) } : {}),
});

export default {
  seed: 1,
  options: { questions: 10, lang: 'en', time: 15 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'answer', title: { en: 'Answering', hi: 'जवाब देना' } },
    { id: 'score', title: { en: 'Scoring', hi: 'अंक' } },
    { id: 'pick', title: { en: 'Picking the topic', hi: 'विषय चुनना' } },
    { id: 'end', title: { en: 'Winning', hi: 'जीत' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 7000,
      caption: {
        en: 'Quiz Antakshari is a general knowledge race. Everyone gets the same question, with four options, at the same time.',
        hi: 'क्विज़ अंताक्षरी सामान्य ज्ञान की दौड़ है। सभी को एक ही समय पर चार विकल्पों वाला एक ही सवाल मिलता है।',
      },
      tap: { sel: '.qz-q' },
    },
    {
      chapter: 'answer', ms: 6500,
      caption: {
        en: 'The ring counts down your time. Tap the option you think is right. You get one answer, and you cannot change it.',
        hi: 'घेरा आपका समय गिनता है। जो विकल्प सही लगे उस पर टैप कीजिए। जवाब एक ही बार दे सकते हैं, उसे बदल नहीं सकते।',
      },
      moves: [answer('you', 1, 3200)],
    },
    {
      chapter: 'answer', ms: 5500,
      caption: {
        en: 'Asha answers too, but she picks the wrong option. Once everyone has answered, the right answer is shown.',
        hi: 'आशा भी जवाब देती है, पर उसका विकल्प गलत है। सबके जवाब देते ही सही जवाब दिखा दिया जाता है।',
      },
      moves: [answer('asha', 0, 1500)],
    },
    {
      chapter: 'score', ms: 8000,
      caption: {
        en: 'A right answer scores 100 points plus up to 50 for speed. A wrong answer or no answer scores nothing. The faster you tap, the more you earn.',
        hi: 'सही जवाब पर 100 अंक और तेज़ी के लिए 50 तक अतिरिक्त अंक मिलते हैं। गलत या बिना जवाब पर कुछ नहीं। जितनी जल्दी टैप करेंगे, उतने ज़्यादा अंक।',
      },
      tap: { sel: '.qz-chip', i: 0 },
    },
    {
      chapter: 'pick', ms: 7500,
      caption: {
        en: 'The fastest right answer wins the round. As the winner you get to choose the next topic from three.',
        hi: 'सबसे तेज़ सही जवाब वाला राउंड जीतता है। जीतने वाले को तीन में से अगला विषय चुनने का मौका मिलता है।',
      },
      moves: [{ tick: true, at: 1600 }],
    },
    {
      chapter: 'pick', ms: 6500,
      caption: {
        en: 'Tap a topic to start the next question. If nobody was right, the topic is chosen for you.',
        hi: 'अगला सवाल शुरू करने के लिए कोई विषय चुनिए। अगर कोई सही न बता सके तो विषय अपने आप चुन लिया जाता है।',
      },
      moves: [{ by: 'you', move: { type: 'pick-category', id: 'history' }, at: 2800, tap: { sel: '.qz-pick', i: 0 } }],
    },
    {
      chapter: 'end', ms: 6500,
      caption: {
        en: 'A new question appears in the chosen topic. Answer it before the ring runs out.',
        hi: 'चुने हुए विषय का नया सवाल आ जाता है। घेरा खत्म होने से पहले जवाब दीजिए।',
      },
      moves: [answer('you', 3, 3000)],
    },
    {
      chapter: 'end', ms: 8000,
      caption: {
        en: 'After the last question, the player with the most points wins. A tie at the top is a draw.',
        hi: 'आखिरी सवाल के बाद सबसे ज़्यादा अंक वाला जीतता है। सबसे ऊपर बराबरी हो तो मैच ड्रॉ।',
      },
      tap: { sel: '.qz-chip', i: 0 },
    },
  ],
};
