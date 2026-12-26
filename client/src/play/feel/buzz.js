// Vibration that follows a board's own sound effects: wrap the `sound` a board is given and each
// effect also gives the matching short buzz (behind the Vibration setting, utils/haptics.js).
import { haptic } from '../../utils/haptics';

const KIND = {
  place: 'move', drop: 'move', move: 'move', thunk: 'move', pick: null,
  capture: 'capture', explosion: 'capture', splash: 'move', strike: null,
  check: 'alert', foul: 'alert', goal: 'line', match: 'capture', miss: 'alert'
};

export const withBuzz = (sound) => (name) => {
  sound(name);
  if (KIND[name]) haptic(KIND[name]);
};
