// Block Puzzle: names, rules, option labels and board copy (en + hi).
import { COMMON_ERRORS, merge, timeOption } from '../puzzlekit/text.js';

const meta = {
  id: 'blockpuzzle',
  // The board draws its own clock, progress bars and status.
  shell: { players: false, timer: false, turnLine: false },
  name: {"en": "Block Puzzle", "hi": "ब्लॉक पज़ल"},
  tagline: {"en": "Fit wooden blocks and clear full lines", "hi": "लकड़ी के ब्लॉक बिठाएँ, भरी लाइनें साफ़ करें"},
  accent: 'color-mix(in srgb, var(--brass) 65%, var(--ink-3))',
  players: { min: 1, max: 4 },
  rules: {
    en: [...["Drag any of the three wooden pieces onto the 10 by 10 board. Pieces cannot be turned.", "A full row or column is cleared. Several lines at once, or clears in a row, score more.", "Three new pieces come when all three are placed. When nothing fits, the game is over. Alone, you can undo first."], ...["Alone there is no clock, and you can use undo and hint. Your best score is kept on this device.", "In a race everyone gets the same pieces in the same order and sees only the scores of the others.", "The highest score when the time runs out, or when everyone is stuck, wins."]],
    hi: [...["तीन लकड़ी के टुकड़ों में से कोई भी 10 गुणा 10 बोर्ड पर खींचकर रखें। टुकड़े घुमाए नहीं जा सकते।", "पूरी भरी पंक्ति या स्तंभ साफ़ हो जाता है। एक साथ कई लाइनें या लगातार सफ़ाई से ज़्यादा अंक।", "तीनों रखने पर तीन नए टुकड़े आते हैं। कोई टुकड़ा न बैठे तो खेल खत्म। अकेले खेलते समय पहले चाल वापस ले सकते हैं।"], ...["अकेले खेलने पर समय सीमा नहीं, और वापस व संकेत मिलते हैं। आपका सबसे बड़ा स्कोर इसी डिवाइस पर रहता है।", "दौड़ में सबको एक जैसे टुकड़े एक ही क्रम में मिलते हैं और दूसरों के सिर्फ़ अंक दिखते हैं।", "समय खत्म होने पर या सबके फँसने पर सबसे ज़्यादा अंक वाला जीतता है।"]],
  },
  options: {
    time: timeOption([2, 3, 5]),
  },
  errors: merge(COMMON_ERRORS, {"en": {"no-piece": "That piece is already placed.", "no-room": "The piece does not fit there."}, "hi": {"no-piece": "वह टुकड़ा रखा जा चुका है।", "no-room": "टुकड़ा वहाँ नहीं बैठता।"}}),
  text: {"en": {"cell": "Row {r}, column {c}", "piece": "Piece {n}", "combo": "Combo", "noMoves": "No moves left", "undoLast": "Undo last move", "endGame": "End game"}, "hi": {"cell": "पंक्ति {r}, स्तंभ {c}", "piece": "टुकड़ा {n}", "combo": "कॉम्बो", "noMoves": "कोई चाल नहीं बची", "undoLast": "पिछली चाल वापस लें", "endGame": "खेल खत्म करें"}},
};

export default meta;
