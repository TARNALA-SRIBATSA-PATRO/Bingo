// Tic Tac Toe: names, rules and every player-visible string (en + hi).
export default {
  id: 'tictactoe',
  // The board shows these itself; the room shell leaves them out (pages/GameRoom.jsx).
  shell: { turnLine: false },
  name: { en: 'Tic Tac Toe', hi: 'टिक टैक टो' },
  tagline: {
    en: 'Three in a row takes the round.',
    hi: 'लगातार तीन निशान, और राउंड आपका।',
  },
  accent: 'color-mix(in srgb, var(--info) 80%, var(--ink-3))',
  players: { min: 2, max: 2 },
  rules: {
    en: [
      'Take turns placing your mark on the 3 by 3 grid. X always moves first.',
      'Get three of your marks in a row, across, down or corner to corner, to win the round.',
      'A full grid with no row is a drawn round and counts for nobody.',
      'Who starts swaps every round. Win more rounds than your opponent to win the match.',
      'If your time runs out, a random move is played for you. Three missed turns in a row lose the match.',
    ],
    hi: [
      '3 गुणा 3 के खाने में बारी-बारी से अपना निशान लगाएँ। पहली चाल हमेशा X की होती है।',
      'अपने तीन निशान एक सीध में लगाएँ, आड़े, खड़े या तिरछे, और राउंड जीतें।',
      'खाना भर जाए और कोई सीध न बने तो राउंड बराबर, किसी को अंक नहीं।',
      'हर राउंड में पहली चाल बदलती है। ज़्यादा राउंड जीतने वाला मैच जीतता है।',
      'समय खत्म होने पर आपकी जगह कोई भी खाली खाना भर दिया जाता है। लगातार तीन बारी छूटने पर मैच हार जाते हैं।',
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
        60: { en: '60 seconds', hi: '60 सेकंड' },
      },
    },
  },
  errors: {
    'not-your-turn': { en: 'Wait for your turn.', hi: 'अपनी बारी का इंतज़ार करें।' },
    'cell-taken': { en: 'That square is already taken.', hi: 'यह खाना पहले से भरा है।' },
    'bad-cell': { en: 'Pick a square on the grid.', hi: 'खाने में से कोई जगह चुनें।' },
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
    nextRound: { en: 'Next round starting', hi: 'अगला राउंड शुरू हो रहा है' },
    youWin: { en: 'You win the match', hi: 'मैच आप जीते' },
    theyWin: { en: '{name} wins the match', hi: 'मैच {name} जीते' },
    drawMatch: { en: 'The match is a draw', hi: 'मैच बराबर रहा' },
    opponentLeft: { en: '{name} left the game', hi: '{name} खेल छोड़ गए' },
    timedOut: { en: 'Time ran out, a move was played for {name}', hi: 'समय खत्म, {name} की जगह चाल चली गई' },
    you: { en: 'You', hi: 'आप' },
    forfeit: { en: '{name} missed three turns and lost', hi: '{name} की लगातार तीन बारी छूटीं, हार' },
    youStart: { en: 'You start this round', hi: 'यह राउंड आप शुरू करेंगे' },
    theyStart: { en: '{name} starts this round', hi: 'यह राउंड {name} शुरू करेंगे' },
    boardLabel: { en: 'Tic Tac Toe board', hi: 'टिक टैक टो का खाना' },
    cellEmpty: { en: 'Row {r}, column {c}, empty', hi: 'पंक्ति {r}, स्तंभ {c}, खाली' },
    cellMark: { en: 'Row {r}, column {c}, {mark}', hi: 'पंक्ति {r}, स्तंभ {c}, {mark}' },
  },
};
