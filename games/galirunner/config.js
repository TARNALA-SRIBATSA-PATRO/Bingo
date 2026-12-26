// Gali Runner (a village lane) track and speed settings for the shared runner engine (games/runner).
// Obstacle kinds: index + 1 is the cell code on the track. depth in millimetres.
export default {
  id: 'galirunner',
  salt: 0x6a11,
  v0: 180,     // 10.8 m/s
  vmax: 420,   // 25.2 m/s
  rampM: 10,   // +1 mm per tick every 10 m
  gen: { turns: false, bridges: false },
  ride: true,  // double tap: ride a bicycle when the meter is full
  diamonds: true, // a rare diamond on the track, about one every 600-900 m
  chaser: true,   // the farmer whose mango you took gives chase (closes in when you stumble)
  kinds: [
    { name: 'cart', act: 'block', depth: 1800 },
    { name: 'cow', act: 'block', depth: 2200, hop: true },   // hop: low enough to jump as well
    { name: 'cycle', act: 'block', depth: 1700, hop: true },
    { name: 'haybale', act: 'jump', depth: 900 },
    { name: 'puddle', act: 'slip', depth: 1300 },
    { name: 'rope', act: 'slide', depth: 300 },
    { name: 'laundry', act: 'slide', depth: 400 },
  ],
};
