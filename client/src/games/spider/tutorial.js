// Spider "how to play" video, replayed through the real rules (one suit).
const card = (id) => ({ sel: `.sol-card[data-key="c:${id}"]` });
const pile = (id) => ({ sel: `.sol-slot[data-pile="${id}"]` });
const mv = (from, to, c, at, n = 1) => ({ by: 'you', move: { type: 'move', from, to, n }, tap: card(c), at });
const draw = (at) => ({ by: 'you', move: { type: 'draw' }, tap: pile('s'), at });

export default {
  seed: 1,
  options: { suits: 1 },
  players: [{ id: 'you', name: { en: 'You', hi: 'आप' } }],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'move', title: { en: 'Moving cards', hi: 'पत्ते हटाना' } },
    { id: 'runs', title: { en: 'Runs', hi: 'कतारें' } },
    { id: 'stock', title: { en: 'The stock', hi: 'गड्डी' } },
    { id: 'win', title: { en: 'Winning', hi: 'जीत' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 7000,
      caption: {
        en: 'Spider uses two decks. Build runs from King down to Ace in one suit. A finished run leaves the table.',
        hi: 'स्पाइडर दो गड्डियों से खेला जाता है। एक ही रंग की कतार बादशाह से इक्के तक बनाइए। पूरी कतार मेज़ से हट जाती है।',
      },
      tap: pile('f0'),
    },
    {
      chapter: 'goal', ms: 6500,
      caption: {
        en: 'Ten columns are dealt with only the top card face up. You may pick one, two or four suits.',
        hi: 'दस कॉलम बाँटे जाते हैं और सिर्फ ऊपर वाला पत्ता खुला होता है। आप एक, दो या चार रंग चुन सकते हैं।',
      },
      tap: pile('t0'),
    },
    {
      chapter: 'move', ms: 6500,
      caption: {
        en: 'A card goes on the next rank up. The 2 moves onto the 3, and the card under it turns over.',
        hi: 'पत्ता एक बड़े पत्ते पर जाता है। दुक्की तिक्की पर रखी जाती है, और नीचे का पत्ता खुल जाता है।',
      },
      moves: [mv('t1', 't0', '2S#7', 2600)],
    },
    {
      chapter: 'move', ms: 7000,
      caption: {
        en: 'Keep turning cards over. Every face-down card you uncover gives you more choices and 10 points.',
        hi: 'पत्ते खोलते रहिए। हर उल्टा पत्ता खुलने पर नए रास्ते और 10 अंक मिलते हैं।',
      },
      moves: [mv('t1', 't8', '2S#6', 1800), mv('t1', 't5', '8S#3', 4200)],
    },
    {
      chapter: 'runs', ms: 7500,
      caption: {
        en: 'Cards of one suit in order move together as one run. Tap it, or drag it.',
        hi: 'एक ही रंग के क्रम वाले पत्ते एक साथ कतार बनकर हटते हैं। उसे टैप कीजिए या खींचिए।',
      },
      moves: [mv('t1', 't3', 'JS#1', 1200), mv('t2', 't9', '5S#1', 2600), mv('t6', 't2', 'JS#7', 4000), mv('t3', 't7', 'QS#6', 5800, 2)],
    },
    {
      chapter: 'runs', ms: 6000,
      caption: {
        en: 'An empty column can take any card or run. Use it to sort your columns out.',
        hi: 'खाली कॉलम में कोई भी पत्ता या कतार आ सकती है। इससे कॉलम ठीक से जमाइए।',
      },
    },
    {
      chapter: 'stock', ms: 7500,
      caption: {
        en: 'When nothing helps, tap the stock. One card goes to every column, as long as none is empty.',
        hi: 'जब कोई चाल काम न आए, गड्डी पर टैप कीजिए। हर कॉलम पर एक पत्ता आता है, पर कोई कॉलम खाली न हो।',
      },
      moves: [mv('t3', 't6', '2S#2', 800), mv('t3', 't0', 'AS#2', 2000), mv('t1', 't3', 'JS#2', 3200), draw(5200)],
    },
    {
      chapter: 'win', ms: 7000,
      caption: {
        en: 'Undo and Hint are always there. Clear all eight runs to win.',
        hi: 'वापस और सुझाव हमेशा मौजूद हैं। आठों कतारें साफ़ कीजिए और जीतिए।',
      },
    },
    {
      chapter: 'win', ms: 7000,
      caption: {
        en: 'Race up to three friends on the same deal. The first to clear wins, otherwise the best score when time runs out.',
        hi: 'एक ही बाज़ी पर तीन दोस्तों तक से दौड़ लगाइए। जो पहले मेज़ साफ़ करे वह जीते, वरना समय खत्म होने पर सबसे अच्छे अंक वाला।',
      },
    },
  ],
};
