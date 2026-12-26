// Connect Four: names, rules and every player-visible string (en + hi).
export default {
  id: 'connect4',
  name: { en: 'Four in a Row', hi: 'चार की कतार' },
  tagline: {
    en: 'Drop discs and line up four.',
    hi: 'गोटियाँ गिराएँ और चार एक सीध में लगाएँ।',
  },
  accent: 'var(--bad)',
  players: { min: 2, max: 2 },
  rules: {
    en: [
      'Take turns dropping a disc into one of the seven columns. It falls to the lowest free spot.',
      'Line up four of your discs in a row, across, up and down or corner to corner, to win the round.',
      'A full board with no four in a row is a drawn round and counts for nobody.',
      'Who starts swaps every round. Win more rounds than your opponent to win the match.',
      'If your time runs out, a random column is played for you.',
    ],
    hi: [
      'बारी-बारी से सात कॉलम में से किसी एक में गोटी गिराएँ। गोटी सबसे नीचे की खाली जगह पर रुकती है।',
      'अपनी चार गोटियाँ एक सीध में लगाएँ, आड़ी, खड़ी या तिरछी, और राउंड जीतें।',
      'बोर्ड भर जाए और चार की कतार न बने तो राउंड बराबर, किसी को अंक नहीं।',
      'हर राउंड में पहली चाल बदलती है। ज़्यादा राउंड जीतने वाला मैच जीतता है।',
      'समय खत्म होने पर आपकी जगह कोई भी कॉलम चुन लिया जाता है।',
    ],
  },
  options: {
    rounds: {
      label: { en: 'Rounds', hi: 'राउंड' },
      values: {
        1: { en: '1 round', hi: '1 राउंड' },
        3: { en: 'Best of 3', hi: '3 में से सबसे ज़्यादा' },
        5: { en: 'Best of 5', hi: '5 में से सबसे ज़्यादा' },
      },
    },
    turnTime: {
      label: { en: 'Time per move', hi: 'हर चाल का समय' },
      values: {
        15: { en: '15 seconds', hi: '15 सेकंड' },
        30: { en: '30 seconds', hi: '30 सेकंड' },
      },
    },
  },
  errors: {
    'not-your-turn': { en: 'Wait for your turn.', hi: 'अपनी बारी का इंतज़ार करें।' },
    'column-full': { en: 'That column is full.', hi: 'यह कॉलम भरा है।' },
    'bad-col': { en: 'Pick one of the seven columns.', hi: 'सात कॉलम में से कोई एक चुनें।' },
    'bad-move': { en: 'That move could not be read.', hi: 'यह चाल समझ नहीं आई।' },
    'round-over': { en: 'The next round is about to start.', hi: 'अगला राउंड शुरू होने वाला है।' },
    'game-over': { en: 'This game has ended.', hi: 'यह खेल खत्म हो चुका है।' },
    'not-a-player': { en: 'You are watching this game.', hi: 'आप यह खेल देख रहे हैं।' },
  },
  // Board copy. {name}, {n}, {total} are filled in by the board.
  text: {
    round: { en: 'Round {n} of {total}', hi: 'राउंड {n} / {total}' },
    yourTurn: { en: 'Your turn', hi: 'आपकी बारी' },
    theirTurn: { en: "{name}'s turn", hi: '{name} की बारी' },
    thinking: { en: '{name} is thinking', hi: '{name} सोच रहे हैं' },
    youWinRound: { en: 'You take the round', hi: 'राउंड आपका' },
    theyWinRound: { en: '{name} takes the round', hi: 'राउंड {name} का' },
    drawRound: { en: 'Drawn round', hi: 'राउंड बराबर' },
    youWin: { en: 'You win the match', hi: 'मैच आप जीते' },
    theyWin: { en: '{name} wins the match', hi: 'मैच {name} जीते' },
    drawMatch: { en: 'The match is a draw', hi: 'मैच बराबर रहा' },
    opponentLeft: { en: '{name} left the game', hi: '{name} खेल छोड़ गए' },
    timedOut: { en: 'Time ran out, a column was played for {name}', hi: 'समय खत्म, {name} की जगह कॉलम चुना गया' },
    you: { en: 'You', hi: 'आप' },
    boardLabel: { en: 'Four in a Row board', hi: 'चार की कतार का बोर्ड' },
    column: { en: 'Column {c}, {free} free', hi: 'कॉलम {c}, {free} खाली' },
    columnFull: { en: 'Column {c}, full', hi: 'कॉलम {c}, भरा हुआ' },
  },
};
