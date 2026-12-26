// Spot the Difference "how to play" video, replayed through the real rules. The script sets up the
// same pair (same seed) to know where to tap.
import rules from '../../../../games/spotdiff/index.js';
import { seededRng } from '../../play/tutorial/script.js';

const SEED = 9;
const OPTIONS = { difficulty: 'easy', picture: 'village', hints: 1 };
const { diffs } = rules.setup({ players: ['you', 'asha'], options: OPTIONS, rng: seededRng(SEED), now: 0 });

const spot = (i, side) => ({ sel: '.sp-pic', i: side, x: diffs[i].x / 1200, y: diffs[i].y / 900 });
const tap = (by, i, at, side = 0) => ({ by, move: { type: 'tap', x: diffs[i].x, y: diffs[i].y }, at, ...(by === 'you' ? { tap: spot(i, side) } : {}) });
const say = (en, hi) => ({ en, hi });

export default {
  seed: SEED,
  options: OPTIONS,
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'tap', title: { en: 'Marking', hi: 'निशान लगाना' } },
    { id: 'cost', title: { en: 'Mistakes and hints', hi: 'गलती और संकेत' } },
    { id: 'win', title: { en: 'Winning', hi: 'जीत' } },
  ],
  steps: [
    { chapter: 'goal', ms: 8000, caption: say('The two pictures look alike, but a few things have changed colour, moved or gone missing.', 'दोनों तस्वीरें एक जैसी लगती हैं, पर कुछ चीज़ों का रंग बदला है, कुछ खिसकी हैं या गायब हैं।') },
    { chapter: 'tap', ms: 7000, caption: say('Tap a difference in either picture. It gets a circle in both.', 'किसी भी तस्वीर में अंतर पर टैप कीजिए। घेरा दोनों में लग जाता है।'), moves: [tap('you', 0, 2800)] },
    { chapter: 'tap', ms: 6000, caption: say('The count below shows how many are still hidden.', 'नीचे की गिनती बताती है कि कितने अंतर बाकी हैं।'), moves: [tap('you', 1, 2600, 1)] },
    { chapter: 'cost', ms: 7000, caption: say('A wrong tap takes 8 seconds off your clock, so look before you tap.', 'गलत टैप से घड़ी के 8 सेकंड कटते हैं, इसलिए देखकर टैप कीजिए।'), moves: [{ by: 'you', move: { type: 'tap', x: 8, y: 8 }, at: 2600, tap: { sel: '.sp-pic', i: 0, x: 0.01, y: 0.01 } }] },
    { chapter: 'cost', ms: 7000, caption: say('Stuck? A hint circles one difference and takes 15 seconds.', 'अटक गए? संकेत एक अंतर पर घेरा लगाता है और 15 सेकंड लेता है।'), moves: [{ by: 'you', move: { type: 'hint' }, at: 2600, tap: { sel: '.sp-foot .sc-btn' } }] },
    { chapter: 'win', ms: 7000, caption: say('In a race you see only how many the others have found. The first to find them all wins.', 'दौड़ में दूसरों की सिर्फ़ गिनती दिखती है। सब अंतर पहले खोजने वाला जीतता है।'), moves: [tap('asha', 0, 1800)] },
  ],
};
