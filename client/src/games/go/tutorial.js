// Go "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// A 9 by 9 board; points are numbered row * 9 + column from the top left. You play Black and move first.
const N = 9;
const pt = (r, c) => r * N + c;
const at = (r, c) => ({ sel: '.go-svg', x: (c + 0.5) / N, y: (r + 0.5) / N });
const put = (by, r, c, delay, finger = by === 'you') => ({
  by, move: { type: 'play', at: pt(r, c) }, at: delay, ...(finger ? { tap: at(r, c) } : {}),
});
// Several moves in one step, `gap` ms apart, starting at `from`.
const run = (list, from, gap) => list.map(([by, r, c], i) => put(by, r, c, from + i * gap, false));

export default {
  seed: 3,
  options: { size: 9, turnTime: 60 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'turn', title: { en: 'Placing stones', hi: 'गोटी रखना' } },
    { id: 'capture', title: { en: 'Capturing', hi: 'पकड़ना' } },
    { id: 'walls', title: { en: 'Building walls', hi: 'दीवार बनाना' } },
    { id: 'count', title: { en: 'Passing and counting', hi: 'पास और गिनती' } },
    { id: 'rules', title: { en: 'Ko and time', hi: 'को और समय' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 6500,
      caption: {
        en: 'Go is for two players. Surround more of the board than your opponent to win.',
        hi: 'गो दो लोगों का खेल है। जीतने के लिए विरोधी से ज़्यादा बोर्ड को घेरिए।',
      },
    },
    {
      chapter: 'goal', ms: 6500,
      caption: {
        en: 'Stones go on the crossings of the lines. You play Black and move first.',
        hi: 'गोटियाँ लाइनों के कटाव पर रखी जाती हैं। आप काले हैं और पहली चाल आपकी है।',
      },
      tap: { sel: '.go-svg', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'turn', ms: 6000,
      caption: {
        en: 'Tap an empty crossing to place a stone. Asha places a white stone right next to it.',
        hi: 'किसी खाली कटाव को छूकर गोटी रखिए। आशा ठीक बगल में सफ़ेद गोटी रखती है।',
      },
      moves: [put('you', 2, 2, 2200), put('asha', 2, 3, 4000)],
    },
    {
      chapter: 'capture', ms: 7000,
      caption: {
        en: 'The empty crossings next to a stone are its liberties. Take them away one by one.',
        hi: 'गोटी के पास वाले खाली कटाव उसकी साँसें हैं। इन्हें एक-एक करके बंद कीजिए।',
      },
      moves: [put('you', 1, 3, 2200), put('asha', 6, 5, 4000)],
    },
    {
      chapter: 'capture', ms: 6000,
      caption: {
        en: 'Now the white stone has one liberty left. That is called atari.',
        hi: 'अब सफ़ेद गोटी की सिर्फ़ एक साँस बची है। इसे अटारी कहते हैं।',
      },
      moves: [put('you', 3, 3, 2200), put('asha', 5, 5, 4000)],
    },
    {
      chapter: 'capture', ms: 6000,
      caption: {
        en: 'Fill the last liberty and the stone is captured and taken off the board.',
        hi: 'आख़िरी साँस बंद कीजिए, गोटी पकड़ी जाती है और बोर्ड से हट जाती है।',
      },
      moves: [put('you', 2, 4, 2400), put('asha', 2, 5, 4300)],
    },
    {
      chapter: 'walls', ms: 8000,
      caption: {
        en: 'Both players build walls. The area behind your wall becomes your territory.',
        hi: 'दोनों खिलाड़ी दीवार बनाते हैं। आपकी दीवार के पीछे वाली जगह आपका इलाका बनती है।',
      },
      moves: run([
        ['you', 0, 4], ['asha', 0, 5], ['you', 1, 4], ['asha', 1, 5],
        ['you', 3, 4], ['asha', 3, 5], ['you', 4, 4], ['asha', 4, 5],
      ], 1200, 750),
    },
    {
      chapter: 'walls', ms: 8000,
      caption: {
        en: 'Asha drops a lone stone into your area. It has no room to make a living group.',
        hi: 'आशा आपके इलाके में एक अकेली गोटी रखती है। उसके पास ज़िंदा समूह बनाने की जगह नहीं है।',
      },
      moves: run([
        ['you', 5, 4], ['asha', 7, 5], ['you', 6, 4], ['asha', 8, 5],
        ['you', 7, 4], ['asha', 6, 1], ['you', 8, 4],
      ], 900, 750),
    },
    {
      chapter: 'count', ms: 7500,
      caption: {
        en: 'When nothing is left to gain, pass. Asha passes, then you pass too. Two passes in a row start the count.',
        hi: 'जब कुछ हासिल करने को न बचे तो पास कीजिए। आशा पास करती है, फिर आप भी। लगातार दो पास से गिनती शुरू होती है।',
      },
      moves: [
        { by: 'asha', move: { type: 'pass' }, at: 2000 },
        { by: 'you', move: { type: 'pass' }, at: 4400, tap: { sel: '.go-pass' } },
      ],
    },
    {
      chapter: 'count', ms: 8000,
      caption: {
        en: 'Stones that cannot live are marked dead with a cross. Tap a group to change its mark.',
        hi: 'जो गोटियाँ बच नहीं सकतीं उन पर क्रॉस लगता है। निशान बदलने के लिए समूह को छुएँ।',
      },
      tap: at(6, 1),
    },
    {
      chapter: 'count', ms: 9000,
      caption: {
        en: 'Your score is your stones plus the points you surround. White gets 7.5 extra. Both accept and you win.',
        hi: 'आपका स्कोर आपकी गोटियाँ और घिरे हुए कटाव हैं। सफ़ेद को 7.5 अंक ज़्यादा मिलते हैं। दोनों मंज़ूर करें, आप जीते।',
      },
      moves: [
        { by: 'you', move: { type: 'accept' }, at: 2600, tap: { sel: '.go-accept' } },
        { by: 'asha', move: { type: 'accept' }, at: 4200 },
      ],
    },
    {
      chapter: 'rules', ms: 8000,
      caption: {
        en: 'You may not repeat an earlier position, so a ko cannot be taken straight back. Play elsewhere first.',
        hi: 'पहले वाली स्थिति दोहराई नहीं जा सकती, इसलिए को तुरंत वापस नहीं लिया जा सकता। पहले कहीं और खेलिए।',
      },
    },
    {
      chapter: 'rules', ms: 6500,
      caption: {
        en: 'If your time runs out you pass. Three missed turns in a row lose the game.',
        hi: 'समय खत्म होने पर आपकी बारी पास हो जाती है। लगातार तीन बारी छूटने पर हार होती है।',
      },
    },
  ],
};
