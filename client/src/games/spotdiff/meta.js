// Spot the Difference: names, rules, option labels and every player-visible string (en + hi).
import { PICTURES } from '../jigsaw/meta.js';

const meta = {
  id: 'spotdiff',
  shell: { players: false, turnLine: false, timer: false },
  name: { en: 'Spot the Difference', hi: 'अंतर खोजो' },
  tagline: { en: 'Two pictures, a few changes, find them first', hi: 'दो तस्वीरें, कुछ बदलाव, सबसे पहले खोजिए' },
  accent: 'var(--bad)',
  players: { min: 1, max: 4 },
  rules: {
    en: [
      'The two pictures look the same but differ in a few places: a changed colour, a missing thing or a moved one.',
      'Tap a difference in either picture to circle it.',
      'A wrong tap takes 8 seconds off your clock.',
      'A hint circles one difference for you and takes 15 seconds off your clock.',
      'In a race everyone searches the same pictures and sees only how many the others have found. First to find all wins.',
      'If the clocks run out, the most differences found wins.',
    ],
    hi: [
      'दोनों तस्वीरें एक जैसी लगती हैं पर कुछ जगहों पर अलग हैं: बदला हुआ रंग, गायब चीज़ या खिसकी हुई चीज़।',
      'किसी भी तस्वीर में अंतर पर टैप करके उस पर घेरा लगाइए।',
      'गलत टैप से आपकी घड़ी के 8 सेकंड कट जाते हैं।',
      'संकेत एक अंतर पर घेरा लगा देता है और घड़ी के 15 सेकंड लेता है।',
      'दौड़ में सब एक ही तस्वीरों में खोजते हैं और दूसरों की सिर्फ़ गिनती देखते हैं। सब अंतर पहले खोजने वाला जीतता है।',
      'समय खत्म होने पर सबसे ज़्यादा अंतर खोजने वाला जीतता है।',
    ],
  },
  options: {
    difficulty: {
      label: { en: 'Difficulty', hi: 'स्तर' },
      values: {
        easy: { en: 'Easy: 5 differences, 3 min', hi: 'आसान: 5 अंतर, 3 मिनट' },
        medium: { en: 'Medium: 7 differences, 4 min', hi: 'मध्यम: 7 अंतर, 4 मिनट' },
        hard: { en: 'Hard: 10 differences, 5 min', hi: 'कठिन: 10 अंतर, 5 मिनट' },
      },
    },
    picture: { label: { en: 'Picture', hi: 'तस्वीर' }, values: PICTURES },
    hints: {
      label: { en: 'Hints', hi: 'संकेत' },
      values: { 0: { en: 'None', hi: 'कोई नहीं' }, 1: { en: '1 hint', hi: '1 संकेत' }, 3: { en: '3 hints', hi: '3 संकेत' } },
    },
  },
  errors: {
    en: {
      'bad-move': 'That move was not understood.', 'bad-spot': 'That spot is outside the picture.', 'already-found': 'You already have that one.',
      'no-hints': 'No hints left.', finished: 'Your time is up.', 'not-in-game': 'You are not playing in this match.', 'game-over': 'The match is over.',
    },
    hi: {
      'bad-move': 'यह चाल समझ नहीं आई।', 'bad-spot': 'यह जगह तस्वीर के बाहर है।', 'already-found': 'यह अंतर आप खोज चुके हैं।',
      'no-hints': 'कोई संकेत बाकी नहीं।', finished: 'आपका समय खत्म हो गया।', 'not-in-game': 'आप इस मैच में नहीं खेल रहे।', 'game-over': 'मैच खत्म हो गया।',
    },
  },
  text: {
    en: {
      time: 'Time left', found: '{n} of {total} found', hint: 'Hint ({n})', first: 'First picture', second: 'Second picture',
      penalty: '-8 s', allFound: 'You found them all', over: 'Missed ones are dashed', out: 'Your time is up', watching: 'Watching',
    },
    hi: {
      time: 'बचा समय', found: '{total} में से {n} मिले', hint: 'संकेत ({n})', first: 'पहली तस्वीर', second: 'दूसरी तस्वीर',
      penalty: '-8 सेकंड', allFound: 'आपने सब खोज लिए', over: 'छूटे अंतर टूटी रेखा में हैं', out: 'आपका समय खत्म हुआ', watching: 'देख रहे हैं',
    },
  },
};

export default meta;
