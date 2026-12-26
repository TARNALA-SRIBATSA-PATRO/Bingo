// Sea Battle "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// Shown from your seat: you see your own fleet and only the shots you have fired. Rows and columns are 0..9.
import { pick } from '../../play/tutorial/script.js';

const ENEMY = '.sb-slot-enemy .sb-grid';
const at = (sel, r, c) => ({ sel, x: (c + 0.5) / 10, y: (r + 0.5) / 10 });
const shot = (by, r, c, when, tap) => ({ by, move: { type: 'fire', r, c }, at: when, ...(tap ? { tap: at(ENEMY, r, c) } : {}) });

const MY_FLEET = [
  { len: 5, r: 0, c: 0, dir: 'h' },
  { len: 4, r: 2, c: 6, dir: 'v' },
  { len: 3, r: 4, c: 1, dir: 'h' },
  { len: 3, r: 7, c: 4, dir: 'h' },
  { len: 2, r: 9, c: 8, dir: 'h' },
];
const ASHA_FLEET = [
  { len: 5, r: 2, c: 1, dir: 'h' },
  { len: 4, r: 5, c: 7, dir: 'v' },
  { len: 3, r: 8, c: 1, dir: 'h' },
  { len: 3, r: 0, c: 6, dir: 'v' },
  { len: 2, r: 6, c: 3, dir: 'h' },
];

export default {
  seed: 3,
  options: { noTouch: 0, hitAgain: 1, placeTime: 60, turnTime: 30 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'place', title: { en: 'Placing your fleet', hi: 'जहाज़ लगाना' } },
    { id: 'shoot', title: { en: 'Taking shots', hi: 'निशाना लगाना' } },
    { id: 'sink', title: { en: 'Hits and sinking', hi: 'वार और जहाज़ डुबोना' } },
    { id: 'win', title: { en: 'Winning', hi: 'जीत' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 6500,
      caption: {
        en: 'Sea Battle is for two players. Each of you hides a fleet of five ships, and you take turns firing at the other grid.',
        hi: 'सी बैटल दो लोगों का खेल है। दोनों अपने पाँच जहाज़ छिपाकर रखते हैं, और बारी-बारी से दूसरे के ग्रिड पर गोला दागते हैं।',
      },
    },
    {
      chapter: 'place', ms: 7000,
      caption: {
        en: 'First, place your ships on your own grid. Tap a ship, then tap a square on your grid to put it there. Tap Rotate to turn it. Ships may not overlap.',
        hi: 'पहले अपने ग्रिड पर जहाज़ लगाइए। जहाज़ को छुइए, फिर अपने ग्रिड के किसी खाने को छुइए। घुमाने के लिए घुमाएँ दबाइए। जहाज़ एक-दूसरे पर नहीं चढ़ सकते।',
      },
      tap: { sel: '.sb-chip', i: 0, to: at('.sb-slot-fleet .sb-grid', 0, 2) },
    },
    {
      chapter: 'place', ms: 7000,
      caption: {
        en: 'The fleet has ships of length 5, 4, 3, 3 and 2. Not sure where to put them? Tap Random, then tap Ready.',
        hi: 'बेड़े में 5, 4, 3, 3 और 2 खानों के जहाज़ हैं। समझ न आए तो कोई भी दबाइए, फिर तैयार दबाइए।',
      },
      moves: [{ by: 'you', move: { type: 'place', ships: MY_FLEET }, at: 3600, tap: { sel: '.sb-primary' } }],
    },
    {
      chapter: 'place', ms: 5500,
      caption: {
        en: 'Asha places her fleet too. Nobody can see where the other ships are.',
        hi: 'आशा भी अपना बेड़ा लगाती हैं। किसी को नहीं दिखता कि दूसरे के जहाज़ कहाँ हैं।',
      },
      moves: [{ by: 'asha', move: { type: 'place', ships: ASHA_FLEET }, rng: [pick(0, 2)], at: 1800 }],
    },
    {
      chapter: 'shoot', ms: 7000,
      caption: {
        en: 'Now you fire. Tap a square in the enemy waters, then tap Fire. A ring means a miss, and the turn goes to Asha.',
        hi: 'अब आपकी बारी। दुश्मन के पानी में एक खाने पर टैप कीजिए, फिर दागें दबाइए। गोल निशान यानी निशाना चूका, और बारी आशा की।',
      },
      moves: [shot('you', 0, 0, 3000, true)],
    },
    {
      chapter: 'shoot', ms: 6000,
      caption: {
        en: 'Asha fires at your grid and misses. Your own grid is the small one, showing where your ships are.',
        hi: 'आशा ने आपके ग्रिड पर गोला दागा और निशाना चूक गया। छोटा ग्रिड आपका अपना है, जिसमें आपके जहाज़ दिखते हैं।',
      },
      moves: [shot('asha', 3, 3, 1800)],
    },
    {
      chapter: 'sink', ms: 7000,
      caption: {
        en: 'You try a square near the middle. A red mark is a hit, and a hit earns you another shot.',
        hi: 'आप बीच के पास एक खाने पर निशाना लगाते हैं। लाल निशान का मतलब वार लगा, और वार लगने पर एक और मौका मिलता है।',
      },
      moves: [shot('you', 6, 3, 2400, true)],
    },
    {
      chapter: 'sink', ms: 7500,
      caption: {
        en: 'Fire at the squares next to a hit to find the rest of the ship. When every square is hit, the ship sinks.',
        hi: 'वार लगे खाने के बगल वाले खानों पर निशाना लगाइए, ताकि पूरा जहाज़ मिल जाए। सारे खाने मारे जाने पर जहाज़ डूब जाता है।',
      },
      moves: [shot('you', 6, 4, 2200, true)],
    },
    {
      chapter: 'sink', ms: 6500,
      caption: {
        en: 'That sank the ship of length 2. You shoot again, but this one is a miss, so the turn passes.',
        hi: 'दो खानों वाला जहाज़ डूब गया। आप फिर निशाना लगाते हैं, पर यह चूक गया, इसलिए बारी आगे चली गई।',
      },
      moves: [shot('you', 6, 2, 2000, true)],
    },
    {
      chapter: 'sink', ms: 6500,
      caption: {
        en: 'Asha hits one of your ships and gets another shot. Both players keep hunting this way.',
        hi: 'आशा का वार आपके एक जहाज़ पर लगा और उन्हें एक और मौका मिला। दोनों इसी तरह एक-दूसरे के जहाज़ ढूँढते रहते हैं।',
      },
      moves: [shot('asha', 4, 2, 1800)],
    },
    {
      chapter: 'win', ms: 8000,
      caption: {
        en: 'The first player to sink all five enemy ships wins. Watch the timer, because a missed turn fires a random shot for you.',
        hi: 'दुश्मन के पाँचों जहाज़ सबसे पहले डुबोने वाला जीतता है। समय का ध्यान रखिए, क्योंकि चूकी हुई बारी में आपकी जगह कोई भी निशाना लग जाता है।',
      },
    },
  ],
};
