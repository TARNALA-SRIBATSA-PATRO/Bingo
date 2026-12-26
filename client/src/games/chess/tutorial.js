// Chess "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// A short real game (the four-move mate) shows how the pieces move, check and checkmate.
const sq = (name) => ({ sel: '.cz-sq', label: `^${name},` }); // square by its aria-label "e2, Pawn"
const drag = (from, to) => ({ ...sq(from), to: sq(to) });
const mv = (by, from, to, at) => ({ by, move: { type: 'move', from, to }, at, ...(by === 'you' ? { tap: drag(from, to) } : {}) });

export default {
  seed: 3,
  setupRng: [0.1], // setup draws once for colours: below 0.5 the first player (you) plays White
  options: { time: '5+0' },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'moves', title: { en: 'Moving pieces', hi: 'मोहरों की चाल' } },
    { id: 'attack', title: { en: 'Attack and defence', hi: 'हमला और बचाव' } },
    { id: 'mate', title: { en: 'Checkmate', hi: 'शह और मात' } },
    { id: 'rules', title: { en: 'More rules', hi: 'कुछ और नियम' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 7000,
      caption: {
        en: 'Chess is for two players, White and Black. The goal is to trap the other king so it cannot escape. That is checkmate.',
        hi: 'शतरंज दो लोगों का खेल है, सफ़ेद और काला। मकसद है सामने वाले राजा को ऐसा घेरना कि वह बच न सके। इसे शह और मात कहते हैं।',
      },
      tap: sq('e8'),
    },
    {
      chapter: 'goal', ms: 6500,
      caption: {
        en: 'You play White, at the bottom. White always moves first. Each side has a clock, so watch your time.',
        hi: 'आप सफ़ेद मोहरों से नीचे की तरफ़ से खेल रहे हैं। पहली चाल हमेशा सफ़ेद की होती है। दोनों का समय अलग चलता है, उस पर नज़र रखिए।',
      },
    },
    {
      chapter: 'moves', ms: 7000,
      caption: {
        en: 'Tap a piece, then a highlighted square, or drag it. A pawn moves straight ahead, two squares on its first move.',
        hi: 'मोहरे पर टैप करके फिर चमकते खाने पर टैप कीजिए, या खींचकर रखिए। प्यादा सीधा आगे चलता है, पहली चाल में दो खाने तक।',
      },
      moves: [mv('you', 'e2', 'e4', 2600)],
    },
    {
      chapter: 'moves', ms: 4500,
      caption: {
        en: 'Black answers the same way.',
        hi: 'काले ने भी वैसी ही चाल चली।',
      },
      moves: [mv('asha', 'e7', 'e5', 1500)],
    },
    {
      chapter: 'moves', ms: 6500,
      caption: {
        en: 'A bishop moves any distance on a diagonal. This one now aims at the square next to the black king.',
        hi: 'ऊँट तिरछा कितने भी खाने चल सकता है। यह ऊँट अब काले राजा के पास वाले खाने पर नज़र रखे है।',
      },
      moves: [mv('you', 'f1', 'c4', 2200)],
      tap: sq('f7'),
    },
    {
      chapter: 'moves', ms: 6000,
      caption: {
        en: 'A knight jumps in an L shape, two squares one way and one to the side. It can hop over other pieces.',
        hi: 'घोड़ा अंग्रेज़ी के L आकार में चलता है, दो खाने एक तरफ़ और एक बगल में। वह दूसरे मोहरों के ऊपर से कूद सकता है।',
      },
      moves: [mv('asha', 'b8', 'c6', 1600)],
    },
    {
      chapter: 'attack', ms: 7000,
      caption: {
        en: 'The queen is the strongest piece. It moves any distance straight or diagonally. Now two pieces attack f7.',
        hi: 'वज़ीर सबसे ताकतवर मोहरा है। वह सीधा या तिरछा कितने भी खाने चल सकता है। अब दो मोहरे f7 पर हमला कर रहे हैं।',
      },
      moves: [mv('you', 'd1', 'h5', 2200)],
      tap: sq('f7'),
    },
    {
      chapter: 'attack', ms: 6000,
      caption: {
        en: 'Black brings out a knight to attack the queen, but misses the real danger on f7.',
        hi: 'काले ने वज़ीर पर हमला करने के लिए घोड़ा निकाला, पर f7 पर असली खतरा नहीं देखा।',
      },
      moves: [mv('asha', 'g8', 'f6', 1600)],
    },
    {
      chapter: 'mate', ms: 8000,
      caption: {
        en: 'The queen takes on f7. A piece captures by moving onto an enemy piece. The king is in check and has no safe square. Checkmate, White wins.',
        hi: 'वज़ीर ने f7 का प्यादा मारा। किसी दुश्मन मोहरे के खाने पर जाकर उसे मारते हैं। राजा को शह है और बचने का कोई खाना नहीं। शह और मात, सफ़ेद जीता।',
      },
      moves: [mv('you', 'h5', 'f7', 2200)],
    },
    {
      chapter: 'rules', ms: 7500,
      caption: {
        en: 'Rooks move straight, the king one square any way. Castling, en passant and pawn promotion follow the standard rules.',
        hi: 'हाथी सीधा चलता है, राजा किसी भी तरफ़ एक खाना। कैसलिंग, एन पासां और प्यादे का प्रमोशन सामान्य नियमों से होते हैं।',
      },
    },
    {
      chapter: 'rules', ms: 7500,
      caption: {
        en: 'If your clock runs out you lose. Stalemate or the same position three times is a draw. You can offer a draw or resign.',
        hi: 'आपका समय खत्म हुआ तो आप हारते हैं। चाल न बचे पर शह न हो, या एक ही स्थिति तीन बार आए, तो बाज़ी बराबर। आप बराबरी का प्रस्ताव दे सकते हैं या हार मान सकते हैं।',
      },
    },
  ],
};
