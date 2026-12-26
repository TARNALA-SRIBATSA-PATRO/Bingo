# Arcade games: shared model

Bubble Pop (`bubbles`), Gem Match (`match3`), Snake Trail (`snake`), Pinball (`pinball`) and
Brick Breaker (`bricks`) all use the runner model (games/runner/RESEARCH.md), generalised here:

- **Solo** play and a **same-seed race** (friends, quick match, bots), 1 to 4 players. Options
  `duration` (0/2/3/5 min) and `seed` (`random` / `daily`) come from games/arcade/rules.js; a game
  adds its own (`def.options`).
- Each device runs the game's deterministic simulation (`games/<id>/sim.js`) at a fixed 60 Hz and
  sends checkpoints `{ type: 'cp', from, to, in, s, h }` every 2 s: the input log, the score and a
  digest of the whole state. The server replays the log from its last verified state
  (`makeArcadeRules`) and refuses any mismatch; checkpoints ahead of the real clock are ignored.
- Opponents are shown from their verified checkpoints (live score list; the leader's last verified
  game is drawn while watching).
- Bots (`makeArcadeBot`) run a controller on the same seed through the same sim and send the same
  verified checkpoints, paced at real time.

## Files

```
games/arcade/core.js     hashes, seeded rnd(o) with state in the sim, daily seed, dsin/dcos,
                         digest, input log encode/decode (letter codes, optional integer argument)
games/arcade/rules.js    makeArcadeRules(def), runTo, tick, gameOptions
games/arcade/bot.js      makeArcadeBot(def, makeController, policy), autoPlay, playGame
games/arcade/suite.mjs   shared node:test suite: runSuite({ id, rules, def, makeController, botMove })
client/src/games/arcade/ArcadeBoard.jsx   shared board; the kit contract is in its header comment
client/src/games/arcade/palette.js        token colours for canvases, pieceColours(P)
client/src/games/arcade/metaShared.js     SHELL, OPTIONS, ERRORS, TEXT, withText
```

## Determinism rules for a sim

- Plain JSON state, mutated in place by `step(sim, inputs, ev)`; `sim.t += 1` first.
- Only `+ - * /`, `Math.sqrt/floor/round/abs/min/max/imul`, and `dsin/dcos` from core.js. Never
  `Math.sin/cos/atan2/pow/random`, never `Date`.
- All randomness from `rnd(sim)` (state `sim.r`) or `hash32(seed, k)`.
- Inputs are hostile: unknown codes and out-of-range arguments are ignored or clamped.
- Physics: fixed sub-steps with swept or sub-stepped collision so nothing tunnels at top speed.
