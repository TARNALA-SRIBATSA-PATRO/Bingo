// Device identity. There are no accounts: each install gets a random id that stays in
// localStorage. The id is a secret shared only with the server (presence:hello); other players
// never see it. The friend code is assigned by the server on hello and cached here.
const DEVICE_KEY = 'bingo_device_id';
const CODE_KEY = 'bingo_friend_code';

let memoryId = null;

function randomId() {
  const bytes = new Uint8Array(18);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  let bin = '';
  bytes.forEach(b => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// Stable random id for this install (24 URL-safe characters).
export function getDeviceId() {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id || !/^[A-Za-z0-9_-]{16,64}$/.test(id)) {
      id = randomId();
      localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  } catch {
    if (!memoryId) memoryId = randomId();
    return memoryId;
  }
}

// The short code friends type to add you, or '' until the server has sent it once.
export function getFriendCode() {
  try { return localStorage.getItem(CODE_KEY) || ''; } catch { return ''; }
}

export function setFriendCode(code) {
  if (typeof code !== 'string' || !/^[A-Z0-9]{4,12}$/.test(code)) return;
  try { localStorage.setItem(CODE_KEY, code); } catch {}
}
