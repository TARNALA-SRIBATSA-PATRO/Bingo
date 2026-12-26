// Five in a Row: names, rules and every player-visible string (en + hi).
export default {
  id: 'gomoku',
  name: { en: 'Five in a Row', hi: 'पांच की कतार' },
  tagline: {
    en: 'Line up five stones before your opponent does.',
    hi: 'विरोधी से पहले अपने पाँच गोटियाँ एक कतार में लगाएँ।',
  },
  accent: 'color-mix(in srgb, var(--brass) 55%, var(--ink-3))',
  players: { min: 2, max: 2 },
  // The board's own status line says whose turn it is; the room shell keeps only its timer.
  shell: { turnLine: false },
  rules: {
    en: [
      'Take turns placing a stone on any empty crossing of the grid. The first player of a round uses the first colour.',
      'Make an unbroken line of five or more of your stones, across, down or diagonally, to win the round.',
      'Watch for open threes and fours: a line of four with both ends free cannot be stopped.',
      'A full board with no five is a drawn round. Who starts swaps every round.',
      'On a small screen, touch a crossing to see your stone and a close-up above your finger. Slide to adjust and lift to place it. Turn on Tap twice to place if you want to confirm each stone.',
      'If your time runs out, a good move near the last stone is played for you. Three missed turns in a row lose the match.',
      'Rule choice. Free: five or more in a row wins. Exact five: a line of six or more does not count.',
    ],
    hi: [
      'बारी-बारी से ग्रिड के किसी भी खाली कटाव पर अपनी गोटी रखें। हर राउंड में पहली चाल वाले की गोटी पहले रंग की होती है।',
      'अपनी पाँच या ज़्यादा गोटियाँ बिना टूटी एक सीध में लगाएँ, आड़ी, खड़ी या तिरछी, और राउंड जीतें।',
      'खुली तीन और चार पर नज़र रखें: दोनों सिरे खुले हों तो चार की कतार को रोका नहीं जा सकता।',
      'बोर्ड भर जाए और पाँच न बनें तो राउंड बराबर। हर राउंड में पहली चाल बदलती है।',
      'छोटी स्क्रीन पर किसी कटाव को छुएँ तो आपकी गोटी और उँगली के ऊपर उसका बड़ा रूप दिखता है। खिसकाकर जगह बदलें और उँगली उठाकर रखें। हर गोटी पक्की करनी हो तो दो बार छूकर रखें चालू करें।',
      'समय खत्म होने पर आख़िरी गोटी के पास आपकी जगह एक अच्छी चाल चल दी जाती है। लगातार तीन बारी छूटने पर मैच हार जाते हैं।',
      'नियम का चुनाव। फ़्री: पाँच या ज़्यादा की कतार जीतती है। ठीक पाँच: छह या ज़्यादा की कतार नहीं गिनी जाती।',
    ],
  },
  options: {
    rule: {
      label: { en: 'Winning line', hi: 'जीत की कतार' },
      values: {
        free: { en: 'Five or more', hi: 'पाँच या ज़्यादा' },
        exact: { en: 'Exactly five', hi: 'ठीक पाँच' },
      },
    },
    size: {
      label: { en: 'Board size', hi: 'बोर्ड का आकार' },
      values: {
        13: { en: '13 by 13', hi: '13 गुणा 13' },
        15: { en: '15 by 15', hi: '15 गुणा 15' },
      },
    },
    rounds: {
      label: { en: 'Rounds', hi: 'राउंड' },
      values: {
        1: { en: '1 round', hi: '1 राउंड' },
        3: { en: 'Best of 3', hi: '3 में से सबसे ज़्यादा' },
      },
    },
    turnTime: {
      label: { en: 'Time per move', hi: 'हर चाल का समय' },
      values: {
        20: { en: '20 seconds', hi: '20 सेकंड' },
        40: { en: '40 seconds', hi: '40 सेकंड' },
      },
    },
  },
  errors: {
    'not-your-turn': { en: 'Wait for your turn.', hi: 'अपनी बारी का इंतज़ार करें।' },
    'cell-taken': { en: 'That spot is already taken.', hi: 'यह जगह पहले से भरी है।' },
    'bad-cell': { en: 'Pick a spot on the board.', hi: 'बोर्ड पर कोई जगह चुनें।' },
    'bad-move': { en: 'That move could not be read.', hi: 'यह चाल समझ नहीं आई।' },
    'round-over': { en: 'The next round is about to start.', hi: 'अगला राउंड शुरू होने वाला है।' },
    'game-over': { en: 'This game has ended.', hi: 'यह खेल खत्म हो चुका है।' },
    'not-a-player': { en: 'You are watching this game.', hi: 'आप यह खेल देख रहे हैं।' },
  },
  // Board copy. {name}, {n}, {total}, {r}, {c} are filled in by the board.
  text: {
    round: { en: 'Round {n} of {total}', hi: 'राउंड {n} / {total}' },
    yourTurn: { en: 'Your turn', hi: 'आपकी बारी' },
    theirTurn: { en: "{name}'s turn", hi: '{name} की बारी' },
    thinking: { en: '{name} is thinking', hi: '{name} सोच रहे हैं' },
    tapAgain: { en: 'Tap again to place', hi: 'रखने के लिए दोबारा छुएँ' },
    liftToPlace: { en: 'Lift to place', hi: 'उँगली उठाकर रखें' },
    confirmOpt: { en: 'Tap twice to place', hi: 'दो बार छूकर रखें' },
    youWinRound: { en: 'You take the round', hi: 'राउंड आपका' },
    theyWinRound: { en: '{name} takes the round', hi: 'राउंड {name} का' },
    drawRound: { en: 'Drawn round', hi: 'राउंड बराबर' },
    youWin: { en: 'You win the match', hi: 'मैच आप जीते' },
    theyWin: { en: '{name} wins the match', hi: 'मैच {name} जीते' },
    drawMatch: { en: 'The match is a draw', hi: 'मैच बराबर रहा' },
    opponentLeft: { en: '{name} left the game', hi: '{name} खेल छोड़ गए' },
    timedOut: { en: 'Time ran out, a move was played for {name}', hi: 'समय खत्म, {name} की जगह चाल चली गई' },
    you: { en: 'You', hi: 'आप' },
    forfeit: { en: '{name} missed three turns and lost', hi: '{name} की लगातार तीन बारी छूटीं, हार' },
    youStart: { en: 'You start this round', hi: 'यह राउंड आप शुरू करेंगे' },
    theyStart: { en: '{name} starts this round', hi: 'यह राउंड {name} शुरू करेंगे' },
    boardLabel: { en: 'Five in a Row board', hi: 'पांच की कतार का बोर्ड' },
    cellEmpty: { en: 'Row {r}, column {c}, empty', hi: 'पंक्ति {r}, स्तंभ {c}, खाली' },
    cellPreview: { en: 'Row {r}, column {c}, press again to place', hi: 'पंक्ति {r}, स्तंभ {c}, रखने के लिए दोबारा दबाएँ' },
    cellStone: { en: 'Row {r}, column {c}, {who} stone', hi: 'पंक्ति {r}, स्तंभ {c}, {who} की गोटी' },
  },
};
