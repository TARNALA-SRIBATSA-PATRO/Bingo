// Jigsaw: names, rules, option labels and every player-visible string (en + hi).
const count = (n) => ({ en: `${n} pieces`, hi: `${n} टुकड़े` });
export const PICTURES = {
  any: { en: 'Surprise me', hi: 'कोई भी' },
  village: { en: 'Village by the river', hi: 'नदी किनारे गाँव' },
  market: { en: 'Bazaar', hi: 'बाज़ार' },
  diwali: { en: 'Diwali night', hi: 'दिवाली की रात' },
  kites: { en: 'Kite day', hi: 'पतंग का दिन' },
  rangoli: { en: 'Rangoli', hi: 'रंगोली' },
};

const meta = {
  id: 'jigsaw',
  shell: { players: false, turnLine: false, timer: false },
  name: { en: 'Jigsaw', hi: 'जिगसॉ' },
  tagline: { en: 'Piece the picture together before the others', hi: 'दूसरों से पहले पूरी तस्वीर जोड़िए' },
  accent: 'color-mix(in srgb, var(--ok) 80%, var(--bad))',
  players: { min: 1, max: 4 },
  rules: {
    en: [
      'Drag pieces from the tray onto the board. A piece dropped close to its place clicks in and stays.',
      'Picture shows the finished scene, like a box lid. Edges shows only the border pieces.',
      'You can also tap a piece in the tray and then tap a spot on the board.',
      'Pieces that belong side by side join when you drop them next to each other. Drag any piece of a group to move it all, and a group dropped in its place goes in at once.',
      'With turning on, tap a piece again to turn it. Only an upright piece fits.',
      'In a race everyone builds the same picture and sees only how far the others have got. First to finish wins.',
      'When the time limit runs out, the most pieces placed wins.',
    ],
    hi: [
      'ट्रे से टुकड़े खींचकर बोर्ड पर रखिए। सही जगह के पास छोड़ा गया टुकड़ा बैठ जाता है और वहीं रहता है।',
      '"तस्वीर" से डिब्बे के ढक्कन जैसी पूरी तस्वीर दिखती है। "किनारे" से सिर्फ़ बाहरी टुकड़े दिखते हैं।',
      'आप ट्रे में टुकड़े पर टैप करके फिर बोर्ड पर जगह पर टैप भी कर सकते हैं।',
      'साथ-साथ लगने वाले टुकड़े एक-दूसरे के पास छोड़ने पर जुड़ जाते हैं। समूह का कोई भी टुकड़ा खींचने से पूरा समूह चलता है, और अपनी जगह पर छोड़ा गया समूह एक साथ बैठ जाता है।',
      'घुमाना चालू हो तो टुकड़े पर दोबारा टैप करने से वह घूमता है। सिर्फ़ सीधा टुकड़ा बैठता है।',
      'दौड़ में सब एक ही तस्वीर बनाते हैं और दूसरों की सिर्फ़ प्रगति देखते हैं। पहले पूरा करने वाला जीतता है।',
      'समय खत्म होने पर सबसे ज़्यादा टुकड़े लगाने वाला जीतता है।',
    ],
  },
  options: {
    pieces: { label: { en: 'Pieces', hi: 'टुकड़े' }, values: { 12: count(12), 24: count(24), 48: count(48), 96: count(96) } },
    picture: { label: { en: 'Picture', hi: 'तस्वीर' }, values: PICTURES },
    rotate: { label: { en: 'Turning pieces', hi: 'टुकड़े घुमाना' }, values: { off: { en: 'Off', hi: 'बंद' }, on: { en: 'On', hi: 'चालू' } } },
  },
  errors: {
    en: {
      'bad-move': 'That move was not understood.', 'bad-piece': 'That piece is not in this puzzle.', 'bad-spot': 'That spot is off the board.',
      'already-placed': 'That piece is already in.', turned: 'Turn the piece upright first.', 'not-there': 'That is not its place.',
      'not-joined': 'Those pieces do not fit together.', 'not-in-game': 'You are not playing in this match.', 'game-over': 'The match is over.',
    },
    hi: {
      'bad-move': 'यह चाल समझ नहीं आई।', 'bad-piece': 'यह टुकड़ा इस पहेली में नहीं है।', 'bad-spot': 'यह जगह बोर्ड के बाहर है।',
      'already-placed': 'यह टुकड़ा पहले से लगा है।', turned: 'पहले टुकड़े को सीधा कीजिए।', 'not-there': 'यह उसकी जगह नहीं है।',
      'not-joined': 'ये टुकड़े आपस में नहीं जुड़ते।', 'not-in-game': 'आप इस मैच में नहीं खेल रहे।', 'game-over': 'मैच खत्म हो गया।',
    },
  },
  text: {
    en: {
      time: 'Time', count: '{n} of {total}', picture: 'Picture', hidePicture: 'Hide the picture', edges: 'Edges',
      prev: 'Previous pieces', next: 'More pieces', piece: 'Piece {n}', board: 'Puzzle board',
      dragHint: 'Drag a piece to its place', turnHint: 'Tap a chosen piece again to turn it', complete: 'Picture complete', over: 'The puzzle has ended', watching: 'Watching',
    },
    hi: {
      time: 'समय', count: '{n} / {total}', picture: 'तस्वीर', hidePicture: 'तस्वीर छिपाएँ', edges: 'किनारे',
      prev: 'पिछले टुकड़े', next: 'और टुकड़े', piece: 'टुकड़ा {n}', board: 'पहेली का बोर्ड',
      dragHint: 'टुकड़े को उसकी जगह खींचिए', turnHint: 'घुमाने के लिए चुने टुकड़े पर फिर टैप कीजिए', complete: 'तस्वीर पूरी हुई', over: 'पहेली खत्म हुई', watching: 'देख रहे हैं',
    },
  },
};

export default meta;
