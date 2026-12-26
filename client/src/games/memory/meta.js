// Memory Match: names, rules and every player-visible string (en + hi).
export default {
  id: 'memory',
  // The board shows these itself; the room shell leaves them out (pages/GameRoom.jsx).
  shell: { players: false, turnLine: false },
  name: { en: 'Memory Match', hi: 'जोड़ी मिलाओ' },
  tagline: {
    en: 'Flip two cards, remember where the pairs hide.',
    hi: 'दो पत्ते पलटें, याद रखें जोड़ी कहाँ छिपी है।',
  },
  accent: 'color-mix(in srgb, var(--brass) 90%, var(--ink-3))',
  players: { min: 2, max: 4 },
  rules: {
    en: [
      'On your turn, flip two face-down cards, one after the other.',
      'If both cards show the same symbol, you keep the pair, score a point and play again.',
      'If they differ, everyone sees them for a moment, then they turn back and the next player goes.',
      'When all pairs are found, the player with the most pairs wins. Equal pairs is a draw.',
      'If your time runs out, your turn passes to the next player and any face-up card turns back.',
    ],
    hi: [
      'अपनी बारी पर उल्टे रखे दो पत्ते एक के बाद एक पलटें।',
      'दोनों पर एक ही निशान हो तो जोड़ी आपकी, एक अंक मिलता है और आप फिर खेलते हैं।',
      'अलग निकलें तो सबको थोड़ी देर दिखते हैं, फिर पलट जाते हैं और अगली बारी दूसरे की।',
      'सारी जोड़ियाँ मिलने पर सबसे ज़्यादा जोड़ियों वाला जीतता है। बराबर हों तो मैच बराबर।',
      'समय खत्म होने पर बारी अगले खिलाड़ी को चली जाती है और खुला पत्ता वापस पलट जाता है।',
    ],
  },
  options: {
    grid: {
      label: { en: 'Board size', hi: 'बोर्ड का आकार' },
      values: {
        16: { en: '4 by 4, 8 pairs', hi: '4 गुणा 4, 8 जोड़ियाँ' },
        20: { en: '4 by 5, 10 pairs', hi: '4 गुणा 5, 10 जोड़ियाँ' },
        36: { en: '6 by 6, 18 pairs', hi: '6 गुणा 6, 18 जोड़ियाँ' },
      },
    },
    turnTime: {
      label: { en: 'Time per turn', hi: 'हर बारी का समय' },
      values: {
        10: { en: '10 seconds', hi: '10 सेकंड' },
        15: { en: '15 seconds', hi: '15 सेकंड' },
        20: { en: '20 seconds', hi: '20 सेकंड' },
      },
    },
  },
  errors: {
    'not-your-turn': { en: 'Wait for your turn.', hi: 'अपनी बारी का इंतज़ार करें।' },
    'bad-card': { en: 'Pick a card on the board.', hi: 'बोर्ड का कोई पत्ता चुनें।' },
    'card-matched': { en: 'That pair is already taken.', hi: 'यह जोड़ी पहले ही ली जा चुकी है।' },
    'card-up': { en: 'That card is already face up.', hi: 'यह पत्ता पहले से सीधा है।' },
    'bad-move': { en: 'That move could not be read.', hi: 'यह चाल समझ नहीं आई।' },
    'wait-reveal': { en: 'Wait while the cards turn back.', hi: 'पत्तों के पलटने तक रुकें।' },
    'game-over': { en: 'This game has ended.', hi: 'यह खेल खत्म हो चुका है।' },
    'not-a-player': { en: 'You are watching this game.', hi: 'आप यह खेल देख रहे हैं।' },
  },
  text: {
    yourTurn: { en: 'Your turn, flip a card', hi: 'आपकी बारी, पत्ता पलटें' },
    yourSecond: { en: 'Flip a second card', hi: 'दूसरा पत्ता पलटें' },
    theirTurn: { en: "{name}'s turn", hi: '{name} की बारी' },
    thinking: { en: '{name} is thinking', hi: '{name} सोच रहे हैं' },
    matchYou: { en: 'A match, go again', hi: 'जोड़ी बनी, फिर से खेलें' },
    matchThem: { en: '{name} found a pair', hi: '{name} को जोड़ी मिली' },
    noMatch: { en: 'No match', hi: 'जोड़ी नहीं बनी' },
    pairsLeft: { en: '{n} of {total} pairs left', hi: '{total} में से {n} जोड़ियाँ बाकी' },
    youWin: { en: 'You win the match', hi: 'मैच आप जीते' },
    theyWin: { en: '{name} wins the match', hi: 'मैच {name} जीते' },
    drawMatch: { en: 'The match is a draw', hi: 'मैच बराबर रहा' },
    opponentLeft: { en: '{name} left the game', hi: '{name} खेल छोड़ गए' },
    timedOut: { en: 'Time ran out for {name}. {next} plays now', hi: '{name} का समय खत्म। अब {next} की बारी' },
    timedOutYou: { en: 'Time ran out for {name}. Your turn', hi: '{name} का समय खत्म। अब आपकी बारी' },
    timedOutMine: { en: 'Your time ran out. {next} plays now', hi: 'आपका समय खत्म। अब {next} की बारी' },
    you: { en: 'You', hi: 'आप' },
    boardLabel: { en: 'Memory Match board', hi: 'जोड़ी मिलाओ का बोर्ड' },
    cardDown: { en: 'Card {n}, face down', hi: 'पत्ता {n}, उल्टा' },
    cardUp: { en: 'Card {n}, {symbol}', hi: 'पत्ता {n}, {symbol}' },
    cardOwned: { en: 'Card {n}, {symbol}, pair of {name}', hi: 'पत्ता {n}, {symbol}, {name} की जोड़ी' },
    pairsWord: { en: 'pairs', hi: 'जोड़ियाँ' },
  },
  // Spoken names of the 18 symbols, by face id.
  symbols: {
    en: ['kite', 'diya', 'mango', 'peacock feather', 'tabla', 'star', 'heart', 'moon', 'sun', 'leaf', 'flower', 'fish', 'bird', 'cat', 'elephant', 'cherry', 'key', 'bell'],
    hi: ['पतंग', 'दीया', 'आम', 'मोर पंख', 'तबला', 'तारा', 'दिल', 'चाँद', 'सूरज', 'पत्ती', 'फूल', 'मछली', 'चिड़िया', 'बिल्ली', 'हाथी', 'चेरी', 'चाबी', 'घंटी'],
  },
};
