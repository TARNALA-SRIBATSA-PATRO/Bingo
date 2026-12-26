// Truth or Dare "how to play", replayed through the real rules. Who the bottle picks comes from the
// seed, so the later moves read the target from the state.
import rules from '../../../../games/truthdare/index.js';
import { FOUR, step, stateAfter } from '../partykit/demo.js';

const base = { seed: 8, options: {}, players: FOUR, me: 'you' };
const spin = step('spin', 7000, 'You spin first. Tap Spin and wait for the bottle to stop.',
  'पहली घुमाई आपकी। "घुमाएँ" दबाइए और बोतल रुकने का इंतज़ार कीजिए।',
  { moves: [{ by: 'you', move: { type: 'spin' }, at: 1600 }] });
const target = stateAfter(base, rules, [spin]).target;
const who = FOUR.find((p) => p.id === target).name;

export default {
  ...base,
  chapters: [
    { id: 'spin', title: { en: 'The bottle', hi: 'बोतल' } },
    { id: 'choose', title: { en: 'Truth or dare', hi: 'सच या हिम्मत' } },
    { id: 'own', title: { en: 'Your own', hi: 'आपके अपने' } },
    { id: 'end', title: { en: 'Winning', hi: 'जीत' } },
  ],
  steps: [
    step('spin', 6000, 'Sit round the table or join a call. Every player takes a place around the bottle.',
      'मेज़ के चारों ओर बैठिए या कॉल पर आइए। हर खिलाड़ी की बोतल के पास एक जगह है।'),
    spin,
    step('choose', 7000, `The bottle points at ${who.en}, who now picks truth or dare. A dare is worth more.`,
      `बोतल ${who.hi} पर रुकी। अब सच या हिम्मत चुनना है। हिम्मत के अंक ज़्यादा हैं।`,
      { moves: [{ by: target, move: { type: 'choose', kind: 'dare' }, at: 2600 }] }),
    step('choose', 7500, 'Do it, then press Done. Each player also has a few skips for the ones they would rather not do.',
      'करके दिखाइए, फिर "हो गया" दबाइए। जो न करना चाहें उसके लिए कुछ बार छोड़ने का मौका है।',
      { moves: [{ by: target, move: { type: 'done' }, at: 4200 }] }),
    step('own', 7500, 'Add your own truth or dare. Rude or unsafe ones are refused, and others get yours as a surprise.',
      'अपना सच या हिम्मत जोड़िए। भद्दे या असुरक्षित नहीं लिए जाते, और बाकी को आपका अचानक मिलता है।',
      { tap: { sel: '.td-add' }, moves: [{ by: 'you', move: { type: 'add', kind: 'dare', text: 'Dance like a happy goat' }, at: 3000 }] }),
    step('end', 6000, 'After the last spin, whoever has the most points wins.',
      'आखिरी घुमाई के बाद जिसके अंक सबसे ज़्यादा, वही विजेता।'),
  ],
};
