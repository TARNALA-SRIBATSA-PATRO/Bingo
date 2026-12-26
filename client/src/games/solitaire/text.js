// Words every solitaire table uses (en + hi). A game's meta.js spreads these into its own `text`,
// so all player-visible copy still comes from that game's meta.js: text: { ...SOLITAIRE_TEXT, ...own }.
// {n}, {total}, {name}, {time} are filled in by the table.
export const SOLITAIRE_TEXT = {
  you: { en: 'You', hi: 'आप' },
  score: { en: 'Score', hi: 'अंक' },
  moves: { en: 'Moves', hi: 'चालें' },
  time: { en: 'Time', hi: 'समय' },
  timeLeft: { en: 'Time left', hi: 'बचा समय' },
  deal: { en: 'Deal {n}', hi: 'बाज़ी {n}' },
  undo: { en: 'Undo', hi: 'वापस' },
  hint: { en: 'Hint', hi: 'सुझाव' },
  finish: { en: 'Finish', hi: 'पूरा करें' },
  stop: { en: 'Stop', hi: 'रुकें' },
  stopSure: { en: 'Tap again to stop', hi: 'रुकने के लिए फिर टैप करें' },
  noHint: { en: 'No useful move. Try Undo, or stop here.', hi: 'कोई काम की चाल नहीं। वापस लें, या यहीं रुकें।' },
  hintDraw: { en: 'Turn a card from the stock', hi: 'गड्डी से पत्ता पलटें' },
  cantMove: { en: 'That card has nowhere to go', hi: 'इस पत्ते के लिए कोई जगह नहीं' },
  home: { en: '{n} of {total} home', hi: '{total} में से {n} घर पहुँचे' },
  homeLabel: { en: 'Home', hi: 'घर' },
  homeShort: { en: '{n}/{total}', hi: '{n}/{total}' },
  cleared: { en: 'Table cleared', hi: 'मेज़ साफ़' },
  clearedIn: { en: 'Cleared in {time}', hi: '{time} में साफ़' },
  youStopped: { en: 'You stopped. The others play on.', hi: 'आप रुक गए। बाकी खेल रहे हैं।' },
  statusCleared: { en: 'Cleared', hi: 'साफ़' },
  statusStopped: { en: 'Stopped', hi: 'रुके' },
  statusLeft: { en: 'Left', hi: 'चले गए' },
  race: { en: 'Same deal for everyone. First to clear the table wins.', hi: 'सबकी बाज़ी एक जैसी। जो पहले मेज़ साफ़ करे, वह जीते।' },
  stock: { en: 'Stock, {n} cards. Tap to turn', hi: 'गड्डी, {n} पत्ते। पलटने के लिए टैप करें' },
  stockEmpty: { en: 'Stock empty. Tap to turn the waste over', hi: 'गड्डी खाली। ढेरी पलटने के लिए टैप करें' },
  stockDone: { en: 'Stock empty', hi: 'गड्डी खाली' },
  waste: { en: 'Waste pile', hi: 'खुली ढेरी' },
  foundation: { en: 'Foundation {n}', hi: 'घर {n}' },
  cell: { en: 'Free cell {n}', hi: 'खाली खाना {n}' },
  column: { en: 'Column {n}', hi: 'कॉलम {n}' },
  emptyPile: { en: 'empty', hi: 'खाली' },
  topCard: { en: 'top card {card}', hi: 'ऊपर {card}' },
  ranks: { A: 'Ace', K: 'King', Q: 'Queen', J: 'Jack' },
  ranksHi: { A: 'इक्का', K: 'बादशाह', Q: 'बेगम', J: 'गुलाम' },
  suits: {
    S: { en: 'Spades', hi: 'हुकुम' },
    H: { en: 'Hearts', hi: 'पान' },
    D: { en: 'Diamonds', hi: 'ईंट' },
    C: { en: 'Clubs', hi: 'चिड़ी' },
  },
  noMovesTitle: { en: 'No moves left', hi: 'कोई चाल नहीं बची' },
  newDeal: { en: 'New deal', hi: 'नई बाज़ी' },
  replayDeal: { en: 'Replay this deal', hi: 'यही बाज़ी दोबारा' },
  keepLooking: { en: 'Keep looking', hi: 'मेज़ देखें' },
  closePanel: { en: 'Close', hi: 'बंद करें' },
  dealNumber: { en: 'Deal number', hi: 'बाज़ी नंबर' },
  playDeal: { en: 'Play this deal', hi: 'यह बाज़ी खेलें' },
  rotateTip: { en: 'Turn the phone sideways for larger cards', hi: 'बड़े पत्तों के लिए फ़ोन आड़ा करें' },
  cardOf: { en: '{rank} of {suit}', hi: '{suit} का {rank}' },
};

export function say(entry, lang, vars) {
  const s = (entry && (typeof entry === 'string' ? entry : entry[lang] || entry.en)) || '';
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k]))) : s;
}

export function cardName(card, lang, T) {
  if (!card) return '';
  const f = card.split('#')[0];
  const r = f.slice(0, -1);
  const rank = (lang === 'hi' ? T.ranksHi[r] : T.ranks[r]) || r;
  return say(T.cardOf, lang, { rank, suit: say(T.suits[f.slice(-1)], lang) });
}

export function clock(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
