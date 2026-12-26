// Bluff "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// Three players, shown from your seat. With seed 2 you open, and your hand is
// 2D 2S 4C 4H 6S 7C 7D 7S 8S JC JD JH JS QC QS KD AC AD. Asha holds the last 7 (7H).
// Your hand is shown grouped by rank: 2, 4, 6, 7, 8, J, Q, K, A.
const GROUP_7 = { sel: '.bf-group', i: 3 };
const PLAY = { sel: '.bf-btn.is-main' };
const CALL = { sel: '.bf-btn.is-call' };
const PILE = { sel: '.bf-pile', x: 0.5, y: 0.5 };

const steps = [
  {
    chapter: 'goal', ms: 6500,
    caption: {
      en: 'Bluff is a race to get rid of your cards. Cards go down face down, so you can lie about them.',
      hi: 'ब्लफ में सबसे पहले अपने पत्ते खत्म करने होते हैं। पत्ते उल्टे रखे जाते हैं, इसलिए आप उनके बारे में झूठ बोल सकते हैं।',
    },
  },
  {
    chapter: 'deal', ms: 7000,
    caption: {
      en: 'The whole deck is dealt out. Your hand is sorted by rank, because suits do not matter in this game.',
      hi: 'पूरी गड्डी बाँट दी जाती है। आपके पत्ते अंक के हिसाब से रखे हैं, क्योंकि इस खेल में रंग से कोई फ़र्क नहीं पड़ता।',
    },
    tap: GROUP_7,
  },
  {
    chapter: 'play', ms: 8000,
    caption: {
      en: 'You start the round. Pick your three 7s, put them on the pile and claim three 7s. A true opening is safe.',
      hi: 'राउंड आप शुरू करते हैं। अपने तीनों सत्ते चुनिए, ढेरी पर रखिए और बोलिए तीन सत्ते। सच्ची शुरुआत सुरक्षित होती है।',
    },
    moves: [{ by: 'you', move: { type: 'play', cards: ['7C', '7D', '7S'], rank: '7' }, at: 3600, tap: PLAY }],
  },
  {
    chapter: 'play', ms: 6500,
    caption: {
      en: 'After every play the others may call bluff. Asha and Ravi let it go, so the turn moves on to Asha.',
      hi: 'हर चाल के बाद बाकी खिलाड़ी ब्लफ बोल सकते हैं। आशा और रवि ने जाने दिया, तो अब आशा की बारी है।',
    },
    moves: [
      { by: 'asha', move: { type: 'accept', play: 1 }, at: 1800 },
      { by: 'ravi', move: { type: 'accept', play: 1 }, at: 3000 },
    ],
  },
  {
    chapter: 'call', ms: 7500,
    caption: {
      en: 'Now everyone must claim 7s. Asha puts down two cards and says two 7s. But you just played three of the four.',
      hi: 'अब सबको सत्ते ही बोलने हैं। आशा ने दो पत्ते रखे और बोलीं दो सत्ते। पर चार में से तीन सत्ते तो आप अभी रख चुके हैं।',
    },
    moves: [{ by: 'asha', move: { type: 'play', cards: ['9C', '9H'] }, at: 2200 }],
  },
  {
    chapter: 'call', ms: 8000,
    caption: {
      en: 'Only one 7 is left, so her claim cannot be true. Call bluff. The cards turn over: two 9s, and Asha takes the whole pile.',
      hi: 'सिर्फ एक सत्ता बचा है, तो यह दावा सच हो ही नहीं सकता। ब्लफ बोलिए। पत्ते पलटे: दो नहले, और पूरी ढेरी आशा उठाती हैं।',
    },
    moves: [{ by: 'you', move: { type: 'call', play: 2 }, at: 2600, tap: CALL }],
  },
  {
    chapter: 'bluff', ms: 7500,
    caption: {
      en: 'You were right, so you start the next round. Try a small bluff: put down a 6 and claim one King.',
      hi: 'आप सही थे, इसलिए अगला राउंड आप शुरू करेंगे। एक छोटा ब्लफ आज़माइए: छक्का रखिए और बोलिए एक बादशाह।',
    },
    moves: [
      { tick: true, at: 1200 },
      { by: 'you', move: { type: 'play', cards: ['6S'], rank: 'K' }, at: 4400, tap: PLAY },
    ],
  },
  {
    chapter: 'bluff', ms: 7500,
    caption: {
      en: 'Nobody calls, so the 6 stays hidden in the pile. One card on a small pile is the safest bluff.',
      hi: 'किसी ने ब्लफ नहीं बोला, तो छक्का ढेरी में छिपा रह गया। छोटी ढेरी पर एक पत्ते का ब्लफ सबसे सुरक्षित है।',
    },
    moves: [
      { by: 'ravi', move: { type: 'accept', play: 3 }, at: 1600 },
      { by: 'asha', move: { type: 'accept', play: 3 }, at: 2600 },
    ],
  },
  {
    chapter: 'bluff', ms: 8000,
    caption: {
      en: 'Asha plays a King and Ravi calls. This time it is true, so Ravi takes the pile and Asha starts next.',
      hi: 'आशा ने बादशाह चला और रवि ने ब्लफ बोला। इस बार सच था, तो ढेरी रवि उठाते हैं और अगला राउंड आशा शुरू करेंगी।',
    },
    moves: [
      { by: 'asha', move: { type: 'play', cards: ['KS'] }, at: 1500 },
      { by: 'ravi', move: { type: 'call', play: 4 }, at: 3600 },
    ],
  },
  {
    chapter: 'pass', ms: 7500,
    caption: {
      en: 'Asha opens with three 10s. Everyone lets it go, and on your turn you could pass instead of playing.',
      hi: 'आशा ने तीन दहले रखकर शुरुआत की। सबने जाने दिया, और अपनी बारी में आप चलने की बजाय छोड़ भी सकते हैं।',
    },
    moves: [
      { tick: true, at: 900 },
      { by: 'asha', move: { type: 'play', cards: ['10D', '10H', '10S'], rank: '10' }, at: 2400 },
      { by: 'you', move: { type: 'accept', play: 5 }, at: 4200, tap: { sel: '.bf-btn', label: 'Let it go|जाने दें' } },
      { by: 'ravi', move: { type: 'accept', play: 5 }, at: 5200 },
    ],
  },
  {
    chapter: 'pass', ms: 7500,
    caption: {
      en: 'Ravi passes and you pass too. When the turn comes back to Asha, the pile is set aside and Asha starts a new round.',
      hi: 'रवि ने छोड़ा और आपने भी छोड़ा। बारी वापस आशा पर आई, तो ढेरी अलग रख दी गई और आशा नया राउंड शुरू करेंगी।',
    },
    moves: [
      { by: 'ravi', move: { type: 'pass' }, at: 1500 },
      { by: 'you', move: { type: 'pass' }, at: 3400, tap: { sel: '.bf-btn', i: 0 } },
    ],
  },
  {
    chapter: 'win', ms: 7500,
    caption: {
      en: 'Empty your hand to win, but your last cards must survive the call. Bluff when the pile is small, call when a claim is too big.',
      hi: 'हाथ खाली करके जीतिए, पर आखिरी पत्ते पकड़े नहीं जाने चाहिए। ढेरी छोटी हो तब ब्लफ, दावा बड़ा लगे तब ब्लफ बोलिए।',
    },
    tap: PILE,
  },
];

export default {
  seed: 2,
  options: { turnTime: 45, callTime: 12, decks: 1 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
    { id: 'ravi', name: { en: 'Ravi', hi: 'रवि' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'deal', title: { en: 'The deal', hi: 'पत्ते बाँटना' } },
    { id: 'play', title: { en: 'Playing face down', hi: 'उल्टे पत्ते चलना' } },
    { id: 'call', title: { en: 'Calling bluff', hi: 'ब्लफ बोलना' } },
    { id: 'bluff', title: { en: 'Bluffing', hi: 'ब्लफ करना' } },
    { id: 'pass', title: { en: 'Passing', hi: 'बारी छोड़ना' } },
    { id: 'win', title: { en: 'Winning', hi: 'जीत' } },
  ],
  steps,
};
