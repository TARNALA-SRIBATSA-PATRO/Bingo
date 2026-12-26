# Racquet games: playable rallies on a turn-based server

Shared notes for Badminton (`badminton`) and Table Tennis (`tabletennis`). Both run on the rally
engine in this folder. Written from general knowledge of how casual mobile racquet games are built
(not tied to any one product); the chosen design is at the end.

## How mobile racquet games make rallies playable

| Technique | What it does | Used here |
|---|---|---|
| Auto-movement | The player is moved to the ball; the thumb only times and aims the stroke. Full joystick movement on a phone is hard and slow. | Yes. Distance to run is modelled as a narrower hit window instead. |
| Swipe-to-hit | A swipe during the hit window is the stroke: direction = placement, length = depth, speed = power. A tap is a soft touch. | Yes, fired as soon as the finger passes a threshold (no wait for lift). |
| Timing ring | A ring closes on the contact point, so arrival can be judged at a glance even when the 3D arc is hard to read. | Yes, on the receiver's side. |
| Timing quality, not hit/miss only | Perfect timing places the shot where aimed; early pulls it long and to one side, late short (into the net) and to the other. Aiming at the lines is a risk. | Yes, no randomness: errors come only from timing. |
| Shot types from context | Badminton: clear, drop, smash, net, lift, drive. A smash is only possible off a high ball; a weak return floats high. Table tennis: push, chop, loop, smash; spin changes what a safe return is (blocking topspin with a push floats long). | Yes. |
| Leave it | A ball that is going out can be left; if you hit it you play it. | Yes: the landing spot is shown during the flight. |

## Latency: three ways to run a rally online

| Model | Fairness on 3G/4G | Fit |
|---|---|---|
| Real-time physics at 30-60 Hz with lag compensation | Needs an authoritative tick server and rollback; a 150 ms phone gets rubber-banding and the swipe lands on a stale ball. | Poor: our server is turn-based (Socket.IO moves, frames coalesced every 100 ms). |
| Client-authoritative hits | Each phone decides its own hits; trivial to cheat. | No. |
| **Rally as moves** | Each hit is one move. The server computes the whole flight at once (landing, flight time T, window W); each phone animates it from when it arrives and reports the swipe as an offset from its own local flight start. | **Chosen.** |

Why rally-as-moves is fair: the receiver's flight clock starts when their phone gets the hit, so
their ping only delays when the rally continues, never what the swipe means. Flight times of
0.55-1.5 s hide normal network delay. Both players are judged on the same rule: offset vs T and W.

Verification on the server (`engine.js`, `apply`):
- The offset is an integer in a fixed range (`validate`).
- The phone received the flight after the server sent it, so **offset can never exceed the time
  since the hit** (plus 60 ms clock slack). A larger offset is a forged answer and loses the point.
- A move deadline at `hit + T + W + 1.5 s` turns no answer into a miss (or a won point if the ball
  was going out). Four timeouts in a row forfeit the match.
- Everything else (in/out, net, the next flight) is computed by the server from the move.

What it cannot stop: a modified client that swipes perfectly on its own (an aimbot) is as good as a
perfect human, as in every timing game. It gets no information a person does not have (the
flight is public) and still has to place shots against windows that shrink with distance.
Real-time body movement would need a different server (a tick loop per room with input buffers
and rollback); not done.

## Bots

Same rules, same verification: a bot "swipes" by answering after exactly its offset (thinkMs =
offset), measured from when the engine asked, which is never before the hit. Difficulty = timing
spread (easy 0.75 W, medium 0.42 W, hard 0.24 W), how reliably an out ball is left, and shot
choice. Shot choice is 16 actions (4 intents x 4 aims relative to the opponent) per situation
(incoming shot, high or low, deep or short). The hard bot's weights are learned by self-play hill
climbing in `tools/train-<id>.mjs` (a challenger with perturbed weights replaces the current policy
when it wins 60% of 40 matches), written to `games/<id>/policy.json`.

## Chosen rules

- Badminton singles, rally scoring: to 21 (options 15, 11), win by 2, cap 30 (21 at 15, 15 at 11),
  best of 1 or 3. The rally winner serves; even score serves from the right court, odd from the
  left, diagonally; the serve is placed in the correct court automatically, tap = short, swipe =
  high serve. Out: past the back line or a side line; into the net.
- Table tennis singles: to 11, win by 2, best of 1, 3 or 5. Serve changes every 2 points, every
  point from 10-10; the first server alternates by game.
- Doubles: not built. It would need 4 seats, a rotation of who receives and a target-player choice
  in the move; the engine is 2-seat throughout.
