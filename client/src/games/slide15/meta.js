// Sliding Puzzle: names, rules, option labels and board copy (en + hi).
import { COMMON_ERRORS, RACE_RULES, merge, timeOption } from '../puzzlekit/text.js';

const meta = {
  id: 'slide15',
  // The board draws its own clock, progress bars and status.
  shell: { players: false, timer: false, turnLine: false },
  name: {"en": "Sliding Puzzle", "hi": "स्लाइड पज़ल"},
  tagline: {"en": "Slide the tiles back into order", "hi": "टाइलें खिसकाकर क्रम में लगाएँ"},
  accent: 'color-mix(in srgb, var(--ok) 70%, var(--ink))',
  players: { min: 1, max: 4 },
  rules: {
    en: [...["Put the tiles in order from the top left, leaving the gap at the bottom right.", "Tap a tile in the same row or column as the gap, or swipe toward the gap. A whole run slides together.", "With picture tiles the small number on each tile shows where it belongs, and Show picture shows the finished picture. Arrow keys also slide tiles."], ...RACE_RULES.en],
    hi: [...["टाइलों को ऊपर बाएँ से क्रम में लगाएँ, खाली जगह नीचे दाएँ रहे।", "खाली जगह वाली पंक्ति या स्तंभ की टाइल पर टैप करें, या खाली जगह की ओर स्वाइप करें। पूरी कतार साथ खिसकती है।", "चित्र वाली टाइलों पर छोटा अंक बताता है कि टाइल कहाँ जाएगी, और पूरा चित्र देखें से तैयार चित्र दिखता है। तीर वाली कुंजियों से भी टाइलें खिसकती हैं।"], ...RACE_RULES.hi],
  },
  options: {
    size: {"label": {"en": "Grid", "hi": "ग्रिड"}, "values": {"3": {"en": "3 by 3", "hi": "3 गुणा 3"}, "4": {"en": "4 by 4", "hi": "4 गुणा 4"}, "5": {"en": "5 by 5", "hi": "5 गुणा 5"}}},
    tiles: {"label": {"en": "Tiles", "hi": "टाइल"}, "values": {"numbers": {"en": "Numbers", "hi": "अंक"}, "picture": {"en": "Picture", "hi": "चित्र"}}},
    time: timeOption([3, 5, 10, 15]),
  },
  errors: merge(COMMON_ERRORS, {"en": {"not-in-line": "Pick a tile in line with the gap."}, "hi": {"not-in-line": "खाली जगह की सीध वाली टाइल चुनें।"}}),
  text: {"en": {"tile": "Tile {v}", "showPicture": "Show picture", "hidePicture": "Back to tiles"}, "hi": {"tile": "टाइल {v}", "showPicture": "पूरा चित्र देखें", "hidePicture": "टाइलों पर लौटें"}},
};

export default meta;
