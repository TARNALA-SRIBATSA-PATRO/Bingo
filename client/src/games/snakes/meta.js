// Snakes and Ladders: names, rules, option labels and board copy (en + hi).
const meta = {
  id: 'snakes',
  // The board shows these itself; the room shell leaves them out (pages/GameRoom.jsx).
  shell: { players: false, turnLine: false, timer: false },
  name: { en: 'Snakes and Ladders', hi: 'सांप सीढ़ी' },
  tagline: { en: 'Climb the ladders, dodge the snakes, reach 100 first.', hi: 'सीढ़ी चढ़ें, सांप से बचें, सबसे पहले 100 तक पहुंचें।' },
  accent: 'var(--ok)',
  minPlayers: 2,
  maxPlayers: 4,
  rules: {
    en: [
      'Two to four players take turns rolling one die.',
      'Your token moves that many cells, from 1 up to 100, row by row.',
      'Land at the foot of a ladder and you climb it. Land on a snake head and you slide down to its tail.',
      'With exact finish on, you need the exact number to land on 100. A bigger roll means no move.',
      'With the six bonus on, a 6 gives you another roll. Three 6s in a row and the turn is lost.',
      'If your time runs out, the die is rolled for you. First to reach 100 wins.',
    ],
    hi: [
      'दो से चार खिलाड़ी बारी-बारी से एक पासा फेंकते हैं।',
      'आपकी गोटी उतने खाने आगे चलती है, 1 से 100 तक, पंक्ति दर पंक्ति।',
      'सीढ़ी के नीचे रुके तो ऊपर चढ़ें। सांप के मुंह पर रुके तो उसकी पूंछ तक नीचे फिसलें।',
      'ठीक अंक पर खत्म चालू हो तो 100 पर पहुंचने के लिए ठीक उतना ही अंक चाहिए। ज्यादा आए तो गोटी नहीं चलती।',
      'छक्के का इनाम चालू हो तो 6 आने पर एक और बारी मिलती है। लगातार तीन 6 आए तो बारी चली जाती है।',
      'समय खत्म होने पर पासा आपके लिए अपने आप फेंका जाता है। जो पहले 100 तक पहुंचे, वह जीतता है।',
    ],
  },
  options: {
    layout: {
      label: { en: 'Board', hi: 'बोर्ड' },
      values: {
        classic: { en: 'Classic', hi: 'क्लासिक' },
        wild: { en: 'Wild (more snakes)', hi: 'वाइल्ड (ज्यादा सांप)' },
      },
    },
    exactFinish: {
      label: { en: 'Exact roll to finish', hi: '100 पर ठीक अंक से खत्म' },
      values: { true: { en: 'On', hi: 'चालू' }, false: { en: 'Off', hi: 'बंद' } },
    },
    sixBonus: {
      label: { en: 'Six gives another roll', hi: '6 पर एक और बारी' },
      values: { true: { en: 'On', hi: 'चालू' }, false: { en: 'Off', hi: 'बंद' } },
    },
    turnTime: {
      label: { en: 'Time per turn', hi: 'हर बारी का समय' },
      values: { 10: { en: '10 s', hi: '10 सेकंड' }, 20: { en: '20 s', hi: '20 सेकंड' } },
    },
  },
  errors: {
    'game-over': { en: 'The game is over.', hi: 'खेल खत्म हो चुका है।' },
    'not-a-player': { en: 'You are not playing in this game.', hi: 'आप इस खेल में नहीं हैं।' },
    'not-your-turn': { en: 'Wait for your turn.', hi: 'अपनी बारी का इंतज़ार करें।' },
    'bad-move': { en: 'That move is not allowed.', hi: 'यह चाल मान्य नहीं है।' },
    'no-rng': { en: 'Could not roll the die. Try again.', hi: 'पासा नहीं फेंका जा सका। फिर कोशिश करें।' },
  },
  // Board copy. {name}, {n}, {cell}, {s} are filled in by the board.
  text: {
    en: {
      roll: 'Roll',
      resultLine: 'Square {p} · Ladders {l} · Snakes {s}',
      rolling: 'Rolling',
      yourTurn: 'Your turn',
      theirTurn: '{name} to roll',
      won: '{name} reached 100',
      youWon: 'You reached 100',
      rolled: '{name} rolled {n}',
      ladder: 'Ladder up to {cell}',
      snake: 'Snake down to {cell}',
      blocked: 'Needs an exact roll to finish',
      extra: 'Rolled a 6: one more roll',
      lost: 'Three 6s in a row: turn lost',
      auto: 'Time ran out, rolled automatically',
      start: 'Start',
      left: 'Left',
      secs: '{s} s',
      die: 'Die showing {n}',
      board: 'Snakes and Ladders board',
      cell: 'Cell {cell}',
      you: 'You',
      sep: '. ',
    },
    hi: {
      roll: 'पासा फेंकें',
      rolling: 'फेंका जा रहा है',
      yourTurn: 'आपकी बारी',
      theirTurn: '{name} की बारी',
      won: '{name} 100 पर पहुंचे',
      youWon: 'आप 100 पर पहुंच गए',
      rolled: '{name} का {n} आया',
      ladder: 'सीढ़ी से {cell} तक ऊपर',
      snake: 'सांप से {cell} तक नीचे',
      blocked: 'खत्म करने के लिए ठीक अंक चाहिए',
      extra: '6 आया: एक और बारी',
      lost: 'लगातार तीन 6: बारी गई',
      auto: 'समय खत्म, पासा अपने आप फेंका गया',
      start: 'शुरू',
      left: 'चले गए',
      secs: '{s} से',
      die: 'पासे पर {n}',
      board: 'सांप सीढ़ी बोर्ड',
      cell: 'खाना {cell}',
      you: 'आप',
      sep: '। ',
      resultLine: 'खाना {p} · सीढ़ी {l} · साँप {s}',
    },
  },
  // End screen breakdown under each name (pages/GameRoom.jsx calls meta.resultDetail).
  resultDetail(view, id, lang) {
    if (!view?.positions || !(id in view.positions)) return '';
    const st = view.stats?.[id] || { ladders: 0, snakes: 0 };
    const s = (meta.text[lang] || meta.text.en).resultLine || meta.text.en.resultLine;
    const v = { p: view.positions[id], l: st.ladders, s: st.snakes };
    return String(s).replace(/\{(\w+)\}/g, (_, k) => (v[k] ?? ''));
  },
};

export default meta;
