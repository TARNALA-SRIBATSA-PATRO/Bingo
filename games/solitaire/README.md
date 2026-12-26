# Solitaire core

Shared rules and table for the patience games (Klondike, FreeCell; next Spider, Pyramid, TriPeaks).
Everything is an original implementation of public-domain games. Card art comes from
`client/src/games/cards/CardFace.jsx`.

## Files

| File | What |
| --- | --- |
| `games/solitaire/core.js` | card helpers, seeded deals, pile machine with undo, move helpers, the race wrapper |
| `games/solitaire/bots.js` | `pace()` human-like think times, `LEVEL()`, `choose()` with slips |
| `client/src/games/solitaire/layout.js` | pure table geometry: pile and card positions, fan squeeze, hit-testing |
| `client/src/games/solitaire/SolitaireTable.jsx` | the table component: tap, double tap, drag, undo, hint, auto-finish, deal, win |
| `client/src/games/solitaire/text.js`, `meta-common.js` | en/hi strings, error texts, the race time option |
| `tools/solitaire-bench.mjs` | bot clear rates and think times; `tools/train-klondike.mjs`, `train-freecell.mjs` call it |
| `tools/solitaire-drag.pw.js` | real-pointer drag check (20+ drags) for a running game page |

## Cards and boards

Cards are strings `'AS'`, `'10H'`, `'KD'`; with two decks the second copy is `'AS#1'` (`face()` strips it).
`rank()` A=1..K=13, `suit()`, `isRed()`, `altBelow(card, onto)`, `anyBelow`, `isAltRun`, `isSuitRun`.

A board is `{ piles: { id: { c: [cards bottom..top], d: faceDownCount } }, x: {...game extras} }`.
`visibleBoard()` replaces face-down cards with `null`; every check works on that too, so the client and the
bots use the same functions as the server.

Moves change the board only through ops (`applyOp` / `undoOp`, `runOps` / `unrunOps`): `mv` move cards,
`fl` flip, `dl` deal stock to waste, `rc` recycle, `dd` deal to all columns. The undo stack stores ops.

`seededRng(n)` (mulberry32) and `dealDeck(deal, { decks, suits })`: the same deal number gives the same
deal everywhere, which is how a race gives every player the same cards.

## Writing a game: the spec

`export default makeRace(spec)` gives a full game module (see `games/README.md`): 1 to 4 players, each
with an own copy of the same deal; others see only progress (cards home, score, moves). Fields:

- `id`, `total` (cards to send home), `options` (`{ key: { values, default } }`; `time` is added: 5, 10, 15
  minutes or 0 = no limit, default 10)
- `pileIds(opts)`, `deal(number, opts)` -> board, optional `pickDeal(rng)` (FreeCell uses it to skip the
  unsolvable deals)
- `check(board, move, opts)` -> error code or null; `play(board, move, opts)` -> `{ ops, score }`
- `cleared(board)`, `clearBonus(secs)`, optional `progress(board)`, `viewX(board, opts)` (extra view fields)
- `autoPlan(board, opts)` -> moves to finish once solved, or null (use `greedyFinish`)

The wrapper handles `undo`, `auto`, `resign`, the clock, finishing (`clear`, `time`, `stopped`), results and
players leaving. Error codes the client needs a text for go in `meta-common.js` (en and hi).

## Table

```jsx
<SolitaireTable view={view} me={me} players={players} onMove={onMove} desc={DESC} spec={rules.spec}
  hint={(view) => move} text={meta.text} label="..." wasteFan={1 or 3} slotMark={(pileId) => node} />
```

`desc` places the piles: `tableau` columns (fanned down), `top: [[pileId, column]]` for the top row (stock and
waste on the left, foundations on the right), and `left` / `right` side columns used only on short
landscape felts (under 480 px tall). `waste` lists the fanned waste piles (default `['w']`, `[]` for none).
Card size comes from the width and height of the felt; tableau fans squeeze (down to the least that still
shows the top-left index) before cards shrink. Two-deck games (Spider) need nothing new: card ids are unique.

Pyramid and TriPeaks lay cards in overlapping rows rather than columns: add a pile kind to `layout.js`
(cards with their own x/y per index) and keep `keyFor` / `zoneAt` in step, plus a test in
`client/test/solitaire-layout.test.mjs`.

Interaction rules the table keeps: the press point is the card under the finger; a drag starts after 6 px;
dragged cards keep the grab offset and drop on the pile under the finger, then the pile they overlap most,
else fly back; the target pile is outlined while dragging; tap plays the best move (home first); a column
tap tries the tapped card, then its neighbours; stacking order is set on every card each layout pass, so
animations never leave a card on the wrong layer.

## Tutorials

Targets: `.sol-card[data-key="c:<card>"]` and `.sol-slot[data-pile="<id>"]`. See `client/src/games/klondike/tutorial.js`.

## Tests

`node --test games/solitaire/*.test.mjs games/klondike/*.test.mjs games/freecell/*.test.mjs` (the
directory form of `node --test` finds nothing here) and `client/test/solitaire-layout.test.mjs`.
