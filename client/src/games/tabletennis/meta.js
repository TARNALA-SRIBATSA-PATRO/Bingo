// Table Tennis: names, rules, option labels, error copy and board text (en + hi).
import { ERRORS, TEXT } from '../racquet/text.js';

const meta = {
  id: 'tabletennis',
  // The board shows players, scores and whose stroke it is; it runs full screen.
  shell: { players: false, turnLine: false, timer: false, immersive: true, portrait: true },
  name: { en: 'Table Tennis', hi: 'टेबल टेनिस' },
  tagline: { en: 'Loop, push, chop and smash. Read the spin, time the swipe.', hi: 'लूप, पुश, चॉप और स्मैश। स्पिन पढ़ें, सही समय पर स्वाइप करें।' },
  accent: 'var(--info)',
  players: { min: 2, max: 2 },
  rules: {
    en: [
      'Two players rally a ball over a low net. The ball bounces once on your side, then you hit it.',
      'A ring shows where you will meet the ball. Swipe as it closes: perfect timing puts the ball where you aim, early sends it long, late sends it short or into the net.',
      'Swipe up for a topspin loop, faster at a high ball for a smash. Swipe down for a backspin chop. Tap for a short push. Aim with the direction of the swipe.',
      'Spin matters: pushing or chopping a topspin ball floats it long and high, and smashing a backspin ball pulls it into the net.',
      'A ball going off the table can be left alone and wins you the point.',
      'Games are to 11, win by 2. Serve changes every two points, and every point from 10 all. Play one game, best of 3 or best of 5.',
    ],
    hi: [
      'दो खिलाड़ी नीची नेट के ऊपर से गेंद का आदान-प्रदान करते हैं। गेंद आपकी तरफ़ एक बार टप्पा खाती है, फिर आप मारते हैं।',
      'एक घेरा दिखाता है कि गेंद आपको कहाँ मिलेगी। घेरा छोटा होते ही स्वाइप करें: सही समय पर गेंद निशाने पर जाती है, जल्दी पर लंबी, देर से पर छोटी या नेट में।',
      'टॉपस्पिन लूप के लिए ऊपर स्वाइप करें, ऊँची गेंद पर तेज़ स्वाइप स्मैश। बैकस्पिन चॉप के लिए नीचे स्वाइप करें। छोटे पुश के लिए टैप करें। स्वाइप की दिशा से निशाना लगाएँ।',
      'स्पिन का असर होता है: टॉपस्पिन गेंद पर पुश या चॉप उसे लंबा और ऊँचा उछाल देता है, बैकस्पिन गेंद पर स्मैश उसे नेट में खींचता है।',
      'टेबल से बाहर जाती गेंद छोड़ दें तो अंक आपका।',
      'गेम 11 अंकों का, 2 अंकों की बढ़त ज़रूरी। हर दो अंकों पर सर्विस बदलती है, 10-10 के बाद हर अंक पर। एक गेम, तीन में से दो या पाँच में से तीन।',
    ],
  },
  options: {
    points: {
      label: { en: 'Points per game', hi: 'हर गेम के अंक' },
      values: { 11: { en: '11 points', hi: '11 अंक' } },
    },
    games: {
      label: { en: 'Match', hi: 'मैच' },
      values: { 1: { en: 'One game', hi: 'एक गेम' }, 3: { en: 'Best of 3', hi: 'तीन में से दो' }, 5: { en: 'Best of 5', hi: 'पाँच में से तीन' } },
    },
  },
  errors: ERRORS,
  text: { en: TEXT.en, hi: TEXT.hi },
};

export default meta;
