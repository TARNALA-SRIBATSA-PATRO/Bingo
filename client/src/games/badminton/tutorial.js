// Badminton "how to play" video, replayed through the real rules (client/src/play/tutorial/README.md).
// Stroke offsets come from the rules themselves (racquet/tutorialKit.js).
import rules from '../../../../games/badminton/index.js';
import { buildScript } from '../racquet/tutorialKit.js';

const court = (x, y) => ({ sel: '.rq-stage', x, y });

export default buildScript(rules, {
  seed: 7,
  options: { points: 21, games: 1 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'serve', title: { en: 'Serving', hi: 'सर्विस' } },
    { id: 'timing', title: { en: 'Timing the swipe', hi: 'स्वाइप का समय' } },
    { id: 'shots', title: { en: 'Shots', hi: 'शॉट' } },
    { id: 'out', title: { en: 'Out balls', hi: 'बाहर की शटल' } },
    { id: 'score', title: { en: 'Scoring', hi: 'अंक' } },
  ],
  steps: [
    { chapter: 'goal', ms: 7000, caption: { en: 'Badminton is for two players. Hit the shuttle over the net so your opponent cannot return it.', hi: 'बैडमिंटन दो लोगों का खेल है। शटल को नेट के पार ऐसे मारिए कि सामने वाला लौटा न सके।' }, tap: court(0.5, 0.5) },
    { chapter: 'serve', ms: 7500, caption: { en: 'Your serve. Swipe up for a high serve to the back, or tap for a short one. It always goes diagonally.', hi: 'आपकी सर्विस। पीछे तक ऊँची सर्विस के लिए ऊपर स्वाइप करें, छोटी के लिए टैप करें। सर्विस हमेशा तिरछी जाती है।' },
      moves: [{ by: 'you', g: { depth: 0.9, power: 0.4 }, at: 2800, tap: court(0.5, 0.85) }] },
    { chapter: 'timing', ms: 7500, caption: { en: 'Asha clears it back. A ring shows where the shuttle will reach you. Swipe as the ring closes.', hi: 'आशा ने क्लियर लौटाया। घेरा दिखाता है कि शटल आप तक कहाँ पहुँचेगी। घेरा छोटा होते ही स्वाइप करें।' },
      moves: [{ by: 'asha', g: { depth: 0.9, power: 0.4, ax: -0.5 }, at: 1200 }] },
    { chapter: 'timing', ms: 7000, caption: { en: 'A fast swipe at a high shuttle is a smash. Swipe toward a side to aim away from your opponent.', hi: 'ऊँची शटल पर तेज़ स्वाइप स्मैश है। सामने वाले से दूर निशाना लगाने के लिए किनारे की ओर स्वाइप करें।' },
      moves: [{ by: 'you', g: { depth: 0.5, power: 0.92, ax: 0.7 }, at: 1600, tap: court(0.6, 0.7) }] },
    { chapter: 'timing', ms: 6000, caption: { en: 'Asha was too far away and too late. Point to you.', hi: 'आशा बहुत दूर थीं और देर हो गई। अंक आपका।' },
      moves: [{ by: 'asha', time: 'whiff', at: 900 }] },
    { chapter: 'shots', ms: 7000, caption: { en: 'The rally winner serves next. With an odd score you serve from the left court. This time a tap: a short serve.', hi: 'रैली जीतने वाला अगली सर्विस करता है। विषम अंक पर बाएँ कोर्ट से। इस बार टैप: छोटी सर्विस।' },
      moves: [{ tick: true, at: 600 }, { by: 'you', g: { tap: true }, at: 3600, tap: court(0.5, 0.75) }] },
    { chapter: 'shots', ms: 7000, caption: { en: 'A tap plays soft: a drop, or a net shot when the shuttle is short. A slow swipe is a high clear, a quicker one a flat drive.', hi: 'टैप से हल्का शॉट: ड्रॉप, या शटल पास हो तो नेट शॉट। धीमा स्वाइप ऊँचा क्लियर, थोड़ा तेज़ सीधी ड्राइव।' },
      moves: [{ by: 'asha', g: { tap: true }, at: 1400 }] },
    { chapter: 'out', ms: 7000, caption: { en: 'Swing early and the shuttle flies long. Late, it drops short or into the net.', hi: 'जल्दी मारेंगे तो शटल लंबी जाएगी। देर से मारेंगे तो छोटी गिरेगी या नेट में जाएगी।' },
      moves: [{ by: 'you', time: 'early', g: { depth: 0.9, power: 0.4 }, at: 1400, tap: court(0.5, 0.7) }] },
    { chapter: 'out', ms: 6500, caption: { en: 'That one is going out. Asha leaves it, and the point is hers.', hi: 'यह बाहर जा रही है। आशा ने उसे छोड़ दिया और अंक उनका।' },
      moves: [{ by: 'asha', time: 'leave', at: 1200 }] },
    { chapter: 'score', ms: 8000, caption: { en: 'Every rally scores. A game is to 21, win by 2, and at 29 all the next point wins. Choose 11 or 15 for a quick game.', hi: 'हर रैली पर अंक मिलता है। गेम 21 का, 2 की बढ़त ज़रूरी, 29-29 पर अगला अंक जीतता है। जल्दी खेल के लिए 11 या 15 चुनें।' },
      moves: [{ tick: true, at: 800 }] },
  ],
});
