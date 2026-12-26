// Mancala (Kalah) "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// Your pits are numbered 0 to 5, starting at the end farthest from your store; seeds are sown toward your store.
const pit = (k) => ({ sel: '.mc-pit.is-mine', i: k });
const sow = (by, k, delay, finger = by === 'you') => ({
  by, move: { type: 'sow', pit: k }, at: delay, ...(finger ? { tap: pit(k) } : {}),
});

export default {
  seed: 9,
  options: { seeds: 4, turnTime: 30 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'sow', title: { en: 'Sowing seeds', hi: 'बीज बाँटना' } },
    { id: 'extra', title: { en: 'Extra turn', hi: 'एक और बारी' } },
    { id: 'capture', title: { en: 'Capturing', hi: 'पकड़ना' } },
    { id: 'end', title: { en: 'The end', hi: 'खेल का अंत' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 6500,
      caption: {
        en: 'Mancala is for two players. Collect more seeds in your store than your opponent collects in theirs.',
        hi: 'मनकला दो लोगों का खेल है। अपने भंडार में सामने वाले से ज़्यादा बीज जमा कीजिए।',
      },
    },
    {
      chapter: 'goal', ms: 7000,
      caption: {
        en: 'You own the six pits on your side and the big store at the end of your row. Every pit starts with four seeds.',
        hi: 'आपके पास अपनी तरफ़ के छह गड्ढे और कतार के आखिर में बड़ा भंडार है। हर गड्ढे में शुरू में चार बीज होते हैं।',
      },
      tap: { sel: '.mc-store.is-mine' },
    },
    {
      chapter: 'sow', ms: 8000,
      caption: {
        en: 'Tap one of your pits. Its seeds are picked up and dropped one by one into the next pits, moving around the board.',
        hi: 'अपना कोई गड्ढा चुनिए। उसके बीज उठाकर आगे के गड्ढों में एक-एक करके डाले जाते हैं, बोर्ड के चारों ओर घूमते हुए।',
      },
      moves: [sow('you', 0, 3600)],
    },
    {
      chapter: 'sow', ms: 6000,
      caption: {
        en: 'Seeds pass through your store but skip your opponent store. Asha now sows from her side.',
        hi: 'बीज आपके भंडार में तो गिरते हैं, पर सामने वाले के भंडार को छोड़ दिए जाते हैं। अब आशा अपनी तरफ़ से बीज बाँटती है।',
      },
      moves: [sow('asha', 3, 1800)],
    },
    {
      chapter: 'extra', ms: 8000,
      caption: {
        en: 'If your last seed lands in your own store, you get another turn. The second pit, counting from the end farthest from your store, ends exactly there.',
        hi: 'अगर आपका आखिरी बीज आपके अपने भंडार में गिरे तो आपको एक और बारी मिलती है। भंडार से सबसे दूर वाले छोर से दूसरा गड्ढा ठीक वहीं खत्म होता है।',
      },
      moves: [sow('you', 1, 3600)],
    },
    {
      chapter: 'capture', ms: 9500,
      caption: {
        en: 'If your last seed lands in an empty pit of yours, you capture it together with all seeds in the pit straight across. They all go to your store.',
        hi: 'आपका आखिरी बीज आपके खाली गड्ढे में गिरे तो आप उसे और सामने वाले गड्ढे के सारे बीज पकड़ लेते हैं। सब आपके भंडार में चले जाते हैं।',
      },
      moves: [sow('you', 0, 4200)],
    },
    {
      chapter: 'end', ms: 8500,
      caption: {
        en: 'The game ends when all pits on one side are empty. The other side keeps its remaining seeds, and the bigger store wins.',
        hi: 'किसी एक तरफ़ के सारे गड्ढे खाली होते ही खेल खत्म हो जाता है। दूसरी तरफ़ के बचे बीज उसके भंडार में जाते हैं और बड़ा भंडार जीतता है।',
      },
    },
    {
      chapter: 'end', ms: 6000,
      caption: {
        en: 'Turns are quick here. If the timer runs out, a random pit is played for you.',
        hi: 'यहाँ बारी जल्दी बदलती है। समय खत्म होने पर आपकी जगह कोई भी गड्ढा चल दिया जाता है।',
      },
    },
  ],
};
