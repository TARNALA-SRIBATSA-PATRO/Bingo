// How the opponent in a game against the computer is shown. A quick match that found nobody
// online uses a computer opponent under a person's name (roomData.disguised); everywhere on screen
// it is that name, while stats, friends and analytics still treat the game as a bot game
// (roomData.isBot stays true).
export const BOT_ID = 'bot-opponent';

export function isDisguised(roomData) {
  return Boolean(roomData?.isBot && roomData?.disguised);
}

// True when the screen should say "bot": a bot game that is not disguised.
export function showsAsBot(roomData) {
  return Boolean(roomData?.isBot && !roomData?.disguised);
}

export function opponentName(roomData) {
  const bot = (roomData?.players || []).find(p => p.id === BOT_ID);
  return bot?.name || 'BingoBot';
}

// "Asha's card" or "The bot's card".
export function opponentCardTitle(roomData) {
  return showsAsBot(roomData) ? "The bot's card" : `${opponentName(roomData)}'s card`;
}
