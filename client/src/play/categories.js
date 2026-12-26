// Hub categories and search words per game id. A game's meta.js may set `category` (string or
// list) or `tags` (list of category ids); this file is the default for games that do not. An id in
// neither falls into "more".
export const CATEGORIES = ['cards', 'board', 'indian', 'puzzle', 'word', 'sports', 'arcade', 'party', 'solitaire', 'strategy'];
export const MORE = 'more';

export const POPULAR_INDIA = [
  'ludo', 'callbreak', 'carrom', 'rummy', 'chess', 'snakes', 'handcricket', 'tambola', 'cricket',
  'twentynine', 'bingo', 'chorpolice', 'gadha', 'antakshari', 'chaupar'
];

// id: [categories (main one first), search words: Hinglish spellings and Hindi names]
const G = {
  tictactoe: ['board strategy', 'tic tac toe xo zero kata noughts crosses टिक टैक टो जीरो काटा'],
  rps: ['party arcade', 'rock paper scissors stone patthar kagaz kainchi पत्थर कागज़ कैंची'],
  connect4: ['board strategy', 'connect four char कनेक्ट चार'],
  gomoku: ['board strategy', 'gomoku five in a row पाँच गोमोकू'],
  seabattle: ['board strategy', 'battleship ships jahaz sea battle जहाज़ समुद्री युद्ध'],
  hangman: ['word puzzle', 'hangman guess word shabd हैंगमैन शब्द'],
  archery: ['sports arcade', 'archery arrow teer kaman dhanush तीरंदाज़ी तीर धनुष'],
  ludo: ['board indian party', 'ludo loodo लूडो लुडो पासा'],
  snakes: ['board indian party', 'snakes and ladders saanp sidi seedhi सांप सीढ़ी साँप'],
  chess: ['board strategy', 'chess shatranj शतरंज चेस'],
  carrom: ['board indian sports', 'carrom karam कैरम'],
  dots: ['board strategy', 'dots and boxes डॉट्स बॉक्स'],
  checkers: ['board strategy', 'checkers draughts dama चेकर्स'],
  reversi: ['board strategy', 'reversi othello रिवर्सी'],
  mancala: ['board strategy', 'mancala pallanguzhi pallankuzhi मनकाला'],
  go: ['board strategy', 'go weiqi baduk गो'],
  morris: ['board strategy indian', 'nine mens morris navakankari navkankari नवकंकरी'],
  starcheckers: ['board strategy', 'star chinese checkers halma स्टार चेकर्स'],
  callbreak: ['cards indian strategy', 'call break callbreak lakdi taash कॉलब्रेक ताश'],
  hearts: ['cards strategy', 'hearts paan taash हार्ट्स पान ताश'],
  spades: ['cards strategy', 'spades hukum taash स्पेड्स हुकुम ताश'],
  rummy: ['cards indian', 'rummy rami taash रमी ताश'],
  crazy8: ['cards party', 'crazy eights 8 taash क्रेज़ी ताश'],
  rangrush: ['cards party', 'rang rush colour color cards रंग'],
  bluff: ['cards party indian', 'bluff jhooth challenge taash ब्लफ़ झूठ ताश'],
  gadha: ['cards party indian', 'gadha chor donkey taash गधा ताश'],
  twentynine: ['cards indian strategy', 'twenty nine 29 taash उनतीस ताश'],
  tricktable: ['cards strategy', 'tricks taash ताश'],
  klondike: ['solitaire cards puzzle', 'klondike solitaire patience taash सॉलिटेयर'],
  freecell: ['solitaire cards puzzle', 'freecell solitaire taash सॉलिटेयर'],
  spider: ['solitaire cards puzzle', 'spider solitaire patience taash सॉलिटेयर'],
  pyramid: ['solitaire cards puzzle', 'pyramid solitaire thirteen taash सॉलिटेयर'],
  tripeaks: ['solitaire cards puzzle', 'tripeaks tri peaks solitaire taash सॉलिटेयर'],
  spider: ['solitaire cards puzzle', 'spider solitaire taash मकड़ी सॉलिटेयर'],
  pyramid: ['solitaire cards puzzle', 'pyramid solitaire taash पिरामिड'],
  tripeaks: ['solitaire cards puzzle', 'tripeaks tri peaks solitaire सॉलिटेयर'],
  mahjong: ['puzzle board', 'mahjong tiles माहजोंग'],
  brainvita: ['puzzle board indian', 'brainvita peg solitaire goti ब्रेनविटा गोटी'],
  bingo: ['party indian', 'bingo बिंगो'],
  tambola: ['party indian', 'tambola housie ticket तंबोला हाउज़ी'],
  chorpolice: ['party indian', 'chor police raja mantri sipahi चोर पुलिस राजा मंत्री सिपाही'],
  drawguess: ['party word', 'draw and guess drawing pictionary चित्र ड्रॉ'],
  mafia: ['party strategy', 'mafia werewolf माफ़िया'],
  wordchain: ['word party', 'word chain shabd shrinkhala शब्द कड़ी'],
  quiz: ['party puzzle', 'quiz gk trivia sawal क्विज़ सवाल'],
  math: ['puzzle arcade', 'math maths ganit ginti गणित'],
  sudoku: ['puzzle', 'sudoku सुडोकू'],
  memory: ['puzzle', 'memory match yaad याददाश्त'],
  race2048: ['puzzle arcade', '2048 numbers अंक'],
  handcricket: ['sports indian party', 'hand cricket odd even हाथ क्रिकेट'],
  minesweeper: ['puzzle strategy', 'minesweeper mines bomb माइनस्वीपर बम'],
  wordsearch: ['word puzzle', 'word search shabd khoj शब्द खोज'],
  galirunner: ['arcade indian', 'gali runner run daud गली दौड़'],
  runner: ['arcade', 'runner run daud दौड़'],
  pahadidash: ['arcade indian', 'pahadi dash hill race पहाड़ी'],
  chaupar: ['board indian', 'chaupar chausar pachisi चौपड़ चौसर पचीसी'],
  backgammon: ['board strategy', 'backgammon बैकगैमन'],
  pool: ['sports', 'pool billiards snooker पूल बिलियर्ड्स'],
  minigolf: ['sports arcade', 'mini golf गोल्फ़'],
  airhockey: ['sports arcade', 'air hockey हॉकी'],
  cricket: ['sports indian', 'cricket bat ball क्रिकेट'],
  basketball: ['sports', 'basketball hoop बास्केटबॉल'],
  penalty: ['sports', 'penalty football soccer shootout पेनल्टी फुटबॉल'],
  bowling: ['sports', 'bowling pins बॉलिंग'],
  darts: ['sports', 'darts dart board डार्ट्स'],
  badminton: ['sports', 'badminton shuttle बैडमिंटन'],
  tabletennis: ['sports', 'table tennis ping pong टेबल टेनिस'],
  vyapari: ['board strategy indian party', 'vyapari business monopoly vyapar व्यापारी व्यापार'],
  shogi: ['board strategy', 'shogi japanese chess शोगी'],
  xiangqi: ['board strategy', 'xiangqi chinese chess श्यांगची'],
  baghchal: ['board strategy indian', 'bagh chal bakri tiger goat बाघ चाल बकरी'],
  hex: ['board strategy', 'hex हेक्स'],
  senapati: ['board strategy indian', 'senapati सेनापति'],
  gillidanda: ['sports indian arcade', 'gilli danda गिल्ली डंडा'],
  lagori: ['sports indian party', 'lagori pitthu seven stones लगोरी पिट्ठू'],
  shabd: ['word puzzle indian', 'shabd word शब्द'],
  crossword: ['word puzzle', 'crossword pahel क्रॉसवर्ड वर्ग पहेली'],
  anagram: ['word puzzle', 'anagram jumble एनाग्राम'],
  wordladder: ['word puzzle', 'word ladder शब्द सीढ़ी'],
  antakshari: ['party word indian', 'antakshari gaana song अंताक्षरी गाना'],
  blockpuzzle: ['puzzle arcade', 'block puzzle tetris ब्लॉक पहेली'],
  nonogram: ['puzzle', 'nonogram picross नोनोग्राम'],
  kakuro: ['puzzle', 'kakuro काकुरो'],
  hanoi: ['puzzle', 'tower of hanoi मीनार हनोई'],
  slide15: ['puzzle', '15 slide sliding puzzle पंद्रह'],
  lightsout: ['puzzle', 'lights out batti बत्ती'],
  jigsaw: ['puzzle', 'jigsaw जिगसॉ'],
  spotdiff: ['puzzle arcade', 'spot the difference antar अंतर पहचानो'],
  secretwords: ['party word', 'secret words codenames गुप्त शब्द'],
  dontsayit: ['party word', 'dont say it taboo मत बोलो'],
  charades: ['party', 'charades dumb sharads acting अभिनय'],
  truthdare: ['party', 'truth or dare सच या साहस'],
  wouldyourather: ['party', 'would you rather kya chunoge क्या चुनोगे'],
  bubbles: ['arcade puzzle', 'bubble shooter बबल बुलबुले'],
  match3: ['arcade puzzle', 'match three candy jewel मैच'],
  snake: ['arcade', 'snake saanp साँप'],
  pinball: ['arcade', 'pinball पिनबॉल'],
  bricks: ['arcade', 'bricks breakout eent ईंट']
};

export const KNOWN_IDS = Object.keys(G);

const entry = (id) => (Object.prototype.hasOwnProperty.call(G, id) ? G[id] : null);

export function categoriesOf(id, meta) {
  const own = [meta?.category, meta?.tags].flat().filter(c => CATEGORIES.includes(c));
  if (own.length) return [...new Set(own)];
  return entry(id) ? entry(id)[0].split(' ') : [MORE];
}

export function searchWords(id) {
  return entry(id) ? entry(id)[1] : '';
}
