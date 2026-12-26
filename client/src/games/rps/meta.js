// Rock Paper Scissors: names, rules and every player-visible string (en + hi).
export default {
  id: 'rps',
  // The board draws its own player bars (pick state and score); the shell leaves its strip out.
  shell: { players: false },
  name: { en: 'Rock Paper Scissors', hi: 'पत्थर कागज़ कैंची' },
  tagline: {
    en: 'Read your rival, pick at the same time.',
    hi: 'सामने वाले को पढ़ें, एक साथ चुनें।',
  },
  accent: 'color-mix(in srgb, var(--bad) 85%, var(--brass))',
  players: { min: 2, max: 2 },
  rules: {
    en: [
      'Both players pick rock, paper or scissors at the same time. Neither sees the other pick until both are in.',
      'Rock beats scissors, scissors beats paper, paper beats rock. The same pick is a drawn round.',
      'You can change your pick until your opponent has picked too.',
      'The first player to reach the target number of round wins takes the match.',
      'If your time runs out, a random pick is made for you. Three random picks in a row end the match as a loss.',
    ],
    hi: [
      'दोनों खिलाड़ी एक साथ पत्थर, कागज़ या कैंची चुनते हैं। दोनों के चुनने तक कोई दूसरे की चाल नहीं देखता।',
      'पत्थर कैंची को हराता है, कैंची कागज़ को, और कागज़ पत्थर को। एक जैसी चाल पर राउंड बराबर।',
      'सामने वाले के चुनने से पहले आप अपनी चाल बदल सकते हैं।',
      'जो खिलाड़ी पहले तय संख्या में राउंड जीतता है, मैच उसका।',
      'समय खत्म होने पर आपकी जगह कोई भी चाल चुन ली जाती है। लगातार तीन बार ऐसा हुआ तो मैच हार माना जाता है।',
    ],
  },
  options: {
    firstTo: {
      label: { en: 'Match length', hi: 'मैच की लंबाई' },
      values: {
        3: { en: 'Best of 5 (first to 3)', hi: '5 में से बेहतर (पहले 3 जीत)' },
        5: { en: 'Best of 9 (first to 5)', hi: '9 में से बेहतर (पहले 5 जीत)' },
        7: { en: 'Best of 13 (first to 7)', hi: '13 में से बेहतर (पहले 7 जीत)' },
      },
    },
    pickSeconds: {
      label: { en: 'Time to pick', hi: 'चुनने का समय' },
      values: {
        10: { en: '10 seconds', hi: '10 सेकंड' },
        15: { en: '15 seconds', hi: '15 सेकंड' },
        30: { en: '30 seconds', hi: '30 सेकंड' },
      },
    },
  },
  errors: {
    'not-picking': { en: 'Wait for the next round.', hi: 'अगले राउंड का इंतज़ार करें।' },
    'bad-pick': { en: 'Pick rock, paper or scissors.', hi: 'पत्थर, कागज़ या कैंची में से चुनें।' },
    'bad-move': { en: 'That move could not be read.', hi: 'यह चाल समझ नहीं आई।' },
    'game-over': { en: 'This game has ended.', hi: 'यह खेल खत्म हो चुका है।' },
    'not-a-player': { en: 'You are watching this game.', hi: 'आप यह खेल देख रहे हैं।' },
  },
  // Board copy. {name}, {n}, {total} are filled in by the board.
  text: {
    rock: { en: 'Rock', hi: 'पत्थर' },
    paper: { en: 'Paper', hi: 'कागज़' },
    scissors: { en: 'Scissors', hi: 'कैंची' },
    round: { en: 'Round {n}', hi: 'राउंड {n}' },
    firstTo: { en: 'First to {total}', hi: 'पहले {total} जीत' },
    pickNow: { en: 'Make your pick', hi: 'अपनी चाल चुनें' },
    youPicked: { en: 'Locked in. You can still change it.', hi: 'चाल तय। अभी बदल सकते हैं।' },
    waiting: { en: 'Waiting for {name}', hi: '{name} का इंतज़ार' },
    picked: { en: 'Picked', hi: 'चुन लिया' },
    choosing: { en: 'Choosing', hi: 'चुन रहे हैं' },
    youWinRound: { en: 'You take the round', hi: 'राउंड आपका' },
    theyWinRound: { en: '{name} takes the round', hi: 'राउंड {name} का' },
    drawRound: { en: 'Same pick, drawn round', hi: 'एक जैसी चाल, राउंड बराबर' },
    youWin: { en: 'You win the match', hi: 'मैच आप जीते' },
    theyWin: { en: '{name} wins the match', hi: 'मैच {name} जीते' },
    drawMatch: { en: 'The match is a draw', hi: 'मैच बराबर रहा' },
    opponentLeft: { en: '{name} left the game', hi: '{name} खेल छोड़ गए' },
    awayLost: { en: '{name} missed three picks in a row', hi: '{name} ने लगातार तीन बार नहीं चुना' },
    bothAway: { en: 'Nobody picked for three rounds. Match ended', hi: 'तीन राउंड तक किसी ने नहीं चुना। मैच खत्म' },
    auto: { en: 'Auto pick', hi: 'अपने आप चुना' },
    you: { en: 'You', hi: 'आप' },
    history: { en: 'Past rounds', hi: 'पिछले राउंड' },
    choices: { en: 'Your pick', hi: 'आपकी चाल' },
    beats: { en: '{a} beats {b}', hi: '{a} ने {b} को हराया' },
    noRounds: { en: 'No rounds yet', hi: 'अभी कोई राउंड नहीं' },
  },
};
