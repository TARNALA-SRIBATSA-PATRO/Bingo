// Text shared by every arcade game's meta.js (en + hi). Each game adds its own name, rules,
// option labels and words (`text` keys it uses in its kit: stat labels, end reasons).
export const SHELL = { players: false, turnLine: false, timer: false };

export const OPTIONS = {
  duration: {
    label: { en: 'Time limit', hi: 'समय सीमा' },
    values: {
      0: { en: 'No limit', hi: 'कोई सीमा नहीं' },
      2: { en: '2 min', hi: '2 मिनट' },
      3: { en: '3 min', hi: '3 मिनट' },
      5: { en: '5 min', hi: '5 मिनट' },
    },
  },
  seed: {
    label: { en: 'Game', hi: 'खेल' },
    values: {
      random: { en: 'New game', hi: 'नया खेल' },
      daily: { en: 'Today\'s game', hi: 'आज का खेल' },
    },
  },
};

export const ERRORS = {
  en: {
    'bad-move': 'That game update was not understood.',
    'not-in-game': 'You are not playing in this game.',
    'run-over': 'Your game has already ended.',
    'stale-checkpoint': 'Catching up with the server.',
    'run-mismatch': 'That game did not check out and was not counted.',
    'game-over': 'The game is over.',
  },
  hi: {
    'bad-move': 'खेल की यह जानकारी समझ नहीं आई।',
    'not-in-game': 'आप इस खेल में नहीं हैं।',
    'run-over': 'आपका खेल पहले ही खत्म हो चुका है।',
    'stale-checkpoint': 'सर्वर से मिलान हो रहा है।',
    'run-mismatch': 'यह खेल जाँच में सही नहीं निकला, इसलिए गिना नहीं गया।',
    'game-over': 'खेल खत्म हो चुका है।',
  },
};

export const TEXT = {
  en: {
    score: 'Score',
    timeLeft: 'Time left',
    daily: 'Today\'s game',
    bestShort: 'Best {n}',
    pause: 'Pause',
    paused: 'Paused',
    pausedSolo: 'Your game waits for you.',
    pausedMulti: 'The race clock keeps going.',
    resume: 'Continue',
    endTime: 'Time is up',
    endOver: 'Game over',
    scoreN: '{n} points',
    newBest: 'New personal best',
    leftShort: 'left',
    playing: 'playing',
    watchOthers: 'The others are still playing.',
    watching: 'Watching',
    draw: 'A tie',
    won: 'You scored the most',
    lost: '{name} scored the most',
    rivals: 'Scores',
  },
  hi: {
    score: 'स्कोर',
    timeLeft: 'बचा समय',
    daily: 'आज का खेल',
    bestShort: 'सबसे अच्छा {n}',
    pause: 'रोकें',
    paused: 'रुका हुआ',
    pausedSolo: 'आपका खेल आपका इंतज़ार कर रहा है।',
    pausedMulti: 'रेस की घड़ी चल रही है।',
    resume: 'जारी रखें',
    endTime: 'समय खत्म',
    endOver: 'खेल खत्म',
    scoreN: '{n} अंक',
    newBest: 'नया निजी रिकॉर्ड',
    leftShort: 'चले गए',
    playing: 'खेल रहे हैं',
    watchOthers: 'बाकी अभी खेल रहे हैं।',
    watching: 'देख रहे हैं',
    draw: 'बराबरी',
    won: 'आपके सबसे ज़्यादा अंक',
    lost: '{name} के सबसे ज़्यादा अंक',
    rivals: 'स्कोर',
  },
};

// The game's own words on top of the shared ones.
export const withText = (en, hi) => ({ en: { ...TEXT.en, ...en }, hi: { ...TEXT.hi, ...hi } });
