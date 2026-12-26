// Vyapari "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// Dice are scripted with rng: [die(a), die(b)]. Squares: 4 Guwahati, 6 Patna, 13 Raipur.
import { die } from '../../play/tutorial/script.js';

const PRIMARY = { sel: '.vy-primary' };
const roll = (by, a, b, at, tap) => ({ by, move: { type: 'roll' }, rng: [die(a), die(b)], at, ...(tap ? { tap: PRIMARY } : {}) });

export default {
  seed: 9,
  options: { length: 30, startCoins: 1500, turnTime: 45 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'buy', title: { en: 'Buying cities', hi: 'शहर खरीदना' } },
    { id: 'rent', title: { en: 'Paying rent', hi: 'किराया देना' } },
    { id: 'auction', title: { en: 'Auctions', hi: 'नीलामी' } },
    { id: 'trade', title: { en: 'Trading', hi: 'सौदे' } },
    { id: 'build', title: { en: 'Shops and winning', hi: 'दुकानें और जीत' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 7000,
      caption: {
        en: 'Vyapari is a trading game. Buy cities across India, collect rent and grow richer than everyone else.',
        hi: 'व्यापारी एक व्यापार का खेल है। भारत के शहर खरीदिए, किराया वसूलिए और सबसे ज़्यादा अमीर बनिए।',
      },
    },
    {
      chapter: 'goal', ms: 6500,
      caption: {
        en: 'Coins here are only play points. Pinch or use the button to zoom, and tap any square for its details.',
        hi: 'यहाँ के सिक्के सिर्फ़ खेल के अंक हैं। चुटकी से या बटन से ज़ूम कीजिए, और किसी भी खाने को छूकर उसकी जानकारी देखिए।',
      },
      tap: { sel: '.vy-zoom' },
    },
    {
      chapter: 'buy', ms: 6500,
      caption: {
        en: 'Roll the two dice and move. You land on Guwahati, which nobody owns yet.',
        hi: 'दोनों पासे फेंकिए और चलिए। आप गुवाहाटी पहुँचे, जिसका अभी कोई मालिक नहीं।',
      },
      moves: [roll('you', 1, 3, 1800, true)],
    },
    {
      chapter: 'buy', ms: 6500,
      caption: {
        en: 'Buy it for its price. Its title deed now shows your colour, and anyone landing here pays you rent.',
        hi: 'उसके दाम पर खरीद लीजिए। अब उस पर आपका रंग है, और यहाँ आने वाला हर खिलाड़ी आपको किराया देगा।',
      },
      moves: [{ by: 'you', move: { type: 'buy' }, at: 1800, tap: PRIMARY }, { by: 'you', move: { type: 'end' }, at: 4200, tap: PRIMARY }],
    },
    {
      chapter: 'rent', ms: 6500,
      caption: {
        en: 'Asha rolls, lands on Patna and buys it.',
        hi: 'आशा ने पासे फेंके, पटना पहुँचीं और उसे खरीद लिया।',
      },
      moves: [roll('asha', 2, 4, 1200), { by: 'asha', move: { type: 'buy' }, at: 3400 }, { by: 'asha', move: { type: 'end' }, at: 5200 }],
    },
    {
      chapter: 'rent', ms: 7500,
      caption: {
        en: 'You roll a double and land on Patna, so you pay Asha rent. A double also gives you another roll.',
        hi: 'आपका जोड़ा आया और आप पटना पहुँचे, इसलिए आशा को किराया दिया। जोड़ा आने पर एक बार और फेंकने को मिलता है।',
      },
      moves: [roll('you', 1, 1, 1800, true)],
    },
    {
      chapter: 'auction', ms: 7000,
      caption: {
        en: 'Now you reach Raipur. If you decline to buy a square, it goes to a quick auction.',
        hi: 'अब आप रायपुर पहुँचे। अगर आप कोई खाना न खरीदें, तो उसकी छोटी नीलामी होती है।',
      },
      moves: [roll('you', 3, 4, 1600, true), { by: 'you', move: { type: 'decline' }, at: 4600, tap: { sel: '.vy-b-decline' } }],
    },
    {
      chapter: 'auction', ms: 8000,
      caption: {
        en: 'Everyone can bid. Asha offers 90, you raise to 140, and Asha passes. Raipur is yours for 140.',
        hi: 'सब बोली लगा सकते हैं। आशा ने 90 बोले, आपने 140, और आशा ने छोड़ दिया। रायपुर 140 में आपका।',
      },
      moves: [
        { by: 'asha', move: { type: 'bid', amount: 90 }, at: 1400 },
        { by: 'you', move: { type: 'bid', amount: 140 }, at: 3600, tap: { sel: '.vy-bid', i: 1 } },
        { by: 'asha', move: { type: 'pass' }, at: 5600 },
      ],
    },
    {
      chapter: 'trade', ms: 8000,
      caption: {
        en: 'On your turn you can offer a trade. You offer Asha 150 coins for Patna, and Asha accepts.',
        hi: 'अपनी बारी में आप सौदा पेश कर सकते हैं। आपने पटना के बदले आशा को 150 सिक्के दिए, और आशा मान गईं।',
      },
      moves: [
        { by: 'you', move: { type: 'offer', to: 'asha', give: { sq: [], coins: 150 }, get: { sq: [6], coins: 0 } }, at: 2000, tap: { sel: '.vy-b-trade' } },
        { by: 'asha', move: { type: 'accept' }, at: 5000 },
      ],
    },
    {
      chapter: 'build', ms: 8000,
      caption: {
        en: 'Own every city of a region and their rent doubles. Then build shops evenly, and a mall after four shops.',
        hi: 'किसी क्षेत्र के सारे शहर अपने हों तो किराया दोगुना। फिर बराबर-बराबर दुकानें बनाइए, और चार दुकानों के बाद मॉल।',
      },
      tap: { sel: '.vy-b-mine' },
    },
    {
      chapter: 'build', ms: 8000,
      caption: {
        en: 'Short of coins? Sell shops or mortgage squares. In a timed game the highest net worth wins when the clock ends.',
        hi: 'सिक्के कम पड़ें तो दुकानें बेचिए या खाने गिरवी रखिए। समय वाले खेल में समय पूरा होने पर सबसे ज़्यादा संपत्ति वाला जीतता है।',
      },
      moves: [{ by: 'you', move: { type: 'end' }, at: 2400, tap: PRIMARY }],
    },
  ],
};
