// Push notification text in English and Hindi, and every game's name, for friends.js and
// softLaunch.js. Plain copy: no exclamation marks, no emoji.
//
// Game names mirror client/src/games/<id>/meta.js (the source the hub uses). At startup the
// server reads those files when they are there, so a renamed game stays in step; the table below
// is the fallback when the client sources are not deployed next to the server.
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));

const NAMES = {
  bingo: { en: 'Bingo', hi: 'बिंगो' },
  archery: { en: 'Archery', hi: 'तीरंदाज़ी' },
  callbreak: { en: 'Call Break', hi: 'कॉल ब्रेक' },
  carrom: { en: 'Carrom', hi: 'कैरम' },
  hearts: { en: 'Hearts', hi: 'हार्ट्स' },
  spades: { en: 'Spades', hi: 'स्पेड्स' },
  checkers: { en: 'Checkers', hi: 'चेकर्स' },
  chess: { en: 'Chess', hi: 'शतरंज' },
  chorpolice: { en: 'Chor Police', hi: 'चोर पुलिस' },
  connect4: { en: 'Four in a Row', hi: 'चार की कतार' },
  crazy8: { en: 'Crazy Eights', hi: 'क्रेज़ी एट्स' },
  klondike: { en: 'Klondike Solitaire', hi: 'क्लोंडाइक सॉलिटेयर' },
  freecell: { en: 'FreeCell', hi: 'फ्रीसेल' },
  spider: { en: 'Spider Solitaire', hi: 'स्पाइडर सॉलिटेयर' },
  pyramid: { en: 'Pyramid Solitaire', hi: 'पिरामिड सॉलिटेयर' },
  tripeaks: { en: 'TriPeaks Solitaire', hi: 'ट्राइपीक्स सॉलिटेयर' },
  dots: { en: 'Dots and Boxes', hi: 'डॉट्स एंड बॉक्सेज़' },
  drawguess: { en: 'Draw and Guess', hi: 'चित्र पहचानो' },
  gomoku: { en: 'Five in a Row', hi: 'पांच की कतार' },
  go: { en: 'Go', hi: 'गो' },
  hangman: { en: 'Word Guess', hi: 'शब्द पहेली' },
  ludo: { en: 'Ludo', hi: 'लूडो' },
  handcricket: { en: 'Hand Cricket', hi: 'हैंड क्रिकेट' },

  minesweeper: { en: 'Mine Sweep', hi: 'माइन स्वीप' },
  jigsaw: { en: 'Jigsaw', hi: 'जिगसॉ' },
  spotdiff: { en: 'Spot the Difference', hi: 'अंतर खोजो' },


  shabd: { en: 'Shabd', hi: 'शब्द' },
  crossword: { en: 'Crossword', hi: 'वर्ग पहेली' },
  anagram: { en: 'Anagram Race', hi: 'शब्द जोड़' },
  wordladder: { en: 'Word Ladder', hi: 'शब्द सीढ़ी' },
  antakshari: { en: 'Antakshari (Words)', hi: 'अंताक्षरी (शब्द)' },
  wordsearch: { en: 'Word Search', hi: 'शब्द खोज' },



  mafia: { en: 'Village Mystery', hi: 'गांव का रहस्य' },
  mancala: { en: 'Mancala', hi: 'पल्लांगुझी' },
  morris: { en: "Nine Men's Morris", hi: 'नौ गोटी' },
  math: { en: 'Math Duel', hi: 'मैथ ड्यूल' },
  memory: { en: 'Memory Match', hi: 'जोड़ी मिलाओ' },
  quiz: { en: 'Quiz Antakshari', hi: 'क्विज़ अंताक्षरी' },
  race2048: { en: 'Number Merge Race', hi: 'नंबर जोड़ दौड़' },
  rangrush: { en: 'Rang Rush', hi: 'रंग रश' },
  reversi: { en: 'Reversi', hi: 'रिवर्सी' },
  rps: { en: 'Rock Paper Scissors', hi: 'पत्थर कागज़ कैंची' },
  rummy: { en: 'Rummy', hi: 'रमी' },
  seabattle: { en: 'Sea Battle', hi: 'समुद्री युद्ध' },
  snakes: { en: 'Snakes and Ladders', hi: 'सांप सीढ़ी' },
  sudoku: { en: 'Sudoku Duel', hi: 'सुडोकू मुकाबला' },
  tictactoe: { en: 'Tic Tac Toe', hi: 'टिक टैक टो' },
  wordchain: { en: 'Word Chain', hi: 'शब्द श्रृंखला' }
};

// Refresh from meta.js once, in the background; failures keep the table.
export const namesReady = (async () => {
  const dir = path.resolve(here, '../client/src/games');
  let ids = [];
  try { ids = fs.readdirSync(dir).filter(d => /^[a-z0-9]{2,20}$/.test(d)); } catch { return; }
  await Promise.all(ids.map(async (id) => {
    const file = path.join(dir, id, 'meta.js');
    if (!fs.existsSync(file)) return;
    try {
      const meta = (await import(pathToFileURL(file).href)).default || {};
      const n = meta.name;
      if (n && typeof n === 'object' && typeof n.en === 'string' && n.en.trim()) {
        NAMES[id] = { en: n.en.trim().slice(0, 40), hi: typeof n.hi === 'string' && n.hi.trim() ? n.hi.trim().slice(0, 40) : n.en.trim().slice(0, 40) };
      } else if (typeof n === 'string' && n.trim()) {
        NAMES[id] = { en: n.trim().slice(0, 40), hi: n.trim().slice(0, 40) };
      }
    } catch {}
  }));
})();

export function langOf(value) {
  return value === 'hi' ? 'hi' : 'en';
}

export function gameName(id, lang = 'en') {
  const n = NAMES[id];
  if (!n) return lang === 'hi' ? 'खेल' : 'a game';
  return langOf(lang) === 'hi' ? n.hi || n.en : n.en;
}

export function knownGame(id) {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(NAMES, id);
}

// Push text by kind. vars: { game (id), name (another player), room (code) }.
// `anon` turn copy is used when who moved last may be secret (games with private turns).
const COPY = {
  en: {
    turn: (v) => ({ title: `Your turn in ${gameName(v.game, 'en')}`, body: v.name ? `${v.name} played. It is your move in room ${v.room}.` : `It is your move in room ${v.room}.` }),
    turnStart: (v) => ({ title: `${gameName(v.game, 'en')} has started`, body: `Your game in room ${v.room} is on. Open it to play.` }),
    bingoTurn: (v) => ({ title: 'Your turn in Bingo', body: `It is your turn to call a number in room ${v.room}.` }),
    invite: (v) => ({ title: `${gameName(v.game, 'en')} invite`, body: `${v.name} invited you to play ${gameName(v.game, 'en')}, room ${v.room}.` }),
    rematch: (v) => ({ title: `Rematch in ${gameName(v.game, 'en')}`, body: `${v.name} wants to play again in room ${v.room}.` }),
    match: (v) => ({ title: `Match found in ${gameName(v.game, 'en')}`, body: `Your quick match in room ${v.room} is ready. Open it to play.` }),
    waiting: (v) => ({ title: `${gameName(v.game, 'en')} room is waiting`, body: `${v.name} joined room ${v.room} and is waiting for you.` }),
    friend: (v) => ({ title: 'Friend request', body: `${v.name} wants to add you as a friend.` })
  },
  hi: {
    turn: (v) => ({ title: `${gameName(v.game, 'hi')} में आपकी बारी`, body: v.name ? `${v.name} ने चाल चली। रूम ${v.room} में अब आपकी चाल है।` : `रूम ${v.room} में अब आपकी चाल है।` }),
    turnStart: (v) => ({ title: `${gameName(v.game, 'hi')} शुरू हो गया`, body: `रूम ${v.room} में आपका खेल शुरू है। खेलने के लिए खोलें।` }),
    bingoTurn: (v) => ({ title: 'बिंगो में आपकी बारी', body: `रूम ${v.room} में नंबर बोलने की आपकी बारी है।` }),
    invite: (v) => ({ title: `${gameName(v.game, 'hi')} का न्योता`, body: `${v.name} ने आपको ${gameName(v.game, 'hi')} खेलने बुलाया है, रूम ${v.room}।` }),
    rematch: (v) => ({ title: `${gameName(v.game, 'hi')} में दोबारा खेल`, body: `${v.name} रूम ${v.room} में फिर से खेलना चाहते हैं।` }),
    match: (v) => ({ title: `${gameName(v.game, 'hi')} में मैच मिल गया`, body: `रूम ${v.room} में आपका क्विक मैच तैयार है। खेलने के लिए खोलें।` }),
    waiting: (v) => ({ title: `${gameName(v.game, 'hi')} रूम इंतज़ार में है`, body: `${v.name} रूम ${v.room} में आ गए हैं और आपका इंतज़ार कर रहे हैं।` }),
    friend: (v) => ({ title: 'दोस्ती का अनुरोध', body: `${v.name} आपको दोस्त बनाना चाहते हैं।` })
  }
};

export function pushText(kind, lang, vars = {}) {
  const table = COPY[langOf(lang)];
  const fn = table[kind] || COPY.en[kind];
  if (!fn) return { title: 'Khel Mandi', body: '' };
  return fn(vars);
}

// Soft launch intro pushes (softLaunch.js): one game in the spotlight each time.
export function introText(gameId, lang, step = 0) {
  const g = gameName(gameId, lang);
  if (langOf(lang) === 'hi') {
    const bodies = [
      `बिंगो वाले ऐप में अब ${g} भी है। दोस्तों के साथ या कंप्यूटर से खेलें।`,
      `${g} एक बार आज़माएँ। वही ऐप, कुछ नया डाउनलोड नहीं करना।`,
      `आज ${g} की एक बाज़ी हो जाए। दोस्तों को रूम कोड भेजें या अकेले खेलें।`
    ];
    return { title: `खेल मंडी पर नया: ${g}`, body: bodies[step % bodies.length] };
  }
  const bodies = [
    `The app you play Bingo in now has ${g}. Play with friends or against the computer.`,
    `Give ${g} a try. Same app, nothing new to download.`,
    `How about a game of ${g} today. Send friends a room code or play solo.`
  ];
  return { title: `New on Khel Mandi: ${g}`, body: bodies[step % bodies.length] };
}
