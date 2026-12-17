// The result popup asks the game screen (which owns the replay sheet) to open the replay. Kept
// apart from ReplaySheet.jsx so the sheet itself can load on demand.
export const OPEN_REPLAY_EVENT = 'bingo:open-replay';
export function openReplay() {
  try { window.dispatchEvent(new Event(OPEN_REPLAY_EVENT)); } catch {}
}
