import { useEffect, useRef } from 'react';
import { recordRound } from '../utils/stats';
import { haptic } from '../utils/haptics';

function sizeOf(v) {
  if (!v) return 0;
  if (v instanceof Set) return v.size;
  if (Array.isArray(v)) return new Set(v).size;
  return 0;
}

// What a finished round means for this player: 'win' | 'loss' | 'draw'.
function resultFor(gameOver, myId) {
  if (gameOver.draw) return 'draw';
  const winners = gameOver.winners || [];
  if (winners.some(w => w.id === myId)) return winners.length > 1 ? 'draw' : 'win';
  return 'loss';
}

function modeFor(room) {
  return room?.isBot ? `bot-${room.difficulty || 'pro'}` : 'multiplayer';
}

// Called once from GameProvider. Records each finished round in the device-local stats
// (utils/stats.js) and plays the haptics for your turn, a mark, a line and a bingo.
// The room and seat on screen right now, for recordLeftRound (called from inside a callback that
// may hold an older room).
const latest = { roomData: null, myId: null };

export default function useGameFeedback({ roomData, gameOver, myId, isMyTurn, myPlayer }) {
  useEffect(() => { latest.roomData = roomData; latest.myId = myId; }, [roomData, myId]);

  // Stats: record a round once the room says it is finished and the result is known.
  useEffect(() => {
    if (!gameOver || !roomData || roomData.status !== 'finished' || !myId) return;
    // The guided practice game is not counted (stats, streak, achievements all read these rounds).
    if (roomData.tutorial) return;
    // A seat that joined after the round started has no card in it; nothing to record.
    if (!myPlayer || !Array.isArray(myPlayer.board) || myPlayer.board.length === 0) {
      if (!roomData.isBot) return;
    }
    const result = resultFor(gameOver, myId);
    recordRound({
      key: `${roomData.id}:${roomData.currentGameIndex || 1}`,
      result,
      mode: modeFor(roomData),
      calls: (roomData.calledNumbers || []).length || null,
      lines: sizeOf(myPlayer?.bingoLines),
      gameMode: roomData.settings?.mode || null,
      host: !roomData.isBot && roomData.creatorId === myId,
      daily: Boolean(roomData.daily?.key)
    });
    if (result === 'win') haptic('win');
  }, [gameOver, roomData, myId, myPlayer]);

  // Haptics during play: compare with what was on screen a moment ago.
  const prev = useRef({ roomId: null, turn: false, marks: 0, lines: 0 });
  useEffect(() => {
    const p = prev.current;
    const roomId = roomData?.id || null;
    const marks = sizeOf(myPlayer?.markedCells);
    const lines = sizeOf(myPlayer?.bingoLines);
    const playing = roomData?.status === 'playing';
    if (roomId === p.roomId && playing) {
      if (lines > p.lines && lines < 5) haptic('line');
      else if (isMyTurn && !p.turn) haptic('turn');
      else if (marks > p.marks) haptic('mark');
    }
    prev.current = { roomId, turn: Boolean(isMyTurn), marks, lines };
  }, [roomData?.id, roomData?.status, isMyTurn, myPlayer?.markedCells, myPlayer?.bingoLines]);
}

// A player who leaves a round that is still running: counted as 'left'.
export function recordLeftRound() {
  const { roomData, myId } = latest;
  if (!roomData || roomData.status !== 'playing' || roomData.tutorial) return;
  // Only a round this player was dealt into counts.
  if (!roomData.isBot && !(roomData.turnOrder || []).includes(myId)) return;
  recordRound({
    key: `${roomData.id}:${roomData.currentGameIndex || 1}`,
    result: 'left',
    mode: modeFor(roomData),
    calls: (roomData.calledNumbers || []).length || null
  });
}
