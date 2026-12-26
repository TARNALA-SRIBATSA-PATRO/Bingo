// Dumb Charades "how to play", replayed through the real rules. You act first.
import rules from '../../../../games/charades/index.js';
import { BANK } from '../../../../games/charades/prompts.js';
import { FOUR, step, stateAfter } from '../partykit/demo.js';

const base = { seed: 4, options: {}, players: FOUR, me: 'you' };
const prompt = BANK[stateAfter(base, rules, []).prompt];

export default {
  ...base,
  chapters: [
    { id: 'prompt', title: { en: 'Your prompt', hi: 'आपकी पर्ची' } },
    { id: 'act', title: { en: 'Acting', hi: 'अभिनय' } },
    { id: 'score', title: { en: 'Scoring', hi: 'अंक' } },
    { id: 'end', title: { en: 'Winning', hi: 'जीत' } },
  ],
  steps: [
    step('prompt', 6500, 'Play on a video call or sitting together. You see a secret prompt that your teammate must guess.',
      'वीडियो कॉल पर या साथ बैठकर खेलिए। आपको एक गुप्त पर्ची दिखती है जिसे साथी को पहचानना है।'),
    step('prompt', 6000, 'Not keen on it? You may change it twice. Then start the sand timer.',
      'पर्ची पसंद नहीं? दो बार बदल सकते हैं। फिर रेत घड़ी शुरू कीजिए।',
      { moves: [{ by: 'you', move: { type: 'start' }, at: 3000 }] }),
    step('act', 7500, 'Act it without any words or sounds. The gesture signs button shows the usual signals.',
      'बिना बोले और बिना आवाज़ अभिनय कीजिए। "इशारों के संकेत" बटन आम इशारे दिखाता है।',
      { tap: { sel: '.cr-sheet-btn' } }),
    step('act', 7000, 'A sign card can show the kind of prompt and the number of words. Bots use these cards instead of acting.',
      'इशारा कार्ड पर्ची की किस्म और शब्दों की गिनती दिखाता है। बॉट अभिनय की जगह यही कार्ड दिखाते हैं।',
      { moves: [{ by: 'you', move: { type: 'mime' }, at: 1800 }, { by: 'you', move: { type: 'mime' }, at: 3600 }] }),
    step('score', 7500, 'Ravi shouts the answer. Press Got it, and a player from the other team confirms it.',
      'रवि जवाब बोलते हैं। "सही बताया" दबाइए और दूसरी टीम का खिलाड़ी पुष्टि करेगा।',
      { moves: [{ by: 'you', move: { type: 'got' }, at: 2400 }] }),
    step('score', 7000, `Confirmed. ${prompt.en} scores for the Tigers, two points if it was quick.`,
      `पुष्टि हो गई। ${prompt.hi} पर टाइगर को अंक, जल्दी हो तो दो।`,
      { moves: [{ by: 'asha', move: { type: 'confirm', ok: true }, at: 1600 }] }),
    step('end', 6500, 'Teams take turns and the actor changes each time. More points at the end wins.',
      'टीमें बारी-बारी से खेलती हैं और हर बार अभिनेता बदलता है। अंत में ज़्यादा अंक वाली जीतती है।',
      { moves: [{ tick: true, at: 2000 }] }),
  ],
};
