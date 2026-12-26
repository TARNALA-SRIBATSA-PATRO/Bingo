// Pahadi Dash "how to play" video (see client/src/play/tutorial/README.md). The board notices it is
// inside the tutorial player and runs a demo run with the built-in autopilot on the real track and
// simulation, so the captions describe what is happening on screen. No moves are sent.
const stage = (x, y) => ({ sel: '.rn-stage', x, y });
const swipe = (x0, y0, x1, y1) => ({ ...stage(x0, y0), to: stage(x1, y1) });

export default {
  seed: 23,
  options: { duration: 0, track: 'random' },
  players: [{ id: 'you', name: { en: 'You', hi: 'आप' } }],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'turn', title: { en: 'Bends', hi: 'मोड़' } },
    { id: 'jump', title: { en: 'Jump and slide', hi: 'कूदना और फिसलना' } },
    { id: 'coins', title: { en: 'Coins and power-ups', hi: 'सिक्के और ताकत' } },
    { id: 'race', title: { en: 'Racing others', hi: 'दूसरों से रेस' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 7000,
      caption: { en: 'Run down the mountain trail for as long as you can. It gets faster the farther you go.', hi: 'पहाड़ी रास्ते पर जितनी देर हो सके दौड़िए। जितना आगे जाएँगे, रफ़्तार उतनी बढ़ेगी।' },
      tap: { sel: '.rn-dist' },
    },
    {
      chapter: 'turn', ms: 7500,
      caption: { en: 'At a bend a wooden rail closes the trail and a sign points the way. Swipe that way inside the bend, or you run off the trail.', hi: 'मोड़ पर लकड़ी की रेलिंग रास्ता बंद करती है और तख्ती दिशा बताती है। मोड़ के अंदर उसी तरफ़ स्वाइप करें, नहीं तो आप रास्ते से बाहर चले जाएँगे।' },
      tap: swipe(0.35, 0.7, 0.7, 0.7),
    },
    {
      chapter: 'turn', ms: 6500,
      caption: { en: 'Anywhere else, left and right move you across the three lines of the trail. Rocks must be passed on another line; log piles can also be jumped.', hi: 'बाकी जगह बाएँ और दाएँ स्वाइप से आप रास्ते की तीन लाइनों में आते-जाते हैं। पत्थरों से दूसरी लाइन से बचें; लकड़ी के ढेर के ऊपर से कूद भी सकते हैं।' },
      tap: swipe(0.65, 0.7, 0.3, 0.7),
    },
    {
      chapter: 'jump', ms: 7000,
      caption: { en: 'Swipe up to jump roots and cracks. Swipe down to slide under branches and flag lines. On rope bridges stay on the middle planks.', hi: 'जड़ों और दरारों पर कूदने के लिए ऊपर स्वाइप करें। डालियों और झंडियों के नीचे फिसलने के लिए नीचे। रस्सी के पुल पर बीच के तख्तों पर रहें।' },
      tap: swipe(0.5, 0.78, 0.5, 0.5),
    },
    {
      chapter: 'coins', ms: 7000,
      caption: { en: 'Pick up coins. An apricot is worth 5. A magnet switches on at once and pulls coins from every lane; 2x and a shield help too.', hi: 'सिक्के उठाइए। खुबानी 5 के बराबर है। चुंबक तुरंत चालू होकर हर लेन के सिक्के खींचता है; 2x और कवच भी मदद करते हैं।' },
      tap: { sel: '.rn-coins' },
    },
    {
      chapter: 'coins', ms: 7500,
      caption: { en: 'Coins fill the pony meter. When it glows, double tap to ride a mountain pony for about 8 seconds: faster, and a knock only throws you off.', hi: 'सिक्कों से टट्टू मीटर भरता है। चमकने पर दो बार टैप करें और लगभग 8 सेकंड पहाड़ी टट्टू की सवारी करें: तेज़, और टक्कर पर बस सवारी छूटती है।' },
    },
    {
      chapter: 'coins', ms: 7500,
      caption: { en: 'The cloth wing lifts you over everything. Spring chappals clear rocks and logs. On rope bridges keep to the planks.', hi: 'कपड़े के पंख सबके ऊपर उड़ाते हैं और हवा में सिक्के मिलते हैं। स्प्रिंग चप्पल से पत्थर और लकड़ी भी पार। रस्सी के पुल पर तख़्तों पर रहें।' },
    },
    {
      chapter: 'race', ms: 7500,
      caption: { en: 'In a race everyone runs the same trail at once and sees the others as shadows. The longest run wins, and every run is checked on the server.', hi: 'रेस में सब एक ही रास्ते पर एक साथ दौड़ते हैं और बाकी परछाईं जैसे दिखते हैं। सबसे लंबी दौड़ जीतती है, और हर दौड़ सर्वर पर जाँची जाती है।' },
    },
  ],
};
