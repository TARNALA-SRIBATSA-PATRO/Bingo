// Snake Trail "how to play" video (see client/src/play/tutorial/README.md). Inside the tutorial
// player the board plays a demo game with the built-in bot on the real simulation; no moves are sent.
const stage = (x, y) => ({ sel: '.ar-stage', x, y });
const swipe = (x0, y0, x1, y1) => ({ ...stage(x0, y0), to: stage(x1, y1) });

export default {
  seed: 17,
  options: { duration: 0, seed: 'random', walls: 'on' },
  players: [{ id: 'you', name: { en: 'You', hi: 'आप' } }],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'turn', title: { en: 'Turning', hi: 'मुड़ना' } },
    { id: 'grow', title: { en: 'Fruit and speed', hi: 'फल और रफ़्तार' } },
    { id: 'safe', title: { en: 'Staying alive', hi: 'बचे रहना' } },
    { id: 'race', title: { en: 'Racing others', hi: 'दूसरों से रेस' } },
  ],
  steps: [
    { chapter: 'goal', ms: 7000, caption: { en: 'Steer the snake around the garden and eat the fruit. Every fruit makes it one longer.', hi: 'साँप को बगीचे में घुमाइए और फल खाइए। हर फल से वह एक खाना लंबा होता है।' }, tap: { sel: '.ar-score' } },
    { chapter: 'turn', ms: 7000, caption: { en: 'The snake waits for your first swipe. Swipe or use the arrow keys to turn. Two quick turns can be queued.', hi: 'साँप आपके पहले स्वाइप का इंतज़ार करता है। मुड़ने के लिए स्वाइप करें या एरो कीज़ दबाएँ। दो मोड़ पहले से दबा सकते हैं।' }, tap: swipe(0.3, 0.6, 0.7, 0.6) },
    { chapter: 'turn', ms: 6000, caption: { en: 'Turning straight back does nothing, so a quick double swipe makes a U-turn.', hi: 'सीधे पीछे मुड़ना नहीं होता, इसलिए दो तेज़ स्वाइप से यू-टर्न बनता है।' }, tap: swipe(0.5, 0.7, 0.5, 0.45) },
    { chapter: 'grow', ms: 7500, caption: { en: 'Every 5 fruits the snake gets faster. Every 6th fruit brings a sweet that is worth more the sooner you reach it.', hi: 'हर 5 फलों पर साँप तेज़ होता है। हर छठे फल के बाद मिठाई आती है, जल्दी पहुँचें तो ज़्यादा अंक।' }, tap: { sel: '.ar-chips' } },
    { chapter: 'safe', ms: 7000, caption: { en: 'Running into yourself ends the game. With walls on, the hedge does too; with walls off you wrap around.', hi: 'खुद से टकराने पर खेल खत्म। दीवार चालू हो तो बाड़ से भी; बंद हो तो आप दूसरी तरफ़ निकल आते हैं।' } },
    { chapter: 'race', ms: 7500, caption: { en: 'In a race everyone gets the same garden and the same fruit. The highest score wins.', hi: 'रेस में सबको एक ही बगीचा और एक जैसे फल मिलते हैं। सबसे ज़्यादा स्कोर जीतता है।' } },
    { chapter: 'race', ms: 6500, caption: { en: 'Every game is checked on the server, so only real scores count.', hi: 'हर खेल सर्वर पर जाँचा जाता है, इसलिए सिर्फ़ सच्चे स्कोर गिने जाते हैं।' } },
  ],
};
