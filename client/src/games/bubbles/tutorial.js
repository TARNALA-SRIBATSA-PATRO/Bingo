// Bubble Pop "how to play" video (see client/src/play/tutorial/README.md). The board notices it is
// inside the tutorial player and runs a demo game with the hard bot on the real simulation, so the
// captions describe what is happening on screen. No moves are sent.
const stage = (x, y) => ({ sel: '.ar-stage', x, y });
const drag = (x0, y0, x1, y1) => ({ ...stage(x0, y0), to: stage(x1, y1) });

export default {
  seed: 31,
  options: { duration: 0, seed: 'random', mode: 'levels' },
  players: [{ id: 'you', name: { en: 'You', hi: 'आप' } }],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'aim', title: { en: 'Aim and shoot', hi: 'निशाना और शॉट' } },
    { id: 'pop', title: { en: 'Pop and drop', hi: 'फोड़ें और गिराएँ' } },
    { id: 'line', title: { en: 'The rail and the line', hi: 'छड़ और रेखा' } },
    { id: 'race', title: { en: 'Modes and racing', hi: 'मोड और रेस' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 7000,
      caption: { en: 'Glass marbles hang from a brass rail. Clear them all before any marble reaches the line near the bottom.', hi: 'काँच के कंचे पीतल की छड़ से लटके हैं। कोई कंचा नीचे की रेखा तक पहुँचे, उससे पहले सब साफ़ कर दीजिए।' },
    },
    {
      chapter: 'aim', ms: 7500,
      caption: { en: 'Drag to aim and follow the dotted line, then let go to shoot. Marbles bounce off the side walls.', hi: 'निशाना लगाने के लिए खींचें और बिंदुओं वाली लाइन देखें, फिर छोड़कर शॉट मारें। कंचे दीवारों से टकराकर लौटते हैं।' },
      tap: drag(0.5, 0.85, 0.3, 0.45),
    },
    {
      chapter: 'aim', ms: 6500,
      caption: { en: 'Tap the small marble to swap it with the loaded one. On a keyboard: arrows aim, space shoots, X swaps.', hi: 'छोटे कंचे पर टैप करके उसे लोड किए कंचे से बदलें। कीबोर्ड पर: तीर से निशाना, स्पेस से शॉट, X से बदलें।' },
    },
    {
      chapter: 'pop', ms: 7500,
      caption: { en: 'Join three or more of one colour and they pop. Marbles left hanging from nothing fall and score extra.', hi: 'एक रंग के तीन या ज़्यादा कंचे जोड़ें तो वे फूट जाते हैं। जो कंचे किसी से नहीं टिके, वे गिरते हैं और ज़्यादा अंक देते हैं।' },
    },
    {
      chapter: 'pop', ms: 6500,
      caption: { en: 'Popping with shot after shot builds a streak worth more points. Clearing the board brings a bonus and the next level.', hi: 'लगातार शॉट में फोड़ने से सिलसिला बनता है और अंक बढ़ते हैं। बोर्ड साफ़ करने पर बोनस और अगला लेवल मिलता है।' },
    },
    {
      chapter: 'line', ms: 7000,
      caption: { en: 'Every few shots the rail drops one row. The chip at the top counts the shots left before it moves.', hi: 'हर कुछ शॉट के बाद छड़ एक पंक्ति नीचे आती है। ऊपर का चिप बताता है कि उसके खिसकने में कितने शॉट बचे हैं।' },
    },
    {
      chapter: 'race', ms: 7500,
      caption: { en: 'Endless mode adds a new row every few seconds instead, faster as you go. Today\'s game is the same for everyone.', hi: 'अंतहीन मोड में हर कुछ सेकंड नई पंक्ति आती है, और धीरे-धीरे तेज़ी से। आज का खेल सबके लिए एक जैसा है।' },
    },
    {
      chapter: 'race', ms: 6500,
      caption: { en: 'In a race everyone gets the same marbles and the top score wins. Every game is checked on the server. No real money.', hi: 'रेस में सबको एक जैसे कंचे मिलते हैं और सबसे ज़्यादा अंक जीतते हैं। हर खेल सर्वर पर जाँचा जाता है। कोई असली पैसा नहीं।' },
    },
  ],
};
