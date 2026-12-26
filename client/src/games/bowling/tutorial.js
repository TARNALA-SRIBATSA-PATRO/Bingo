// Bowling "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// Three frames. The lane simulation is deterministic, so these rolls always knock the pins the captions say:
// You 9 then a spare, Asha a strike, You a hooking strike, Asha a gutter ball then 8.
const field = (x, y) => ({ sel: '.bw-field', x, y });
const swipe = (x0, x1) => ({ ...field(x0, 0.86), to: field(x1, 0.42) });
const ball = (by, x, angle, hook, speed, extra = {}) => ({ by, move: { type: 'bowl', x, angle, hook, speed }, ...extra });

export default {
  seed: 5,
  options: { frames: 3, rollTime: 30 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'roll', title: { en: 'Rolling the ball', hi: 'गेंद डालना' } },
    { id: 'spare', title: { en: 'Spares', hi: 'स्पेयर' } },
    { id: 'strike', title: { en: 'Strikes and spin', hi: 'स्ट्राइक और घुमाव' } },
    { id: 'gutter', title: { en: 'The gutter', hi: 'नाली' } },
    { id: 'win', title: { en: 'Winning', hi: 'जीत' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 6500,
      caption: {
        en: 'Bowling is for 1 to 4 players. Roll the ball down the lane and knock down as many of the ten pins as you can.',
        hi: 'बॉलिंग 1 से 4 लोगों का खेल है। गेंद को लेन पर लुढ़काइए और दस में से ज़्यादा से ज़्यादा पिन गिराइए।',
      },
      tap: { sel: '.bw-rack', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'roll', ms: 9000,
      caption: {
        en: 'Slide the ball sideways to pick your spot, then swipe up at the pins. The direction aims, a faster swipe rolls faster.',
        hi: 'गेंद को बगल में खिसकाकर जगह चुनिए, फिर पिन की तरफ़ ऊपर स्वाइप कीजिए। दिशा से निशाना, तेज़ स्वाइप से तेज़ गेंद।',
      },
      moves: [ball('you', 0.1, 0, 0, 0.5, { tap: swipe(0.53, 0.53), at: 3000 })],
    },
    {
      chapter: 'spare', ms: 7500,
      caption: {
        en: 'Nine pins down and one left standing. You get a second ball in the frame to pick it off.',
        hi: 'नौ पिन गिरीं और एक खड़ी रह गई। उसे गिराने के लिए इस फ़्रेम में दूसरी गेंद मिलती है।',
      },
      moves: [{ tick: true, at: 900 }],
      tap: { sel: '.bw-rack', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'spare', ms: 8500,
      caption: {
        en: 'Roll across the lane at the last pin. All ten with two balls is a spare: 10 plus your next ball.',
        hi: 'लेन के आर-पार आख़िरी पिन पर गेंद डालिए। दो गेंदों में दसों पिन तो स्पेयर: 10 और अगली गेंद के अंक।',
      },
      moves: [ball('you', -0.25, 0.9, 0, 0.85, { tap: swipe(0.44, 0.58), at: 2600 })],
    },
    {
      chapter: 'strike', ms: 8500,
      caption: {
        en: 'Asha curves the ball into the pins and knocks all ten with one ball. That is a strike: 10 plus the next two balls.',
        hi: 'आशा ने गेंद घुमाकर एक ही गेंद में दसों पिन गिरा दीं। यह स्ट्राइक है: 10 और अगली दो गेंदों के अंक।',
      },
      moves: [{ tick: true, at: 500 }, ball('asha', -0.1, -1, 0.4, 0.9, { at: 2400 })],
    },
    {
      chapter: 'strike', ms: 9500,
      caption: {
        en: 'Curve your swipe to spin the ball. The front of the lane is oiled, so it runs straight and hooks late into the pins.',
        hi: 'स्वाइप को मोड़ेंगे तो गेंद घूमेगी। लेन के आगे तेल है, इसलिए गेंद पहले सीधी जाती है और पिन के पास मुड़ती है।',
      },
      moves: [{ tick: true, at: 500 }, ball('you', -0.1, -0.8, 0.4, 0.9, { tap: swipe(0.48, 0.5), at: 3200 })],
    },
    {
      chapter: 'gutter', ms: 8000,
      caption: {
        en: 'A ball that leaves the lane drops into the gutter and scores nothing. Asha rolls too wide this time.',
        hi: 'लेन से बाहर गई गेंद नाली में गिरती है और कोई अंक नहीं मिलता। इस बार आशा की गेंद बहुत बाहर चली गई।',
      },
      moves: [{ tick: true, at: 500 }, ball('asha', 0.4, 3, 0, 0.6, { at: 2200 })],
    },
    {
      chapter: 'win', ms: 8000,
      caption: {
        en: 'The score sheet adds up every frame. In the last frame a strike or a spare earns bonus balls. A perfect game is 300.',
        hi: 'स्कोर शीट हर फ़्रेम जोड़ती है। आख़िरी फ़्रेम में स्ट्राइक या स्पेयर पर बोनस गेंदें मिलती हैं। परफ़ेक्ट गेम 300 का होता है।',
      },
      moves: [{ tick: true, at: 500 }, ball('asha', 0, 0, 0, 0.8, { at: 2000 })],
      tap: { sel: '.bw-sheet', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'win', ms: 5500,
      caption: {
        en: 'Highest total wins. If your time runs out, a straight ball down the middle is rolled for you.',
        hi: 'सबसे ज़्यादा कुल अंक वाला जीतता है। समय ख़त्म होने पर आपकी ओर से बीच में सीधी गेंद चल जाती है।',
      },
    },
  ],
};
