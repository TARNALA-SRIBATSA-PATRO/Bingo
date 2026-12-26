// Penalty Shootout "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// Three kicks each. The strike's shake is switched off for the demo through move.rng on the second choice of
// each kick (the four values make both gauss() draws zero), so the kicks land where the captions say.
// You score top right, save Asha's low kick to your left, curl one in, and Asha blazes over: 2-0 with
// one kick left for Asha, so the shootout is already won.
const field = (x, y) => ({ sel: '.pen-field', x, y });
const calm = [0.5, 0.25, 0.5, 0.25];
const swipe = (x, y) => ({ ...field(0.5, 0.88), to: field(x, y) });
const kick = (by, x, y, power, curve = 0, extra = {}) => ({ by, move: { type: 'kick', x, y, curve, power }, ...extra });
const dive = (by, zone, extra = {}) => ({ by, move: { type: 'dive', zone }, rng: calm, ...extra });

export default {
  seed: 5,
  options: { kicks: 3, kickSeconds: 20 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'kick', title: { en: 'Taking a kick', hi: 'किक लगाना' } },
    { id: 'keep', title: { en: 'In goal', hi: 'गोल में' } },
    { id: 'curl', title: { en: 'Curl and power', hi: 'घुमाव और ज़ोर' } },
    { id: 'win', title: { en: 'Winning', hi: 'जीत' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 7000,
      caption: {
        en: 'A penalty shootout for two. Take turns kicking and keeping, and score more goals than your opponent.',
        hi: 'दो लोगों का पेनल्टी शूटआउट। बारी-बारी से किक लगाइए और गोल बचाइए, और सामने वाले से ज़्यादा गोल कीजिए।',
      },
    },
    {
      chapter: 'goal', ms: 6500,
      caption: {
        en: 'Both of you choose at the same time, in secret. The keeper never sees the kick before it is struck.',
        hi: 'दोनों एक साथ और चुपचाप चुनते हैं। किक लगने से पहले गोलकीपर को कुछ नहीं दिखता।',
      },
      tap: { sel: '.pen-hud', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'kick', ms: 9000,
      caption: {
        en: 'To kick, swipe from the ball to the goal. Where your finger lets go is where you aim. Asha dives the other way. Goal.',
        hi: 'किक के लिए गेंद से गोल की ओर स्वाइप कीजिए। जहाँ उंगली छोड़ेंगे वहीं निशाना है। आशा दूसरी तरफ़ कूदीं। गोल।',
      },
      moves: [
        kick('you', 2.6, 1.7, 0.75, 0, { tap: swipe(0.82, 0.5), at: 2600 }),
        dive('asha', 3, { at: 3400 }),
      ],
    },
    {
      chapter: 'keep', ms: 9000,
      caption: {
        en: 'Now the roles swap and you are in goal. Tap one of six zones to dive there: high or low, left, centre or right.',
        hi: 'अब भूमिकाएँ बदल गईं और आप गोल में हैं। छह हिस्सों में से किसी एक पर टैप करके वहाँ डाइव कीजिए: ऊपर या नीचे, बाएँ, बीच या दाएँ।',
      },
      moves: [
        { tick: true, at: 400 },
        kick('asha', -2.2, 0.5, 0.55, 0, { at: 3000 }),
        dive('you', 3, { tap: { sel: '.pen-zone', i: 3 }, at: 6200 }),
      ],
    },
    {
      chapter: 'keep', ms: 5500,
      caption: {
        en: 'You guessed right and the ball is saved. A slow kick gives the keeper more time to reach it.',
        hi: 'आपका अंदाज़ा सही था और गेंद बच गई। धीमी किक पर गोलकीपर को पहुँचने का ज़्यादा समय मिलता है।',
      },
    },
    {
      chapter: 'curl', ms: 9500,
      caption: {
        en: 'A curved swipe curls the ball and a faster swipe hits it harder. Both make the kick a little less exact.',
        hi: 'घुमावदार स्वाइप से गेंद मुड़ती है और तेज़ स्वाइप से ज़ोर से जाती है। दोनों से किक थोड़ी कम सटीक होती है।',
      },
      moves: [
        { tick: true, at: 400 },
        kick('you', -2.3, 1.6, 0.7, 0.5, { tap: { ...field(0.5, 0.88), to: field(0.22, 0.5) }, at: 3600 }),
        dive('asha', 2, { at: 4400 }),
      ],
    },
    {
      chapter: 'win', ms: 8000,
      caption: {
        en: 'Aim too high or too close to a post and you can miss. Asha goes for power and the ball flies over the bar.',
        hi: 'बहुत ऊँचा या पोस्ट के बहुत पास निशाना लगाया तो चूक सकते हैं। आशा ने ज़ोर लगाया और गेंद बार के ऊपर चली गई।',
      },
      moves: [
        { tick: true, at: 400 },
        { by: 'you', move: { type: 'dive', zone: 1 }, tap: { sel: '.pen-zone', i: 1 }, at: 2600 },
        kick('asha', 0.4, 2.9, 0.9, 0, { rng: calm, at: 3400 }),
      ],
    },
    {
      chapter: 'win', ms: 8000,
      caption: {
        en: 'Two goals to none with one kick left for Asha, so you have won. Level after all the kicks means sudden death.',
        hi: 'दो-शून्य और आशा की सिर्फ़ एक किक बाकी, इसलिए आप जीत गए। सारी किक के बाद बराबरी हो तो सडन डेथ होता है।',
      },
      moves: [{ tick: true, at: 400 }],
    },
    {
      chapter: 'win', ms: 5500,
      caption: {
        en: 'Watch the clock. If your time runs out, a hurried kick or a random dive is made for you.',
        hi: 'घड़ी पर नज़र रखिए। समय ख़त्म होने पर आपकी ओर से जल्दबाज़ी की किक या कोई भी डाइव हो जाएगी।',
      },
    },
  ],
};
