// The computer opponent's turn in a local game: how long it waits and what it calls.
import { getBotNextMove } from './botEngine';
import { dailyBotMove } from './dailyChallenge';

// A plain bot game answers quickly. A quick-match opponent takes a person's time: 1.2 to 4 s,
// now and then longer.
export function botThinkDelay(roomData, rng = Math.random) {
  if (roomData?.disguised) {
    if (rng() < 0.12) return 4000 + Math.floor(rng() * 2500);
    // Two draws averaged: most turns land near the middle of the range.
    const t = (rng() + rng()) / 2;
    return 1200 + Math.floor(t * 2800);
  }
  // The guided practice game gives the player a moment to follow each call.
  if (roomData?.tutorial) return 1300 + Math.floor(rng() * 300);
  return 750 + Math.floor(rng() * 350);
}

export function botMoveFor(roomData, botBoard) {
  const calledNumbers = roomData?.calledNumbers || [];
  if (roomData?.daily?.key) return dailyBotMove(roomData.daily.key, botBoard, calledNumbers);
  return getBotNextMove({
    botBoard,
    calledNumbers,
    difficulty: roomData?.difficulty || 'pro',
    style: roomData?.style || null
  });
}
