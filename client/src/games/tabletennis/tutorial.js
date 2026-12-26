// Table Tennis "how to play" video, replayed through the real rules (client/src/play/tutorial/README.md).
// Stroke offsets come from the rules themselves (racquet/tutorialKit.js).
import rules from '../../../../games/tabletennis/index.js';
import { buildScript } from '../racquet/tutorialKit.js';

const table = (x, y) => ({ sel: '.rq-stage', x, y });

export default buildScript(rules, {
  seed: 7,
  options: { points: 11, games: 3 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'ravi', name: { en: 'Ravi', hi: 'रवि' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'serve', title: { en: 'Serving', hi: 'सर्विस' } },
    { id: 'timing', title: { en: 'Timing the swipe', hi: 'स्वाइप का समय' } },
    { id: 'spin', title: { en: 'Spin', hi: 'स्पिन' } },
    { id: 'out', title: { en: 'Out balls', hi: 'बाहर की गेंद' } },
    { id: 'score', title: { en: 'Scoring', hi: 'अंक' } },
  ],
  steps: [
    { chapter: 'goal', ms: 7000, caption: { en: 'Table tennis is for two players. The ball bounces once on your side, then you hit it back over the net.', hi: 'टेबल टेनिस दो लोगों का खेल है। गेंद आपकी तरफ़ एक बार टप्पा खाती है, फिर आप उसे नेट के पार लौटाते हैं।' }, tap: table(0.5, 0.5) },
    { chapter: 'serve', ms: 7000, caption: { en: 'Your serve. Swipe up for a long topspin serve, or tap for a short backspin one.', hi: 'आपकी सर्विस। लंबी टॉपस्पिन सर्विस के लिए ऊपर स्वाइप करें, छोटी बैकस्पिन के लिए टैप करें।' },
      moves: [{ by: 'you', g: { depth: 0.8, power: 0.5, ax: 0.3 }, at: 2800, tap: table(0.55, 0.85) }] },
    { chapter: 'timing', ms: 7000, caption: { en: 'Ravi loops it back with topspin. The ring shows where you will meet the ball. Swipe as it closes.', hi: 'रवि ने टॉपस्पिन लूप लौटाया। घेरा दिखाता है कि गेंद आपको कहाँ मिलेगी। घेरा छोटा होते ही स्वाइप करें।' },
      moves: [{ by: 'ravi', g: { depth: 0.6, power: 0.55, ax: -0.4 }, at: 1200 }] },
    { chapter: 'spin', ms: 7000, caption: { en: 'Swipe down for a backspin chop. Pushing or chopping topspin can float the ball high.', hi: 'बैकस्पिन चॉप के लिए नीचे स्वाइप करें। टॉपस्पिन पर पुश या चॉप गेंद को ऊँचा उछाल सकता है।' },
      moves: [{ by: 'you', g: { down: true, depth: 0.5, power: 0.4, ax: -0.5 }, at: 1600, tap: table(0.45, 0.8) }] },
    { chapter: 'spin', ms: 6500, caption: { en: 'Ravi pushes late, and the ball pops up high. That is your chance.', hi: 'रवि ने देर से पुश किया और गेंद ऊँची उछल गई। यह आपका मौका है।' },
      moves: [{ by: 'ravi', g: { tap: true }, time: 'late', at: 1200 }] },
    { chapter: 'spin', ms: 6500, caption: { en: 'A fast swipe at a high ball is a smash. Aim it away from your opponent.', hi: 'ऊँची गेंद पर तेज़ स्वाइप स्मैश है। उसे सामने वाले से दूर मारें।' },
      moves: [{ by: 'you', g: { depth: 0.7, power: 0.95, ax: 0.8 }, at: 1400, tap: table(0.6, 0.7) }, { by: 'ravi', time: 'whiff', at: 4200 }] },
    { chapter: 'out', ms: 7000, caption: { en: 'Point to you. You serve again: two serves each. Ravi swings early this time and the ball flies long.', hi: 'अंक आपका। आप फिर सर्विस करेंगे: हर खिलाड़ी की दो सर्विस। इस बार रवि ने जल्दी मारा और गेंद लंबी गई।' },
      moves: [{ tick: true, at: 500 }, { by: 'you', g: { tap: true }, at: 2600, tap: table(0.5, 0.8) }, { by: 'ravi', g: { depth: 0.6, power: 0.55 }, time: 'early', at: 4800 }] },
    { chapter: 'out', ms: 6000, caption: { en: 'A ball going off the table can be left alone. The point is yours.', hi: 'टेबल से बाहर जाती गेंद छोड़ दें। अंक आपका।' },
      moves: [{ by: 'you', time: 'leave', at: 1200 }] },
    { chapter: 'score', ms: 8000, caption: { en: 'Games are to 11, win by 2. Serve changes every two points, and every point from 10 all. Play one game, best of 3 or 5.', hi: 'गेम 11 का, 2 की बढ़त ज़रूरी। हर दो अंकों पर सर्विस बदलती है, 10-10 के बाद हर अंक पर। एक गेम, तीन में से दो या पाँच में से तीन।' },
      moves: [{ tick: true, at: 800 }] },
  ],
});
