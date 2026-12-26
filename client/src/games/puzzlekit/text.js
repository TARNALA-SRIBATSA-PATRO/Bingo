// Copy shared by the race puzzles (merged into each game's meta.js).
export const COMMON_TEXT = {
  en: {
    time: 'Time', moves: 'Moves', score: 'Score', best: 'Best', target: 'Fewest', you: 'You',
    undo: 'Undo', hint: 'Hint', giveUp: 'Give up', sure: 'Tap again to give up',
    done: 'Solved', out: 'Out', left: 'Left',
    solved: 'Solved in {time}', newBest: 'New best time {time}', newScore: 'New best score {n}',
    youWon: 'You won this race', youLost: 'Another player won this race', draw: 'Time is up. It is a draw.',
    stopped: 'Game over', watching: 'Watching', youOut: 'You are out of this race',
  },
  hi: {
    time: 'समय', moves: 'चालें', score: 'अंक', best: 'सर्वश्रेष्ठ', target: 'सबसे कम', you: 'आप',
    undo: 'वापस', hint: 'संकेत', giveUp: 'छोड़ें', sure: 'छोड़ने के लिए फिर टैप करें',
    done: 'हल हो गया', out: 'बाहर', left: 'चले गए',
    solved: '{time} में हल', newBest: 'नया सबसे अच्छा समय {time}', newScore: 'नया सबसे बड़ा स्कोर {n}',
    youWon: 'आप यह दौड़ जीत गए', youLost: 'इस दौड़ में दूसरा खिलाड़ी जीता', draw: 'समय खत्म। मैच ड्रॉ रहा।',
    stopped: 'खेल खत्म', watching: 'देख रहे हैं', youOut: 'आप इस दौड़ से बाहर हैं',
  },
};

export const COMMON_ERRORS = {
  en: {
    'bad-move': 'That move was not understood.', 'game-over': 'The match is over.', 'not-in-game': 'You are not playing in this match.',
    finished: 'You are no longer in this race.', 'solo-only': 'Undo and hint are for playing alone.', 'nothing-to-undo': 'There is nothing to undo.',
  },
  hi: {
    'bad-move': 'यह चाल समझ नहीं आई।', 'game-over': 'मैच खत्म हो गया।', 'not-in-game': 'आप इस मैच में नहीं खेल रहे।',
    finished: 'आप अब इस दौड़ में नहीं हैं।', 'solo-only': 'वापस और संकेत सिर्फ़ अकेले खेलते समय मिलते हैं।', 'nothing-to-undo': 'वापस करने के लिए कुछ नहीं है।',
  },
};

export const merge = (a, b) => ({ en: { ...a.en, ...b.en }, hi: { ...a.hi, ...b.hi } });

export const timeOption = (values) => ({
  label: { en: 'Race time limit', hi: 'दौड़ की समय सीमा' },
  values: Object.fromEntries(values.map((v) => [v, { en: `${v} min`, hi: `${v} मिनट` }])),
});

// The last three rules are the same in every race puzzle.
export const RACE_RULES = {
  en: [
    'Alone there is no clock, and you can use undo and hint. Your best times are kept on this device.',
    'In a race everyone gets the same puzzle and sees only the progress of the others.',
    'The first to solve it wins. If time runs out, the most progress wins and a tie is a draw.',
  ],
  hi: [
    'अकेले खेलने पर कोई समय सीमा नहीं, और वापस व संकेत मिलते हैं। आपके सबसे अच्छे समय इसी डिवाइस पर रहते हैं।',
    'दौड़ में सबको एक ही पहेली मिलती है और दूसरों की सिर्फ़ प्रगति दिखती है।',
    'सबसे पहले हल करने वाला जीतता है। समय खत्म होने पर सबसे ज़्यादा प्रगति वाला जीतता है, बराबरी पर ड्रॉ।',
  ],
};
