import { useMemo } from 'react';
import { checkBingoLines } from '../utils/botEngine';

// The bot's card as it stood when the round ended, for BotBoardModal. Only filled in once the
// round is over: during play the bot's card stays hidden.
export default function useBotFinalCard(gameOver, roomData) {
  const botPlayer = roomData?.players?.find(p => p.id === 'bot-opponent');
  const finished = roomData?.status === 'finished';
  const board = gameOver?.botBoard || (finished ? botPlayer?.board : null) || [];
  const allCalled = gameOver?.calledNumbers || roomData?.calledNumbers || [];
  const lastMove = gameOver?.lastCalledNumber ?? (allCalled.length > 0 ? allCalled[allCalled.length - 1] : null);

  const markedCells = useMemo(() => {
    const set = new Set();
    (gameOver?.botMarkedCells || []).forEach(n => set.add(Number(n)));
    (botPlayer?.markedCells || []).forEach(n => set.add(Number(n)));
    allCalled.forEach(n => set.add(Number(n)));
    if (lastMove !== null && lastMove !== undefined) set.add(Number(lastMove));
    return Array.from(set);
  }, [gameOver?.botMarkedCells, botPlayer?.markedCells, allCalled, lastMove]);

  const bingoLines = useMemo(() => {
    if (!board || board.length !== 5) return [];
    const recalc = checkBingoLines(board, new Set(markedCells));
    return Array.from(new Set([...(gameOver?.botBingoLines || []), ...recalc]));
  }, [gameOver?.botBingoLines, board, markedCells]);

  return {
    available: Array.isArray(board) && board.length === 5,
    board,
    markedCells,
    bingoLines,
    lastMove,
    difficulty: roomData?.difficulty || 'pro'
  };
}
