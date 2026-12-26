// Word Search "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// Seed 4 builds the 8x8 animal grid used here: cells are numbered 0..63, row by row.
const cell = (i) => ({ sel: '.ws-cell', i });
const find = (by, from, to, at, finger) => ({
  by, move: { type: 'select', from, to }, at, ...(finger ? { tap: { ...cell(from), to: cell(to) } } : {}),
});

export default {
  seed: 4,
  options: { lang: 'en', theme: 'animals', size: 'small', mode: 'claim', time: 5 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'find', title: { en: 'Finding words', hi: 'शब्द ढूँढ़ना' } },
    { id: 'claim', title: { en: 'Claiming', hi: 'कब्ज़ा' } },
    { id: 'win', title: { en: 'Winning', hi: 'जीत' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 7000,
      caption: {
        en: 'Everyone sees the same letters and the same list of hidden words.',
        hi: 'सबको एक जैसे अक्षर और छिपे शब्दों की एक जैसी सूची दिखती है।',
      },
      tap: { sel: '.ws-words', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'find', ms: 7000,
      caption: {
        en: 'Spot a word and drag across it from the first letter to the last. Here is LION.',
        hi: 'शब्द दिखे तो पहले अक्षर से आखिरी अक्षर तक उंगली खींचिए। यह रहा LION।',
      },
      moves: [find('you', 14, 38, 3200, true)],
    },
    {
      chapter: 'find', ms: 7000,
      caption: {
        en: 'Words can run across, down or on a slant. You can also tap the first letter and then the last.',
        hi: 'शब्द आड़े, खड़े या तिरछे हो सकते हैं। पहले अक्षर और फिर आखिरी अक्षर पर टैप करना भी चलता है।',
      },
      moves: [find('you', 28, 46, 3400, true)],
    },
    {
      chapter: 'claim', ms: 7500,
      caption: {
        en: 'In claim mode a word belongs to whoever finds it first. Asha takes CRAB in Asha\'s own colour.',
        hi: 'कब्ज़ा मोड में शब्द उसी का होता है जिसने पहले ढूँढ़ा। CRAB आशा ने अपने रंग में ले लिया।',
      },
      moves: [find('asha', 1, 25, 3000)],
    },
    {
      chapter: 'claim', ms: 7000,
      caption: {
        en: 'So be quick. You pick up WOLF and ELEPHANT.',
        hi: 'इसलिए फुर्ती रखिए। आपने WOLF और ELEPHANT पकड़ लिए।',
      },
      moves: [find('you', 34, 58, 2200, true), find('you', 0, 56, 4600, true)],
    },
    {
      chapter: 'win', ms: 7500,
      caption: {
        en: 'When every word is taken or time runs out, the most words wins. Race mode has everyone find the full list.',
        hi: 'सारे शब्द मिल जाएँ या समय खत्म हो, तो ज़्यादा शब्द वाला जीतता है। दौड़ मोड में हर कोई पूरी सूची ढूँढ़ता है।',
      },
      moves: [find('asha', 18, 63, 2600)],
    },
  ],
};
