// Chaupar (Pachisi): names, rules and every player-visible string (en + hi).
export default {
  id: 'chaupar',
  // The board shows the players, the turn and its own clock; the room shell leaves them out.
  shell: { players: false, turnLine: false, timer: false },
  name: { en: 'Chaupar', hi: 'चौपड़' },
  tagline: {
    en: 'Throw the cowries and race your pieces round the cross-shaped cloth and home.',
    hi: 'कौड़ियाँ फेंकें और अपनी गोटियाँ चौपड़ के कपड़े पर घुमाकर घर लाएँ।',
  },
  accent: 'var(--bad)',
  players: { min: 2, max: 4 },
  rules: {
    en: [
      'Two to four players. Each has four pieces (two in a quick game) that start in the charkoni, the square in the middle.',
      'Throw six cowrie shells and count how many land mouth up: none is 25, one is 10, two to six are 2 to 6. With seven shells: none is 7, one is 10, five is 25, six is 30, all seven is 14.',
      'Grace throws (6, 10 and 25, or 10, 25 and 30 with seven shells) let a waiting piece enter the board, and you throw again. A piece can only enter on a grace throw.',
      'Pieces go down the middle of your own arm, round the whole cloth anticlockwise, then back up the middle and into the charkoni.',
      'Land on an opponent to send their pieces back to the charkoni, and throw again. Squares marked with a cross are castles: no capture there, and you cannot land on a castle an opponent holds.',
      'You need the exact throw to reach home. As no throw is below 2, a piece cannot stop on the last square before home.',
      'The first player with every piece home wins. With four players you can play as partners sitting opposite each other: partners never capture each other and win together.',
      'If the clock runs out, the shells are thrown and a piece is moved for you. After three missed turns you are marked away.',
    ],
    hi: [
      'दो से चार खिलाड़ी। हर एक की चार गोटियाँ (जल्दी वाले खेल में दो), जो बीच के चौकोर घर, चारकोनी, में रहती हैं।',
      'छह कौड़ियाँ फेंकें और गिनें कितनी का मुँह ऊपर है: एक भी नहीं तो 25, एक तो 10, दो से छह तो 2 से 6। सात कौड़ियों में: कोई नहीं तो 7, एक तो 10, पाँच तो 25, छह तो 30, सातों तो 14।',
      'दान वाले दाँव (6, 10 और 25, या सात कौड़ियों में 10, 25 और 30) से रुकी हुई गोटी कपड़े पर उतरती है और आपको फिर फेंकने को मिलता है। गोटी सिर्फ़ दान वाले दाँव पर ही उतरती है।',
      'गोटियाँ अपनी बाँह के बीच वाले रास्ते से नीचे जाती हैं, पूरे कपड़े का उल्टा चक्कर लगाती हैं, फिर बीच वाले रास्ते से ऊपर चढ़कर चारकोनी में पहुँचती हैं।',
      'विरोधी की गोटी पर पहुँचें तो वह चारकोनी लौट जाती है और आपको फिर फेंकने को मिलता है। क्रॉस वाले खाने किले हैं: वहाँ गोटी नहीं कटती, और विरोधी के किले पर आप रुक नहीं सकते।',
      'घर पहुँचने के लिए ठीक उतना ही दाँव चाहिए। कोई दाँव 2 से कम नहीं होता, इसलिए घर से ठीक पहले वाले खाने पर गोटी नहीं रुक सकती।',
      'जिसकी सारी गोटियाँ पहले घर पहुँचें वह जीतता है। चार खिलाड़ी आमने-सामने बैठकर जोड़ी में भी खेल सकते हैं: साथी एक-दूसरे की गोटी नहीं काटते और साथ जीतते हैं।',
      'समय खत्म होने पर कौड़ियाँ और चाल अपने आप चल जाती हैं। तीन बार ऐसा होने पर आपको दूर माना जाता है।',
    ],
  },
  options: {
    pieces: {
      label: { en: 'Pieces each', hi: 'हर खिलाड़ी की गोटियाँ' },
      values: {
        4: { en: 'Four (classic)', hi: 'चार (पारंपरिक)' },
        2: { en: 'Two (quick)', hi: 'दो (जल्दी)' },
      },
    },
    shells: {
      label: { en: 'Cowrie shells', hi: 'कौड़ियाँ' },
      values: {
        6: { en: 'Six (Pachisi)', hi: 'छह (पचीसी)' },
        7: { en: 'Seven (Chaupar)', hi: 'सात (चौपड़)' },
      },
    },
    teams: {
      label: { en: 'Partners (four players)', hi: 'जोड़ी (चार खिलाड़ी)' },
      values: {
        off: { en: 'Everyone for themselves', hi: 'सब अपने लिए' },
        on: { en: 'Opposite seats are partners', hi: 'आमने-सामने वाले साथी' },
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
    'not-throw-phase': { en: 'You have already thrown. Pick a piece.', hi: 'कौड़ियाँ फेंकी जा चुकी हैं। एक गोटी चुनें।' },
    'throw-first': { en: 'Throw the cowries first.', hi: 'पहले कौड़ियाँ फेंकें।' },
    'bad-piece': { en: 'That piece could not be found.', hi: 'वह गोटी नहीं मिली।' },
    'piece-cannot-move': { en: 'That piece cannot move with this throw.', hi: 'इस दाँव से वह गोटी नहीं चल सकती।' },
    'bad-move': { en: 'That move could not be read.', hi: 'यह चाल समझ नहीं आई।' },
    'game-over': { en: 'This game has ended.', hi: 'यह खेल खत्म हो चुका है।' },
    'not-a-player': { en: 'You are watching this game.', hi: 'आप यह खेल देख रहे हैं।' },
  },
  // Board copy. {name}, {n}, {s} are filled in by the board.
  text: {
    throw: { en: 'Throw', hi: 'फेंकें' },
    throwing: { en: 'Throwing', hi: 'फेंक रहे हैं' },
    you: { en: 'You', hi: 'आप' },
    yourThrow: { en: 'Your turn. Throw the cowries', hi: 'आपकी बारी। कौड़ियाँ फेंकें' },
    again: { en: 'Throw again', hi: 'फिर से फेंकें' },
    yourMove: { en: 'Tap a glowing piece to move {n}', hi: '{n} चलने के लिए चमकती गोटी छुएँ' },
    yourMoveGrace: { en: '{n}, a grace throw. Enter a piece or move one', hi: '{n}, दान वाला दाँव। गोटी उतारें या चलाएँ' },
    theirThrow: { en: '{name} is throwing', hi: '{name} कौड़ियाँ फेंक रहे हैं' },
    theirMove: { en: '{name} is choosing a piece', hi: '{name} गोटी चुन रहे हैं' },
    threw: { en: '{name} threw {n}', hi: '{name} का दाँव {n}' },
    threwGrace: { en: '{name} threw {n}, a grace throw', hi: '{name} का दाँव {n}, दान वाला' },
    passed: { en: 'No move with {n}', hi: '{n} से कोई चाल नहीं' },
    captured: { en: '{name} sent a piece back', hi: '{name} ने एक गोटी वापस भेजी' },
    entered: { en: '{name} entered a piece', hi: '{name} ने एक गोटी उतारी' },
    reachedHome: { en: '{name} brought a piece home', hi: '{name} की एक गोटी घर पहुँची' },
    secondsLeft: { en: '{s} s', hi: '{s} से.' },
    away: { en: 'Away', hi: 'दूर' },
    left: { en: 'Left', hi: 'चले गए' },
    waiting: { en: '{n} waiting', hi: '{n} रुकी' },
    home: { en: '{n} home', hi: '{n} घर' },
    partner: { en: 'Partner', hi: 'साथी' },
    youWin: { en: 'You win the game', hi: 'खेल आप जीते' },
    youWinTeam: { en: 'You and your partner win', hi: 'आप और आपके साथी जीते' },
    theyWin: { en: '{name} wins the game', hi: 'खेल {name} जीते' },
    boardLabel: { en: 'Chaupar cloth', hi: 'चौपड़ का कपड़ा' },
    shellsLabel: { en: 'Cowries: {n} mouth up, throw of {v}', hi: 'कौड़ियाँ: {n} का मुँह ऊपर, दाँव {v}' },
    pieceLabel: { en: 'Move piece {n}', hi: 'गोटी {n} चलाएँ' },
    enterLabel: { en: 'Enter a piece', hi: 'गोटी उतारें' },
    resultLine: { en: 'Home {h}/{n} · Captures {c}', hi: 'अंदर {h}/{n} · काटीं {c}' },
  },
  // End screen breakdown under each name (pages/GameRoom.jsx calls meta.resultDetail).
  resultDetail(view, id, lang) {
    const toks = view?.pieces?.[id];
    if (!toks) return '';
    const s = this.text.resultLine[lang] || this.text.resultLine.en;
    const v = { h: toks.filter((p) => p >= 83).length, n: toks.length, c: view.stats?.[id]?.cap ?? 0 };
    return String(s).replace(/\{(\w+)\}/g, (_, k) => (v[k] ?? ''));
  },
};
