// Gilli Danda "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// One round, you bat first and Asha fields. The hand shake is switched off for the demo through move.rng (the six
// values make every gauss() zero), so the strikes land where the captions say: 69 dandas, then 42, then a catch
// at the middle spot. Then you set the fielders and catch Asha's first strike the same way.
const calm = [0.5, 0.25, 0.5, 0.25, 0.5, 0.25];
const field = (x, y) => ({ sel: '.gd-field', x, y });
const swipe = (dx) => ({ ...field(0.5, 0.86), to: field(0.5 + dx, 0.5) });
const hit = (move, extra = {}) => ({ by: 'you', move: { type: 'strike', ...move }, rng: calm, ...extra });
const ashaField = (spots, at = 900) => ({ by: 'asha', move: { type: 'field', spots }, at });

export default {
  seed: 5,
  options: { rounds: 1, strikeSeconds: 20 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'pop', title: { en: 'Pop and strike', hi: 'उछालो और मारो' } },
    { id: 'timing', title: { en: 'Timing', hi: 'सही समय' } },
    { id: 'catch', title: { en: 'Fielders and catches', hi: 'फ़ील्डर और कैच' } },
    { id: 'field', title: { en: 'Setting the field', hi: 'फ़ील्डिंग लगाना' } },
    { id: 'win', title: { en: 'Winning', hi: 'जीत' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 7000,
      caption: {
        en: 'Gilli Danda is for 1 to 4 players. Each innings is 3 strikes. Hit the gilli as far as you can, counted in danda lengths.',
        hi: 'गिल्ली डंडा 1 से 4 लोगों का खेल है। हर पारी में 3 वार। गिल्ली को जितना हो सके दूर मारिए, दूरी डंडों में गिनी जाती है।',
      },
    },
    {
      chapter: 'goal', ms: 6500,
      caption: {
        en: 'The chalk lines mark the field. The arcs show 20, 40 and 60 dandas. Outside the side lines scores nothing.',
        hi: 'चूने की रेखाएँ मैदान बताती हैं। घेरे 20, 40 और 60 डंडे दिखाते हैं। किनारे की रेखाओं से बाहर कोई अंक नहीं।',
      },
      moves: [ashaField([1, 4, 6], 1200)],
    },
    {
      chapter: 'pop', ms: 8000,
      caption: {
        en: 'Tap when the needle is in the green to pop the gilli high. Then swipe away from you while it drops.',
        hi: 'सुई हरे हिस्से में हो तब टैप करके गिल्ली ऊँची उछालिए। फिर गिरती गिल्ली पर अपने से दूर की ओर स्वाइप कीजिए।',
      },
      tap: { sel: '.gd-meter-wrap', x: 0.4, y: 0.5 },
      moves: [hit({ pop: 0.5, timing: 0.05, angle: -12, power: 0.85 }, { tap: swipe(-0.14), at: 5200 })],
    },
    {
      chapter: 'pop', ms: 6500,
      caption: {
        en: 'A clean strike to the left, between the fielders. 69 dandas.',
        hi: 'बाईं ओर फ़ील्डरों के बीच से साफ़ वार। 69 डंडे।',
      },
    },
    {
      chapter: 'timing', ms: 8000,
      caption: {
        en: 'This time the swing is late. The gilli goes shorter and drifts to the side. Still 42 dandas.',
        hi: 'इस बार वार देर से हुआ। गिल्ली कम दूर गई और किनारे की ओर मुड़ी। फिर भी 42 डंडे।',
      },
      moves: [
        { tick: true, at: 400 },
        ashaField([1, 4, 6], 1200),
        hit({ pop: 0.46, timing: 0.55, angle: 14, power: 0.75 }, { tap: swipe(0.16), at: 4200 }),
      ],
    },
    {
      chapter: 'catch', ms: 9000,
      caption: {
        en: 'Asha sets three fielders in secret before every strike. Hit within reach of one while the gilli is low, and it is caught.',
        hi: 'हर वार से पहले आशा चुपके से तीन फ़ील्डर लगाती है। नीची गिल्ली किसी फ़ील्डर की पहुँच में गई तो कैच।',
      },
      moves: [
        { tick: true, at: 400 },
        ashaField([1, 4, 6], 1200),
        hit({ pop: 0.5, timing: 0, angle: 0, power: 0.6 }, { tap: swipe(0), at: 4600 }),
      ],
    },
    {
      chapter: 'catch', ms: 6000,
      caption: {
        en: 'A catch scores nothing and ends your innings. Now it is Asha\'s turn to bat.',
        hi: 'कैच होने पर उस वार के अंक नहीं और पारी ख़त्म। अब आशा की बल्लेबाज़ी।',
      },
      moves: [{ tick: true, at: 2600 }],
    },
    {
      chapter: 'field', ms: 9500,
      caption: {
        en: 'You are the captain now. Tap three spots, then set the fielders. Think about where Asha likes to hit.',
        hi: 'अब आप कप्तान हैं। तीन जगहें टैप करके फ़ील्डर लगाइए। सोचिए कि आशा कहाँ मारना पसंद करती है।',
      },
      tap: { sel: '.gd-spotbtn', i: 4 },
      moves: [{ by: 'you', move: { type: 'field', spots: [1, 4, 6] }, tap: { sel: '.gd-confirm', x: 0.5, y: 0.5 }, at: 7200 }],
    },
    {
      chapter: 'field', ms: 7000,
      caption: {
        en: 'Asha strikes straight down the middle, and your fielder takes the catch.',
        hi: 'आशा ने बीच में सीधा मारा, और आपके फ़ील्डर ने कैच ले लिया।',
      },
      moves: [{ by: 'asha', move: { type: 'strike', pop: 0.5, timing: 0, angle: 0, power: 0.6 }, rng: calm, at: 1400 }],
    },
    {
      chapter: 'win', ms: 7500,
      caption: {
        en: 'After the last round the most dandas wins. Watch the timer: if it runs out, that strike is a miss.',
        hi: 'आख़िरी राउंड के बाद सबसे ज़्यादा डंडे वाला जीतता है। समय पर नज़र रखिए, समय ख़त्म तो वह वार चूक।',
      },
    },
  ],
};
