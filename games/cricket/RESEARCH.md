# Cricket: design notes

A short look at how well-liked mobile cricket games handle the core loop, and what this game takes
from it. No product's art, names, layout or branding is used; only general, widely shared ideas.

## What good mobile cricket games do

- **Batting is timing first, direction second.** The common pattern is one input when the ball
  arrives: a tap or a swipe. Timing decides contact quality; the swipe decides where the ball goes.
  Early and late contact pull or push the ball off the intended line, which players learn quickly.
- **Loft is a separate decision.** Ground and aerial shots are usually a toggle or a different
  gesture. Aerial shots score more and carry the catch risk; ground shots are safer.
- **Timing feedback is explicit.** After each ball the game says "early", "perfect" or "late", so
  the player can correct. Without it, timing games feel random.
- **Bowling is a choice plus a skill check.** Pick a delivery type and a spot on the pitch, then
  stop a moving meter: accuracy decides how close the ball lands to the target and how often it
  is a wide or a no-ball.
- **Readability.** A camera from behind the bowler shows line and length best. Where the ball went
  is made clear with a ball trail, a landing marker, a fielder reaching it and a large result
  banner. A wagon wheel at the end summarises every scoring shot.
- **Short formats.** One to five overs keep a match to a few minutes on a phone.
- **Online fairness.** Real-time timing over a network is the hard part. Games that work well do
  not compare server and client clocks; the client times the swing against the animation it is
  showing and the server checks the claim is plausible.

## Chosen design

- **Two players, one innings each** (teams can come later). Options: overs 1, 2 or 5; wickets 1,
  3 or 10. The toss is seeded and picks who bats first.
- **Each delivery is a pair of moves.** The bowler commits a delivery: kind (pace, spin, yorker,
  bouncer), line and length on a pitch map, speed, and where the accuracy needle stopped. The
  server adds seeded scatter (wider the further the needle is from the centre), decides wides and
  no-balls, and only then shows the ball. The bowler's intent is never sent to anyone.
- **Batting.** The batter's client plays the delivery: a 1.1 s run-up, then the flight
  (0.75 to 1.55 s depending on kind and speed). The batter swipes the way the ball should go;
  swipe length is power. The moment the swipe ends is the swing time, measured on the batter's
  own clock from the start of that animation, so network delay does not matter. A "Lofted" switch
  chooses aerial shots, a "Run hard" switch takes the risky extra run. No input means the ball is
  left alone.
- **Windows.** Perfect within 38 ms of arrival, good within 100 ms (early or late, ball pushed off
  line), edge zone to 190 ms (edges, skied catches), beyond that the bat misses. A yorker is hard to
  lift, a bouncer wants a pull, a good length is the hardest to hit in the air, and playing across
  the line costs contact quality.
- **Verification.** The server accepts a swing time only between 0 and arrival + 700 ms, clamps
  direction and power, and resolves the ball deterministically from (delivery, input, seeded rng):
  dot, 1-3 runs, four, six, bowled, LBW (simple rule: missed, would hit the stumps, did not pitch
  outside leg), caught (fielder reach versus hang time), run out (only when running hard), wides
  and no-balls (one extra, ball rebowled, the next ball a free hit). A modified client could still
  time perfectly; perfect timing is reachable by people too, and outcomes still depend on fielders
  and the seeded rng, so the advantage is bounded.
- **Timeouts.** The bowler has 20 s, else a plain delivery is bowled for them. The batter's window
  closes 4 s after the ball would have arrived; then an on-time defensive block is played.
- **Leaving** hands the match to the other player.
- **Bot.** Bowls from a menu valued by self-play (tools/train-cricket.mjs) for three match
  situations, with variety; bats with the trained shot for the ball it sees and a timing error that
  grows from hard to easy and with ball speed.
- **Look.** A floodlit stadium at dusk seen from behind the bowler, a pitch with crease markings,
  original layered batter and bowler, ball with seam and shadow, a trail, stumps that scatter, a
  crowd roar, a scoreboard plaque with target and required rate, a ball-by-ball over strip and a
  wagon wheel at the end. Lite mode keeps the stadium still; the ball itself always moves because
  the game is played on its timing.
