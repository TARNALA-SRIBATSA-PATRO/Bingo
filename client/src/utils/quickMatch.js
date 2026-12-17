// Quick match settings and the computer opponent used when nobody else is online.
// The queue itself lives on the server (server/matchmaking.js); see hooks/useQuickMatch.js.
import { pickBotName } from './botNames';
import { BOT_STYLES } from './botEngine';

// How long the search runs before a computer opponent takes the seat. The server matches two or
// three waiting players after 8 s, so this leaves room for a late arrival.
export const QUICK_MATCH_FALLBACK_MS = 12000;

const CODE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

// What a room code looks like, for the top bar of a game against the computer opponent.
export function fakeRoomCode(rng = Math.random) {
  let code = '';
  for (let i = 0; i < 6; i++) code += CODE_CHARS[Math.floor(rng() * CODE_CHARS.length)];
  return code;
}

// Mostly middle strength, sometimes easier or harder, like a mix of real players.
function pickDifficulty(rng) {
  const r = rng();
  if (r < 0.15) return 'beginner';
  if (r < 0.8) return 'intermediate';
  return 'pro';
}

// { name, difficulty, style, displayCode } for a computer opponent shown under a person's name.
export function makeQuickMatchOpponent(playerName, rng = Math.random) {
  return {
    name: pickBotName(playerName, rng),
    difficulty: pickDifficulty(rng),
    style: BOT_STYLES[Math.floor(rng() * BOT_STYLES.length)].id,
    displayCode: fakeRoomCode(rng)
  };
}

// Which match:found seats this tab took. useQuickMatch claims the one it accepts; GameContext hands
// back any other one (a match made just as the search ended, or after the lobby closed), so the
// other players are never left waiting for a seat nobody is in.
const claimedMatches = new Set();

function matchKey(match) {
  return `${match?.roomId || ''}:${match?.playerId || ''}`;
}

export function claimQuickMatch(match) {
  claimedMatches.add(matchKey(match));
  if (claimedMatches.size > 20) claimedMatches.delete(claimedMatches.values().next().value);
}

export function isQuickMatchClaimed(match) {
  return claimedMatches.has(matchKey(match));
}
