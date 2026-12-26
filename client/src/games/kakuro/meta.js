// Kakuro: names, rules, option labels and board copy (en + hi).
import { COMMON_ERRORS, RACE_RULES, merge, timeOption } from '../puzzlekit/text.js';

const meta = {
  id: 'kakuro',
  // The board draws its own clock, progress bars and status.
  shell: { players: false, timer: false, turnLine: false },
  name: {"en": "Kakuro", "hi": "काकुरो"},
  tagline: {"en": "A crossword made of sums", "hi": "जोड़ वाली पहेली"},
  accent: 'color-mix(in srgb, var(--brass-deep) 55%, var(--ink))',
  players: { min: 1, max: 4 },
  rules: {
    en: [...["Put a digit from 1 to 9 in every white cell.", "The number in a dark cell is the sum of the run of white cells to its right (top corner) or below it (bottom corner).", "No digit may repeat inside one run. The digit sets that can make the runs of the selected cell are shown above the keys. Use notes to pencil in possibilities."], ...RACE_RULES.en],
    hi: [...["हर सफ़ेद खाने में 1 से 9 तक का अंक भरें।", "गहरे खाने का अंक उसके दाईं ओर (ऊपर वाला) या नीचे (नीचे वाला) के सफ़ेद खानों का जोड़ है।", "एक लाइन के जोड़ में कोई अंक दोहराया नहीं जाता। चुने गए खाने की लाइनों का जोड़ बनाने वाले अंक-सेट बटनों के ऊपर दिखते हैं। संभावनाएँ लिखने के लिए नोट्स इस्तेमाल करें।"], ...RACE_RULES.hi],
  },
  options: {
    difficulty: {"label": {"en": "Difficulty", "hi": "स्तर"}, "values": {"easy": {"en": "Easy: small grid", "hi": "आसान: छोटी ग्रिड"}, "medium": {"en": "Medium", "hi": "मध्यम"}, "hard": {"en": "Hard: large grid", "hi": "कठिन: बड़ी ग्रिड"}}},
    time: timeOption([5, 10, 15]),
  },
  errors: merge(COMMON_ERRORS, {"en": {"bad-cell": "That cell is not part of the puzzle.", "bad-digit": "Pick a digit from 1 to 9.", "no-change": "Nothing changes there."}, "hi": {"bad-cell": "वह खाना पहेली में नहीं है।", "bad-digit": "1 से 9 तक का अंक चुनें।", "no-change": "वहाँ कुछ नहीं बदलता।"}}),
  text: {"en": {"erase": "Erase", "notes": "Notes", "digit": "Digit {d}", "cell": "Row {r}, column {c}, {v}", "blank": "empty", "across": "Across {sum} in {len}: {list}", "down": "Down {sum} in {len}: {list}", "none": "no digit set fits", "pick": "Pick a white cell to see the digit sets that make its sums"}, "hi": {"erase": "मिटाएँ", "notes": "नोट्स", "digit": "अंक {d}", "cell": "पंक्ति {r}, स्तंभ {c}, {v}", "blank": "खाली", "across": "आड़ा {sum}, {len} खानों में: {list}", "down": "खड़ा {sum}, {len} खानों में: {list}", "none": "कोई अंक-सेट नहीं बैठता", "pick": "सफ़ेद खाना चुनें, उसके जोड़ बनाने वाले अंक-सेट यहाँ दिखेंगे"}},
};

export default meta;
