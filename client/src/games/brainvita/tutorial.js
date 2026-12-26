// Brainvita "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// Holes are numbered row by row. The moves are the start of a real perfect game on the cross board.
const hole = (i) => ({ sel: '.bv-hole', i });
const tap = (from, to, at) => ({ by: 'you', move: { type: 'jump', from, to }, at, tap: hole(to) });
const drag = (from, to, at) => ({ by: 'you', move: { type: 'jump', from, to }, at, tap: { ...hole(from), to: hole(to) } });
const show = (from, to, at) => ({ by: 'you', move: { type: 'jump', from, to }, at });

export default {
  seed: 3,
  options: { board: 'english', start: 'centre' },
  players: [{ id: 'you', name: { en: 'You', hi: 'आप' } }],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'jump', title: { en: 'Jumping', hi: 'कूदना' } },
    { id: 'tools', title: { en: 'Taking back', hi: 'चाल वापस लेना' } },
    { id: 'end', title: { en: 'How it ends', hi: 'खेल का अंत' } },
    { id: 'race', title: { en: 'With friends', hi: 'दोस्तों के साथ' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 7000,
      caption: {
        en: 'Brainvita starts with every hole filled except the centre. Clear the marbles until only one is left.',
        hi: 'ब्रेनविटा में बीच का छेद छोड़कर हर छेद में कंचा होता है। कंचे हटाते जाइए जब तक एक न बचे।',
      },
      tap: hole(16),
    },
    {
      chapter: 'jump', ms: 7500,
      caption: {
        en: 'Tap a marble, then the glowing hole. It jumps over its neighbour, and that neighbour leaves the board.',
        hi: 'कंचे पर टैप कीजिए, फिर चमकते छेद पर। कंचा पड़ोसी के ऊपर से कूदता है और पड़ोसी बोर्ड से हट जाता है।',
      },
      tap: hole(4),
      moves: [tap(4, 16, 4200)],
    },
    {
      chapter: 'jump', ms: 6000,
      caption: {
        en: 'You can also drag a marble to the hole. Jumps go straight along a row or column, never slanted.',
        hi: 'कंचे को खींचकर भी छेद में छोड़ सकते हैं। कूद सीधी होती है, तिरछी नहीं।',
      },
      moves: [drag(7, 9, 2600)],
    },
    {
      chapter: 'jump', ms: 6000,
      caption: {
        en: 'Jumped marbles roll into the groove around the board. Keep your marbles close together.',
        hi: 'कूदे हुए कंचे बोर्ड के किनारे वाली नाली में चले जाते हैं। बचे कंचों को पास-पास रखिए।',
      },
      moves: [show(0, 8, 1200), show(2, 0, 2500), show(15, 3, 3800)],
    },
    {
      chapter: 'tools', ms: 7000,
      caption: {
        en: 'Playing alone, Undo takes the last jump back. Start again begins afresh, and Hint marks a good jump.',
        hi: 'अकेले खेलते हुए "वापस" से पिछली चाल लौटती है, "फिर से" से नया खेल और "इशारा" से अच्छी कूद दिखती है।',
      },
      moves: [{ by: 'you', move: { type: 'undo' }, at: 3000, tap: { sel: '.bv-undo' } }],
    },
    {
      chapter: 'end', ms: 8000,
      caption: {
        en: 'The game ends when no jump is left. One marble in the centre is rated Genius, one elsewhere Brilliant.',
        hi: 'कोई कूद न बचे तो खेल खत्म। बीच में एक कंचा बचे तो जीनियस, कहीं और बचे तो शानदार।',
      },
      tap: hole(16),
    },
    {
      chapter: 'race', ms: 8000,
      caption: {
        en: 'With friends, everyone solves the same board at once. Fewest marbles wins, and a tie goes to the faster finish.',
        hi: 'दोस्तों के साथ सब एक जैसा बोर्ड साथ-साथ सुलझाते हैं। सबसे कम कंचे जीतते हैं, बराबरी पर जल्दी खत्म करने वाला।',
      },
    },
  ],
};
