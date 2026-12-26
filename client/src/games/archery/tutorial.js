// Archery "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// Three ends, one arrow each. The shooter's hand shake is switched off for the demo through move.rng (the six
// values make every gauss() zero), so the scripted shots land where the captions say. Ticks end the watch-the-shot
// pause and start the next turn. Scores: You 9, Asha 7 in end 1; Asha 8 and You 10 in end 2.
const field = (x, y) => ({ sel: '.arc-field', x, y });
const calm = [0.5, 0.25, 0.5, 0.25, 0.5, 0.25];
// Drag back and a little down from the archer, like drawing a bow: the pull sets angle and power.
const pull = (len) => ({ ...field(0.62, 0.42), to: field(0.62 - len, 0.45) });
const shot = (by, angle, power, extra = {}) => ({ by, move: { type: 'shoot', angle, power }, rng: calm, ...extra });

export default {
  seed: 7,
  options: { ends: 3, arrows: 1, aimSeconds: 25, shootoff: false },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'wind', title: { en: 'Wind and distance', hi: 'हवा और दूरी' } },
    { id: 'aim', title: { en: 'Aiming', hi: 'निशाना लगाना' } },
    { id: 'score', title: { en: 'Scoring', hi: 'अंक' } },
    { id: 'ends', title: { en: 'Ends', hi: 'राउंड' } },
    { id: 'win', title: { en: 'Winning', hi: 'जीत' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 6500,
      caption: {
        en: 'Archery is for 2 to 4 players. Take turns shooting at the target and score the most points over all the ends.',
        hi: 'तीरंदाज़ी 2 से 4 लोगों का खेल है। बारी-बारी से निशाने पर तीर चलाइए और सब राउंड में सबसे ज़्यादा अंक बनाइए।',
      },
    },
    {
      chapter: 'wind', ms: 7500,
      caption: {
        en: 'Before every shot, check the wind. The arrow shows which way it blows, and a stronger wind pushes the arrow further.',
        hi: 'हर तीर से पहले हवा देखिए। तीर का निशान बताता है कि हवा किधर चल रही है, और तेज़ हवा तीर को ज़्यादा धकेलती है।',
      },
      tap: { sel: '.arc-wind', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'wind', ms: 6000,
      caption: {
        en: 'The range shows how far the target is. This end it is about 23 metres.',
        hi: 'रेंज बताती है कि निशाना कितनी दूर है। इस राउंड में वह लगभग 23 मीटर है।',
      },
      tap: { sel: '.arc-range', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'aim', ms: 9500,
      caption: {
        en: 'Drag back like drawing a bow, then let go. The direction of the pull sets the angle and its length sets the power.',
        hi: 'धनुष की डोरी की तरह पीछे खींचिए, फिर छोड़ दीजिए। खिंचाव की दिशा कोण तय करती है और उसकी लंबाई ताकत।',
      },
      moves: [shot('you', 1, 0.8, { tap: pull(0.3), at: 4400 })],
    },
    {
      chapter: 'score', ms: 7500,
      caption: {
        en: 'The arrow lands near the middle and scores 9. The bullseye is worth 10, and each ring further out is worth 1 less.',
        hi: 'तीर बीच के पास लगा और 9 अंक मिले। बीचों-बीच के निशान पर 10 अंक हैं, और हर बाहरी घेरे पर 1 अंक कम।',
      },
      tap: { sel: '.arc-face', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'score', ms: 8500,
      caption: {
        en: 'Asha shoots next with a new wind, and scores 7. Each shooter gets the same distance and the same wind.',
        hi: 'अब आशा नई हवा में चलाती है और 7 अंक बनाती है। हर खिलाड़ी के लिए दूरी और हवा बराबर रहती है।',
      },
      moves: [
        { tick: true, at: 400 },
        shot('asha', 0.5, 0.84, { at: 3600 }),
      ],
    },
    {
      chapter: 'ends', ms: 9000,
      caption: {
        en: 'Then the next end begins. The target moves further away, the wind gets stronger and the first shooter changes.',
        hi: 'फिर अगला राउंड शुरू होता है। निशाना और दूर चला जाता है, हवा तेज़ होती है और पहले चलाने वाला बदल जाता है।',
      },
      moves: [
        { tick: true, at: 400 },
        shot('asha', 2.5, 0.92, { at: 4200 }),
      ],
    },
    {
      chapter: 'ends', ms: 9500,
      caption: {
        en: 'Now the wind blows downward and pushes the arrow low, so you aim a little higher. A perfect shot, 10 points.',
        hi: 'अब हवा नीचे की ओर है और तीर को नीचे दबाती है, इसलिए थोड़ा ऊँचा निशाना लगाइए। बढ़िया तीर, 10 अंक।',
      },
      moves: [
        { tick: true, at: 400 },
        shot('you', 3, 0.9, { tap: pull(0.36), at: 4600 }),
      ],
    },
    {
      chapter: 'win', ms: 8000,
      caption: {
        en: 'After the last end, the highest total wins. A tie can go to a shoot-off, where the arrow closest to the centre wins.',
        hi: 'आखिरी राउंड के बाद सबसे ज़्यादा कुल अंक वाला जीतता है। बराबरी हो तो शूट-ऑफ होता है, जिसमें केंद्र के सबसे पास वाला तीर जीतता है।',
      },
    },
    {
      chapter: 'win', ms: 5500,
      caption: {
        en: 'Watch the timer. If your time runs out, a weak shot is fired for you.',
        hi: 'समय पर नज़र रखिए। समय खत्म होने पर आपकी जगह एक कमज़ोर तीर चला दिया जाता है।',
      },
    },
  ],
};
