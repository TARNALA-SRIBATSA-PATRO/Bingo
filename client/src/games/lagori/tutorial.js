// Lagori "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// 1v1, you attack first. The hand shake is switched off for the demo through move.rng (the four values make
// every gauss() zero), so the throws go where the captions say: the knock brings down 5 stones, Asha's first
// throw is stopped by the tree, the second one hits you in the open.
const calm = [0.5, 0.25, 0.5, 0.25];
const court = (x, y) => ({ sel: '.lg-field', x: (x + 0.6) / 13.2, y: (y + 0.6) / 17.2 });
const pull = (x, y, dy) => ({ ...court(x, y), to: court(x, y + dy) });

export default {
  seed: 3,
  options: { rounds: 2, throwSeconds: 20, moveSeconds: 12 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'knock', title: { en: 'Knocking the stack', hi: 'ढेर गिराना' } },
    { id: 'rebuild', title: { en: 'Rebuilding', hi: 'ढेर जमाना' } },
    { id: 'hit', title: { en: 'Getting hit', hi: 'गेंद लगना' } },
    { id: 'win', title: { en: 'Winning', hi: 'जीत' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 7500,
      caption: {
        en: 'Lagori is for two teams. Seven flat stones stand in the middle of the courtyard. Each round one team attacks.',
        hi: 'लगोरी दो टीमों का खेल है। आँगन के बीच में सात चपटे पत्थर रखे हैं। हर राउंड में एक टीम हमला करती है।',
      },
      tap: { sel: '.lg-top', x: 0.25, y: 0.5 },
    },
    {
      chapter: 'knock', ms: 9000,
      caption: {
        en: 'From the line, drag back to aim the ball at the stack and let go. You get up to 3 throws.',
        hi: 'रेखा से गेंद को ढेर की ओर निशाना लगाने के लिए पीछे खींचिए और छोड़ दीजिए। कुल 3 गेंदें मिलती हैं।',
      },
      moves: [{ by: 'you', move: { type: 'throw', angle: 0, power: 0.5 }, rng: calm, tap: pull(6, 12, 2), at: 4800 }],
    },
    {
      chapter: 'knock', ms: 5500,
      caption: {
        en: 'Five stones down. A harder, squarer hit knocks more, but every stone must go back.',
        hi: 'पाँच पत्थर गिरे। ज़ोरदार और सीधी गेंद ज़्यादा गिराती है, पर हर पत्थर वापस जमाना होगा।',
      },
      moves: [{ tick: true, at: 3600 }],
    },
    {
      chapter: 'rebuild', ms: 9500,
      caption: {
        en: 'Now rebuild. Tap a spot in the green ring to put a stone back and hide there. Behind the tree is safe from the ball.',
        hi: 'अब ढेर जमाइए। हरे घेरे में कोई जगह टैप करें, पत्थर रखकर आप वहीं छिपेंगे। पेड़ के पीछे गेंद से बचाव है।',
      },
      moves: [{ by: 'you', move: { type: 'place', x: 3, y: 3.4 }, tap: court(3, 3.4), at: 5600 }],
    },
    {
      chapter: 'rebuild', ms: 8000,
      caption: {
        en: 'Asha throws from where the ball stopped. The tree takes it. Each stone you place scores 1.',
        hi: 'आशा वहीं से फेंकती है जहाँ गेंद रुकी थी। गेंद पेड़ से टकरा गई। हर रखे पत्थर का 1 अंक।',
      },
      moves: [
        { by: 'asha', move: { type: 'throw', angle: -22.9, power: 0.75 }, rng: calm, at: 1600 },
        { tick: true, at: 6600 },
      ],
    },
    {
      chapter: 'hit', ms: 9000,
      caption: {
        en: 'This time you hide in the open, close to the ball. Asha throws straight at you and hits. That is 2 for Asha and the round ends.',
        hi: 'इस बार आप खुले में, गेंद के पास छिपे। आशा ने सीधी गेंद मारी और लग गई। आशा को 2 अंक और राउंड ख़त्म।',
      },
      moves: [
        { by: 'you', move: { type: 'place', x: 9, y: 6.5 }, tap: court(9, 6.5), at: 1600 },
        { by: 'asha', move: { type: 'throw', angle: -115.9, power: 0.6 }, rng: calm, at: 3800 },
      ],
    },
    {
      chapter: 'win', ms: 8000,
      caption: {
        en: 'Put every stone back to call Lagori for 2 more. Teams swap each round, and the most points wins.',
        hi: 'सारे पत्थर वापस जमा दिए तो लगोरी, 2 अंक और। हर राउंड में टीमें बदलती हैं, ज़्यादा अंक वाली टीम जीतती है।',
      },
      moves: [{ tick: true, at: 3000 }],
    },
    {
      chapter: 'win', ms: 5500,
      caption: {
        en: 'Moves are quick. If time runs out, a weak throw is made for you or you hide anywhere.',
        hi: 'चालें जल्दी चलनी होती हैं। समय ख़त्म तो आपकी ओर से कमज़ोर गेंद या कहीं भी छिपना।',
      },
    },
  ],
};
