// Rock Paper Scissors "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// Both players pick at the same time, so every move names its player. A tick closes the round reveal.
const choice = (i) => ({ sel: '.rps-choice', i }); // 0 rock, 1 paper, 2 scissors

export default {
  seed: 3,
  options: { firstTo: 3, pickSeconds: 30 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'pick', title: { en: 'Making a pick', hi: 'चाल चुनना' } },
    { id: 'beat', title: { en: 'What beats what', hi: 'कौन किसे हराता है' } },
    { id: 'rounds', title: { en: 'Draws and rounds', hi: 'बराबरी और राउंड' } },
    { id: 'win', title: { en: 'Winning the match', hi: 'मैच जीतना' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 6500,
      caption: {
        en: 'Rock Paper Scissors is for two players. Win more rounds than your rival and be first to reach the target.',
        hi: 'पत्थर कागज़ कैंची दो लोगों का खेल है। सामने वाले से ज़्यादा राउंड जीतिए और तय संख्या पर पहले पहुँचिए।',
      },
      tap: { sel: '.rps-round', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'pick', ms: 6500,
      caption: {
        en: 'Both players pick at the same time. Tap Rock. Your rival cannot see it.',
        hi: 'दोनों खिलाड़ी एक साथ चुनते हैं। पत्थर पर टैप कीजिए। सामने वाले को यह दिखता नहीं।',
      },
      moves: [{ by: 'you', move: { pick: 'rock' }, tap: choice(0), at: 2600 }],
    },
    {
      chapter: 'pick', ms: 6500,
      caption: {
        en: 'Changed your mind. Until your rival has picked too, you can tap another one. Paper it is.',
        hi: 'मन बदल गया। जब तक सामने वाला न चुने, आप दूसरी चाल चुन सकते हैं। अब कागज़।',
      },
      moves: [{ by: 'you', move: { pick: 'paper' }, tap: choice(1), at: 2400 }],
    },
    {
      chapter: 'beat', ms: 7500,
      caption: {
        en: 'Asha picks Rock. Paper covers rock, so you win the round. Rock beats scissors, scissors beats paper.',
        hi: 'आशा ने पत्थर चुना। कागज़ पत्थर को ढक लेता है, इसलिए राउंड आपका। पत्थर कैंची को हराता है, कैंची कागज़ को।',
      },
      moves: [{ by: 'asha', move: { pick: 'rock' }, at: 1800 }],
    },
    {
      chapter: 'rounds', ms: 8000,
      caption: {
        en: 'Next round. You both pick scissors. The same pick is a drawn round and nobody scores.',
        hi: 'अगला राउंड। दोनों ने कैंची चुनी। एक जैसी चाल पर राउंड बराबर रहता है और किसी को अंक नहीं मिलता।',
      },
      moves: [
        { tick: true, at: 400 },
        { by: 'you', move: { pick: 'scissors' }, tap: choice(2), at: 2600 },
        { by: 'asha', move: { pick: 'scissors' }, at: 4200 },
      ],
    },
    {
      chapter: 'rounds', ms: 7000,
      caption: {
        en: 'Scissors cut paper. You take another round and lead 2 to 0.',
        hi: 'कैंची कागज़ को काटती है। एक और राउंड आपका, आप 2 से 0 से आगे हैं।',
      },
      moves: [
        { tick: true, at: 400 },
        { by: 'you', move: { pick: 'scissors' }, tap: choice(2), at: 2200 },
        { by: 'asha', move: { pick: 'paper' }, at: 3800 },
      ],
    },
    {
      chapter: 'rounds', ms: 6500,
      caption: {
        en: 'Rivals win rounds too. Paper beats your rock, so Asha gets a point.',
        hi: 'सामने वाला भी राउंड जीतता है। कागज़ ने आपका पत्थर ढक दिया, इसलिए आशा को एक अंक मिला।',
      },
      moves: [
        { tick: true, at: 400 },
        { by: 'you', move: { pick: 'rock' }, tap: choice(0), at: 2000 },
        { by: 'asha', move: { pick: 'paper' }, at: 3400 },
      ],
    },
    {
      chapter: 'win', ms: 7500,
      caption: {
        en: 'First to 3 round wins takes the match. Scissors beat paper once more, and the match is yours.',
        hi: 'जो पहले 3 राउंड जीते, मैच उसका। कैंची ने फिर कागज़ को हराया, और मैच आपका।',
      },
      moves: [
        { tick: true, at: 400 },
        { by: 'you', move: { pick: 'scissors' }, tap: choice(2), at: 2000 },
        { by: 'asha', move: { pick: 'paper' }, at: 3600 },
      ],
    },
    {
      chapter: 'win', ms: 5500,
      caption: {
        en: 'Watch the timer. If your time runs out, a random pick is made for you.',
        hi: 'समय पर नज़र रखिए। समय खत्म होने पर आपकी जगह कोई भी चाल चुन ली जाती है।',
      },
    },
  ],
};
