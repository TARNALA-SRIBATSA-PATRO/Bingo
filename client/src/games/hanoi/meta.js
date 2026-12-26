// Tower of Hanoi: names, rules, option labels and board copy (en + hi).
import { COMMON_ERRORS, RACE_RULES, merge, timeOption } from '../puzzlekit/text.js';

const meta = {
  id: 'hanoi',
  // The board draws its own clock, progress bars and status.
  shell: { players: false, timer: false, turnLine: false },
  name: {"en": "Tower of Hanoi", "hi": "हनोई टावर"},
  tagline: {"en": "Move the tower one disc at a time", "hi": "एक-एक चकती से पूरा टावर ले जाएँ"},
  accent: 'color-mix(in srgb, var(--ok) 35%, var(--bad))',
  players: { min: 1, max: 4 },
  rules: {
    en: [...["Move the whole tower from the left peg to the right peg.", "Move one top disc at a time. A disc may never sit on a smaller one.", "Drag a disc, or tap a peg and then another. The fewest possible moves is shown as your target."], ...RACE_RULES.en],
    hi: [...["पूरा टावर बाईं खूँटी से दाईं खूँटी पर ले जाएँ।", "एक बार में सिर्फ़ सबसे ऊपर की एक चकती चलें। बड़ी चकती छोटी पर नहीं रखी जा सकती।", "चकती खींचें, या एक खूँटी और फिर दूसरी पर टैप करें। सबसे कम संभव चालें आपका लक्ष्य हैं।"], ...RACE_RULES.hi],
  },
  options: {
    discs: {"label": {"en": "Discs", "hi": "चकतियाँ"}, "values": {"3": {"en": "3 discs", "hi": "3 चकतियाँ"}, "4": {"en": "4 discs", "hi": "4 चकतियाँ"}, "5": {"en": "5 discs", "hi": "5 चकतियाँ"}, "6": {"en": "6 discs", "hi": "6 चकतियाँ"}, "7": {"en": "7 discs", "hi": "7 चकतियाँ"}, "8": {"en": "8 discs", "hi": "8 चकतियाँ"}}},
    time: timeOption([3, 5, 10]),
  },
  errors: merge(COMMON_ERRORS, {"en": {"empty-peg": "That peg is empty.", "smaller-below": "A disc cannot sit on a smaller one."}, "hi": {"empty-peg": "वह खूँटी खाली है।", "smaller-below": "चकती अपने से छोटी पर नहीं रखी जा सकती।"}}),
  text: {"en": {"peg": "Peg {n}, {d} discs", "smaller": "A disc cannot sit on a smaller one"}, "hi": {"peg": "खूँटी {n}, {d} चकतियाँ", "smaller": "चकती अपने से छोटी पर नहीं रखी जा सकती"}},
};

export default meta;
