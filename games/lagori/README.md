# Lagori (Pitthu) as played in Khel Mandi

A simplified, turn-based version of the traditional courtyard game. Original rules text; no
commercial product is copied.

- 2 to 4 players in two teams by seat (seats 1 and 3 against seats 2 and 4). 1v1, 2v2, or 2v1
  with three. Bots fill empty seats like any other game.
- The court is 12 m wide and 16 m deep, with a neem tree, a well and a stack of water pots that
  the ball bounces off. Seven flat stones stand stacked in the middle.
- Rounds (2, 4 or 6; default 4). The attacking team alternates every round.

## A round

1. **Knock.** The attackers throw the cloth ball at the stack from the throw line, taking turns,
   with up to 3 throws in all. Aim and power are chosen by dragging back; a small hand shake is
   added (more with more power). A harder, squarer hit knocks more stones (1 to 7). If no throw
   touches the stack, the defenders score 1 and the round ends.
2. **Rebuild against the ball.** Moves alternate:
   - an attacker (in rotation) puts one stone back on the stack and then hides on a spot of their
     choice between 1.2 m and 5 m from the stack, clear of the walls, the obstacles, the other
     rebuilder and at least 1 m from where the ball lies. Each stone scores 1.
   - a defender (in rotation) throws the ball from where it came to rest (never from inside the
     3.5 m chalk circle around the stack: such a throw is taken from its edge). A ball that
     reaches a rebuilder still moving at 5 m/s or more is a hit: the defenders score 2 and the
     round ends. A slower ball is dodged.
   - When every knocked stone is back the attackers call "Lagori" and score 2 more.
3. Each move has a short clock (moveSeconds 6, 8 or 12; knock throws throwSeconds 10, 15 or 20).
   A timeout plays a weak random throw, or hides at a random legal spot.

The team with more points after the last round wins; equal points is a draw. If every player of a
team leaves, the other team wins.

## Physics

Top-down, fixed 1/120 s step, constant rolling deceleration (3 m/s^2), restitution off walls and
obstacles. Contacts are found with swept tests along each step (walls by plane crossing, circles
by ray-circle intersection), so the ball can never pass through a thin target between steps.
The same move and the same rng give exactly the same path; the server sends the path and clients
only animate it.
