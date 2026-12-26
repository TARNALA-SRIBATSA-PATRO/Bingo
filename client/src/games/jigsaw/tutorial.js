// Jigsaw "how to play" video, replayed through the real rules.
import { homeOf } from '../../../../games/jigsaw/pieces.js';

const drop = (by, p, at) => {
  const h = homeOf(p, 4, 3);
  return { by, move: { type: 'drop', p, x: Math.round(h.x), y: Math.round(h.y), r: 0 }, at, ...(by === 'you' ? { tap: { sel: '.jg-board', x: h.x / 1200, y: h.y / 900 } } : {}) };
};
const say = (en, hi) => ({ en, hi });

export default {
  seed: 4,
  options: { pieces: 12, picture: 'village', rotate: 'off' },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'help', title: { en: 'Helpers', hi: 'मदद' } },
    { id: 'place', title: { en: 'Placing pieces', hi: 'टुकड़े लगाना' } },
    { id: 'race', title: { en: 'The race', hi: 'दौड़' } },
  ],
  steps: [
    { chapter: 'goal', ms: 7000, caption: say('Build the picture from its pieces. Loose pieces wait in the tray.', 'टुकड़ों से तस्वीर बनाइए। बचे हुए टुकड़े ट्रे में रहते हैं।') },
    { chapter: 'help', ms: 6000, caption: say('Picture shows the finished scene, just like the lid of the box.', '"तस्वीर" पूरी तस्वीर दिखाता है, जैसे डिब्बे का ढक्कन।'), tap: { sel: '.jg-tools .sc-btn', i: 0 } },
    { chapter: 'help', ms: 6000, caption: say('Edges shows only border pieces. Many players build the frame first.', '"किनारे" सिर्फ़ बाहरी टुकड़े दिखाता है। कई लोग पहले घेरा बनाते हैं।'), tap: { sel: '.jg-tools .sc-btn', i: 1 } },
    { chapter: 'place', ms: 7000, caption: say('Drag a piece to where it belongs. Close is enough, and it clicks into place.', 'टुकड़े को उसकी जगह तक खींचिए। पास पहुँचते ही वह बैठ जाता है।'), moves: [drop('you', 0, 3000)] },
    { chapter: 'place', ms: 7000, caption: say('A piece in its place stays there. Pieces that fit together also join off the board and move as one.', 'बैठा हुआ टुकड़ा वहीं रहता है। आपस में फिट होने वाले टुकड़े बाहर भी जुड़कर साथ चलते हैं।'), moves: [drop('you', 1, 2200), drop('you', 4, 4400)] },
    { chapter: 'race', ms: 7000, caption: say('In a race you see only how far the others are, never where their pieces went.', 'दौड़ में दूसरों की सिर्फ़ प्रगति दिखती है, उनके टुकड़े नहीं।'), moves: [drop('asha', 3, 1500), drop('asha', 7, 3500)] },
    { chapter: 'race', ms: 6000, caption: say('The first to finish the whole picture wins.', 'पूरी तस्वीर सबसे पहले बनाने वाला जीतता है।') },
  ],
};
