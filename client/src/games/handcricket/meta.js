// Hand Cricket: names, rules, option labels and every player-visible string (en + hi).
const meta = {
  id: 'handcricket',
  // The board has its own scoreboard and prompts.
  shell: { players: false, turnLine: false },
  name: { en: 'Hand Cricket', hi: 'हैंड क्रिकेट' },
  tagline: { en: 'Show your fingers, score your runs', hi: 'उंगलियाँ दिखाइए, रन बनाइए' },
  accent: 'color-mix(in srgb, var(--ok) 80%, var(--bad))',
  players: { min: 2, max: 2 },
  rules: {
    en: [
      'The toss: one player calls odd or even, both show 1 to 6 fingers, and the total decides who chooses to bat or bowl.',
      'Each ball, batter and bowler pick a number from 1 to 6 at the same time. Neither sees the other until both have picked.',
      'A thumb alone means 6.',
      'Same number: the batter is out. Different numbers: the batter scores their own number.',
      'An over is 6 balls. The innings ends when the overs or wickets run out.',
      'The second batter chases the first total. Passing it wins at once. Equal totals are a draw.',
      'If you do not pick in time, a random number is thrown for you.',
    ],
    hi: [
      'टॉस: एक खिलाड़ी विषम या सम बोलता है, दोनों 1 से 6 उंगलियाँ दिखाते हैं, और जोड़ से तय होता है कि बल्लेबाज़ी या गेंदबाज़ी कौन चुनेगा।',
      'हर गेंद पर बल्लेबाज़ और गेंदबाज़ एक साथ 1 से 6 में से अंक चुनते हैं। दोनों के चुनने तक कोई दूसरे का अंक नहीं देख सकता।',
      'अकेला अंगूठा मतलब 6।',
      'दोनों का अंक एक हो तो बल्लेबाज़ आउट। अलग हो तो बल्लेबाज़ को अपने अंक जितने रन मिलते हैं।',
      'एक ओवर में 6 गेंदें होती हैं। ओवर या विकेट खत्म होने पर पारी खत्म।',
      'दूसरा बल्लेबाज़ पहले वाले स्कोर का पीछा करता है। उससे आगे निकलते ही जीत। बराबर स्कोर पर मैच बराबर।',
      'समय पर न चुनने पर आपकी जगह कोई भी अंक फेंक दिया जाता है।',
    ],
  },
  options: {
    overs: {
      label: { en: 'Overs', hi: 'ओवर' },
      values: { 1: { en: '1 over', hi: '1 ओवर' }, 2: { en: '2 overs', hi: '2 ओवर' }, 5: { en: '5 overs', hi: '5 ओवर' } },
    },
    wickets: {
      label: { en: 'Wickets', hi: 'विकेट' },
      values: { 1: { en: '1 wicket', hi: '1 विकेट' }, 3: { en: '3 wickets', hi: '3 विकेट' } },
    },
    pickSeconds: {
      label: { en: 'Time to pick', hi: 'चुनने का समय' },
      values: { 10: { en: '10 sec', hi: '10 सेकंड' }, 15: { en: '15 sec', hi: '15 सेकंड' }, 30: { en: '30 sec', hi: '30 सेकंड' } },
    },
  },
  errors: {
    en: {
      'bad-move': 'That move was not understood.',
      'bad-number': 'Pick a number from 1 to 6.',
      'not-your-turn': 'It is not your pick right now.',
      'not-a-player': 'You are not playing in this match.',
      'game-over': 'The match is over.',
    },
    hi: {
      'bad-move': 'यह चाल समझ नहीं आई।',
      'bad-number': '1 से 6 तक का अंक चुनें।',
      'not-your-turn': 'अभी आपकी बारी नहीं है।',
      'not-a-player': 'आप इस मैच में नहीं खेल रहे।',
      'game-over': 'मैच खत्म हो गया।',
    },
  },
  text: {
    en: {
      you: 'You', opp: 'Opponent', odd: 'Odd', even: 'Even', bat: 'Bat', bowl: 'Bowl', out: 'Out',
      overs: 'Overs {o} of {n}', target: 'Target {n}', need: '{r} to win from {b}',
      callOdd: 'Toss: call odd or even', waitCall: '{name} is calling the toss',
      tossPick: 'You called {call}. Show your fingers', tossPickOther: '{name} called {call}. Show your fingers',
      tossSum: 'Total {sum}, {parity}', choose: 'You won the toss. Bat or bowl', waitChoose: '{name} won the toss and is choosing',
      batting: 'You are batting. Pick your runs', bowling: 'You are bowling. Guess their number',
      waiting: 'Locked in. Waiting for {name}', scored: '{name} scores {n}', wicket: 'Same number. {name} is out', scoredYou: 'You score {n}', wicketYou: 'Same number. You are out',
      innings: 'Innings over. {name} needs {n} to win', inningsYou: 'Innings over. You need {n} to win', won: 'You win the match', lost: '{name} wins the match', tied: 'Scores level. It is a draw',
      chase: 'Chase', first: 'First innings', ball: 'Balls', pick: 'Pick {n}', hand: '{name} shows {n}', fist: '{name} has not shown yet', handYou: 'You show {n}', fistYou: 'You have not shown yet',
    },
    hi: {
      you: 'आप', opp: 'सामने वाला', odd: 'विषम', even: 'सम', bat: 'बल्लेबाज़ी', bowl: 'गेंदबाज़ी', out: 'आउट',
      overs: 'ओवर {o} / {n}', target: 'लक्ष्य {n}', need: '{b} गेंदों में {r} रन चाहिए',
      callOdd: 'टॉस: विषम या सम बोलिए', waitCall: '{name} टॉस बोल रहे हैं',
      tossPick: 'आपने {call} बोला। उंगलियाँ दिखाइए', tossPickOther: '{name} ने {call} बोला। उंगलियाँ दिखाइए',
      tossSum: 'जोड़ {sum}, {parity}', choose: 'आपने टॉस जीता। बल्लेबाज़ी या गेंदबाज़ी', waitChoose: '{name} ने टॉस जीता और चुन रहे हैं',
      batting: 'आपकी बल्लेबाज़ी। अपने रन चुनिए', bowling: 'आपकी गेंदबाज़ी। उनका अंक पकड़िए',
      waiting: 'आपका अंक तय। {name} का इंतज़ार', scored: '{name} के {n} रन', wicket: 'अंक एक जैसे। {name} आउट', scoredYou: 'आपके {n} रन', wicketYou: 'अंक एक जैसे। आप आउट',
      innings: 'पारी खत्म। {name} को जीत के लिए {n} रन चाहिए', inningsYou: 'पारी खत्म। आपको जीत के लिए {n} रन चाहिए', won: 'आप मैच जीत गए', lost: '{name} मैच जीत गए', tied: 'स्कोर बराबर। मैच बराबरी पर',
      chase: 'पीछा', first: 'पहली पारी', ball: 'गेंदें', pick: '{n} चुनें', hand: '{name} ने {n} दिखाया', fist: '{name} ने अभी नहीं दिखाया', handYou: 'आपने {n} दिखाया', fistYou: 'आपने अभी नहीं दिखाया',
    },
  },
  // End screen breakdown under each name (pages/GameRoom.jsx calls meta.resultDetail).
  resultDetail(view, id, lang) {
    const faced = (view?.history || []).filter((h) => h && h.bat === id);
    if (!faced.length) return '';
    const out = faced.some((h) => h.out);
    const sixes = faced.filter((h) => !h.out && h.runs === 6).length;
    return lang === 'hi'
      ? `${faced.length} गेंद · छक्के ${sixes} · ${out ? 'आउट' : 'नाबाद'}`
      : `${faced.length} balls · 6s ${sixes} · ${out ? 'out' : 'not out'}`;
  },
};

export default meta;
