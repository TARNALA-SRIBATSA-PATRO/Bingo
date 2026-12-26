// Snake Trail: names, rules, option labels and every player-visible string (en + hi).
import { SHELL, OPTIONS, ERRORS, withText } from '../arcade/metaShared.js';

const meta = {
  id: 'snake',
  shell: { ...SHELL },
  name: { en: 'Snake Trail', hi: 'स्नेक ट्रेल' },
  tagline: { en: 'Grow long in the garden, mind your tail', hi: 'बगीचे में लंबे होते जाइए, अपनी पूँछ से बचिए' },
  accent: 'var(--ok)',
  players: { min: 1, max: 4 },
  rules: {
    en: [
      'Steer the snake around the garden and eat the fruit. Every fruit makes the snake one longer.',
      'The snake waits a few seconds for your first swipe. Swipe or use the arrow keys to turn. You can queue two quick turns; turning straight back does nothing.',
      'Every 5 fruits the snake gets faster. Every 6th fruit brings a sweet for a few seconds: the sooner you reach it, the more it is worth.',
      'Running into yourself ends the game. With walls on, so does the edge; with walls off you come out on the other side.',
      'Race: everyone plays the same garden with the same fruit, each on their own phone. The highest score wins.',
      'Every game is checked on the server by replaying your moves, so only real scores count. Leaving keeps your score.',
    ],
    hi: [
      'साँप को बगीचे में घुमाइए और फल खाइए। हर फल से साँप एक खाना लंबा हो जाता है।',
      'साँप आपके पहले स्वाइप का कुछ सेकंड इंतज़ार करता है। मुड़ने के लिए स्वाइप करें या एरो कीज़ दबाएँ। दो मोड़ पहले से दबा सकते हैं; सीधे पीछे मुड़ना नहीं होता।',
      'हर 5 फलों पर साँप तेज़ हो जाता है। हर छठे फल के बाद कुछ सेकंड के लिए एक मिठाई आती है: जितनी जल्दी पहुँचें, उतने ज़्यादा अंक।',
      'खुद से टकराने पर खेल खत्म। दीवार चालू हो तो किनारे से टकराने पर भी; दीवार बंद हो तो आप दूसरी तरफ़ से निकल आते हैं।',
      'रेस: सब एक ही बगीचे में एक जैसे फलों के साथ अपने फ़ोन पर खेलते हैं। सबसे ज़्यादा स्कोर जीतता है।',
      'हर खेल सर्वर पर आपकी चालें दोहराकर जाँचा जाता है, इसलिए सिर्फ़ सच्चे स्कोर गिने जाते हैं। बीच में छोड़ने पर स्कोर बना रहता है।',
    ],
  },
  options: {
    ...OPTIONS,
    walls: {
      label: { en: 'Walls', hi: 'दीवार' },
      values: { on: { en: 'Walls on', hi: 'दीवार चालू' }, off: { en: 'Walls off', hi: 'दीवार बंद' } },
    },
  },
  errors: ERRORS,
  text: withText(
    { board: 'Garden. Swipe or use the arrow keys to turn.', length: 'Length', speed: 'Speed', hint: 'Swipe or use an arrow key to start', waiting: 'Swipe to start', endCrash: 'You ran into yourself', endWall: 'You ran into the hedge', endFull: 'The garden is full' },
    { board: 'बगीचा। मुड़ने के लिए स्वाइप करें या एरो कीज़ दबाएँ।', length: 'लंबाई', speed: 'रफ़्तार', hint: 'शुरू करने के लिए स्वाइप करें या एरो की दबाएँ', waiting: 'शुरू करने के लिए स्वाइप करें', endCrash: 'आप खुद से टकरा गए', endWall: 'आप बाड़ से टकरा गए', endFull: 'बगीचा भर गया' },
  ),
};

export default meta;
