// Ludo: names, rules and every player-visible string (en + hi).
export default {
  id: 'ludo',
  // The board shows these itself; the room shell leaves them out (pages/GameRoom.jsx).
  shell: { players: false, turnLine: false, timer: false },
  name: { en: 'Ludo', hi: 'लूडो' },
  tagline: {
    en: 'Roll, race your four tokens round the board and bring them home.',
    hi: 'पासा फेंकें, अपनी चारों गोटियाँ बोर्ड पर दौड़ाएँ और घर पहुँचाएँ।',
  },
  accent: 'var(--info)',
  players: { min: 2, max: 4 },
  rules: {
    en: [
      'Two to four players, four tokens each. With two players you sit opposite each other.',
      'Roll the die on your turn. A 6 brings a token out of your base onto your start cell and gives you another roll.',
      'Move one token forward by the number rolled. If only one move is possible it is played for you; if none, the turn passes.',
      'Land on a single opponent token to send it back to its base and roll again. Start cells and star cells are safe.',
      'After a full lap a token turns into your home column. You need the exact number to reach home, which also gives another roll.',
      'Three 6s in a row and your turn is lost.',
      'Classic: bring all four tokens home. Quick: each player starts with one token out and the first token home wins.',
      'If the clock runs out, the die is rolled and a move is made for you. After three missed turns you are marked away and your turns keep being played.',
    ],
    hi: [
      'दो से चार खिलाड़ी, हर एक की चार गोटियाँ। दो खिलाड़ी हों तो आमने-सामने बैठते हैं।',
      'अपनी बारी में पासा फेंकें। 6 आने पर एक गोटी घर से निकलकर शुरुआती खाने पर आती है और एक बार और पासा मिलता है।',
      'जितना अंक आए, एक गोटी उतने खाने आगे चलाएँ। एक ही चाल हो तो अपने आप चल जाती है; कोई चाल न हो तो बारी आगे जाती है।',
      'विरोधी की अकेली गोटी पर पहुँचने से वह अपने घर लौट जाती है और आपको एक बार और पासा मिलता है। शुरुआती खाने और तारे वाले खाने सुरक्षित हैं।',
      'पूरा चक्कर लगाकर गोटी अपने रंग के रास्ते में मुड़ती है। अंदर पहुँचने के लिए ठीक उतना ही अंक चाहिए, और पहुँचने पर एक बार और पासा मिलता है।',
      'लगातार तीन बार 6 आने पर बारी चली जाती है।',
      'क्लासिक: चारों गोटियाँ अंदर पहुँचाएँ। क्विक: हर खिलाड़ी की एक गोटी पहले से बाहर होती है, जिसकी पहली गोटी अंदर पहुँचे वह जीतता है।',
      'समय खत्म होने पर पासा और चाल अपने आप चल जाते हैं। तीन बार ऐसा होने पर आपको दूर माना जाता है और आपकी बारी अपने आप खेली जाती है।',
    ],
  },
  options: {
    mode: {
      label: { en: 'Mode', hi: 'मोड' },
      values: {
        classic: { en: 'Classic', hi: 'क्लासिक' },
        quick: { en: 'Quick', hi: 'क्विक' },
      },
    },
    finish: {
      label: { en: 'Game ends', hi: 'खेल कब खत्म हो' },
      values: {
        first: { en: 'When the first player finishes', hi: 'पहला खिलाड़ी पूरा करते ही' },
        all: { en: 'When everyone is ranked', hi: 'जब सबकी जगह तय हो जाए' },
      },
    },
    turnTime: {
      label: { en: 'Time per turn', hi: 'हर बारी का समय' },
      values: {
        15: { en: '15 seconds', hi: '15 सेकंड' },
        30: { en: '30 seconds', hi: '30 सेकंड' },
      },
    },
  },
  errors: {
    'not-your-turn': { en: 'Wait for your turn.', hi: 'अपनी बारी का इंतज़ार करें।' },
    'not-roll-phase': { en: 'You have already rolled. Pick a token.', hi: 'पासा फेंका जा चुका है। एक गोटी चुनें।' },
    'roll-first': { en: 'Roll the die first.', hi: 'पहले पासा फेंकें।' },
    'bad-token': { en: 'That token could not be found.', hi: 'वह गोटी नहीं मिली।' },
    'token-cannot-move': { en: 'That token cannot move with this roll.', hi: 'इस अंक से वह गोटी नहीं चल सकती।' },
    'bad-move': { en: 'That move could not be read.', hi: 'यह चाल समझ नहीं आई।' },
    'game-over': { en: 'This game has ended.', hi: 'यह खेल खत्म हो चुका है।' },
    'not-a-player': { en: 'You are watching this game.', hi: 'आप यह खेल देख रहे हैं।' },
  },
  // Board copy. {name}, {n}, {s} are filled in by the board.
  text: {
    roll: { en: 'Roll', hi: 'पासा फेंकें' },
    rolling: { en: 'Rolling', hi: 'फेंक रहे हैं' },
    you: { en: 'You', hi: 'आप' },
    yourRoll: { en: 'Your turn. Roll the die', hi: 'आपकी बारी। पासा फेंकें' },
    yourMove: { en: 'Tap a glowing token to move {n}', hi: '{n} चलने के लिए चमकती गोटी छुएँ' },
    theirRoll: { en: '{name} is rolling', hi: '{name} पासा फेंक रहे हैं' },
    theirMove: { en: '{name} is choosing a token', hi: '{name} गोटी चुन रहे हैं' },
    rolled: { en: '{name} rolled {n}', hi: '{name} का {n} आया' },
    again: { en: 'Rolled a 6. Roll again', hi: '6 आया। फिर से फेंकें' },
    passed: { en: 'No move with {n}. Turn passes', hi: '{n} से कोई चाल नहीं। बारी आगे' },
    forfeit: { en: 'Three 6s in a row. Turn lost', hi: 'लगातार तीन 6। बारी गई' },
    captured: { en: '{name} sent a token home', hi: '{name} ने एक गोटी घर भेजी' },
    reachedHome: { en: '{name} brought a token home', hi: '{name} की एक गोटी अंदर पहुँची' },
    secondsLeft: { en: '{s} s', hi: '{s} से.' },
    away: { en: 'Away', hi: 'दूर' },
    left: { en: 'Left', hi: 'चले गए' },
    home: { en: '{n} of 4 home', hi: '4 में से {n} अंदर' },
    ranks: { en: ['1st', '2nd', '3rd', '4th'], hi: ['पहले', 'दूसरे', 'तीसरे', 'चौथे'] },
    youWin: { en: 'You win the game', hi: 'खेल आप जीते' },
    theyWin: { en: '{name} wins the game', hi: 'खेल {name} जीते' },
    boardLabel: { en: 'Ludo board', hi: 'लूडो बोर्ड' },
    dieLabel: { en: 'Die showing {n}', hi: 'पासे पर {n}' },
    tokenLabel: { en: 'Move token {n}', hi: 'गोटी {n} चलाएँ' },
    resultLine: { en: 'Home {h}/4 · Captures {c} · Sixes {s}', hi: 'अंदर {h}/4 · काटीं {c} · छक्के {s}' },
    six: { en: 'Six', hi: 'छक्का' },
  },
  // End screen breakdown under each name (pages/GameRoom.jsx calls meta.resultDetail).
  resultDetail(view, id, lang) {
    const toks = view?.tokens?.[id];
    if (!toks) return '';
    const st = view.stats?.[id] || { cap: 0, six: 0 };
    const s = this.text.resultLine[lang] || this.text.resultLine.en;
    const v = { h: toks.filter((p) => p >= 56).length, c: st.cap, s: st.six };
    return String(s).replace(/\{(\w+)\}/g, (_, k) => (v[k] ?? ''));
  },
};
