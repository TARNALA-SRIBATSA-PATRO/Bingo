// Xiangqi "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// A short real opening: central cannon, a cannon capture over a screen, a cannon check, and a reply.
const pt = (name) => ({ sel: '.xq-pt', label: `^${name},` }); // point by its aria-label "e2, Cannon"
const drag = (from, to) => ({ ...pt(from), to: pt(to) });
const mv = (by, from, to, at) => ({ by, move: { type: 'move', from, to }, at, ...(by === 'you' ? { tap: drag(from, to) } : {}) });

export default {
  seed: 5,
  setupRng: [0.1], // setup draws once for colours: below 0.5 the first player (you) plays Red
  options: { time: '5+3' },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'board', title: { en: 'River and palace', hi: 'नदी और महल' } },
    { id: 'cannon', title: { en: 'The cannon', hi: 'तोप' } },
    { id: 'check', title: { en: 'Check', hi: 'शह' } },
    { id: 'rules', title: { en: 'More rules', hi: 'कुछ और नियम' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 7000,
      caption: {
        en: 'Xiangqi is Chinese chess for two players, Red and Black. Trap the other general so it cannot escape to win.',
        hi: 'चाइनीज़ चेस दो लोगों का खेल है, लाल और काला। सामने वाले सेनापति को ऐसा घेरिए कि वह बच न सके, यही जीत है।',
      },
      tap: pt('e9'),
    },
    {
      chapter: 'goal', ms: 6500,
      caption: {
        en: 'You play Red, at the bottom, and Red moves first. Pieces stand on the points where the lines cross.',
        hi: 'आप लाल मोहरों से नीचे की तरफ़ से खेल रहे हैं, और पहली चाल लाल की होती है। मोहरे लाइनों के मिलन बिंदुओं पर रहते हैं।',
      },
      tap: pt('e0'),
    },
    {
      chapter: 'board', ms: 7500,
      caption: {
        en: 'The river splits the board. The general and its advisors never leave the palace, the square with the cross.',
        hi: 'बीच की नदी बोर्ड को दो हिस्सों में बाँटती है। सेनापति और सलाहकार कभी महल से बाहर नहीं जाते, यानी क्रॉस वाला चौकोर।',
      },
      tap: { sel: '.xq-board', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'cannon', ms: 7000,
      caption: {
        en: 'Tap a piece, then a marked point, or drag it. The cannon slides straight like a chariot. Here it moves to the centre.',
        hi: 'मोहरे पर टैप करके निशान वाले बिंदु पर टैप कीजिए, या खींचकर रखिए। तोप रथ की तरह सीधी चलती है। यहाँ वह बीच में आई।',
      },
      moves: [mv('you', 'h2', 'e2', 2800)],
    },
    {
      chapter: 'cannon', ms: 5000,
      caption: {
        en: 'Asha pushes a soldier. Soldiers move one point forward.',
        hi: 'आशा ने सिपाही आगे बढ़ाया। सिपाही एक बिंदु आगे चलता है।',
      },
      moves: [mv('asha', 'c6', 'c5', 1600)],
    },
    {
      chapter: 'cannon', ms: 7500,
      caption: {
        en: 'A cannon captures only by jumping over exactly one piece, the screen. Your soldier is the screen, so the cannon takes the soldier on e6.',
        hi: 'तोप सिर्फ़ ठीक एक मोहरे के ऊपर से कूदकर मारती है। यहाँ आपका सिपाही बीच में है, इसलिए तोप ने e6 का सिपाही मार लिया।',
      },
      moves: [mv('you', 'e2', 'e6', 3000)],
    },
    {
      chapter: 'cannon', ms: 6000,
      caption: {
        en: 'Asha moves an elephant two points diagonally. Elephants can never cross the river.',
        hi: 'आशा ने हाथी को दो बिंदु तिरछा चलाया। हाथी कभी नदी पार नहीं कर सकता।',
      },
      moves: [mv('asha', 'c9', 'a7', 1600)],
    },
    {
      chapter: 'check', ms: 7500,
      caption: {
        en: 'The other cannon jumps over the black cannon to take the horse. Now it aims at the general over the advisor. That is check.',
        hi: 'दूसरी तोप काली तोप के ऊपर से कूदकर घोड़ा मारती है। अब वह सलाहकार के ऊपर से सेनापति पर निशाना साधे है। यह शह है।',
      },
      moves: [mv('you', 'b2', 'b9', 3000)],
    },
    {
      chapter: 'check', ms: 6000,
      caption: {
        en: 'Asha must answer the check. The chariot takes the cannon.',
        hi: 'आशा को शह से बचना ही होगा। रथ ने तोप को मार दिया।',
      },
      moves: [mv('asha', 'a9', 'b9', 1600)],
    },
    {
      chapter: 'rules', ms: 7500,
      caption: {
        en: 'The horse moves one point straight, then one diagonally, and is blocked by a piece right next to it. The two generals may never face each other on an open line.',
        hi: 'घोड़ा एक बिंदु सीधा और फिर एक तिरछा चलता है, बगल में मोहरा हो तो रुक जाता है। दोनों सेनापति खुली लाइन में आमने-सामने नहीं आ सकते।',
      },
      tap: pt('h0'),
    },
    {
      chapter: 'rules', ms: 7500,
      caption: {
        en: 'No legal move left is a loss. Checking or chasing again and again to repeat the position also loses. Watch your clock.',
        hi: 'कोई चाल न बचे तो हार। बार-बार शह देकर या पीछा करके एक ही स्थिति दोहराने पर भी हार। अपनी घड़ी पर नज़र रखिए।',
      },
    },
    {
      chapter: 'rules', ms: 6500,
      caption: {
        en: 'New to the characters? This button swaps them for simple letters, such as C for cannon and H for horse.',
        hi: 'चीनी अक्षर नए लगते हैं? यह बटन उन्हें आसान अंग्रेज़ी अक्षरों में बदल देता है, जैसे तोप के लिए C और घोड़े के लिए H।',
      },
      tap: { sel: '.xq-labels-btn' },
    },
  ],
};
