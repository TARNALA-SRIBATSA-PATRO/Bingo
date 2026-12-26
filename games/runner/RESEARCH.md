# Runner games: single player and multiplayer on a turn-based server

Shared notes for Gali Runner (`galirunner`) and Pahadi Dash (`pahadidash`). Both run on one engine
in this folder. Written from a survey of how the genre usually handles solo and multiplayer play
(general knowledge of the genre, not tied to any one product); the chosen design is at the end.

## How endless runners usually do multiplayer

| Pattern | How it works | Fit for Khel Mandi |
|---|---|---|
| Ghost race on a shared seed | Everyone gets the same procedurally generated track; each phone runs alone and the others appear as ghosts drawn from their progress reports. Nobody can block anybody. | Best fit. Needs no real-time physics on the server, only progress reports, and every run can be checked by replay. |
| Live head-to-head lanes | Runners share a track and can bump or block each other; needs a 20 to 60 Hz authoritative server and lag compensation. | Poor fit: our server is turn-based (moves over Socket.IO, 8 per second limit, 2 KB per move). Phones on 3G/4G in India would see rubber-banding. |
| Async score challenge | Play alone, then send your score as a challenge; friends try to beat it later on the same seed. | Fits the platform's rematch and invite links. The same seed and replay check work; the "opponent" is just a finished ghost. |
| Daily seed leaderboard | One track per day for everyone; the board ranks the best verified distance. | Cheap and fair. A daily run is the same as a normal run with a date-derived seed. A server-side daily board is a platform feature (see "Not done here"). |
| Relay / team modes | Team members run legs in turn, or team distance is summed. | Possible later on the same engine (sum of verified distances); not needed now. |

## Fairness and anti-cheat

Endless runners are easy to cheat when the client reports its own score. What the genre does well:

- **Deterministic simulation + input log.** The run is a pure function of (track seed, timed inputs).
  The client sends its inputs; the server replays them and computes the distance and coins itself.
  A forged score, an edited input log or a modified client that ignores collisions all produce a
  replay that does not match, and the checkpoint is refused.
- **Integers only.** Positions are millimetres and speeds millimetres per tick at a fixed 60 Hz, so
  the replay gives the identical result on every phone, browser and on Node.
- **Real-time bound.** A run cannot be ahead of the wall clock: the last tick of a checkpoint must
  be within a small allowance of the time since the run started. That stops "fast-forward" runs
  (playing a 5 minute run in 10 seconds with a script). A tool-assisted perfect run played in real
  time cannot be told apart from a perfect human; the speed ramp and the room time limit cap what
  that is worth.
- **Incremental checkpoints.** Inputs travel in chunks every ~2 s. Each chunk is verified from the
  last verified state, so the server never replays a whole run at once and a cheat is refused at
  the first bad chunk. Every chunk is small (<= 2 KB, a short string such as `1aL3U`).
- **Never trust claims.** The client's distance and coins are only compared, never stored.

## Latency

Each phone runs its own run locally at 60 fps with no network on the input path, so taps never
lag. Network only carries checkpoints out and other players' checkpoints in. Ghosts are drawn at
the same moment of their run as yours (their verified history up to their latest checkpoint, then
extrapolated by the known speed curve for at most a few seconds), so a slow network makes a ghost
a little less exact but never changes anybody's result. A dropped connection keeps the run going;
the inputs are sent in one or more checkpoints when it returns.

## Bots

Bots run the same deterministic simulation on the same track and submit the same kind of verified
checkpoints, paced at real time, so they are checked exactly like people. Difficulty is a reaction
model rather than a different track: per obstacle row a chance to misread it (rising with speed)
and a timing jitter, both drawn from a hash of the bot and the row so a bot needs no memory between
moves. The hard bot's timing and coin preference are tuned offline (tools/train-runner.mjs).

## Chosen design

- **Solo**: endless run (personal best kept on the device), and a **Daily** track option that gives
  everyone the same track for the day (India time). Pause when the tab is hidden; a long pause in
  solo does not end the run.
- **Multiplayer** (friends by room code or invite, quick match, bots): live ghost race on one seed.
  Time limit option (no limit, 2, 3 or 5 minutes). The longest verified distance wins, coins break
  ties. With no limit the race ends when every run has ended, or as soon as the last runner still
  going has passed everyone else (they cannot lose any more).
- **Leaving** mid-run keeps your verified distance in the results. A player who stops sending
  checkpoints for 45 s (multiplayer) is treated as finished at the last verified point.
- **Server**: verifies every checkpoint by replay (`games/runner/rules.js`), keeps only the verified
  state, and decides the winner.
- **Generator**: every obstacle row keeps at least one lane that can be passed by running, jumping
  or sliding, the safe lane moves at most one lane per row, and rows are spaced by time at the
  current speed, so every track is always passable (tested by a perfect bot on many seeds).

## Not done here (platform work)

- A server-side daily leaderboard (best verified daily distance per player per day) would need a
  small store in server/; the verified result is already in each finished room's scores.
- Async "beat my run" challenges could reuse the same verified checkpoints as a stored ghost.
