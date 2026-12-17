// Rewards the server grants (server/leaderboard.js), kept on this device once received:
//   invite  someone who joined your room finished a round with you -> the Invite card theme.
// The server sends reward:invite at the end of that round; progress:sync (once per connection,
// only while something is still locked) catches a reward sent while this device was away.
export const REWARDS_EVENT = 'bingo:rewards-change';
const KEY = 'bingo_rewards_v1';

function read() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

export function hasReward(id) {
  return Boolean(read()[id]);
}

// Returns true when this call unlocked it (it was locked before).
export function grantReward(id) {
  const data = read();
  if (data[id]) return false;
  data[id] = Date.now();
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch {}
  try { window.dispatchEvent(new Event(REWARDS_EVENT)); } catch {}
  return true;
}
