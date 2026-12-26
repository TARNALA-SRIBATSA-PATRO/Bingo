// Lights Out: names, rules, option labels and board copy (en + hi).
import { COMMON_ERRORS, RACE_RULES, merge, timeOption } from '../puzzlekit/text.js';

const meta = {
  id: 'lightsout',
  // The board draws its own clock, progress bars and status.
  shell: { players: false, timer: false, turnLine: false },
  name: {"en": "Lights Out", "hi": "लाइट्स आउट"},
  tagline: {"en": "Switch every lamp off", "hi": "सारी बत्तियाँ बुझाएँ"},
  accent: 'color-mix(in srgb, var(--brass) 70%, var(--ink))',
  players: { min: 1, max: 4 },
  rules: {
    en: [...["Turn off all 25 lamps.", "Pressing a lamp flips it and the lamps directly above, below, left and right of it.", "The target is the fewest presses that can solve this board."], ...RACE_RULES.en],
    hi: [...["सभी 25 बत्तियाँ बुझाएँ।", "एक बत्ती दबाने पर वह और उसके ऊपर, नीचे, बाएँ और दाएँ की बत्तियाँ पलट जाती हैं।", "लक्ष्य वह सबसे कम संख्या है जितनी बार दबाकर यह बोर्ड हल हो सकता है।"], ...RACE_RULES.hi],
  },
  options: {
    difficulty: {"label": {"en": "Difficulty", "hi": "स्तर"}, "values": {"easy": {"en": "Easy", "hi": "आसान"}, "medium": {"en": "Medium", "hi": "मध्यम"}, "hard": {"en": "Hard", "hi": "कठिन"}}},
    time: timeOption([3, 5, 10]),
  },
  errors: merge(COMMON_ERRORS, {"en": {}, "hi": {}}),
  text: {"en": {"lamp": "Row {r}, column {c}, {s}", "on": "on", "off": "off"}, "hi": {"lamp": "पंक्ति {r}, स्तंभ {c}, {s}", "on": "जली", "off": "बुझी"}},
};

export default meta;
