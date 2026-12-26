// Tambola "how to play" video, replayed through the real rules. With seed 17 your ticket gets
// 15 on the 4th call, 8 on the 5th, 22 on the 9th, five numbers by the 29th and its whole
// middle line by the 54th.
let drawn = 0;
// Draw up to call `to`, starting `from` ms into the step, `gap` ms apart.
const draw = (to, from = 600, gap = 700) => {
  const out = [];
  for (let k = 0; drawn < to; k++, drawn++) out.push({ tick: true, at: from + k * gap });
  return out;
};
const cell = (n) => ({ sel: `.tb-cell[data-n="${n}"]` });
const mark = (n, at) => ({ by: 'you', move: { t: 'mark', ticket: 0, n, on: true }, tap: cell(n), at });
const claim = (prize, i, at) => ({ by: 'you', move: { t: 'claim', prize }, tap: { sel: '.tb-claim', i }, at });

export default {
  seed: 17,
  options: { tickets: 1, pace: 'slow', autoMark: 'off', calls: 'names' },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
    { id: 'ravi', name: { en: 'Ravi', hi: 'रवि' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'Your ticket', hi: 'आपका टिकट' } },
    { id: 'call', title: { en: 'Calling and marking', hi: 'नंबर बोलना और काटना' } },
    { id: 'claim', title: { en: 'Claims', hi: 'दावे' } },
    { id: 'win', title: { en: 'Winning', hi: 'जीत' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 6500,
      caption: {
        en: 'Tambola is played with tickets. Yours has 3 rows with 5 numbers in each.',
        hi: 'तंबोला टिकट से खेला जाता है। आपके टिकट में 3 पंक्तियाँ हैं और हर पंक्ति में 5 नंबर।',
      },
      tap: { sel: '.tb-ticket' },
    },
    {
      chapter: 'call', ms: 6500,
      caption: {
        en: 'The caller draws numbers from 1 to 90. When a number is on your ticket, tap it to mark it.',
        hi: 'बोलने वाला 1 से 90 तक के नंबर निकालता है। नंबर आपके टिकट पर हो तो उसे छूकर काटें।',
      },
      moves: [...draw(4, 700, 800), mark(15, 4600)],
    },
    {
      chapter: 'call', ms: 7000,
      caption: {
        en: 'Keep watching. The last few numbers stay under the call, so a quick look back is easy.',
        hi: 'ध्यान रखें। पिछले कुछ नंबर नीचे दिखते रहते हैं, इसलिए पीछे देखना आसान है।',
      },
      moves: [...draw(5, 600), mark(8, 1700), ...draw(9, 2600, 700), mark(22, 5800)],
    },
    {
      chapter: 'claim', ms: 7500,
      caption: {
        en: 'A claim without the numbers is a bogey. You cannot claim again until 3 more numbers are called.',
        hi: 'नंबर पूरे हुए बिना किया गया दावा बोगी है। अगले 3 नंबर तक आप दोबारा दावा नहीं कर सकते।',
      },
      moves: [claim('top', 1, 2200)],
    },
    {
      chapter: 'claim', ms: 8500,
      caption: {
        en: 'Early Five is any 5 numbers of your ticket. Claim it before someone else does.',
        hi: 'पहले पाँच यानी आपके टिकट के कोई भी 5 नंबर। किसी और से पहले दावा करें।',
      },
      moves: [...draw(17, 500, 200), mark(82, 2300), ...draw(29, 2700, 200), mark(27, 5600), claim('early5', 0, 6800)],
    },
    {
      chapter: 'claim', ms: 9500,
      caption: {
        en: 'Lines work the same way. Here the middle line is complete, so claim Middle line.',
        hi: 'लाइन के इनाम भी ऐसे ही हैं। यहाँ बीच की पंक्ति पूरी हो गई है, तो बीच की लाइन का दावा करें।',
      },
      moves: [...draw(39, 500, 200), mark(38, 2800), ...draw(54, 3200, 200), mark(71, 6500), claim('middle', 2, 7900)],
    },
    {
      chapter: 'win', ms: 7000,
      caption: {
        en: 'Claims made before the next number share a prize. Corners are the four ends of the top and bottom rows.',
        hi: 'अगले नंबर से पहले किए गए दावे इनाम बाँटते हैं। चार कोने ऊपर और नीचे की पंक्ति के सिरे हैं।',
      },
      tap: { sel: '.tb-claim', i: 4 },
    },
    {
      chapter: 'win', ms: 7500,
      caption: {
        en: 'Full House is all 15 numbers and ends the game. The player with the most points wins.',
        hi: 'सभी 15 नंबर कटें तो फुल हाउस, और खेल खत्म। सबसे ज़्यादा अंक वाला जीतता है।',
      },
      tap: { sel: '.tb-claim', i: 5 },
    },
  ],
};
