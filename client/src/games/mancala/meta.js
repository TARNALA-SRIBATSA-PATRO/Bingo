// Mancala: names, rules and every player-visible string (en + hi).
export default {
  id: 'mancala',
  shell: { undoInHead: true },
  name: { en: 'Mancala', hi: 'पल्लांगुझी' },
  tagline: {
    en: 'Sow your seeds and fill your store.',
    hi: 'बीज बोते चलें और अपना भंडार भरें।',
  },
  accent: 'var(--brass)',
  players: { min: 2, max: 2 },
  rules: {
    en: [
      'Each player has six pits and a store on the right. Every pit starts with the same number of seeds.',
      'On your turn pick one of your pits and sow its seeds one by one, counter-clockwise, into the pits that follow. Your own store gets a seed too, your opponent\'s store is skipped.',
      'If your last seed lands in your own store, you play again.',
      'If your last seed lands in an empty pit on your side and the pit across holds seeds, you capture both and put them in your store.',
      'The game ends when one side has no seeds. The seeds left on the other side go to its owner. Most seeds in the store wins, equal is a draw.',
      'This is the Kalah variant, from the family of pit-and-seed games played across South India, where it is known as Pallanguzhi. If your time runs out, a random pit is played for you.',
    ],
    hi: [
      'हर खिलाड़ी के छह गड्ढे और दाईं ओर एक भंडार होता है। शुरू में हर गड्ढे में बराबर बीज होते हैं।',
      'अपनी बारी पर अपना एक गड्ढा चुनें और उसके बीज वामावर्त दिशा में अगले गड्ढों में एक-एक करके बोएँ। आपके अपने भंडार में भी बीज पड़ता है, विरोधी का भंडार छोड़ दिया जाता है।',
      'आपका आखिरी बीज अपने भंडार में गिरे तो आप दोबारा खेलते हैं।',
      'आखिरी बीज अपनी तरफ़ के खाली गड्ढे में गिरे और सामने वाले गड्ढे में बीज हों, तो दोनों के बीज आप अपने भंडार में ले लेते हैं।',
      'जब किसी एक तरफ़ के सारे गड्ढे खाली हो जाएँ तो खेल खत्म। दूसरी तरफ़ बचे बीज उसके मालिक के भंडार में जाते हैं। भंडार में ज़्यादा बीज वाला जीतता है, बराबर हों तो खेल बराबर।',
      'यह कलाह (Kalah) रूप है, दक्षिण भारत में खेले जाने वाले गड्ढों और बीजों के खेलों के परिवार का, जहाँ इसे पल्लांगुझी कहते हैं। समय खत्म होने पर आपकी जगह कोई भी गड्ढा चल दिया जाता है।',
    ],
  },
  options: {
    seeds: {
      label: { en: 'Seeds per pit', hi: 'हर गड्ढे में बीज' },
      values: {
        3: { en: '3 seeds', hi: '3 बीज' },
        4: { en: '4 seeds', hi: '4 बीज' },
        5: { en: '5 seeds', hi: '5 बीज' },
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
    'empty-pit': { en: 'That pit is empty. Pick one with seeds.', hi: 'यह गड्ढा खाली है। बीज वाला गड्ढा चुनें।' },
    'bad-pit': { en: 'Pick one of your six pits.', hi: 'अपने छह गड्ढों में से एक चुनें।' },
    'bad-move': { en: 'That move could not be read.', hi: 'यह चाल समझ नहीं आई।' },
    'game-over': { en: 'This game has ended.', hi: 'यह खेल खत्म हो चुका है।' },
    'not-a-player': { en: 'You are watching this game.', hi: 'आप यह खेल देख रहे हैं।' },
  },
  // Board copy. {name}, {n} are filled in by the board.
  text: {
    yourTurn: { en: 'Your turn', hi: 'आपकी बारी' },
    extraYou: { en: 'Extra turn, play again', hi: 'एक और बारी, फिर खेलें' },
    extraThem: { en: '{name} plays again', hi: '{name} फिर खेलेंगे' },
    theirTurn: { en: "{name}'s turn", hi: '{name} की बारी' },
    thinking: { en: '{name} is thinking', hi: '{name} सोच रहे हैं' },
    sowing: { en: 'Sowing', hi: 'बीज बोए जा रहे हैं' },
    captureYou: { en: 'You captured {n} seeds', hi: 'आपने {n} बीज जीते' },
    captureThem: { en: '{name} captured {n} seeds', hi: '{name} ने {n} बीज जीते' },
    youWin: { en: 'You win', hi: 'आप जीते' },
    theyWin: { en: '{name} wins', hi: '{name} जीते' },
    drawMatch: { en: 'The game is a draw', hi: 'खेल बराबर रहा' },
    opponentLeft: { en: '{name} left the game', hi: '{name} खेल छोड़ गए' },
    timedOut: { en: 'Time ran out, a pit was played for {name}', hi: 'समय खत्म, {name} की जगह एक गड्ढा चला गया' },
    you: { en: 'You', hi: 'आप' },
    boardLabel: { en: 'Mancala board', hi: 'पल्लांगुझी का बोर्ड' },
    pitLabel: { en: 'Your pit {k}, {n} seeds', hi: 'आपका गड्ढा {k}, {n} बीज' },
    theirPitLabel: { en: '{name} pit {k}, {n} seeds', hi: '{name} का गड्ढा {k}, {n} बीज' },
    storeLabel: { en: '{name} store, {n} seeds', hi: '{name} का भंडार, {n} बीज' },
  },
};
