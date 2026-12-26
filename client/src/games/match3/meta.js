// Gem Match: names, rules, option labels and every player-visible string (en + hi).
import { SHELL, OPTIONS, ERRORS, withText } from '../arcade/metaShared.js';

const meta = {
  id: 'match3',
  shell: { ...SHELL },
  name: { en: 'Gem Match', hi: 'जेम मैच' },
  tagline: { en: 'Swap gems and sweets to line them up', hi: 'रत्न और मिठाइयाँ बदलकर कतार बनाएँ' },
  accent: 'var(--brass)',
  players: { min: 1, max: 4 },
  rules: {
    en: [
      'Swap two neighbouring pieces to make a line of three or more of the same kind, across or down. A swap that makes no line is taken back and does not use a move.',
      'Matched pieces go away, the ones above fall and new ones drop in. Lines made by the fall clear too, and each step of such a chain is worth more: twice, three times and so on.',
      'Four in a line leaves a striped piece. When it is cleared it takes its whole row (made across) or its whole column (made down).',
      'Five in a line, or an L or T shape, leaves a ringed bomb piece. When it is cleared it takes the three by three square around it.',
      'When no swap can make a line, the board is shuffled for you.',
      'Levels: each level gives a number of moves and a score to reach, and from level 2 also a kind of piece to collect. Unused moves add a bonus. If the moves run out first, the game ends.',
      'Endless: score as much as you can. With no time limit you get 40 moves; with a time limit you play until the clock runs out.',
      'Race: everyone starts with the same board and the highest score wins. Every game is checked on the server by replaying your swaps.',
    ],
    hi: [
      'पास-पास के दो टुकड़े आपस में बदलकर एक ही तरह के तीन या ज़्यादा की कतार बनाएँ, आड़ी या खड़ी। जिस अदला-बदली से कतार न बने वह वापस हो जाती है और चाल नहीं गिनी जाती।',
      'मिलान वाले टुकड़े हट जाते हैं, ऊपर वाले नीचे गिरते हैं और नए आ जाते हैं। गिरने से बनी कतारें भी हटती हैं, और ऐसी लड़ी का हर अगला कदम ज़्यादा अंक देता है: दुगना, तिगुना और आगे।',
      'चार की कतार से धारीदार टुकड़ा बनता है। हटने पर वह पूरी पंक्ति (आड़ी कतार से बना) या पूरा स्तंभ (खड़ी कतार से बना) साफ़ कर देता है।',
      'पाँच की कतार, या L या T आकार से घेरे वाला बम बनता है। हटने पर वह अपने आसपास का तीन गुणा तीन का चौकोर साफ़ कर देता है।',
      'जब किसी भी अदला-बदली से कतार न बन सके, तो बोर्ड अपने आप फेंट दिया जाता है।',
      'लेवल: हर लेवल में कुछ चालें और एक स्कोर का लक्ष्य मिलता है, और लेवल 2 से एक तरह के टुकड़े भी जमा करने होते हैं। बची चालों का बोनस मिलता है। पहले चालें खत्म हो जाएँ तो खेल खत्म।',
      'अंतहीन: जितना हो सके स्कोर बनाइए। समय सीमा न हो तो 40 चालें मिलती हैं; समय सीमा हो तो घड़ी खत्म होने तक खेलिए।',
      'रेस: सबको एक जैसा बोर्ड मिलता है और सबसे ज़्यादा स्कोर जीतता है। हर खेल सर्वर पर आपकी चालें दोहराकर जाँचा जाता है।',
    ],
  },
  options: {
    mode: {
      label: { en: 'Mode', hi: 'तरीका' },
      values: { levels: { en: 'Levels', hi: 'लेवल' }, endless: { en: 'Endless', hi: 'अंतहीन' } },
    },
    ...OPTIONS,
  },
  errors: ERRORS,
  text: withText(
    {
      board: 'Gem board. Swipe a piece, or use the arrow keys and Enter.',
      hint: 'Swipe a piece, or tap two neighbours, to line up three.',
      level: 'Level', movesLeft: 'Moves', movesMade: 'Moves made', goal: 'Points', collect: 'Collect',
      kinds: ['Ruby', 'Emerald', 'Sapphire', 'Pearl', 'Ladoo', 'Jalebi'],
      outOfMoves: 'Out of moves at level {n}', movesDone: 'All moves used',
    },
    {
      board: 'रत्नों का बोर्ड। किसी टुकड़े को स्वाइप करें, या एरो कीज़ और एंटर दबाएँ।',
      hint: 'तीन की कतार बनाने के लिए टुकड़े को स्वाइप करें, या पास के दो टुकड़े टैप करें।',
      level: 'लेवल', movesLeft: 'चालें', movesMade: 'चली चालें', goal: 'अंक', collect: 'जमा करें',
      kinds: ['माणिक', 'पन्ना', 'नीलम', 'मोती', 'लड्डू', 'जलेबी'],
      outOfMoves: 'लेवल {n} पर चालें खत्म', movesDone: 'सारी चालें पूरी',
    },
  ),
};

export default meta;
