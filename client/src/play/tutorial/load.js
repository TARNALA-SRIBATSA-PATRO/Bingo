// Finds each game's tutorial script (client/src/games/<id>/tutorial.js); every script is its own
// lazy chunk, loaded only when its tutorial is opened.
const scripts = import.meta.glob('../../games/*/tutorial.js');
const key = (id) => `../../games/${id}/tutorial.js`;

export function hasTutorial(id) {
  return typeof id === 'string' && /^[a-z0-9]{2,20}$/.test(id) && Boolean(scripts[key(id)]);
}

export function loadTutorial(id) {
  if (!hasTutorial(id)) return Promise.reject(new Error('no-tutorial'));
  return scripts[key(id)]().then((m) => m.default || m.tutorial);
}
