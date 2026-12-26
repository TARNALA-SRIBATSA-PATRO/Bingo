// Nonogram: names, rules, option labels and board copy (en + hi).
import { COMMON_ERRORS, RACE_RULES, merge, timeOption } from '../puzzlekit/text.js';

const meta = {
  id: 'nonogram',
  // The board draws its own clock, progress bars and status.
  shell: { players: false, timer: false, turnLine: false },
  name: {"en": "Nonogram", "hi": "नोनोग्राम"},
  tagline: {"en": "Paint the picture from the number clues", "hi": "अंकों के संकेत से चित्र भरें"},
  accent: 'color-mix(in srgb, var(--info) 50%, var(--ink-3))',
  players: { min: 1, max: 4 },
  rules: {
    en: [...["The numbers beside a row or above a column are the lengths of its runs of filled cells, in order.", "Runs are separated by at least one empty cell. Fill the right cells and cross the empty ones.", "Tap a cell, or drag along a row or column to paint several. A clue fades when its line matches, and the rest of that line is crossed for you."], ...RACE_RULES.en],
    hi: [...["हर पंक्ति और स्तंभ के अंक बताते हैं कि भरे खानों के कितने लंबे टुकड़े किस क्रम में हैं।", "दो टुकड़ों के बीच कम से कम एक खाली खाना होता है। सही खाने भरें और खाली पर क्रॉस लगाएँ।", "खाने पर टैप करें, या पंक्ति या स्तंभ में खींचकर कई खाने भरें। लाइन मिलते ही उसके अंक हल्के हो जाते हैं और बाकी खानों पर अपने आप क्रॉस लग जाता है।"], ...RACE_RULES.hi],
  },
  options: {
    size: {"label": {"en": "Grid", "hi": "ग्रिड"}, "values": {"5": {"en": "5 by 5", "hi": "5 गुणा 5"}, "10": {"en": "10 by 10", "hi": "10 गुणा 10"}, "15": {"en": "15 by 15", "hi": "15 गुणा 15"}}},
    autocross: {"label": {"en": "Auto cross", "hi": "अपने आप क्रॉस"}, "values": {"on": {"en": "Cross finished lines", "hi": "पूरी हुई लाइन में क्रॉस"}, "off": {"en": "Off", "hi": "बंद"}}},
    time: timeOption([3, 5, 10, 15]),
  },
  errors: merge(COMMON_ERRORS, {"en": {"bad-cell": "That cell is not on the grid.", "not-in-line": "Paint along one row or column.", "no-change": "Nothing changes there."}, "hi": {"bad-cell": "वह खाना ग्रिड में नहीं है।", "not-in-line": "एक ही पंक्ति या स्तंभ में भरें।", "no-change": "वहाँ कुछ नहीं बदलता।"}}),
  text: {"en": {"fill": "Fill", "cross": "Cross", "cell": "Row {r}, column {c}, {s}", "blank": "blank", "filled": "filled", "crossed": "crossed", "run": "Cells"}, "hi": {"fill": "भरें", "cross": "क्रॉस", "cell": "पंक्ति {r}, स्तंभ {c}, {s}", "blank": "खाली", "filled": "भरा", "crossed": "क्रॉस", "run": "खाने"}},
};

export default meta;
