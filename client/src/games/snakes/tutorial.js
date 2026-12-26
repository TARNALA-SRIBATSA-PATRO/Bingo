// Snakes and Ladders "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// The classic board. Dice come from rng: [die(n)]. Ladder at 4 to 25, snake at 27 to 5, ladder at 13 to 46.
import { die } from '../../play/tutorial/script.js';

const roll = { sel: '.snl-roll' };

export default {
  seed: 9,
  options: { layout: 'classic', exactFinish: true, sixBonus: true, turnTime: 20 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'roll', title: { en: 'Rolling', hi: 'पासा फेंकना' } },
    { id: 'ladder', title: { en: 'Ladders', hi: 'सीढ़ियाँ' } },
    { id: 'snake', title: { en: 'Snakes', hi: 'साँप' } },
    { id: 'six', title: { en: 'Sixes', hi: 'छक्का' } },
    { id: 'win', title: { en: 'Winning', hi: 'जीत' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 6500,
      caption: {
        en: 'Be the first to reach square 100. Climb ladders, and watch out for snakes.',
        hi: 'सबसे पहले 100 नंबर के खाने तक पहुँचिए। सीढ़ियाँ चढ़िए और साँपों से बचिए।',
      },
      tap: { sel: '.snl-board', x: 0.5, y: 0.1 },
    },
    {
      chapter: 'roll', ms: 7000,
      caption: {
        en: 'On your turn, tap Roll. Your token starts off the board and moves the number shown on the die.',
        hi: 'अपनी बारी पर Roll दबाइए। आपकी गोटी बोर्ड के बाहर से शुरू होती है और पासे के अंक जितना चलती है।',
      },
      moves: [{ by: 'you', move: { type: 'roll' }, rng: [die(4)], tap: roll, at: 2400 }],
    },
    {
      chapter: 'ladder', ms: 7500,
      caption: {
        en: 'A 4. Square 4 is the bottom of a ladder, so you climb straight up to 25.',
        hi: 'चार आया। चार नंबर सीढ़ी का निचला सिरा है, इसलिए आप सीधे 25 पर पहुँच गए।',
      },
    },
    {
      chapter: 'ladder', ms: 5500,
      caption: {
        en: 'Asha rolls a 3 and moves to square 3. Turns go round in order.',
        hi: 'आशा ने 3 फेंका और 3 नंबर पर पहुँची। बारी क्रम से घूमती है।',
      },
      moves: [{ by: 'asha', move: { type: 'roll' }, rng: [die(3)], at: 1600 }],
    },
    {
      chapter: 'snake', ms: 8000,
      caption: {
        en: 'You roll a 2 and land on 27, the head of a snake. It slides you back down to 5.',
        hi: 'आपने 2 फेंका और 27 पर पहुँचे, जो साँप का मुँह है। साँप आपको फिसलाकर 5 पर ले आया।',
      },
      moves: [{ by: 'you', move: { type: 'roll' }, rng: [die(2)], tap: roll, at: 2200 }],
    },
    {
      chapter: 'six', ms: 9000,
      caption: {
        en: 'Asha rolls a 6, so she rolls again. Her 4 lands on 13, a ladder, which lifts her to 46.',
        hi: 'आशा ने 6 फेंका, इसलिए वह दोबारा फेंकती है। उसका 4 उसे 13 पर ले गया, जहाँ सीढ़ी उसे 46 पर पहुँचा देती है।',
      },
      moves: [
        { by: 'asha', move: { type: 'roll' }, rng: [die(6)], at: 1600 },
        { by: 'asha', move: { type: 'roll' }, rng: [die(4)], at: 4200 },
      ],
    },
    {
      chapter: 'six', ms: 6500,
      caption: {
        en: 'Rolling a 6 gives an extra turn, but a third 6 in a row loses the turn.',
        hi: 'छक्का आने पर एक और बारी मिलती है, पर लगातार तीसरा छक्का आए तो बारी चली जाती है।',
      },
    },
    {
      chapter: 'win', ms: 7500,
      caption: {
        en: 'To win you must land on 100 exactly. If your roll is too high, your token stays where it is.',
        hi: '100 पर ठीक-ठीक पहुँचना ज़रूरी है। पासा ज़्यादा आ जाए तो गोटी अपनी जगह ही रहती है।',
      },
      tap: { sel: '.snl-board', x: 0.05, y: 0.05 },
    },
    {
      chapter: 'win', ms: 5500,
      caption: {
        en: 'Watch the timer. If your time runs out, the die is rolled for you.',
        hi: 'समय पर नज़र रखिए। समय खत्म होने पर आपकी जगह पासा फेंक दिया जाता है।',
      },
    },
  ],
};
