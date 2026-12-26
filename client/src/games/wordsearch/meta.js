// Word Search: names, rules, option labels and every player-visible string (en + hi).
const meta = {
  id: 'wordsearch',
  // The board draws its own scores and clock.
  shell: { players: false, turnLine: false, timer: false },
  name: { en: 'Word Search', hi: 'शब्द खोज' },
  tagline: { en: 'Find the hidden words before the others', hi: 'छिपे शब्द सबसे पहले ढूँढ़िए' },
  accent: 'color-mix(in srgb, var(--brass) 65%, var(--info))',
  players: { min: 1, max: 6 },
  rules: {
    en: [
      'Everyone sees the same grid and the same list of words.',
      'Drag across the letters of a word, or tap its first letter and then its last.',
      'Words run in a straight line. Larger grids also hide them backwards and upwards.',
      'Claim mode: the first to find a word takes it. Most words wins.',
      'Race mode: everyone finds the whole list. The first to finish wins, and you see only how many the others have.',
      'Alone you have 3 hints. A hint marks the first letter of a word you have not found.',
    ],
    hi: [
      'सबको एक जैसी ग्रिड और शब्दों की एक जैसी सूची दिखती है।',
      'शब्द के अक्षरों पर उंगली खींचिए, या पहले अक्षर और फिर आखिरी अक्षर पर टैप कीजिए।',
      'शब्द सीधी लाइन में होते हैं। बड़ी ग्रिड में वे उल्टे और नीचे से ऊपर भी हो सकते हैं।',
      'कब्ज़ा मोड: जो पहले ढूँढ़े, शब्द उसका। ज़्यादा शब्द वाला जीतता है।',
      'दौड़ मोड: हर कोई पूरी सूची ढूँढ़ता है। पहले पूरा करने वाला जीतता है, दूसरों की सिर्फ़ गिनती दिखती है।',
      'अकेले खेलने पर 3 संकेत मिलते हैं। संकेत किसी न मिले शब्द का पहला अक्षर दिखा देता है।',
    ],
  },
  options: {
    lang: { label: { en: 'Language', hi: 'भाषा' }, values: { en: { en: 'English', hi: 'अंग्रेज़ी' }, hi: { en: 'Hindi', hi: 'हिन्दी' } } },
    theme: {
      label: { en: 'Theme', hi: 'विषय' },
      values: {
        mixed: { en: 'Mixed', hi: 'मिले-जुले' }, animals: { en: 'Animals', hi: 'जानवर' }, food: { en: 'Food', hi: 'खाना' },
        nature: { en: 'Nature', hi: 'प्रकृति' }, sport: { en: 'Sport', hi: 'खेल' },
      },
    },
    size: {
      label: { en: 'Grid', hi: 'ग्रिड' },
      values: {
        small: { en: '8x8, 6 words', hi: '8x8, 6 शब्द' },
        medium: { en: '10x10, 8 words', hi: '10x10, 8 शब्द' },
        large: { en: '12x12, 10 words', hi: '12x12, 10 शब्द' },
      },
    },
    mode: { label: { en: 'Mode', hi: 'तरीका' }, values: { claim: { en: 'Claim', hi: 'कब्ज़ा' }, race: { en: 'Race', hi: 'दौड़' } } },
    time: {
      label: { en: 'Time limit', hi: 'समय सीमा' },
      values: { 3: { en: '3 min', hi: '3 मिनट' }, 5: { en: '5 min', hi: '5 मिनट' }, 8: { en: '8 min', hi: '8 मिनट' } },
    },
  },
  errors: {
    en: {
      'bad-move': 'That move was not understood.',
      'bad-cell': 'That letter is not on the grid.',
      'not-straight': 'Select letters in a straight line.',
      'not-a-word': 'That is not one of the words.',
      'already-found': 'That word has already been found.',
      'no-hints': 'No hints left.',
      'solo-only': 'Hints are only for solo games.',
      'not-in-game': 'You are not playing in this match.',
      'game-over': 'The match is over.',
    },
    hi: {
      'bad-move': 'यह चाल समझ नहीं आई।',
      'bad-cell': 'यह अक्षर ग्रिड में नहीं है।',
      'not-straight': 'अक्षर सीधी लाइन में चुनिए।',
      'not-a-word': 'यह सूची का शब्द नहीं है।',
      'already-found': 'यह शब्द पहले ही मिल चुका है।',
      'no-hints': 'कोई संकेत बाकी नहीं।',
      'solo-only': 'संकेत सिर्फ़ अकेले खेल में मिलते हैं।',
      'not-in-game': 'आप इस मैच में नहीं खेल रहे।',
      'game-over': 'मैच खत्म हो गया।',
    },
  },
  text: {
    en: { you: 'You', time: 'Time', found: '{n} of {total}', grid: 'Letter grid', words: 'Words to find', claim: 'Claim', race: 'Race', cell: 'Row {r}, column {c}: {l}', hint: 'Hint ({n})' },
    hi: { you: 'आप', time: 'समय', found: '{total} में से {n}', grid: 'अक्षरों की ग्रिड', words: 'ढूँढ़ने वाले शब्द', claim: 'कब्ज़ा', race: 'दौड़', cell: 'पंक्ति {r}, स्तंभ {c}: {l}', hint: 'संकेत ({n})' },
  },
};

export default meta;
