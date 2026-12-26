// Khel Mandi game registry (owned by the platform). Every game id the server can host, with
// loaders for its rules module and bot. A module that is missing or broken is
// skipped with a warning, so one unfinished game never takes the server or the hub down.
//
// The client does not import this file: it finds the same folders with Vite's import.meta.glob
// (client/src/play/catalog.js), so a missing game is simply absent from the bundle.
export const GAME_IDS = ['tictactoe', 'rps', 'dots', 'math', 'snakes', 'chorpolice', 'archery', 'ludo', 'chess', 'carrom', 'connect4', 'memory', 'race2048', 'wordchain', 'quiz', 'sudoku', 'checkers', 'reversi', 'gomoku', 'mancala', 'callbreak', 'rummy', 'crazy8', 'drawguess', 'seabattle', 'hangman', 'mafia', 'hearts', 'spades', 'gadha', 'bluff', 'twentynine', 'starcheckers', 'morris', 'go', 'tambola', 'rangrush', 'handcricket', 'minesweeper', 'wordsearch', 'galirunner', 'pahadidash', 'jigsaw', 'spotdiff', 'chaupar', 'backgammon', 'klondike', 'freecell', 'spider', 'pyramid', 'tripeaks', 'brainvita', 'basketball', 'penalty', 'bowling', 'darts', 'badminton', 'tabletennis', 'pool', 'minigolf', 'airhockey', 'cricket', 'vyapari', 'shabd', 'crossword', 'anagram', 'wordladder', 'antakshari', 'baghchal', 'hex', 'senapati', 'gillidanda', 'lagori', 'blockpuzzle', 'nonogram', 'kakuro', 'hanoi', 'slide15', 'lightsout', 'shogi', 'xiangqi', 'mahjong', 'secretwords', 'dontsayit', 'charades', 'truthdare', 'wouldyourather', 'bubbles', 'match3', 'snake', 'pinball', 'bricks'];

// The server loads games/<id>/server/rules.js and server/bot.js when a game has them (server-only
// data such as quiz answers lives there and is never bundled into the client: the client's globs
// only match games/*/index.js and games/*/bot.js), and games/<id>/index.js and bot.js otherwise.
async function serverFirst(id, serverFile, sharedFile) {
  try {
    return await import(`./${id}/server/${serverFile}`);
  } catch (err) {
    // Only a missing override falls back; an override that fails to load is an error.
    const missing = err?.code === 'ERR_MODULE_NOT_FOUND' && String(err.message || '').includes(`server`) && String(err.message || '').includes(serverFile);
    if (!missing) throw err;
  }
  return import(`./${id}/${sharedFile}`);
}

// Loaders per game. Seat ranges always come from the loaded module (minPlayers / maxPlayers).
export const GAMES = {
  mahjong: { id: 'mahjong', rules: () => serverFirst('mahjong', 'rules.js', 'index.js'), bot: () => serverFirst('mahjong', 'bot.js', 'bot.js') },
  blockpuzzle: { id: 'blockpuzzle', rules: () => serverFirst('blockpuzzle', 'rules.js', 'index.js'), bot: () => serverFirst('blockpuzzle', 'bot.js', 'bot.js') },
  nonogram: { id: 'nonogram', rules: () => serverFirst('nonogram', 'rules.js', 'index.js'), bot: () => serverFirst('nonogram', 'bot.js', 'bot.js') },
  kakuro: { id: 'kakuro', rules: () => serverFirst('kakuro', 'rules.js', 'index.js'), bot: () => serverFirst('kakuro', 'bot.js', 'bot.js') },
  hanoi: { id: 'hanoi', rules: () => serverFirst('hanoi', 'rules.js', 'index.js'), bot: () => serverFirst('hanoi', 'bot.js', 'bot.js') },
  slide15: { id: 'slide15', rules: () => serverFirst('slide15', 'rules.js', 'index.js'), bot: () => serverFirst('slide15', 'bot.js', 'bot.js') },
  lightsout: { id: 'lightsout', rules: () => serverFirst('lightsout', 'rules.js', 'index.js'), bot: () => serverFirst('lightsout', 'bot.js', 'bot.js') },
  gillidanda: { id: 'gillidanda', rules: () => serverFirst('gillidanda', 'rules.js', 'index.js'), bot: () => serverFirst('gillidanda', 'bot.js', 'bot.js') },
  lagori: { id: 'lagori', rules: () => serverFirst('lagori', 'rules.js', 'index.js'), bot: () => serverFirst('lagori', 'bot.js', 'bot.js') },
  brainvita: { id: 'brainvita', rules: () => serverFirst('brainvita', 'rules.js', 'index.js'), bot: () => serverFirst('brainvita', 'bot.js', 'bot.js') },
  klondike: { id: 'klondike', rules: () => serverFirst('klondike', 'rules.js', 'index.js'), bot: () => serverFirst('klondike', 'bot.js', 'bot.js') },
  freecell: { id: 'freecell', rules: () => serverFirst('freecell', 'rules.js', 'index.js'), bot: () => serverFirst('freecell', 'bot.js', 'bot.js') },
  spider: { id: 'spider', rules: () => serverFirst('spider', 'rules.js', 'index.js'), bot: () => serverFirst('spider', 'bot.js', 'bot.js') },
  pyramid: { id: 'pyramid', rules: () => serverFirst('pyramid', 'rules.js', 'index.js'), bot: () => serverFirst('pyramid', 'bot.js', 'bot.js') },
  tripeaks: { id: 'tripeaks', rules: () => serverFirst('tripeaks', 'rules.js', 'index.js'), bot: () => serverFirst('tripeaks', 'bot.js', 'bot.js') },
  jigsaw: { id: 'jigsaw', rules: () => serverFirst('jigsaw', 'rules.js', 'index.js'), bot: () => serverFirst('jigsaw', 'bot.js', 'bot.js') },
  spotdiff: { id: 'spotdiff', rules: () => serverFirst('spotdiff', 'rules.js', 'index.js'), bot: () => serverFirst('spotdiff', 'bot.js', 'bot.js') },
  tictactoe: { id: 'tictactoe', rules: () => serverFirst('tictactoe', 'rules.js', 'index.js'), bot: () => serverFirst('tictactoe', 'bot.js', 'bot.js') },
  rps: { id: 'rps', rules: () => serverFirst('rps', 'rules.js', 'index.js'), bot: () => serverFirst('rps', 'bot.js', 'bot.js') },
  dots: { id: 'dots', rules: () => serverFirst('dots', 'rules.js', 'index.js'), bot: () => serverFirst('dots', 'bot.js', 'bot.js') },
  math: { id: 'math', rules: () => serverFirst('math', 'rules.js', 'index.js'), bot: () => serverFirst('math', 'bot.js', 'bot.js') },
  snakes: { id: 'snakes', rules: () => serverFirst('snakes', 'rules.js', 'index.js'), bot: () => serverFirst('snakes', 'bot.js', 'bot.js') },
  chorpolice: { id: 'chorpolice', rules: () => serverFirst('chorpolice', 'rules.js', 'index.js'), bot: () => serverFirst('chorpolice', 'bot.js', 'bot.js') },
  archery: { id: 'archery', rules: () => serverFirst('archery', 'rules.js', 'index.js'), bot: () => serverFirst('archery', 'bot.js', 'bot.js') },
  ludo: { id: 'ludo', rules: () => serverFirst('ludo', 'rules.js', 'index.js'), bot: () => serverFirst('ludo', 'bot.js', 'bot.js') },
  chess: { id: 'chess', rules: () => serverFirst('chess', 'rules.js', 'index.js'), bot: () => serverFirst('chess', 'bot.js', 'bot.js') },
  carrom: { id: 'carrom', rules: () => serverFirst('carrom', 'rules.js', 'index.js'), bot: () => serverFirst('carrom', 'bot.js', 'bot.js') },
  connect4: { id: 'connect4', rules: () => serverFirst('connect4', 'rules.js', 'index.js'), bot: () => serverFirst('connect4', 'bot.js', 'bot.js') },
  memory: { id: 'memory', rules: () => serverFirst('memory', 'rules.js', 'index.js'), bot: () => serverFirst('memory', 'bot.js', 'bot.js') },
  race2048: { id: 'race2048', rules: () => serverFirst('race2048', 'rules.js', 'index.js'), bot: () => serverFirst('race2048', 'bot.js', 'bot.js') },
  wordchain: { id: 'wordchain', rules: () => serverFirst('wordchain', 'rules.js', 'index.js'), bot: () => serverFirst('wordchain', 'bot.js', 'bot.js') },
  quiz: { id: 'quiz', rules: () => serverFirst('quiz', 'rules.js', 'index.js'), bot: () => serverFirst('quiz', 'bot.js', 'bot.js') },
  sudoku: { id: 'sudoku', rules: () => serverFirst('sudoku', 'rules.js', 'index.js'), bot: () => serverFirst('sudoku', 'bot.js', 'bot.js') },
  checkers: { id: 'checkers', rules: () => serverFirst('checkers', 'rules.js', 'index.js'), bot: () => serverFirst('checkers', 'bot.js', 'bot.js') },
  reversi: { id: 'reversi', rules: () => serverFirst('reversi', 'rules.js', 'index.js'), bot: () => serverFirst('reversi', 'bot.js', 'bot.js') },
  gomoku: { id: 'gomoku', rules: () => serverFirst('gomoku', 'rules.js', 'index.js'), bot: () => serverFirst('gomoku', 'bot.js', 'bot.js') },
  mancala: { id: 'mancala', rules: () => serverFirst('mancala', 'rules.js', 'index.js'), bot: () => serverFirst('mancala', 'bot.js', 'bot.js') },
  hearts: { id: 'hearts', rules: () => serverFirst('hearts', 'rules.js', 'index.js'), bot: () => serverFirst('hearts', 'bot.js', 'bot.js') },
  spades: { id: 'spades', rules: () => serverFirst('spades', 'rules.js', 'index.js'), bot: () => serverFirst('spades', 'bot.js', 'bot.js') },
  callbreak: { id: 'callbreak', rules: () => serverFirst('callbreak', 'rules.js', 'index.js'), bot: () => serverFirst('callbreak', 'bot.js', 'bot.js') },
  rummy: { id: 'rummy', rules: () => serverFirst('rummy', 'rules.js', 'index.js'), bot: () => serverFirst('rummy', 'bot.js', 'bot.js') },
  crazy8: { id: 'crazy8', rules: () => serverFirst('crazy8', 'rules.js', 'index.js'), bot: () => serverFirst('crazy8', 'bot.js', 'bot.js') },
  drawguess: { id: 'drawguess', rules: () => serverFirst('drawguess', 'rules.js', 'index.js'), bot: () => serverFirst('drawguess', 'bot.js', 'bot.js') },
  seabattle: { id: 'seabattle', rules: () => serverFirst('seabattle', 'rules.js', 'index.js'), bot: () => serverFirst('seabattle', 'bot.js', 'bot.js') },
  hangman: { id: 'hangman', rules: () => serverFirst('hangman', 'rules.js', 'index.js'), bot: () => serverFirst('hangman', 'bot.js', 'bot.js') },
  mafia: { id: 'mafia', rules: () => serverFirst('mafia', 'rules.js', 'index.js'), bot: () => serverFirst('mafia', 'bot.js', 'bot.js') },
  gadha: { id: 'gadha', rules: () => serverFirst('gadha', 'rules.js', 'index.js'), bot: () => serverFirst('gadha', 'bot.js', 'bot.js') },
  bluff: { id: 'bluff', rules: () => serverFirst('bluff', 'rules.js', 'index.js'), bot: () => serverFirst('bluff', 'bot.js', 'bot.js') },
  twentynine: { id: 'twentynine', rules: () => serverFirst('twentynine', 'rules.js', 'index.js'), bot: () => serverFirst('twentynine', 'bot.js', 'bot.js') },
  starcheckers: { id: 'starcheckers', rules: () => serverFirst('starcheckers', 'rules.js', 'index.js'), bot: () => serverFirst('starcheckers', 'bot.js', 'bot.js') },
  morris: { id: 'morris', rules: () => serverFirst('morris', 'rules.js', 'index.js'), bot: () => serverFirst('morris', 'bot.js', 'bot.js') },
  go: { id: 'go', rules: () => serverFirst('go', 'rules.js', 'index.js'), bot: () => serverFirst('go', 'bot.js', 'bot.js') },
  tambola: { id: 'tambola', rules: () => serverFirst('tambola', 'rules.js', 'index.js'), bot: () => serverFirst('tambola', 'bot.js', 'bot.js') },
  rangrush: { id: 'rangrush', rules: () => serverFirst('rangrush', 'rules.js', 'index.js'), bot: () => serverFirst('rangrush', 'bot.js', 'bot.js') },
  handcricket: { id: 'handcricket', rules: () => serverFirst('handcricket', 'rules.js', 'index.js'), bot: () => serverFirst('handcricket', 'bot.js', 'bot.js') },
  minesweeper: { id: 'minesweeper', rules: () => serverFirst('minesweeper', 'rules.js', 'index.js'), bot: () => serverFirst('minesweeper', 'bot.js', 'bot.js') },
  wordsearch: { id: 'wordsearch', rules: () => serverFirst('wordsearch', 'rules.js', 'index.js'), bot: () => serverFirst('wordsearch', 'bot.js', 'bot.js') },
  galirunner: { id: 'galirunner', rules: () => serverFirst('galirunner', 'rules.js', 'index.js'), bot: () => serverFirst('galirunner', 'bot.js', 'bot.js') },
  pahadidash: { id: 'pahadidash', rules: () => serverFirst('pahadidash', 'rules.js', 'index.js'), bot: () => serverFirst('pahadidash', 'bot.js', 'bot.js') },
  bubbles: { id: 'bubbles', rules: () => serverFirst('bubbles', 'rules.js', 'index.js'), bot: () => serverFirst('bubbles', 'bot.js', 'bot.js') },
  match3: { id: 'match3', rules: () => serverFirst('match3', 'rules.js', 'index.js'), bot: () => serverFirst('match3', 'bot.js', 'bot.js') },
  snake: { id: 'snake', rules: () => serverFirst('snake', 'rules.js', 'index.js'), bot: () => serverFirst('snake', 'bot.js', 'bot.js') },
  pinball: { id: 'pinball', rules: () => serverFirst('pinball', 'rules.js', 'index.js'), bot: () => serverFirst('pinball', 'bot.js', 'bot.js') },
  bricks: { id: 'bricks', rules: () => serverFirst('bricks', 'rules.js', 'index.js'), bot: () => serverFirst('bricks', 'bot.js', 'bot.js') },
  chaupar: { id: 'chaupar', rules: () => serverFirst('chaupar', 'rules.js', 'index.js'), bot: () => serverFirst('chaupar', 'bot.js', 'bot.js') },
  backgammon: { id: 'backgammon', rules: () => serverFirst('backgammon', 'rules.js', 'index.js'), bot: () => serverFirst('backgammon', 'bot.js', 'bot.js') },
  basketball: { id: 'basketball', rules: () => serverFirst('basketball', 'rules.js', 'index.js'), bot: () => serverFirst('basketball', 'bot.js', 'bot.js') },
  penalty: { id: 'penalty', rules: () => serverFirst('penalty', 'rules.js', 'index.js'), bot: () => serverFirst('penalty', 'bot.js', 'bot.js') },
  bowling: { id: 'bowling', rules: () => serverFirst('bowling', 'rules.js', 'index.js'), bot: () => serverFirst('bowling', 'bot.js', 'bot.js') },
  darts: { id: 'darts', rules: () => serverFirst('darts', 'rules.js', 'index.js'), bot: () => serverFirst('darts', 'bot.js', 'bot.js') },
  badminton: { id: 'badminton', rules: () => serverFirst('badminton', 'rules.js', 'index.js'), bot: () => serverFirst('badminton', 'bot.js', 'bot.js') },
  tabletennis: { id: 'tabletennis', rules: () => serverFirst('tabletennis', 'rules.js', 'index.js'), bot: () => serverFirst('tabletennis', 'bot.js', 'bot.js') },
  pool: { id: 'pool', rules: () => serverFirst('pool', 'rules.js', 'index.js'), bot: () => serverFirst('pool', 'bot.js', 'bot.js') },
  minigolf: { id: 'minigolf', rules: () => serverFirst('minigolf', 'rules.js', 'index.js'), bot: () => serverFirst('minigolf', 'bot.js', 'bot.js') },
  airhockey: { id: 'airhockey', rules: () => serverFirst('airhockey', 'rules.js', 'index.js'), bot: () => serverFirst('airhockey', 'bot.js', 'bot.js') },
  cricket: { id: 'cricket', rules: () => serverFirst('cricket', 'rules.js', 'index.js'), bot: () => serverFirst('cricket', 'bot.js', 'bot.js') },
  vyapari: { id: 'vyapari', rules: () => serverFirst('vyapari', 'rules.js', 'index.js'), bot: () => serverFirst('vyapari', 'bot.js', 'bot.js') },
  shabd: { id: 'shabd', rules: () => serverFirst('shabd', 'rules.js', 'index.js'), bot: () => serverFirst('shabd', 'bot.js', 'bot.js') },
  crossword: { id: 'crossword', rules: () => serverFirst('crossword', 'rules.js', 'index.js'), bot: () => serverFirst('crossword', 'bot.js', 'bot.js') },
  anagram: { id: 'anagram', rules: () => serverFirst('anagram', 'rules.js', 'index.js'), bot: () => serverFirst('anagram', 'bot.js', 'bot.js') },
  wordladder: { id: 'wordladder', rules: () => serverFirst('wordladder', 'rules.js', 'index.js'), bot: () => serverFirst('wordladder', 'bot.js', 'bot.js') },
  antakshari: { id: 'antakshari', rules: () => serverFirst('antakshari', 'rules.js', 'index.js'), bot: () => serverFirst('antakshari', 'bot.js', 'bot.js') },
  baghchal: { id: 'baghchal', rules: () => serverFirst('baghchal', 'rules.js', 'index.js'), bot: () => serverFirst('baghchal', 'bot.js', 'bot.js') },
  hex: { id: 'hex', rules: () => serverFirst('hex', 'rules.js', 'index.js'), bot: () => serverFirst('hex', 'bot.js', 'bot.js') },
  senapati: { id: 'senapati', rules: () => serverFirst('senapati', 'rules.js', 'index.js'), bot: () => serverFirst('senapati', 'bot.js', 'bot.js') },
  shogi: { id: 'shogi', rules: () => serverFirst('shogi', 'rules.js', 'index.js'), bot: () => serverFirst('shogi', 'bot.js', 'bot.js') },
  xiangqi: { id: 'xiangqi', rules: () => serverFirst('xiangqi', 'rules.js', 'index.js'), bot: () => serverFirst('xiangqi', 'bot.js', 'bot.js') },
  secretwords: { id: 'secretwords', rules: () => serverFirst('secretwords', 'rules.js', 'index.js'), bot: () => serverFirst('secretwords', 'bot.js', 'bot.js') },
  dontsayit: { id: 'dontsayit', rules: () => serverFirst('dontsayit', 'rules.js', 'index.js'), bot: () => serverFirst('dontsayit', 'bot.js', 'bot.js') },
  charades: { id: 'charades', rules: () => serverFirst('charades', 'rules.js', 'index.js'), bot: () => serverFirst('charades', 'bot.js', 'bot.js') },
  truthdare: { id: 'truthdare', rules: () => serverFirst('truthdare', 'rules.js', 'index.js'), bot: () => serverFirst('truthdare', 'bot.js', 'bot.js') },
  wouldyourather: { id: 'wouldyourather', rules: () => serverFirst('wouldyourather', 'rules.js', 'index.js'), bot: () => serverFirst('wouldyourather', 'bot.js', 'bot.js') }
};

const REQUIRED = ['setup', 'view', 'actors', 'validate', 'apply', 'result'];

// Checks a rules module against the contract in games/README.md. Returns an error string or null.
export function checkRules(rules, id) {
  if (!rules || typeof rules !== 'object') return 'no default export';
  for (const fn of REQUIRED) if (typeof rules[fn] !== 'function') return `missing ${fn}()`;
  if (rules.id !== undefined && rules.id !== id) return `id is "${rules.id}", expected "${id}"`;
  const min = Number(rules.minPlayers);
  const max = Number(rules.maxPlayers);
  if (!Number.isInteger(min) || !Number.isInteger(max) || min < 1 || max < min || max > 50) return 'bad minPlayers/maxPlayers';
  return null;
}

// Loads every game. `extra` adds entries shaped like GAMES values (tests use it for a fake game).
// Resolves to Map(id -> { id, rules, botMove|null, minPlayers, maxPlayers }); never rejects.
export async function loadGames({ warn = console.warn, extra = [] } = {}) {
  const out = new Map();
  const entries = [...GAME_IDS.map(id => GAMES[id]), ...extra];
  await Promise.all(entries.map(async (g) => {
    let rules;
    let mod;
    try {
      mod = await g.rules();
      rules = mod.default;
    } catch (err) {
      warn(`[games] ${g.id}: rules not loaded (${err?.code || err?.message || err}); skipped`);
      return;
    }
    const bad = checkRules(rules, g.id);
    if (bad) { warn(`[games] ${g.id}: ${bad}; skipped`); return; }
    // Optional async preparation (word lists, question banks) before the first game.
    const prepare = typeof rules.prepare === 'function' ? rules.prepare : typeof mod.prepare === 'function' ? mod.prepare : null;
    if (prepare) {
      try { await prepare(); } catch (err) { warn(`[games] ${g.id}: prepare() failed (${err?.message || err}); skipped`); return; }
    }
    // Free text inside moves (a guess, a word) that the server masks like chat: an array of field
    // names, or a function (move, mask) -> move.
    const moderate = rules.moderateFields || mod.moderateFields || null;
    let botMove = null;
    let botObserve = null;
    let botForget = null;
    try {
      const bot = await g.bot();
      if (typeof bot.botMove === 'function') botMove = bot.botMove;
      // Optional: bots that remember between turns see every view (botObserve) and are told
      // when they leave a room (botForget), so their memory is freed.
      if (typeof bot.botObserve === 'function') botObserve = bot.botObserve;
      if (typeof bot.botForget === 'function') botForget = bot.botForget;
      if (!botMove) warn(`[games] ${g.id}: bot.js has no botMove; no bots for this game`);
    } catch (err) {
      warn(`[games] ${g.id}: bot not loaded (${err?.code || err?.message || err}); no bots for this game`);
    }
    out.set(g.id, { id: g.id, rules, botMove, botObserve, botForget, moderate, minPlayers: rules.minPlayers, maxPlayers: rules.maxPlayers });
  }));
  return out;
}