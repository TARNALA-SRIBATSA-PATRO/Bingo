// Would You Rather "how to play", replayed through the real rules.
import { FOUR, step } from '../partykit/demo.js';

const vote = (by, pick, guess, at) => ({ by, move: { type: 'vote', pick, guess }, at });
const card = (i) => ({ sel: '.wy-card', i });

export default {
  seed: 6,
  options: {},
  players: FOUR,
  me: 'you',
  chapters: [
    { id: 'choose', title: { en: 'Two choices', hi: 'दो विकल्प' } },
    { id: 'guess', title: { en: 'Read the room', hi: 'मन भाँपिए' } },
    { id: 'reveal', title: { en: 'The reveal', hi: 'नतीजा' } },
    { id: 'end', title: { en: 'Winning', hi: 'जीत' } },
  ],
  steps: [
    step('choose', 6000, 'Each round shows two choices. Everyone votes at the same time, in secret.',
      'हर दौर में दो विकल्प आते हैं। सब एक साथ, गुप्त रूप से वोट देते हैं।'),
    step('choose', 6000, 'First tap the one you would pick.', 'पहले वह दबाइए जो आप खुद चुनेंगे।', { tap: card(0) }),
    step('guess', 7000, 'Then tap the one you think most players will pick. That seals your vote.',
      'फिर वह दबाइए जो आपके ख़याल से ज़्यादातर लोग चुनेंगे। इसी के साथ आपका वोट बंद।',
      { tap: card(0), moves: [vote('you', 0, 0, 3000)] }),
    step('guess', 6000, 'Votes stay hidden until everyone is in.', 'सबका वोट आने तक किसी का वोट नहीं दिखता।',
      { moves: [vote('asha', 1, 0, 1400), vote('ravi', 0, 1, 3000)] }),
    step('reveal', 7500, 'The last vote opens the result. Whoever guessed the majority gets a point.',
      'आखिरी वोट आते ही नतीजा खुलता है। बहुमत का सही अंदाज़ा लगाने वाले को अंक।',
      { moves: [vote('meena', 0, 0, 1800)] }),
    step('end', 6500, 'A new pair follows. After the last round, the player who read the room best wins.',
      'फिर नई जोड़ी आती है। आखिरी दौर के बाद सबका मन सबसे अच्छा भाँपने वाला जीतता है।',
      { moves: [{ tick: true, at: 2400 }] }),
  ],
};
