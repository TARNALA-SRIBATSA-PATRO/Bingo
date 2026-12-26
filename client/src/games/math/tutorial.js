// Math Duel "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// The questions come from the seeded rng: 11 - 7, 18 - 9, 10 - 1, 17 - 6, 19 + 1. Answers are typed on the keypad;
// a move is { answer }. Ticks close the question (deadline) and move on after the reveal.
const key = (k) => ({ sel: '.md-key', label: `^${k}$` });
const go = { sel: '.md-key-go' };

export default {
  seed: 41,
  options: { questions: 5, level: 'easy', time: 20 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'answer', title: { en: 'Answering', hi: 'जवाब देना' } },
    { id: 'points', title: { en: 'Points', hi: 'अंक' } },
    { id: 'wrong', title: { en: 'Wrong answers', hi: 'गलत जवाब' } },
    { id: 'win', title: { en: 'Winning', hi: 'जीत' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 6500,
      caption: {
        en: 'Math Duel is a quick mental-math race. Everyone gets the same question at the same time.',
        hi: 'मैथ ड्यूल दिमागी गणित की तेज़ दौड़ है। सबको एक ही समय पर एक ही सवाल मिलता है।',
      },
      tap: { sel: '.md-q', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'answer', ms: 7500,
      caption: {
        en: 'Work out 11 minus 7. Type the answer on the keypad and press Go.',
        hi: '11 में से 7 घटाइए। कीपैड पर जवाब लिखिए और Go दबाइए।',
      },
      moves: [{ by: 'you', move: { answer: 4 }, tap: key(4), at: 3200 }],
    },
    {
      chapter: 'points', ms: 7500,
      caption: {
        en: 'The first correct answer scores 3 points. Asha also answers correctly, but later, so she gets 1.',
        hi: 'पहला सही जवाब 3 अंक देता है। आशा ने भी सही जवाब दिया, पर बाद में, इसलिए उसे 1 अंक मिला।',
      },
      moves: [{ by: 'asha', move: { answer: 4 }, at: 2000 }],
    },
    {
      chapter: 'wrong', ms: 8500,
      caption: {
        en: 'Next question, 18 minus 9. You type 7 by mistake. A wrong answer costs 1 point and locks you out of this question.',
        hi: 'अगला सवाल, 18 में से 9। आपने गलती से 7 लिख दिया। गलत जवाब पर 1 अंक कटता है और इस सवाल में आप बाहर हो जाते हैं।',
      },
      moves: [
        { tick: true, at: 400 },
        { by: 'you', move: { answer: 7 }, tap: go, at: 3600 },
      ],
    },
    {
      chapter: 'wrong', ms: 6500,
      caption: {
        en: 'Asha answers 9 and takes the 3 points. Your score never drops below 0.',
        hi: 'आशा ने 9 बताया और 3 अंक ले गई। आपका स्कोर कभी 0 से नीचे नहीं जाता।',
      },
      moves: [{ by: 'asha', move: { answer: 9 }, at: 1800 }],
    },
    {
      chapter: 'win', ms: 8500,
      caption: {
        en: 'This time you answer first and score 3. If the timer ends before others answer, they miss the question.',
        hi: 'इस बार आपने पहले जवाब दिया और 3 अंक मिले। टाइमर खत्म होने तक जो जवाब न दे, उसका सवाल छूट जाता है।',
      },
      moves: [
        { tick: true, at: 400 },
        { by: 'you', move: { answer: 9 }, tap: key(9), at: 2800 },
        { tick: true, at: 6000 },
      ],
    },
    {
      chapter: 'win', ms: 7500,
      caption: {
        en: 'The last two questions go quickly. After the final question, the highest score wins.',
        hi: 'आखिरी दो सवाल जल्दी निपटते हैं। आखिरी सवाल के बाद सबसे ज़्यादा अंक वाला जीतता है।',
      },
      moves: [
        { tick: true, at: 400 },
        { by: 'you', move: { answer: 11 }, at: 1100 },
        { by: 'asha', move: { answer: 11 }, at: 1700 },
        { tick: true, at: 2900 },
        { by: 'you', move: { answer: 20 }, at: 3600 },
        { by: 'asha', move: { answer: 18 }, at: 4200 },
        { tick: true, at: 5400 },
      ],
    },
  ],
};
