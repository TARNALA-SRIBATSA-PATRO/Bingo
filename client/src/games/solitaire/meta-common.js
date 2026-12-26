// Option labels and error copy shared by every solitaire game's meta.js (en + hi).
export const TIME_OPTION = {
  label: { en: 'Race time limit', hi: 'दौड़ का समय' },
  values: {
    5: { en: '5 minutes', hi: '5 मिनट' },
    10: { en: '10 minutes', hi: '10 मिनट' },
    15: { en: '15 minutes', hi: '15 मिनट' },
    0: { en: 'No limit', hi: 'कोई सीमा नहीं' },
  },
};

// The room holds the result card until the winning cards have fanned out on the table.
export const resultDelayMs = (view) => (view?.mine?.done === 'clear' ? 2600 : 0);

export const SOLITAIRE_ERRORS = {
  'no-fit': { en: 'That card does not fit there.', hi: 'यह पत्ता वहाँ नहीं लगता।' },
  'kings-only': { en: 'Only a King can go in an empty column.', hi: 'खाली कॉलम में सिर्फ बादशाह जा सकता है।' },
  'not-a-run': { en: 'Those cards are not in order.', hi: 'ये पत्ते क्रम में नहीं हैं।' },
  'not-face-up': { en: 'That card is face down.', hi: 'यह पत्ता उल्टा है।' },
  'one-card-only': { en: 'Only one card can go there.', hi: 'वहाँ एक ही पत्ता जा सकता है।' },
  'bad-pile': { en: 'Cards cannot be taken from there.', hi: 'वहाँ से पत्ते नहीं लिए जा सकते।' },
  'bad-target': { en: 'Cards cannot go there.', hi: 'वहाँ पत्ते नहीं रखे जा सकते।' },
  'same-pile': { en: 'Pick another pile.', hi: 'कोई दूसरी ढेरी चुनें।' },
  'stock-empty': { en: 'The stock is empty.', hi: 'गड्डी खाली है।' },
  'no-redeals': { en: 'No more turns of the waste.', hi: 'ढेरी अब और नहीं पलटी जा सकती।' },
  'nothing-to-undo': { en: 'Nothing to undo.', hi: 'वापस लेने को कुछ नहीं।' },
  'not-solved-yet': { en: 'Not ready to finish yet.', hi: 'अभी पूरा नहीं हो सकता।' },
  'cell-taken': { en: 'That cell is taken.', hi: 'यह खाना भरा है।' },
  'too-many': { en: 'Not enough free space to move that many cards.', hi: 'इतने पत्ते ले जाने की जगह नहीं है।' },
  finished: { en: 'Your game is over. Watch the others finish.', hi: 'आपका खेल खत्म। बाकी को देखें।' },
  'bad-move': { en: 'That move could not be read.', hi: 'यह चाल समझ नहीं आई।' },
  'game-over': { en: 'This game has ended.', hi: 'यह खेल खत्म हो चुका है।' },
  'not-a-player': { en: 'You are watching this game.', hi: 'आप यह खेल देख रहे हैं।' },
};
