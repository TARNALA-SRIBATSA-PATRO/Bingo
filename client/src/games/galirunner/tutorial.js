// Gali Runner "how to play" video (see client/src/play/tutorial/README.md). The board notices it is
// inside the tutorial player and runs a demo run with the built-in autopilot on the real track and
// simulation, so the captions describe what is happening on screen. No moves are sent.
const stage = (x, y) => ({ sel: '.rn-stage', x, y });
const swipe = (x0, y0, x1, y1) => ({ ...stage(x0, y0), to: stage(x1, y1) });

export default {
  seed: 21,
  options: { duration: 0, track: 'random' },
  players: [{ id: 'you', name: { en: 'You', hi: 'आप' } }],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'lanes', title: { en: 'Changing lanes', hi: 'लेन बदलना' } },
    { id: 'jump', title: { en: 'Jump, slide and mud', hi: 'कूदना, फिसलना और कीचड़' } },
    { id: 'ride', title: { en: 'Cycle and power-ups', hi: 'साइकिल और पावर-अप' } },
    { id: 'race', title: { en: 'Solo and racing', hi: 'अकेले और रेस' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 7000,
      caption: { en: 'Run along the village road past ponds, fields and the railway for as long as you can. It gets faster the farther you go.', hi: 'गाँव की सड़क पर तालाब, खेत और रेल पटरी के पास से जितनी देर हो सके दौड़िए। जितना आगे, उतनी तेज़ रफ़्तार।' },
      tap: { sel: '.rn-dist' },
    },
    {
      chapter: 'lanes', ms: 7000,
      caption: { en: 'Swipe left or right to change lanes. Handcarts must be passed in another lane; resting cows and parked cycles can also be jumped.', hi: 'लेन बदलने के लिए बाएँ या दाएँ स्वाइप करें। ठेले से बचने के लिए दूसरी लेन में जाएँ; बैठी गाय और खड़ी साइकिल के ऊपर से कूद भी सकते हैं।' },
      tap: swipe(0.65, 0.7, 0.3, 0.7),
    },
    {
      chapter: 'jump', ms: 6500,
      caption: { en: 'Swipe up to jump over hay bales. Swipe down to slide under ropes and washing lines.', hi: 'भूसे की गठरी पर से कूदने के लिए ऊपर, रस्सी और कपड़ों की डोरी के नीचे से निकलने के लिए नीचे स्वाइप करें।' },
      tap: swipe(0.5, 0.78, 0.5, 0.5),
    },
    {
      chapter: 'jump', ms: 7000,
      caption: { en: 'A mud puddle makes you slip for a moment: no steering and a little slower. Jump over it, or splash through on a cycle or with a shield.', hi: 'कीचड़ के गड्ढे में आप पल भर फिसलते हैं: मुड़ नहीं सकते और थोड़े धीमे। ऊपर से कूदें, या साइकिल या कवच के साथ पार करें।' },
      tap: swipe(0.5, 0.78, 0.5, 0.5),
    },
    {
      chapter: 'ride', ms: 7500,
      caption: { en: 'Coins fill the cycle meter. When it glows, double tap to ride for about 8 seconds: faster, and a knock only throws you off the cycle.', hi: 'सिक्कों से साइकिल मीटर भरता है। चमकने पर दो बार टैप करें और लगभग 8 सेकंड साइकिल चलाएँ: तेज़, और टक्कर पर बस साइकिल छूटती है।' },
      tap: { sel: '.rn-coins' },
    },
    {
      chapter: 'ride', ms: 7500,
      caption: { en: 'Kite: fly over everything. Spring chappals: clear even carts. Magnet: on at once, pulls coins from every lane. 2x doubles coins. Shield: takes one knock.', hi: 'पतंग: सबके ऊपर उड़ान। स्प्रिंग चप्पल: ठेला भी पार। चुंबक: तुरंत चालू, हर लेन के सिक्के खींचे। 2x: सिक्के दोगुने। कवच: एक टक्कर झेले।' },
    },
    {
      chapter: 'ride', ms: 7500,
      caption: { en: 'The bagwaan chases you for his mango. After a stumble or a slip he comes close for a few seconds: stumble again then and he catches you.', hi: 'आम के लिए बागवान आपका पीछा करता है। ठोकर या फिसलने के बाद वह कुछ सेकंड पास आ जाता है: तब फिर ठोकर लगी तो वह पकड़ लेता है।' },
    },
    {
      chapter: 'race', ms: 7500,
      caption: { en: 'Diamonds are rare on the road. After a crash in a solo run, Save me keeps you going for 1, then 2, then 4 diamonds.', hi: 'हीरे सड़क पर कभी-कभार मिलते हैं। अकेले खेलते समय टकराने के बाद "मुझे बचाओ" से दौड़ जारी: पहले 1, फिर 2, फिर 4 हीरे।' },
    },
    {
      chapter: 'race', ms: 7500,
      caption: { en: 'Solo: daily tasks, today\'s word, upgrades and one revive per run with a token you earned. In a race everyone has the same power-ups and the longest run wins.', hi: 'अकेले: रोज़ के काम, आज का शब्द, अपग्रेड और कमाए टोकन से हर दौड़ में एक बार फिर उठना। रेस में सबके पावर-अप एक जैसे और सबसे लंबी दौड़ जीतती है।' },
    },
    {
      chapter: 'race', ms: 7000,
      caption: { en: 'Every run is checked on the server, so only real runs count. There is no real money anywhere.', hi: 'हर दौड़ सर्वर पर जाँची जाती है, इसलिए सिर्फ़ सच्ची दौड़ गिनी जाती है। इसमें कहीं भी असली पैसा नहीं है।' },
    },
  ],
};
