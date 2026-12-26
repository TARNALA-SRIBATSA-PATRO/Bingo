# Khel Mandi game modules

Every game is a pure, dependency-free ES module. The same file runs on the server
(authoritative online rooms) and in the browser (offline bot games), so there is exactly one
copy of the rules.

```
games/
  registry.js              list of game ids (owned by the platform, not by a game)
  <id>/
    index.js               rules (default export, shape below)
    bot.js                 export function botMove(view, botId, difficulty, rng) -> { move, thinkMs }
    policy.json            learned weights / table produced by tools/train-<id>.mjs (if the bot learns)
    <id>.test.mjs          node:test suite (run: node --test games/<id>/<id>.test.mjs)
client/src/games/<id>/
    Board.jsx, Board.css   the playing surface
    meta.js                name, tagline, accent, rules text (en + hi), option labels
tools/train-<id>.mjs       offline self-play training that writes games/<id>/policy.json
```

## Rules module (games/<id>/index.js)

```js
export default {
  id: 'tictactoe',
  minPlayers: 2,
  maxPlayers: 2,
  // Room options the host can pick. Every option has a default; the engine rejects unknown values.
  options: { rounds: { values: [1, 3, 5], default: 3 } },

  setup({ players, options, rng, now }) { return state },        // players: ordered ids
  view(state, playerId) { return publicView },                    // playerId null = spectator
  actors(state) { return [ids who may move now] },               // several for simultaneous games
  validate(state, playerId, move) { return null | 'error-code' },
  apply(state, playerId, move, { rng, now }) { return newState }, // never mutates `state`
  deadline(state) { return null | ms timestamp },                 // when the engine must call onDeadline
  onDeadline(state, { rng, now }) { return newState },            // turn timeouts, round changes
  result(state) { return null | { winners: [ids], draw: bool, scores: { id: n } } },
  removePlayer(state, playerId, { rng, now }) { return newState }, // player left: game continues
                                                                   // with the rest, or ends (last one wins)
  privateActors(state) { return bool },                          // optional: true while who may move is
                                                                   // itself secret (night roles); each seat
                                                                   // is then told only about itself
  chatSecrets(state, playerId) { return [strings] },             // optional: what this player must not
                                                                   // say in room chat right now (see below)
};
```

Rules for every module:
- State is plain JSON (no classes, Maps, Dates, functions). The engine stores and sends it.
- Pure and deterministic given `rng` (a `() => number` in [0, 1)) and `now`. No Math.random,
  no Date.now inside the module.
- `view` must hide everything a player may not see (hidden choices, roles, answers). The
  engine only ever sends `view(...)` output to clients, never raw state.
- `validate` must reject anything malformed: wrong type, out of range, not your turn, game over.
  Treat every move as hostile input.
- Error codes are short kebab strings (`not-your-turn`, `cell-taken`); the client maps them to copy.

### Fair play in chat: chatSecrets (optional)

`chatSecrets(state, playerId)` returns the strings that must not appear in that player's room
chat (`g:chat`) at this moment: an answer the player can see or the server knows. Return `[]`
when nothing is secret. The engine (server/chatSecrets.js) masks every occurrence with `*` before
the message is broadcast, and refuses a whisper that contains one (`code: 'secret'`). Matching
ignores case, Latin diacritics, spaces and separators (`a p-p.l e` = `apple`), and compares Hindi
after NFC normalisation; secrets under 3 characters only match as whole words. The hook is only
called while the game is playing, must be pure and fast, and a throw is logged (chat then goes
out unmasked) rather than ending the room.

Implemented by drawguess (the word being drawn, for every player during the draw phase) and quiz
(the correct option, in the room language and in English, for everyone during a question).

## Bot (games/<id>/bot.js)

`botMove(view, botId, difficulty, rng)` gets only the bot's own `view`: a bot never sees hidden
information. `difficulty` is `'easy' | 'medium' | 'hard'`. Return `{ move, thinkMs }`; thinkMs is
how long the bot should appear to think (human-like, 400–2500 ms for turn games).

On the server every bot call runs in a worker thread (server/botPool.js, server/botWorker.js), so
a deep search never stalls other rooms. The engine waits out `thinkMs` counted from when it asked,
so compute time is part of the think time, not added to it. Consequences for bot modules:
- `botMove`, `botObserve` and `botForget` get structured-clone copies of the view, and must not
  rely on state shared with the rules module at run time (a worker loads its own copy of the
  game, runs the rules' `prepare()` first, and uses games/<id>/server/bot.js when it exists).
- All calls for one botId go to the same worker in order, so memory kept by botObserve is
  consistent. A worker can be restarted (crash, or a move over 2 s), and then that memory is lost:
  a bot must still play legally with no memory.
- A move over 2 s is replaced by `botMove(view, botId, 'easy', rng)` on the main thread, so the
  easy level must always be cheap.

"Reinforcement" bots, as with the Bingo bot (client/src/utils/botEngine.js, tools/train-bot.mjs):
the hard bot plays a policy learned by self-play in tools/train-<id>.mjs, saved to policy.json,
and measured against a baseline in the test file. Easy and medium mix in deliberate mistakes.
policy.json must stay small (under 60 KB) because the client ships it.

## Client board (client/src/games/<id>/Board.jsx)

```jsx
<Board view={view} me={playerId} players={[{ id, name, color, isBot }]}
       onMove={(move) => void} disabled={bool} lastMove={...} />
```
- Fits a fixed phone screen (360x640 up) with no page scroll, and scales up to desktop.
- Uses the app's CSS tokens (client/src/App.css :root), never hard-coded fonts; flat style;
  no emojis (draw icons as inline SVG); plain copy with no exclamation marks.
- Tap targets at least 44 px. Animations are short and respect `prefers-reduced-motion`
  and html.lite (set on low-end devices; App.css already disables animation under it).
- All player-visible text comes from meta.js (en + hi) so the language switch works.
- Action games play full screen: set `shell.immersive: true` in meta.js (ids listed in
  client/src/play/immersive.js get it by default; `false` opts out). Add `orientation:
  'landscape'` at the top level of meta.js for a sideways game; otherwise the phone is held upright. While
  playing, the room shell is hidden and only a Pause button (top left, keep that corner clear in a
  full-bleed scene) is drawn over the board. A board with its own loop should stop on the window
  event `khelo:pause` and continue on `khelo:resume`.

- Shell flags in `meta.js` (`shell: {...}`, booleans): `players`, `turnLine`, `timer` hide the room's
  player strip, turn line or clock; `portrait` keeps the upright layout; `undoInHead` puts Undo
  as an icon in the header, so a tall board keeps that row.

## New game checklist (enforced by client/test/game-checklist.test.mjs)

`npm --prefix client test` fails, naming the game and the fix, if any item is missing.
Exceptions go in that test's `ALLOW` table with a reason.

Rules and server
1. `games/<id>/index.js` follows this contract and passes `checkRules`; id added to `GAME_IDS` and `GAMES` in `games/registry.js`.
2. `games/<id>/<id>.test.mjs`: legal and hostile moves, determinism, timeouts, leaving, hidden info never in `view()`, bot speed.
3. A bot (`botMove`) for bot games and quick-match fill, with a trained `games/<id>/policy.json` written by `tools/train-<id>.mjs`.

Client
4. `client/src/games/<id>/Board.jsx`, `meta.js`, `tutorial.js` (en + hi, captions under 160 characters).
5. One line in `client/src/play/catalog.js` (`{ id, section, accent: 'var(--token)', players }`); without it the game is not playable.
6. Hub art for `<id>` in `client/src/play/GameArt.jsx`.
7. `meta.js`: name and tagline in en and hi, every `{ en, hi }` text complete, `players` matching the rules, accent a CSS token (never hex), no exclamation marks, no emojis.
8. Action sounds through `client/src/play/feel/sound.js` (`useGameSound`), directly or through a shared kit.
9. No CSS font-size under 12 px in the board's CSS (SVG text in viewBox units is exempt).

Not automated, still required: no horizontal scroll at 320-2560 px, AA contrast, 44 px tap targets where the board allows, `shell.immersive` for action games, push names come from `meta.js` automatically.
