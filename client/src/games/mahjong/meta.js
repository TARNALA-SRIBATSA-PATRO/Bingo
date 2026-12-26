// Mahjong: names, rules, option labels and board copy (en + hi).
import { COMMON_ERRORS, merge, timeOption } from '../puzzlekit/text.js';

const meta = {
  id: 'mahjong',
  // The board draws its own clock, progress bars and status.
  shell: { players: false, timer: false, turnLine: false, immersive: true },
  name: { en: 'Mahjong', hi: 'महजोंग' },
  tagline: { en: 'Clear the tiles in matching pairs', hi: 'जोड़े मिलाकर सारी टाइलें हटाएँ' },
  accent: 'var(--ok)',
  players: { min: 1, max: 4 },
  rules: {
    en: [
      'Remove all 144 tiles, two matching tiles at a time.',
      'A tile is free when nothing lies on it and its left or right side is open. Only free tiles can be taken.',
      'Any flower matches any flower and any season matches any season. All other tiles need the same face.',
      'Every deal can be cleared. You have 3 shuffles for the tiles that are left.',
      'Alone there is no clock, and you can use undo and hint. Your best times are kept on this device.',
      'In a race everyone gets the same deal and sees only how many pairs the others have left.',
      'The first to clear the board wins. If time runs out, the fewest pairs left wins and a tie is a draw.',
    ],
    hi: [
      'सभी 144 टाइलें हटाइए, एक बार में दो मिलती टाइलें।',
      'टाइल तब खुली होती है जब उस पर कुछ न रखा हो और उसका बायाँ या दायाँ किनारा खाली हो। सिर्फ़ खुली टाइलें उठाई जा सकती हैं।',
      'कोई भी फूल किसी भी फूल से और कोई भी मौसम किसी भी मौसम से मिलता है। बाकी टाइलों का चित्र एक जैसा होना चाहिए।',
      'हर बाज़ी पूरी साफ़ की जा सकती है। बची टाइलें मिलाने के लिए 3 फेरबदल मिलते हैं।',
      'अकेले खेलने पर कोई समय सीमा नहीं, और वापस व संकेत मिलते हैं। आपके सबसे अच्छे समय इसी डिवाइस पर रहते हैं।',
      'दौड़ में सबको एक ही बाज़ी मिलती है और दूसरों के सिर्फ़ बचे जोड़े दिखते हैं।',
      'सबसे पहले बोर्ड साफ़ करने वाला जीतता है। समय खत्म होने पर सबसे कम बचे जोड़े वाला जीतता है, बराबरी पर ड्रॉ।',
    ],
  },
  options: {
    layout: {
      label: { en: 'Layout', hi: 'आकार' },
      values: { temple: { en: 'Hill temple', hi: 'पहाड़ी मंदिर' }, fort: { en: 'Old fort', hi: 'पुराना किला' }, bridge: { en: 'River bridge', hi: 'नदी का पुल' } },
    },
    time: timeOption([5, 10, 15]),
  },
  errors: merge(COMMON_ERRORS, {
    en: { blocked: 'That tile is not free yet.', 'no-match': 'Those tiles do not match.', 'no-shuffle': 'A shuffle is not possible now.' },
    hi: { blocked: 'यह टाइल अभी खुली नहीं है।', 'no-match': 'ये टाइलें मेल नहीं खातीं।', 'no-shuffle': 'अभी फेरबदल नहीं हो सकता।' },
  }),
  text: {
    en: {
      pairsLeft: 'Pairs', leftN: '{n} left', shuffle: 'Shuffle ({n})', whole: 'Whole board', closer: 'Zoom in',
      stuck: 'No open pair. Shuffle, undo or give up.', stuckRace: 'No open pair. Shuffle to go on.',
      stuckNoShuffle: 'No open pair and no shuffle left. Undo or give up.',
      pan: 'Drag the board to move around it.', board: 'Mahjong tiles', tile: '{face}, {state}', free: 'free', blocked: 'blocked', covered: 'covered tile',
      circle: '{n} circles', bamboo: '{n} bamboo', number: 'number {n}', east: 'east wind', south: 'south wind', west: 'west wind', north: 'north wind',
      red: 'red sun', green: 'green leaf', white: 'white frame', flower: 'flower {n}', season: 'season {n}',
      e: 'E', s: 'S', w: 'W', n: 'N',
    },
    hi: {
      pairsLeft: 'जोड़े', leftN: '{n} बाकी', shuffle: 'फेरबदल ({n})', whole: 'पूरा बोर्ड', closer: 'बड़ा करें',
      stuck: 'कोई खुला जोड़ा नहीं। फेरबदल करें, वापस लें या छोड़ें।', stuckRace: 'कोई खुला जोड़ा नहीं। आगे बढ़ने के लिए फेरबदल करें।',
      stuckNoShuffle: 'कोई खुला जोड़ा नहीं और फेरबदल भी नहीं बचा। वापस लें या छोड़ें।',
      pan: 'बोर्ड को खिसकाकर बाकी हिस्सा देखें।', board: 'महजोंग टाइलें', tile: '{face}, {state}', free: 'खुली', blocked: 'दबी', covered: 'ढकी टाइल',
      circle: '{n} गोले', bamboo: '{n} बाँस', number: 'अंक {n}', east: 'पूर्वी हवा', south: 'दक्षिणी हवा', west: 'पश्चिमी हवा', north: 'उत्तरी हवा',
      red: 'लाल सूरज', green: 'हरा पत्ता', white: 'सफ़ेद चौखट', flower: 'फूल {n}', season: 'मौसम {n}',
      e: 'पू', s: 'द', w: 'प', n: 'उ',
    },
  },
};

export default meta;
