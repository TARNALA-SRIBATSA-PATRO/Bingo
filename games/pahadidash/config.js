// Pahadi Dash track and speed settings for the shared runner engine (games/runner).
// Obstacle kinds: index + 1 is the cell code on the track. depth in millimetres.
// 'drop' is the open side of a rope bridge (its depth is set per row by the generator).
export default {
  id: 'pahadidash',
  salt: 0x9ad1,
  v0: 170,     // 10.2 m/s
  vmax: 400,   // 24 m/s
  rampM: 10,
  gen: { turns: true, bridges: true },
  ride: true,  // double tap: ride a mountain pony when the meter is full
  kinds: [
    { name: 'rockfall', act: 'block', depth: 1800 },
    { name: 'boulder', act: 'block', depth: 2000 },
    { name: 'logs', act: 'block', depth: 1600, hop: true }, // hop: low enough to jump as well
    { name: 'root', act: 'jump', depth: 500 },
    { name: 'gap', act: 'jump', depth: 1400 },
    { name: 'branch', act: 'slide', depth: 400 },
    { name: 'flags', act: 'slide', depth: 300 },
    { name: 'drop', act: 'fall', depth: 3000, special: 'drop' },
  ],
};
