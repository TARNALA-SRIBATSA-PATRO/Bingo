// Mine Sweep "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// Seed 1 gives the field used here: cells are numbered 0..80, row by row.
const cell = (i) => ({ sel: '.ms-cell', i });
const open = (i, at) => ({ by: 'you', move: { type: 'open', i }, at, tap: cell(i) });

export default {
  seed: 1,
  options: { difficulty: 'easy', lives: 3, time: 5 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'open', title: { en: 'Opening', hi: 'खाना खोलना' } },
    { id: 'flag', title: { en: 'Flags', hi: 'झंडियाँ' } },
    { id: 'mine', title: { en: 'Mines', hi: 'सुरंगें' } },
    { id: 'win', title: { en: 'Winning', hi: 'जीत' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 7000,
      caption: {
        en: 'Mine Sweep is a race. Everyone gets the same field with hidden mines and clears their own copy.',
        hi: 'माइन स्वीप एक दौड़ है। सबको छिपी सुरंगों वाला एक जैसा मैदान मिलता है, अपनी-अपनी प्रति पर।',
      },
    },
    {
      chapter: 'open', ms: 7000,
      caption: {
        en: 'Tap any cell to start. The first tap is always safe and opens an area.',
        hi: 'शुरू करने के लिए कोई भी खाना दबाइए। पहला टैप हमेशा सुरक्षित होता है और थोड़ा हिस्सा खोलता है।',
      },
      moves: [open(40, 2600)],
    },
    {
      chapter: 'open', ms: 8000,
      caption: {
        en: 'A number tells how many mines touch that cell, counting all eight neighbours.',
        hi: 'खुले खाने का अंक बताता है कि आसपास के आठ खानों में कितनी सुरंगें हैं।',
      },
      tap: cell(25),
    },
    {
      chapter: 'flag', ms: 8000,
      caption: {
        en: 'This 1 touches only one closed cell, so that is a mine. Press and hold it to plant a flag.',
        hi: 'इस 1 से सिर्फ़ एक बंद खाना सटा है, तो सुरंग वहीं है। झंडी लगाने के लिए उसे दबाकर रखिए।',
      },
      moves: [{ by: 'you', move: { type: 'flag', i: 15 }, at: 3600, tap: cell(15) }],
    },
    {
      chapter: 'flag', ms: 7500,
      caption: {
        en: 'When a number has all its flags, tap the number to open the rest around it at once.',
        hi: 'जब किसी अंक की सारी झंडियाँ लग जाएँ, तो अंक पर टैप करके आसपास के बाकी खाने एक साथ खोलिए।',
      },
      moves: [{ by: 'you', move: { type: 'chord', i: 24 }, at: 3200, tap: cell(24) }],
    },
    {
      chapter: 'mine', ms: 7500,
      caption: {
        en: 'Opening a mine costs a life. Here you have three. With none left you are out.',
        hi: 'सुरंग वाला खाना खोलने पर एक जान जाती है। यहाँ तीन जान हैं। खत्म होने पर आप बाहर।',
      },
      moves: [open(4, 2800)],
    },
    {
      chapter: 'win', ms: 7500,
      caption: {
        en: 'The bars show how much each player has cleared. The first to open every safe cell wins.',
        hi: 'पट्टियाँ दिखाती हैं कि किसने कितना साफ़ किया। सारे सुरक्षित खाने सबसे पहले खोलने वाला जीतता है।',
      },
      moves: [{ by: 'asha', move: { type: 'open', i: 40 }, at: 1800 }],
      tap: { sel: '.ms-racers', x: 0.5, y: 0.5 },
    },
  ],
};
