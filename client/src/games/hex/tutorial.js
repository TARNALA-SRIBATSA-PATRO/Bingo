// Hex "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// 9 by 9 board; cell = row * 9 + col. You play red (top to bottom) and move first.
const N = 9;
// Centre of a cell as a fraction of the board box (matches client/src/games/hex/Board.jsx geometry).
const S3 = Math.sqrt(3) / 2;
const box = (() => {
  const c = [[0, 0], [N - 1, 0], [N - 1 + (N - 1) / 2, (N - 1) * S3], [(N - 1) / 2, (N - 1) * S3]];
  const cx = (c[0][0] + c[2][0]) / 2, cy = (c[0][1] + c[2][1]) / 2;
  const out = c.map(([x, y]) => { const l = Math.hypot(x - cx, y - cy); return [x + ((x - cx) / l) * 1.25, y + ((y - cy) / l) * 1.25]; });
  const xs = out.map((p) => p[0]), ys = out.map((p) => p[1]);
  const x0 = Math.min(...xs) - 0.15, y0 = Math.min(...ys) - 0.15;
  return { x0, y0, w: Math.max(...xs) + 0.15 - x0, h: Math.max(...ys) + 0.15 - y0 };
})();
const cell = (i) => { const r = Math.floor(i / N), c = i % N; return { sel: '.hx-board', x: (c + r / 2 - box.x0) / box.w, y: (r * S3 - box.y0) / box.h }; };
const you = (i, at) => ({ by: 'you', move: { type: 'place', cell: i }, at, tap: cell(i) });
const asha = (i, at) => ({ by: 'asha', move: { type: 'place', cell: i }, at });

export default {
  seed: 4,
  setupRng: [0.1],
  options: { size: 9, swap: false, turnTime: 60 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'place', title: { en: 'Placing stones', hi: 'पत्थर रखना' } },
    { id: 'bridge', title: { en: 'Bridges', hi: 'पुल' } },
    { id: 'win', title: { en: 'Joining the edges', hi: 'किनारे जोड़ना' } },
    { id: 'swap', title: { en: 'The swap rule', hi: 'अदला-बदली' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 7500,
      caption: {
        en: 'You are red and own the top and bottom edges. Asha is blue and owns left and right. Join your two edges first.',
        hi: 'आप लाल हैं, ऊपर और नीचे के किनारे आपके। आशा नीली है, बाएँ और दाएँ के किनारे उसके। पहले अपने दोनों किनारे जोड़िए।',
      },
      tap: { sel: '.hx-board', x: 0.5, y: 0.08 },
    },
    {
      chapter: 'place', ms: 7000,
      caption: {
        en: 'Take turns placing one stone on any empty hexagon. The centre is a strong start.',
        hi: 'बारी-बारी से किसी भी खाली षट्भुज पर एक पत्थर रखिए। बीच से शुरू करना अच्छा है।',
      },
      moves: [you(40, 2600), asha(39, 4800)],
    },
    {
      chapter: 'bridge', ms: 8500,
      caption: {
        en: 'A stone two rows away with two empty hexagons between is a bridge. Asha fills one, so you take the other.',
        hi: 'दो पंक्ति दूर का पत्थर, जिसके बीच दो खाली षट्भुज हों, पुल कहलाता है। आशा एक भरती है, तो आप दूसरा ले लीजिए।',
      },
      moves: [you(23, 2000), asha(31, 4200), you(32, 6400)],
    },
    {
      chapter: 'bridge', ms: 8000,
      caption: {
        en: 'Bridges let you stretch toward both edges fast. Each gap can always be closed later.',
        hi: 'पुलों से आप दोनों किनारों तक जल्दी पहुँचते हैं। हर खाली जगह बाद में भरी जा सकती है।',
      },
      moves: [asha(8, 900), you(6, 1900), asha(17, 2900), you(57, 3900), asha(26, 4900), you(74, 6000)],
    },
    {
      chapter: 'win', ms: 8000,
      caption: {
        en: 'Close the gaps and the chain joins top to bottom. Hex never ends in a draw.',
        hi: 'खाली जगहें भरिए और कड़ी ऊपर से नीचे तक जुड़ जाती है। हेक्स में कभी बराबरी नहीं होती।',
      },
      moves: [asha(35, 900), you(14, 2000), asha(44, 3100), you(48, 4200), asha(53, 5200), you(65, 6300)],
    },
    {
      chapter: 'swap', ms: 8500,
      caption: {
        en: 'With the swap rule on, the second player may take over the first stone after it is placed. So open with a fair move.',
        hi: 'अदला-बदली नियम चालू हो तो दूसरा खिलाड़ी पहला पत्थर अपना बना सकता है। इसलिए पहली चाल सोच-समझकर चलिए।',
      },
    },
  ],
};
