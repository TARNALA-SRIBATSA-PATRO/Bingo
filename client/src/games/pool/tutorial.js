// Pool "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// You break and play solids; Asha plays stripes. Every shot below was found with the real
// simulator (seed 3): the break sinks a stripe, your next shot sinks the 1 (so you take solids),
// a safe hit passes the turn, Asha hits one of your balls first (a foul) and you get the cue ball
// in hand and sink the 3.
const power = (from = 0.95, to = 0.35) => ({ sel: '.pl-power', x: from, y: 0.5, to: { sel: '.pl-power', x: to, y: 0.5 } });
const shot = (by, angle, pw, extra = {}, at = 2600, tap = null) => ({ by, move: { type: 'shoot', angle, power: pw, spin: 0, ...extra }, at, ...(tap ? { tap } : {}) });

export default {
  seed: 3,
  options: { frames: 1, shotTime: 45, guide: 'long' },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'break', title: { en: 'The break', hi: 'ब्रेक' } },
    { id: 'aim', title: { en: 'Aim and power', hi: 'निशाना और ताकत' } },
    { id: 'groups', title: { en: 'Solids and stripes', hi: 'सॉलिड और स्ट्राइप' } },
    { id: 'fouls', title: { en: 'Fouls and ball in hand', hi: 'फ़ाउल और हाथ में बॉल' } },
    { id: 'eight', title: { en: 'Winning with the 8', hi: '8 से जीत' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 7000,
      caption: {
        en: 'Eight-ball is for two players. Pocket all of your group, then sink the black 8 to win.',
        hi: 'एट-बॉल दो लोगों का खेल है। अपने ग्रुप की सारी गेंदें डालिए, फिर काली 8 डालकर जीतिए।',
      },
      tap: { sel: '.pl-svg', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'break', ms: 8500,
      caption: {
        en: 'You break first, from behind the line. Drag the white cue ball there, aim at the rack and hit it hard.',
        hi: 'पहले आप ब्रेक करते हैं, लाइन के पीछे से। सफ़ेद क्यू बॉल वहां रखिए, रैक पर निशाना लगाइए और ज़ोर से मारिए।',
      },
      moves: [shot('you', 0, 1, { cue: [0.42, 0.5] }, 5200, power(0.95, 0.1))],
    },
    {
      chapter: 'aim', ms: 9000,
      caption: {
        en: 'A ball went in, so you shoot again. Drag on the table to aim: the line runs from the cue ball to your finger.',
        hi: 'एक गेंद अंदर गई, इसलिए फिर आपकी बारी। निशाना लगाने के लिए टेबल पर उंगली घुमाइए: लाइन क्यू बॉल से उंगली तक जाती है।',
      },
      tap: { sel: '.pl-svg', x: 0.5, y: 0.4 },
    },
    {
      chapter: 'aim', ms: 9000,
      caption: {
        en: 'Then pull the cue back on the power bar. The further you pull, the harder the shot. Let go to shoot.',
        hi: 'फिर पावर बार पर क्यू पीछे खींचिए। जितना ज़्यादा खींचेंगे, शॉट उतना तेज़। छोड़ते ही शॉट चल जाता है।',
      },
      moves: [shot('you', 249.1, 0.754, {}, 5600, power(0.95, 0.3))],
    },
    {
      chapter: 'groups', ms: 8000,
      caption: {
        en: 'That sank the 1, so you play the solids, 1 to 7. Asha gets the stripes, 9 to 15.',
        hi: 'इससे 1 नंबर अंदर गई, तो आप सॉलिड खेलेंगे, 1 से 7। आशा को स्ट्राइप मिलीं, 9 से 15।',
      },
      tap: { sel: '.pl-bottom', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'groups', ms: 7500,
      caption: {
        en: 'This time nothing goes in, but a solid is hit first and balls reach a cushion, so it is fair. The turn passes.',
        hi: 'इस बार कोई गेंद अंदर नहीं गई, पर पहले सॉलिड लगी और गेंदें कुशन तक गईं, इसलिए शॉट सही है। बारी बदल गई।',
      },
      moves: [shot('you', 113.85, 0.65, {}, 3400, power(0.95, 0.45))],
    },
    {
      chapter: 'fouls', ms: 8500,
      caption: {
        en: 'Asha hits one of your solids first. That is a foul, so you get the cue ball in hand.',
        hi: 'आशा ने पहले आपकी सॉलिड गेंद मार दी। यह फ़ाउल है, इसलिए क्यू बॉल आपके हाथ में आ गई।',
      },
      moves: [shot('asha', 130.56, 0.45, {}, 2400)],
    },
    {
      chapter: 'fouls', ms: 9000,
      caption: {
        en: 'With the ball in hand, drag the cue ball anywhere first. Here it lines up the 3 for the middle pocket.',
        hi: 'हाथ में बॉल हो तो पहले क्यू बॉल को कहीं भी रखिए। यहां उसे 3 के सामने रखा, बीच वाले पॉकेट के लिए।',
      },
      moves: [shot('you', 72.34, 0.679, { cue: [0.7622, 0.4983] }, 5400, power(0.95, 0.35))],
    },
    {
      chapter: 'eight', ms: 8500,
      caption: {
        en: 'Clear your group, then tap a pocket to call the 8 and sink it there. Another pocket, or a foul, loses the frame.',
        hi: 'अपना ग्रुप साफ़ कीजिए, फिर किसी पॉकेट पर टैप करके 8 का पॉकेट बताइए और उसी में डालिए। दूसरा पॉकेट या फ़ाउल, तो फ़्रेम हार।',
      },
    },
    {
      chapter: 'eight', ms: 6000,
      caption: {
        en: 'Watch the timer. If your time runs out it counts as a foul.',
        hi: 'समय पर नज़र रखिए। समय खत्म होने पर इसे फ़ाउल माना जाता है।',
      },
    },
  ],
};
