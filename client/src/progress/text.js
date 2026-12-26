// Words for levels, goals and the daily challenge (en, hi).
import { getLang } from '../i18n/index.js';

const en = {
  title: 'Your progress', level: 'Level {level}', xp: '{into} of {need} XP', maxed: 'Top level',
  streak: 'Day streak: {n}', grace: 'One missed day in a week is forgiven', noGrace: 'Grace day used this week',
  daily: 'Daily challenge: {game}', dailyPlay: 'Play today’s puzzle', dailyDone: 'Solved today', dailyNote: 'The same puzzle for everyone',
  dailyStreak: 'Challenge streak: {n}', goals: 'Today’s goals', reward: '+{xp} XP each', done: 'Done',
  play: 'Play {n} games', different: 'Play {n} different games', win: 'Win {n} games', win1: 'Win a game',
  dailyGoal: 'Solve the daily challenge', board: 'Play a board game', card: 'Play a card game',
  brain: 'Play {n} brain games', quick: 'Play {n} quick games', party: 'Play a party game',
  solitaire: 'Play a solitaire game', people: 'Play with a person',
  frames: 'Avatar frames', locked: 'Level {level}', offline: 'Connect to the internet to see your progress',
  earned: 'You earned {xp} XP', levelUp: 'Level {level} reached',
  frame: { plain: 'Plain', brass: 'Brass', rope: 'Rope', enamel: 'Enamel', inlay: 'Inlay', crest: 'Crest' },
  titles: ['New Stall', 'Regular', 'Lane Player', 'Bazaar Hand', 'Square Favourite', 'Town Name', 'Mela Star', 'Old Master', 'Mandi Elder', 'Legend of the Mandi'],
};

const hi = {
  title: 'आपकी प्रगति', level: 'स्तर {level}', xp: '{need} में से {into} XP', maxed: 'सबसे ऊँचा स्तर',
  streak: 'लगातार दिन: {n}', grace: 'हफ़्ते में एक छूटा दिन माफ़ है', noGrace: 'इस हफ़्ते की छूट हो चुकी है',
  daily: 'आज की चुनौती: {game}', dailyPlay: 'आज की पहेली खेलें', dailyDone: 'आज हल हो गई', dailyNote: 'सबके लिए एक ही पहेली',
  dailyStreak: 'चुनौती के लगातार दिन: {n}', goals: 'आज के लक्ष्य', reward: 'हर एक पर +{xp} XP', done: 'पूरा',
  play: '{n} खेल खेलें', different: '{n} अलग खेल खेलें', win: '{n} खेल जीतें', win1: 'एक खेल जीतें',
  dailyGoal: 'आज की चुनौती हल करें', board: 'एक बोर्ड खेल खेलें', card: 'एक ताश का खेल खेलें',
  brain: '{n} दिमागी खेल खेलें', quick: '{n} झटपट खेल खेलें', party: 'एक पार्टी खेल खेलें',
  solitaire: 'एक सॉलिटेयर खेलें', people: 'किसी इंसान के साथ खेलें',
  frames: 'तस्वीर के फ़्रेम', locked: 'स्तर {level}', offline: 'प्रगति देखने के लिए इंटरनेट से जुड़ें',
  earned: 'आपको {xp} XP मिले', levelUp: 'आप स्तर {level} पर पहुँचे',
  frame: { plain: 'सादा', brass: 'पीतल', rope: 'रस्सी', enamel: 'मीनाकारी', inlay: 'जड़ाऊ', crest: 'मुकुट' },
  titles: ['नई दुकान', 'रोज़ के खिलाड़ी', 'गली के खिलाड़ी', 'बाज़ार के हुनरमंद', 'चौक के चहेते', 'शहर में नाम', 'मेले के सितारे', 'पुराने उस्ताद', 'मंडी के बुज़ुर्ग', 'मंडी की मिसाल'],
};

const table = () => (getLang() === 'hi' ? hi : en);

export function text(key, values = {}) {
  return String(table()[key] ?? en[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => values[k] ?? '');
}
export const frameName = (id) => table().frame[id] || id;
export const levelTitle = (level) => table().titles[Math.min(9, Math.floor((level - 1) / 10))];
export function goalText(goal) {
  if (goal.id === 'win' && goal.n === 1) return text('win1');
  return text(goal.id === 'daily' ? 'dailyGoal' : goal.id, { n: goal.n });
}
export const DICTS = { en, hi };
