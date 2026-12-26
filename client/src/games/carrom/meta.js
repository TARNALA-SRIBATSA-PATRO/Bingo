// Carrom: names, rules and every player-visible string (en + hi).
export default {
  id: 'carrom',
  // The board shows these itself; the room shell leaves them out (pages/GameRoom.jsx).
  shell: { players: false },
  name: { en: 'Carrom', hi: 'कैरम' },
  tagline: {
    en: 'Flick the striker, sink your pieces, cover the queen.',
    hi: 'स्ट्राइकर चलाएँ, अपनी गोटियाँ डालें, रानी को कवर करें।',
  },
  accent: 'var(--brass-deep)',
  players: { min: 2, max: 2 },
  rules: {
    en: [
      'The first player plays the light pieces, the second plays the dark ones. Each side has 9.',
      'Slide the striker along your baseline, then drag back from it to aim. The longer the pull, the harder the shot. Let go to shoot.',
      'Pocket one of your own pieces and you shoot again. Pocket one of your opponent\'s and it counts for them, and your turn ends.',
      'Pocketing the striker is a foul: your turn ends, any of your pieces from that shot go back to the centre, and so does one you pocketed earlier.',
      'The queen must be covered: pocket one of your own pieces on the same shot or the next one, or the queen goes back to the centre.',
      'Your last piece cannot go in while the queen is still on the board or uncovered. If it does, it comes back.',
      'The first player to pocket all of their pieces wins the board. Breaks take turns between boards.',
      'If your time runs out, a soft shot is played for you.',
    ],
    hi: [
      'पहला खिलाड़ी हल्की गोटियों से खेलता है, दूसरा गहरी गोटियों से। हर तरफ 9 गोटियाँ हैं।',
      'स्ट्राइकर को अपनी बेसलाइन पर खिसकाएँ, फिर उससे पीछे खींचकर निशाना लगाएँ। जितना लंबा खिंचाव, उतना तेज़ शॉट। छोड़ते ही शॉट चलेगा।',
      'अपनी गोटी पॉकेट करें तो फिर से बारी आपकी। विरोधी की गोटी पॉकेट हो जाए तो वह उनकी गिनी जाती है और आपकी बारी खत्म।',
      'स्ट्राइकर पॉकेट हो जाना फ़ाउल है: बारी खत्म, उस शॉट में डली आपकी गोटियाँ बीच में लौटती हैं, और पहले डाली एक गोटी भी।',
      'रानी को कवर करना ज़रूरी है: उसी शॉट या अगले शॉट में अपनी एक गोटी डालें, वरना रानी बीच में लौट आती है।',
      'जब तक रानी बोर्ड पर है या कवर नहीं हुई, आपकी आखिरी गोटी नहीं डल सकती। डल जाए तो वापस आती है।',
      'जो पहले अपनी सारी गोटियाँ डाले, वह बोर्ड जीतता है। हर बोर्ड में ब्रेक बारी-बारी से होता है।',
      'समय खत्म होने पर आपकी जगह एक धीमा शॉट चल दिया जाता है।',
    ],
  },
  options: {
    match: {
      label: { en: 'Match', hi: 'मैच' },
      values: {
        single: { en: 'Single board', hi: 'एक बोर्ड' },
        race2: { en: 'First to 2 boards', hi: 'पहले 2 बोर्ड' },
      },
    },
    shotTime: {
      label: { en: 'Time per shot', hi: 'हर शॉट का समय' },
      values: {
        20: { en: '20 seconds', hi: '20 सेकंड' },
        30: { en: '30 seconds', hi: '30 सेकंड' },
      },
    },
  },
  errors: {
    'not-your-turn': { en: 'Wait for your turn.', hi: 'अपनी बारी का इंतज़ार करें।' },
    'striker-blocked': { en: 'A piece is in the way there. Move the striker.', hi: 'वहाँ गोटी रास्ते में है। स्ट्राइकर खिसकाएँ।' },
    'bad-position': { en: 'Place the striker on your baseline.', hi: 'स्ट्राइकर अपनी बेसलाइन पर रखें।' },
    'bad-angle': { en: 'Aim forward, away from your baseline.', hi: 'आगे की ओर निशाना लगाएँ, बेसलाइन से दूर।' },
    'bad-power': { en: 'Pull back a little further.', hi: 'थोड़ा और पीछे खींचें।' },
    'bad-move': { en: 'That shot could not be read.', hi: 'यह शॉट समझ नहीं आया।' },
    'board-over': { en: 'The next board is about to start.', hi: 'अगला बोर्ड शुरू होने वाला है।' },
    'game-over': { en: 'This game has ended.', hi: 'यह खेल खत्म हो चुका है।' },
    'not-a-player': { en: 'You are watching this game.', hi: 'आप यह खेल देख रहे हैं।' },
  },
  // Board copy. {name}, {n}, {total} are filled in by the board.
  text: {
    boardNo: { en: 'Board {n}', hi: 'बोर्ड {n}' },
    firstTo: { en: 'First to {total}', hi: 'पहले {total}' },
    yourTurn: { en: 'Your shot', hi: 'आपका शॉट' },
    theirTurn: { en: "{name}'s shot", hi: '{name} का शॉट' },
    thinking: { en: '{name} is lining up', hi: '{name} निशाना ले रहे हैं' },
    hintPlace: { en: 'Slide the striker, then pull back from it to aim', hi: 'स्ट्राइकर खिसकाएँ, फिर उससे पीछे खींचकर निशाना लगाएँ' },
    hintAim: { en: 'Let go to shoot, or return to the striker to cancel', hi: 'छोड़ें तो शॉट, वापस स्ट्राइकर पर लाएँ तो रद्द' },
    blocked: { en: 'A piece is in the way. Move the striker.', hi: 'गोटी रास्ते में है। स्ट्राइकर खिसकाएँ।' },
    rolling: { en: 'Pieces rolling', hi: 'गोटियाँ चल रही हैं' },
    foul: { en: 'Foul: striker pocketed', hi: 'फ़ाउल: स्ट्राइकर पॉकेट हुआ' },
    queenIn: { en: 'Queen pocketed. Cover it next', hi: 'रानी पॉकेट हुई। अब कवर करें' },
    covered: { en: '{name} covered the queen', hi: '{name} ने रानी कवर की' },
    queenBack: { en: 'Queen back to the centre', hi: 'रानी बीच में लौटी' },
    pieceBack: { en: 'Last piece comes back until the queen is covered', hi: 'रानी कवर होने तक आखिरी गोटी वापस आती है' },
    timedOut: { en: 'Time ran out, a soft shot was played for {name}', hi: 'समय खत्म, {name} की जगह धीमा शॉट चला' },
    youWinBoard: { en: 'You take the board', hi: 'बोर्ड आपका' },
    theyWinBoard: { en: '{name} takes the board', hi: 'बोर्ड {name} का' },
    nextBoard: { en: 'Next board starting', hi: 'अगला बोर्ड शुरू हो रहा है' },
    youWin: { en: 'You win the match', hi: 'मैच आप जीते' },
    theyWin: { en: '{name} wins the match', hi: 'मैच {name} जीते' },
    opponentLeft: { en: '{name} left the game', hi: '{name} खेल छोड़ गए' },
    you: { en: 'You', hi: 'आप' },
    light: { en: 'Light', hi: 'हल्की' },
    dark: { en: 'Dark', hi: 'गहरी' },
    queen: { en: 'Queen', hi: 'रानी' },
    queenOn: { en: 'on the board', hi: 'बोर्ड पर' },
    queenPending: { en: 'needs cover', hi: 'कवर बाकी' },
    queenCovered: { en: 'covered by {name}', hi: '{name} ने कवर की' },
    pocketedOf: { en: '{n} of 9', hi: '9 में {n}' },
    power: { en: 'Power', hi: 'ताकत' },
    strikerSlider: { en: 'Striker position', hi: 'स्ट्राइकर की जगह' },
    boardLabel: { en: 'Carrom board', hi: 'कैरम बोर्ड' },
    shoot: { en: 'Shoot', hi: 'शॉट' },
    resultLine: { en: 'Coins {n}/9 · Fouls {f}', hi: 'गोटियाँ {n}/9 · फ़ाउल {f}' },
    resultQueen: { en: 'Queen covered', hi: 'रानी ढकी' },
  },
  // End screen breakdown under each name (pages/GameRoom.jsx calls meta.resultDetail).
  resultDetail(view, id, lang) {
    if (!view?.pocketed || !(id in view.pocketed)) return '';
    const s = this.text.resultLine[lang] || this.text.resultLine.en;
    const v = { n: view.pocketed[id] ?? 0, f: view.fouls?.[id] ?? 0 };
    const line = String(s).replace(/\{(\w+)\}/g, (_, k) => (v[k] ?? ''));
    return view.queen?.status === 'covered' && view.queen.by === id ? `${line} · ${this.text.resultQueen[lang] || this.text.resultQueen.en}` : line;
  },
};
