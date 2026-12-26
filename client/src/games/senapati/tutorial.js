// Senapati "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// Squares are numbered row by row, 0 top left to 63 bottom right; you play from the bottom.
const sq = (i) => ({ sel: '.sp-board', x: ((i % 8) + 0.5) / 8, y: (Math.floor(i / 8) + 0.5) / 8 });
const you = (from, to, at) => ({ by: 'you', move: { type: 'move', from, to }, at, tap: { ...sq(from), to: sq(to) } });
const asha = (from, to, at) => ({ by: 'asha', move: { type: 'move', from, to }, at });
const MINE = ['N', 'D', 'A', 'G', 'S', 'A', 'D', 'N', 'K', 'N', 'J', 'R', 'J', 'C', 'N', 'K'];
const HERS = ['A', 'N', 'S', 'N', 'N', 'G', 'N', 'A', 'D', 'K', 'C', 'J', 'R', 'J', 'K', 'D'];

export default {
  seed: 6,
  options: { setupTime: 120, turnTime: 60 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'setup', title: { en: 'Arranging', hi: 'सेना सजाना' } },
    { id: 'move', title: { en: 'Moving', hi: 'चलना' } },
    { id: 'battle', title: { en: 'Battles', hi: 'लड़ाई' } },
    { id: 'special', title: { en: 'Special pieces', hi: 'खास मोहरे' } },
    { id: 'end', title: { en: 'Winning', hi: 'जीत' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 7500,
      caption: {
        en: 'Two armies of sixteen face each other. You see only your own ranks. Capture the other side\u2019s Rajdhwaj, their banner, to win.',
        hi: 'सोलह-सोलह मोहरों की दो सेनाएँ आमने-सामने हैं। आपको सिर्फ़ अपने ओहदे दिखते हैं। सामने वाले का राजध्वज जीतिए, आप जीते।',
      },
    },
    {
      chapter: 'setup', ms: 8000,
      caption: {
        en: 'First both sides arrange their two home rows in secret. Pick a formation, swap pieces, then tap Ready.',
        hi: 'पहले दोनों अपनी दो घरेलू पंक्तियाँ छिपाकर सजाते हैं। कोई व्यूह चुनिए, मोहरे बदलिए, फिर तैयार दबाइए।',
      },
      moves: [
        { by: 'you', move: { type: 'setup', layout: MINE }, at: 4200, tap: { sel: '.sp-ready', x: 0.5, y: 0.5 } },
        { by: 'asha', move: { type: 'setup', layout: HERS }, at: 6000 },
      ],
    },
    {
      chapter: 'move', ms: 7500,
      caption: {
        en: 'Move one piece one square, never into the lakes. An Ashwarohi can gallop two squares, but that shows what it is.',
        hi: 'एक मोहरा एक खाना चलाइए, झील में कभी नहीं। अश्वारोही दो खाने दौड़ सकता है, पर इससे उसका ओहदा खुल जाता है।',
      },
      moves: [you(48, 40, 2400), asha(8, 24, 5000)],
    },
    {
      chapter: 'battle', ms: 8000,
      caption: {
        en: 'Moving onto an enemy piece starts a battle. Both ranks are shown and the higher strength wins.',
        hi: 'दुश्मन के मोहरे पर चलते ही लड़ाई होती है। दोनों ओहदे खुलते हैं और ज़्यादा ताकत वाला जीतता है।',
      },
      moves: [you(40, 32, 1800), asha(24, 32, 4200)],
    },
    {
      chapter: 'battle', ms: 8500,
      caption: {
        en: 'Every hidden piece is a guess. Your Dhanurdhar, strength 5, attacks an unknown piece. It was a Sainik, strength 4.',
        hi: 'हर छिपा मोहरा एक अंदाज़ा है। आपका धनुर्धर, ताकत 5, एक अनजान मोहरे पर हमला करता है। वह सैनिक निकला, ताकत 4।',
      },
      moves: [you(49, 41, 1000), asha(9, 17, 2000), you(41, 33, 3000), asha(17, 25, 4000), you(33, 25, 5400)],
    },
    {
      chapter: 'special', ms: 9000,
      caption: {
        en: 'A Jaal trap takes any attacker with it, except a Khanak, which clears it. A Gupthchar beats the Senapati only when it attacks.',
        hi: 'जाल हमला करने वाले को साथ ले डूबता है, सिवाय खनक के, जो उसे हटा देता है। गुप्तचर सेनापति को तभी हराता है जब खुद हमला करे।',
      },
    },
    {
      chapter: 'end', ms: 8000,
      caption: {
        en: 'Take the enemy banner, or leave them with no move, to win. Guard your own banner with traps.',
        hi: 'दुश्मन का राजध्वज जीतिए, या उसकी सारी चालें बंद कर दीजिए, आप जीते। अपने राजध्वज को जालों से बचाइए।',
      },
    },
  ],
};
