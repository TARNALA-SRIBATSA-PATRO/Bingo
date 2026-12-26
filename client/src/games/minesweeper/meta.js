// Mine Sweep: names, rules, option labels and every player-visible string (en + hi).
const meta = {
  id: 'minesweeper',
  // The board draws its own progress bars and clock.
  shell: { players: false, turnLine: false, timer: false },
  name: { en: 'Mine Sweep', hi: 'माइन स्वीप' },
  tagline: { en: 'Race to clear the same hidden field', hi: 'एक जैसा मैदान, सबसे पहले साफ़ कीजिए' },
  accent: 'color-mix(in srgb, var(--ok) 80%, var(--info))',
  players: { min: 1, max: 4 },
  rules: {
    en: [
      'Everyone gets the same field, each on their own copy. Your first tap is always safe and opens an area.',
      'A number tells how many mines touch that cell. Open every cell that has no mine.',
      'Press and hold a cell, or switch on Flag mode, to mark a mine.',
      'Tap an open number whose flags are all placed to open the rest around it.',
      'Opening a mine costs a life. With no lives left you are out.',
      'First to clear the field wins. At the time limit the most cleared wins. You see only the percent cleared by others.',
      'Alone there is no time limit. With Guessing set to Never needed, every field can be cleared by logic alone.',
    ],
    hi: [
      'सबको एक जैसा मैदान मिलता है, हर कोई अपनी प्रति पर। पहला टैप हमेशा सुरक्षित होता है और थोड़ा हिस्सा खोल देता है।',
      'अंक बताता है कि उस खाने से कितनी सुरंगें सटी हैं। बिना सुरंग वाले सारे खाने खोलिए।',
      'सुरंग पर निशान लगाने के लिए खाने को दबाकर रखिए, या झंडी मोड चालू कीजिए।',
      'जिस खुले अंक के चारों ओर सारी झंडियाँ लग गई हों, उस पर टैप करने से बाकी खाने खुल जाते हैं।',
      'सुरंग वाला खाना खोलने पर एक जान जाती है। जान खत्म तो आप बाहर।',
      'सबसे पहले मैदान साफ़ करने वाला जीतता है। समय खत्म होने पर सबसे ज़्यादा खोलने वाला। दूसरों का सिर्फ़ प्रतिशत दिखता है।',
      'अकेले खेलने पर कोई समय सीमा नहीं। अंदाज़ा "कभी नहीं" चुनने पर हर मैदान सिर्फ़ तर्क से साफ़ हो सकता है।',
    ],
  },
  options: {
    difficulty: {
      label: { en: 'Field', hi: 'मैदान' },
      values: {
        easy: { en: '9x9, 10 mines', hi: '9x9, 10 सुरंगें' },
        medium: { en: '12x12, 24 mines', hi: '12x12, 24 सुरंगें' },
        hard: { en: '16x16, 40 mines', hi: '16x16, 40 सुरंगें' },
      },
    },
    lives: {
      label: { en: 'Lives', hi: 'जान' },
      values: { 1: { en: '1 life', hi: '1 जान' }, 3: { en: '3 lives', hi: '3 जान' } },
    },
    time: {
      label: { en: 'Race time limit', hi: 'दौड़ की समय सीमा' },
      values: { 3: { en: '3 min', hi: '3 मिनट' }, 5: { en: '5 min', hi: '5 मिनट' }, 10: { en: '10 min', hi: '10 मिनट' } },
    },
    guessing: {
      label: { en: 'Guessing', hi: 'अंदाज़ा' },
      values: {
        allowed: { en: 'Sometimes needed', hi: 'कभी-कभी ज़रूरी' },
        never: { en: 'Never needed', hi: 'कभी नहीं' },
      },
    },
  },
  errors: {
    en: {
      'bad-move': 'That move was not understood.',
      'bad-cell': 'That cell is not on the field.',
      flagged: 'Remove the flag first.',
      'already-open': 'That cell is already open.',
      'not-started': 'Open a cell first.',
      'no-chord': 'Place the flags around this number first.',
      finished: 'You are no longer in this race.',
      'not-in-game': 'You are not playing in this match.',
      'game-over': 'The match is over.',
    },
    hi: {
      'bad-move': 'यह चाल समझ नहीं आई।',
      'bad-cell': 'यह खाना मैदान में नहीं है।',
      flagged: 'पहले झंडी हटाइए।',
      'already-open': 'यह खाना पहले से खुला है।',
      'not-started': 'पहले कोई खाना खोलिए।',
      'no-chord': 'पहले इस अंक के आसपास झंडियाँ लगाइए।',
      finished: 'आप अब इस दौड़ में नहीं हैं।',
      'not-in-game': 'आप इस मैच में नहीं खेल रहे।',
      'game-over': 'मैच खत्म हो गया।',
    },
  },
  text: {
    en: {
      you: 'You', out: 'Out', left: 'Left', done: 'Cleared', mines: 'Mines left', lives: 'Lives {n} of {max}', time: 'Time',
      dig: 'Dig', flag: 'Flag', start: 'Tap any cell to start', youOut: 'You hit a mine. Watch the others finish', soloOut: 'You hit a mine. The field was not cleared',
      youWon: 'Field cleared', field: 'Mine field', cell: 'Row {r}, column {c}', hidden: 'closed', flagged: 'flagged', mine: 'mine', empty: 'empty',
    },
    hi: {
      you: 'आप', out: 'बाहर', left: 'चले गए', done: 'साफ़ किया', mines: 'बाकी सुरंगें', lives: 'जान {n} / {max}', time: 'समय',
      dig: 'खोदें', flag: 'झंडी', start: 'शुरू करने के लिए कोई भी खाना दबाइए', youOut: 'सुरंग फट गई। अब बाकी खिलाड़ियों को देखिए', soloOut: 'सुरंग फट गई। मैदान साफ़ नहीं हो पाया',
      youWon: 'मैदान साफ़', field: 'सुरंगों का मैदान', cell: 'पंक्ति {r}, स्तंभ {c}', hidden: 'बंद', flagged: 'झंडी लगी', mine: 'सुरंग', empty: 'खाली',
    },
  },
};

export default meta;
