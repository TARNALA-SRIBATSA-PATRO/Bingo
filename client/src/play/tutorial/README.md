# Game tutorials ("how to play" videos)

Every game can have a short tutorial that looks and feels like a video but is not a video file:
the player mounts the game's **real `Board`**, replays a **script** through the game's **real rules
module** (`games/<id>/index.js`: `setup` → `validate` + `apply` → `view`), and shows timed
captions in English and Hindi, with an optional voice-over from the browser's own speech engine.
Because the moves go through the real rules, the demo can never show something the game does not
allow, and a rules change that breaks the script fails `client/test/tutorials.test.mjs`.

```
client/src/games/<id>/tutorial.js     the script for one game (this is what you write)
client/src/play/tutorial/
  script.js        pure engine: timeline, replay through the rules, lint (also used by the test)
  speech.js        Web Speech helper: voice choice (en-IN > en-GB > en-US > en; hi-IN for Hindi),
                   cancel on pause/close, rate follows speed; no voice -> captions only
  TutorialPlayer.jsx/.css   the "video" (stage, finger, captions, scrub bar, controls)
  TutorialSheet.jsx         full-screen sheet (large panel on desktop) that loads game + script
  load.js          import.meta.glob of every games/*/tutorial.js (each its own lazy chunk)
  copy.js          the player's own words (en + hi)
  index.js         public entry: TutorialButton, TutorialSheet (lazy), openTutorial, hasTutorial
```

A game with no `tutorial.js` simply has no tutorial button; nothing else changes.

## Writing a script: `client/src/games/<id>/tutorial.js`

```js
export default {
  seed: 11,                     // seeds the rng used by setup/apply, so the video is identical every time
  setupRng: [0.1],              // optional: raw rng values setup() reads first (e.g. chess colours)
  options: { rounds: 1 },       // room options passed to rules.setup (must be valid values)
  players: [                    // ids are passed to setup in this order; names shown on the board
    { id: 'you',  name: { en: 'You',  hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',                    // whose seat the board shows; or (firstState) => id
  chapters: [                   // 4 to 8; shown as dots on the scrub bar and as "Part n of N"
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    ...
  ],
  steps: [ Step, ... ],         // total length 30 to 100 s (aim for 45 to 90 s)
};
```

### Step

```js
{
  chapter: 'goal',              // id from chapters; a new id starts that chapter at this step
  ms: 6500,                     // length of the step at 1x, at least 1500. The player also waits for
                                // the voice to finish the caption, so ~13 characters per second of ms
                                // (English) is a good budget; Hindi speech is a little slower.
  caption: { en: '...', hi: '...' },   // required, both languages, plain copy, max 160 characters,
                                       // no exclamation marks, no emojis; hi in natural Devanagari
  moves: [ Move, ... ],         // optional: played in order during the step
  tap: Target,                  // optional: point at something with no move (e.g. the roll button)
  reset: true,                  // optional: start a fresh game (rules.setup again) at this step
}
```

### Move

```js
{
  by: 'you',                    // player id; omit to use the only current actor (rules.actors(state)[0])
  move: { cell: 4 },            // exactly what the Board would send with onMove; checked with
                                // rules.validate, which must return null, then rules.apply
  rng: [die(6)],                // optional: rng values the rules read first for this move (dice, deals)
  at: 1800,                     // optional: ms into the step when the move lands
                                // (default 1400, then +1100 per further move)
  tap: Target,                  // optional: the finger shows here 900 ms before `at` and presses
}
// or { tick: true, at } to call rules.onDeadline (round breaks, timers, reveal phases)
```

Helpers from `client/src/play/tutorial/script.js`: `die(n)` is the rng value that makes a six-sided
die (`1 + floor(r * 6)`) show `n`; `pick(i, n)` the value that picks index `i` of `n` with
`floor(r * n)`. Read the game's rules module to see how it uses `rng` before scripting it.

### Target (where the finger points)

Plain data, looked up inside the live board after each render:

```js
{ sel: '.ttt-cell', i: 4 }                    // the 5th element matching the selector
{ sel: '.cz-sq', label: '^e2,' }              // first match whose aria-label (or text) fits the regex
{ sel: '.ludo-board', x: 0.5, y: 0.25 }       // a point inside the element, as fractions of its box
{ sel: '.cz-sq', label: '^e2,', to: { sel: '.cz-sq', label: '^e4,' } }   // a drag from -> to
```

Use the board's own class names and aria-labels (they are stable and language-neutral when you match
digits or square names). If a target is not on screen at that moment, the finger simply hides.

### How the player plays it

- The board is the real `Board` with `me`, `players`, `view = rules.view(state, me)`, `actors`,
  `deadline`, `result`, `lastMove = view.lastMove`; it is `inert` (no taps, no focus), so it looks
  live (your turn, legal highlights) but cannot be played. Timers on the board run from the real
  clock, so keep steps on your turn shorter than the game's turn time.
- Moves land at their `at`; the board's own animations play. Seeking jumps to the start of a step
  and replays the rules from the start (cheap and always consistent).
- Captions are always on. Voice-over speaks each caption when the step starts, in the chosen
  language; speed 1.5x shortens steps and raises the speech rate. Mute is remembered
  (`localStorage['khelo_tutorial_v1']`). Without a voice for the language: captions only, with a
  one-line note; nothing ever waits on speech that cannot happen.
- `prefers-reduced-motion` or `html.lite`: slide mode. Each step shows its final position at once,
  the finger stays still on the step's last target, and steps advance like slides.
- The board is sized by its own CSS as in the room; if it still comes out bigger than the stage, it
  is scaled down to fit, so there is never a scroll at 360x640 or on desktop.

## Complete example: `client/src/games/tictactoe/tutorial.js`

This is the whole file; it passes the test (69 s, 5 chapters, every move legal).

```js
// Tic Tac Toe "how to play" video, replayed through the real rules (see client/src/play/tutorial/README.md).
// Squares are numbered 0..8, left to right, top to bottom.
const cell = (i) => ({ sel: '.ttt-cell', i });

export default {
  seed: 11,
  options: { rounds: 1 },
  players: [
    { id: 'you', name: { en: 'You', hi: 'आप' } },
    { id: 'asha', name: { en: 'Asha', hi: 'आशा' }, isBot: true },
  ],
  me: 'you',
  chapters: [
    { id: 'goal', title: { en: 'The goal', hi: 'खेल का मकसद' } },
    { id: 'turn', title: { en: 'Taking turns', hi: 'बारी-बारी से चाल' } },
    { id: 'block', title: { en: 'Blocking', hi: 'रोकना' } },
    { id: 'win', title: { en: 'Winning', hi: 'जीत' } },
    { id: 'match', title: { en: 'Rounds and time', hi: 'राउंड और समय' } },
  ],
  steps: [
    {
      chapter: 'goal', ms: 6500,
      caption: {
        en: 'Tic Tac Toe is for two players. Get three of your marks in a row before your opponent does.',
        hi: 'टिक टैक टो दो लोगों का खेल है। सामने वाले से पहले अपने तीन निशान एक सीध में लगाइए।',
      },
    },
    {
      chapter: 'goal', ms: 6000,
      caption: {
        en: 'The board is a 3 by 3 grid. You play X, and X always moves first.',
        hi: 'बोर्ड में 3 गुणा 3 के खाने हैं। आप X हैं, और पहली चाल हमेशा X की होती है।',
      },
      tap: { sel: '.ttt-board', x: 0.5, y: 0.5 },
    },
    {
      chapter: 'turn', ms: 6500,
      caption: {
        en: 'Tap any empty square to place your mark. The centre is a strong start.',
        hi: 'किसी भी खाली खाने पर टैप करके अपना निशान लगाइए। बीच का खाना अच्छी शुरुआत है।',
      },
      moves: [{ by: 'you', move: { cell: 4 }, tap: cell(4), at: 2400 }],
    },
    {
      chapter: 'turn', ms: 5500,
      caption: {
        en: 'Then your opponent places an O. Turns go back and forth until the round ends.',
        hi: 'फिर सामने वाला O लगाता है। राउंड खत्म होने तक बारी-बारी से चालें चलती हैं।',
      },
      moves: [{ by: 'asha', move: { cell: 1 }, at: 1800 }],
    },
    {
      chapter: 'block', ms: 6500,
      caption: {
        en: 'X takes a corner. Now X has two in a line through the centre and needs only the far corner.',
        hi: 'X ने कोना लिया। अब बीच से होकर X के दो निशान एक सीध में हैं, बस सामने वाला कोना बाकी है।',
      },
      moves: [{ by: 'you', move: { cell: 0 }, tap: cell(0), at: 1800 }],
      tap: cell(8),
    },
    {
      chapter: 'block', ms: 6000,
      caption: {
        en: 'Asha blocks by taking that corner. Always look for two in a row, yours and theirs.',
        hi: 'आशा ने वह कोना लेकर रास्ता रोक दिया। हमेशा देखिए कि किसके दो निशान एक सीध में हैं, आपके या उनके।',
      },
      moves: [{ by: 'asha', move: { cell: 8 }, at: 1600 }],
    },
    {
      chapter: 'win', ms: 7000,
      caption: {
        en: 'X now makes two threats at once, down the left side and across the diagonal. Only one can be blocked.',
        hi: 'अब X ने एक साथ दो खतरे बना दिए, बाईं ओर नीचे की तरफ़ और तिरछी लाइन में। सामने वाला एक ही रोक सकता है।',
      },
      moves: [{ by: 'you', move: { cell: 6 }, tap: cell(6), at: 1800 }],
    },
    {
      chapter: 'win', ms: 5000,
      caption: {
        en: 'Asha blocks the left side.',
        hi: 'आशा ने बाईं ओर वाली लाइन रोक दी।',
      },
      moves: [{ by: 'asha', move: { cell: 3 }, at: 1500 }],
    },
    {
      chapter: 'win', ms: 6500,
      caption: {
        en: 'X takes the last corner of the diagonal. Three in a row wins the round.',
        hi: 'X ने तिरछी लाइन का आखिरी कोना ले लिया। एक सीध में तीन निशान, और राउंड आपका।',
      },
      moves: [{ by: 'you', move: { cell: 2 }, tap: cell(2), at: 1800 }],
    },
    {
      chapter: 'match', ms: 8000,
      caption: {
        en: 'A full grid with no line is a draw. In a longer match the first move swaps each round, and most rounds won takes the match.',
        hi: 'सारे खाने भर जाएँ और कोई लाइन न बने तो राउंड बराबर। लंबे मैच में हर राउंड पहली चाल बदलती है, ज़्यादा राउंड जीतने वाला मैच जीतता है।',
      },
    },
    {
      chapter: 'match', ms: 5500,
      caption: {
        en: 'Watch the timer. If your time runs out, a random empty square is filled for you.',
        hi: 'समय पर नज़र रखिए। समय खत्म होने पर आपकी जगह कोई भी खाली खाना भर दिया जाता है।',
      },
    },
  ],
};
```

The other references: `ludo` (dice through
`rng: [die(n)]`, auto moves, extra rolls, the third-six forfeit, a capture) and `chess`
(`setupRng` for colours, drag targets, a real four-move checkmate).

## Checklist for a new script

1. Read `games/<id>/index.js` (moves, options, how `rng` is used) and `client/src/games/<id>/Board.jsx`
   (class names and aria-labels for targets).
2. 4 to 8 chapters: the goal, setup, a turn, special rules, how to win. 30 to 100 s in total.
3. Plain copy, short sentences, no exclamation marks or emojis; Hindi in natural, spoken Devanagari
   (not a word-for-word translation). Refer to bot players by name, not by pronoun.
4. Hidden-information games: the board shows `view(state, me)` only, so script from `me`'s seat.
   Simultaneous games: give `by` on every move.
5. Run `node --import ./test/register.mjs --test test/tutorials.test.mjs` from `client/`. It checks
   every move is legal, captions exist in both languages and the length is in range.
6. Watch it once at 360x640 and on desktop, in English and Hindi.
