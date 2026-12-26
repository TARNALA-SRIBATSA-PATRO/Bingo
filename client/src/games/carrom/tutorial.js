// Carrom "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// You play white from the bottom, Asha plays black. Shots are { type: 'shoot', x, angle, power }: x is the striker
// position on your baseline (0 to 1), angle 0 to 180 degrees (90 is straight ahead) and power 0 to 1.
// Scripted shots (found with the real simulator): You pocket white piece 8 and keep the turn; You miss; Asha pockets
// black piece 16 and keeps the turn; Asha pockets her striker (a foul) and piece 16 comes back to the board.
const FRAME = 0.075;
const BASE_Y = 0.862;
const toFrac = (u) => (u + FRAME) / (1 + 2 * FRAME);
const svg = (u, v) => ({ sel: '.cr-svg', x: toFrac(u), y: toFrac(v) });
// The drag that makes this shot: start on the striker, pull back away from the shooting direction.
function drag(x, angle, power) {
  const u = 0.2 + 0.6 * x;
  const len = Math.min(power, 1) * 0.26;
  const rad = (angle * Math.PI) / 180;
  const ex = u - Math.cos(rad) * len;
  const ey = Math.min(1.06, BASE_Y + Math.sin(rad) * len);
  return { ...svg(u, BASE_Y), to: svg(ex, ey) };
}
const shoot = (by, x, angle, power, extra = {}) => ({ by, move: { type: 'shoot', x, angle, power }, ...extra });
const slider = (x) => ({ sel: '.cr-slider', x: toFrac(0.2 + 0.6 * x), y: 0.5 });

export default {
  seed: 17,
  options: { match: 'single', shotTime: 30 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'aim', title: { en: 'Placing and aiming', hi: 'गोटी रखना और निशाना' } },
    { id: 'turn', title: { en: 'Keeping your turn', hi: 'बारी बनाए रखना' } },
    { id: 'foul', title: { en: 'Fouls', hi: 'फाउल' } },
    { id: 'queen', title: { en: 'The queen', hi: 'रानी' } },
    { id: 'win', title: { en: 'Winning', hi: 'जीत' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 7000,
      caption: {
        en: 'Carrom is for two players. You play the white pieces, Asha plays black. Pocket all of your pieces before she does.',
        hi: 'कैरम दो लोगों का खेल है। आप सफेद गोटियाँ खेलते हैं, आशा काली। उससे पहले अपनी सारी गोटियाँ पॉकेट में डालिए।',
      },
      tap: { sel: '.cr-svg', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'aim', ms: 6500,
      caption: {
        en: 'Slide the striker along your baseline to choose where to shoot from.',
        hi: 'स्ट्राइकर को अपनी बेसलाइन पर सरकाकर चुनिए कि कहाँ से मारना है।',
      },
      tap: slider(0.5),
    },
    {
      chapter: 'aim', ms: 9500,
      caption: {
        en: 'Press on the board and pull back, then let go. The pull sets the direction and the power. This shot sinks a white piece.',
        hi: 'बोर्ड पर दबाकर पीछे खींचिए, फिर छोड़ दीजिए। खिंचाव दिशा और ताकत तय करता है। इस शॉट से एक सफेद गोटी पॉकेट में गई।',
      },
      moves: [shoot('you', 0.5, 78, 0.9, { tap: drag(0.5, 78, 0.9), at: 4600 })],
    },
    {
      chapter: 'turn', ms: 7000,
      caption: {
        en: 'Pocketing one of your own pieces lets you shoot again. Here the shot misses everything, so the turn passes.',
        hi: 'अपनी गोटी पॉकेट में डालने पर आप दोबारा मारते हैं। इस बार शॉट किसी गोटी को नहीं लगा, इसलिए बारी चली गई।',
      },
      moves: [shoot('you', 0.3, 100, 0.5, { tap: drag(0.3, 100, 0.5), at: 3400 })],
    },
    {
      chapter: 'turn', ms: 7500,
      caption: {
        en: 'Asha pockets a black piece, so she goes again. Sinking an opponent piece counts for them and ends your turn.',
        hi: 'आशा ने एक काली गोटी डाली, इसलिए वह फिर खेलती है। सामने वाले की गोटी डालने पर वह उसके खाते में जाती है और आपकी बारी खत्म।',
      },
      moves: [shoot('asha', 0.1, 87, 0.7, { at: 2400 })],
    },
    {
      chapter: 'foul', ms: 8000,
      caption: {
        en: 'Asha pockets the striker. That is a foul. Her turn ends and her pocketed piece comes back to the centre.',
        hi: 'आशा ने स्ट्राइकर ही पॉकेट में डाल दिया। यह फाउल है। उसकी बारी खत्म और उसकी डाली हुई गोटी वापस बीच में आ गई।',
      },
      moves: [shoot('asha', 0, 102, 0.5, { at: 2400 })],
    },
    {
      chapter: 'queen', ms: 8000,
      caption: {
        en: 'The red queen is a bonus piece. Pocket it, then sink one of your own pieces on that shot or the next to cover it. Otherwise it goes back.',
        hi: 'लाल रानी एक खास गोटी है। उसे डालिए, फिर उसी शॉट में या अगले शॉट में अपनी एक गोटी डालकर उसे कवर कीजिए। नहीं तो वह वापस आ जाती है।',
      },
      tap: { sel: '.cr-queen', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'win', ms: 8000,
      caption: {
        en: 'The first player to pocket all of their pieces wins the board. You cannot sink your last piece before the queen is covered.',
        hi: 'जो खिलाड़ी पहले अपनी सारी गोटियाँ डाल दे, वह बोर्ड जीतता है। रानी कवर होने से पहले आखिरी गोटी डालें तो वह वापस आ जाती है।',
      },
    },
    {
      chapter: 'win', ms: 5500,
      caption: {
        en: 'Watch the timer. If your time runs out, a gentle shot is played for you.',
        hi: 'समय पर नज़र रखिए। समय खत्म होने पर आपकी जगह एक हल्का शॉट खेल दिया जाता है।',
      },
    },
  ],
};
