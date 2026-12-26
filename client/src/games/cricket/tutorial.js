// Cricket "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// One over, one wicket. The rng values switch off the bowler's scatter (each pair of 0.5, 0.25 makes a
// gauss() of zero), so the deliveries land where they were aimed and the shots go where the captions say.
// Swing times are measured from the start of the delivery: run-up 1100 ms plus the flight.
const still = [0.5, 0.25, 0.5, 0.25, 0.9, 0.5, 0.25];
const calm = [0.5, 0.25, 0.5, 0.25, 0.5, 0.25, 0.99, 0.99, 0.99];
const bowl = (by, kind, line, length, speed, extra = {}) => ({ by, move: { type: 'bowl', kind, line, length, speed, meter: 0.5 }, rng: still, ...extra });
const bat = (by, t, dir, power, loft, extra = {}) => ({ by, move: { type: 'bat', shot: 'play', t, dir, power, loft, run: false }, rng: calm, ...extra });
const scene = (x, y) => ({ sel: '.ck-swipe', x, y });

export default {
  seed: 5,
  setupRng: [0.1],
  options: { overs: 1, wickets: 1 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'bat', title: { en: 'Batting', hi: 'बल्लेबाज़ी' } },
    { id: 'out', title: { en: 'Getting out', hi: 'आउट होना' } },
    { id: 'bowl', title: { en: 'Bowling', hi: 'गेंदबाज़ी' } },
    { id: 'win', title: { en: 'Winning', hi: 'जीत' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 7000,
      caption: {
        en: 'Cricket for two. Each of you bats one innings. Score more runs than the other player to win.',
        hi: 'दो लोगों का क्रिकेट। हर खिलाड़ी एक पारी में बल्लेबाज़ी करता है। दूसरे से ज़्यादा रन बनाइए और जीतिए।',
      },
      tap: { sel: '.ck-plaque', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'bat', ms: 9000,
      caption: {
        en: 'Asha bowls. As the ball reaches you, swipe the way you want to hit it. Lofted is on, so this one goes in the air.',
        hi: 'आशा गेंद डालती हैं। गेंद पहुँचते ही जिधर मारना है उधर स्वाइप कीजिए। ऊँचा शॉट चालू है, इसलिए यह हवा में जाएगी।',
      },
      moves: [
        bowl('asha', 'pace', 0, 0.3, 0.9, { at: 600 }),
        bat('you', 1100 + 790, 0.25, 1, true, { at: 600 + 1890 + 60, tap: { ...scene(0.5, 0.45), to: scene(0.62, 0.75) } }),
      ],
    },
    {
      chapter: 'bat', ms: 7000,
      caption: {
        en: 'Perfect timing and a long swipe: six runs. Early timing sends the ball to the leg side, late to the off side.',
        hi: 'सटीक समय और लंबा स्वाइप: छह रन। जल्दी मारने पर गेंद लेग साइड जाती है, देर से मारने पर ऑफ़ साइड।',
      },
      tap: { sel: '.ck-strip', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'out', ms: 9000,
      caption: {
        en: 'A yorker at the stumps. Swing too late and you miss it: bowled. One wicket ends this innings.',
        hi: 'विकेट पर यॉर्कर। बहुत देर से बल्ला चलाया तो गेंद छूट गई: बोल्ड। एक विकेट पर यह पारी ख़त्म।',
      },
      moves: [
        { tick: true, at: 300 },
        bowl('asha', 'yorker', 0, 0, 0.5, { at: 900 }),
        bat('you', 1100 + 930 + 320, 0, 0.8, false, { at: 900 + 2350 + 60, tap: { ...scene(0.5, 0.45), to: scene(0.45, 0.7) } }),
      ],
    },
    {
      chapter: 'out', ms: 7000,
      caption: {
        en: 'You can also be out LBW, caught or run out. Wides and no-balls give one run and are bowled again.',
        hi: 'एलबीडब्ल्यू, कैच या रन आउट से भी आउट हो सकते हैं। वाइड और नो-बॉल पर एक रन मिलता है और गेंद दोबारा डाली जाती है।',
      },
      moves: [{ tick: true, at: 3500 }],
    },
    {
      chapter: 'bowl', ms: 6000,
      caption: {
        en: 'Innings break. Asha needs 7 to win, and now you bowl.',
        hi: 'पारी का ब्रेक। आशा को जीत के लिए 7 रन चाहिए, और अब आप गेंद डालेंगे।',
      },
      moves: [{ tick: true, at: 5000 }],
    },
    {
      chapter: 'bowl', ms: 10000,
      caption: {
        en: 'Pick a delivery, drag the target on the pitch map for line and length, set the speed, then press Bowl and stop the needle in the middle.',
        hi: 'गेंद का प्रकार चुनिए, पिच के नक्शे पर निशाना खींचकर लाइन-लेंथ तय कीजिए, रफ़्तार चुनिए, फिर गेंद डालें दबाकर सुई बीच में रोकिए।',
      },
      tap: { sel: '.ck-pad-map', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'bowl', ms: 8000,
      caption: {
        en: 'A good length outside off stump. Asha swings too late and misses: no run.',
        hi: 'ऑफ़ स्टंप के बाहर गुड लेंथ। आशा ने बहुत देर से बल्ला चलाया और चूक गईं: कोई रन नहीं।',
      },
      moves: [
        bowl('you', 'pace', -0.2, 0.5, 0.6, { at: 600, tap: { sel: '.ck-go', x: 0.5, y: 0.5 } }),
        bat('asha', 1100 + 910 + 260, 0, 0.6, false, { at: 600 + 2270 + 200 }),
      ],
    },
    {
      chapter: 'win', ms: 7000,
      caption: {
        en: 'The chase ends as soon as the target is reached, or when the overs or wickets run out. Equal scores are a tie.',
        hi: 'लक्ष्य पूरा होते ही पीछा ख़त्म होता है, या जब ओवर या विकेट ख़त्म हो जाएँ। बराबर स्कोर पर टाई।',
      },
      tap: { sel: '.ck-plaque', x: 0.5, y: 0.5 },
    },
  ],
};
