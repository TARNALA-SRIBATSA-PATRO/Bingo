import { useEffect, useRef, useState } from 'react';
import { play, boardPlayedWithin } from './sound';
import { haptic } from '../../utils/haptics';

// The room shell's game feel, driven only by frame changes (no timers of its own):
// - your-turn chime + vibration + a short banner when the turn passes to you,
// - a tick each second of your last five,
// - a soft "move" sound whenever the board changes because someone else moved.
// Returns `turnFlash`: a changing key while the banner should show, else 0.
export default function useRoomFeel({ frame, me, myTurn, playing, secsLeft }) {
  const [turnFlash, setTurnFlash] = useState(0);
  const prev = useRef({ myTurn: false, round: null, view: null, actors: [], waitFrom: 0, oppMoves: 0, turnRound: null });
  const flashTimer = useRef(null);
  const solo = (frame.actors || []).length === 1;

  // Turn passes to you.
  useEffect(() => {
    const p = prev.current;
    if (myTurn && !p.myTurn) {
      play('turn');
      // Chrome refuses (and logs) vibration before the first tap on the page.
      if (!navigator.userActivation || navigator.userActivation.hasBeenActive) haptic('turn');
      const now = Date.now();
      // The banner is for turns you might miss: the first of a round, or after a real wait (two or
      // more opponent moves, or 3 s). Quick back-and-forth in a two-player game stays quiet.
      // Games where everyone moves at once never show it. The move that handed the turn over has
      // not been counted yet (that effect runs next), hence the + 1.
      const roundKey = `${frame.round}:${frame.view?.round ?? ''}`;
      const first = p.turnRound !== roundKey;
      const waited = p.waitFrom && now - p.waitFrom >= 3000;
      p.turnRound = roundKey;
      if (solo && (first || waited || p.oppMoves + 1 >= 2)) {
        setTurnFlash(now);
        clearTimeout(flashTimer.current);
        flashTimer.current = setTimeout(() => setTurnFlash(0), 1400);
      }
    }
    if (!myTurn && p.myTurn) { p.waitFrom = Date.now(); p.oppMoves = 0; }
    if (!myTurn && turnFlash) setTurnFlash(0);
    p.myTurn = myTurn;
  }, [myTurn, solo]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => clearTimeout(flashTimer.current), []);

  // Last five seconds of your turn.
  useEffect(() => {
    if (!myTurn || !playing || secsLeft === null || secsLeft === undefined) return;
    if (secsLeft >= 1 && secsLeft <= 5) play(secsLeft === 1 ? 'tickLast' : 'tick');
  }, [secsLeft, myTurn, playing]);

  // Someone else changed the board.
  useEffect(() => {
    const p = prev.current;
    const view = frame.view;
    const sameRound = p.round === frame.round;
    if (playing && sameRound && p.view && view && view !== p.view && p.actors.length > 0 && !p.actors.includes(me)) {
      // Boards that have their own sounds play them first (child effects run before ours).
      if (!boardPlayedWithin(150)) play('move');
      p.oppMoves += 1;
    }
    p.view = view;
    p.round = frame.round;
    p.actors = frame.actors || [];
  }, [frame.view, frame.round, frame.actors, playing, me]);

  return turnFlash;
}

// Result sting for one finished round: 'win' | 'loss' | 'draw'.
export function playResult(outcome) {
  play(outcome === 'win' ? 'win' : outcome === 'draw' ? 'draw' : 'lose');
  if (outcome === 'win' && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) haptic('win');
}
