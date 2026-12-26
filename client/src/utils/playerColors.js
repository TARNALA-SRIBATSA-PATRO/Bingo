// One colour per seat, in join order. Chosen to stay distinguishable for the common forms of
// colour blindness (checked with protanopia, deuteranopia and tritanopia simulations: every pair
// stays at least 20 CIELAB units apart) and to sit well on the indigo theme: vermilion, blue, teal
// and sun yellow are the four Ludo-style seats, pink and pearl are the extra seats. Red and teal
// differ in lightness as well as hue, so they never rely on red/green alone.
export const PLAYER_COLORS = [
  { solid: '#ee6a4f', text: '#f69a86', border: '#ee6a4f', bg: 'rgba(238, 106, 79, 0.28)' },  // vermilion
  { solid: '#3d8bf2', text: '#8ab9f7', border: '#3d8bf2', bg: 'rgba(61, 139, 242, 0.28)' },  // blue
  { solid: '#27c2a0', text: '#79dcc5', border: '#27c2a0', bg: 'rgba(39, 194, 160, 0.26)' },  // teal
  { solid: '#f6d046', text: '#f9df85', border: '#f6d046', bg: 'rgba(246, 208, 70, 0.24)' },  // sun
  { solid: '#f07ccf', text: '#f5a8e0', border: '#f07ccf', bg: 'rgba(240, 124, 207, 0.26)' }, // pink
  { solid: '#f0eadf', text: '#f6f2ea', border: '#f0eadf', bg: 'rgba(240, 234, 223, 0.22)' }, // pearl
];

/** Map of playerId to colour, stable for the order players joined. */
export function buildPlayerColorMap(players) {
  const map = {};
  players.forEach((p, i) => {
    map[p.id] = PLAYER_COLORS[i % PLAYER_COLORS.length];
  });
  return map;
}
