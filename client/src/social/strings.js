// Copy for the social pieces (where friends are, joining and watching them, recent players,
// head-to-head records, appear offline, removing a player). Kept apart from i18n/en.js and hi.js so
// those shared files stay untouched; the shape is the same: plain strings with {name} slots.
import { useCallback } from 'react';
import { useLang } from '../i18n';

const en = {
  playing: 'Playing {game}',
  inRoom: 'In a {game} room',
  join: 'Join',
  watch: 'Watch',
  record: 'Record',
  recordTitle: 'You and {name}',
  recordTotal: 'Won {w}, lost {l}, drew {d}',
  recordRow: '{w}-{l}-{d}',
  recordNone: 'No games together yet. Play one and it shows here.',
  recordLoading: 'Loading the record',
  recordFail: 'Could not load the record. Try again.',
  winsLabel: 'W-L-D',
  appearOffline: 'Appear offline',
  appearOfflineHint: 'Friends see you as offline and cannot see your room.',
  recentServer: 'Played with you',
  recentAgo: '{game}, {when}',
  isFriend: 'Friend',
  addFriend: 'Add friend',
  requested: 'Request sent',
  addFail: 'Could not send the request.',
  justNow: 'just now',
  minAgo: '{n} min ago',
  hourAgo: '{n} h ago',
  dayAgo: '{n} d ago',
  // Watching
  watching: 'Watching',
  watchingCode: 'Watching room {code}',
  watchers: { one: '{count} watching', other: '{count} watching' },
  watchConnecting: 'Opening the table',
  watchReadOnly: 'You are watching. Hidden cards and picks stay hidden.',
  watchWaiting: 'The game has not started yet.',
  watchEnded: 'This game has ended.',
  watchClosed: 'The room has closed.',
  watchNotFriend: 'You can watch rooms your friends are playing in.',
  watchFull: 'Too many people are watching this room.',
  watchSeated: 'You have a seat in this room.',
  watchNoRoom: 'Room not found.',
  watchFail: 'Could not open the table. Try again.',
  watchStop: 'Stop watching',
  watchTurn: '{name} to move',
  watchEveryone: 'Everyone is moving',
  winnerIs: '{name} won',
  draw: 'Draw',
  // Removing a player
  remove: 'Remove',
  removeName: 'Remove {name} from the room',
  removeConfirm: 'Remove {name}?',
  removeFail: 'Could not remove that player.',
  kicked: 'The host removed you from this room.'
};

const hi = {
  playing: '{game} खेल रहे हैं',
  inRoom: '{game} के रूम में',
  join: 'जुड़ें',
  watch: 'देखें',
  record: 'रिकॉर्ड',
  recordTitle: 'आप और {name}',
  recordTotal: '{w} जीते, {l} हारे, {d} बराबर',
  recordRow: '{w}-{l}-{d}',
  recordNone: 'अभी साथ में कोई खेल नहीं। एक खेलें, यहाँ दिखेगा।',
  recordLoading: 'रिकॉर्ड लोड हो रहा है',
  recordFail: 'रिकॉर्ड नहीं खुला। फिर कोशिश करें।',
  winsLabel: 'जीत-हार-बराबर',
  appearOffline: 'ऑफ़लाइन दिखें',
  appearOfflineHint: 'दोस्तों को आप ऑफ़लाइन दिखेंगे और आपका रूम नहीं दिखेगा।',
  recentServer: 'आपके साथ खेले',
  recentAgo: '{game}, {when}',
  isFriend: 'दोस्त',
  addFriend: 'दोस्त बनाएँ',
  requested: 'अनुरोध भेजा',
  addFail: 'अनुरोध नहीं भेजा जा सका।',
  justNow: 'अभी',
  minAgo: '{n} मिनट पहले',
  hourAgo: '{n} घंटे पहले',
  dayAgo: '{n} दिन पहले',
  watching: 'देख रहे हैं',
  watchingCode: 'रूम {code} देख रहे हैं',
  watchers: { one: '{count} देख रहा है', other: '{count} देख रहे हैं' },
  watchConnecting: 'टेबल खुल रही है',
  watchReadOnly: 'आप देख रहे हैं। छिपे पत्ते और चालें छिपी रहती हैं।',
  watchWaiting: 'खेल अभी शुरू नहीं हुआ।',
  watchEnded: 'यह खेल खत्म हो गया।',
  watchClosed: 'रूम बंद हो गया।',
  watchNotFriend: 'आप वही रूम देख सकते हैं जिनमें आपके दोस्त खेल रहे हों।',
  watchFull: 'इस रूम को बहुत लोग देख रहे हैं।',
  watchSeated: 'इस रूम में आपकी सीट है।',
  watchNoRoom: 'रूम नहीं मिला।',
  watchFail: 'टेबल नहीं खुली। फिर कोशिश करें।',
  watchStop: 'देखना बंद करें',
  watchTurn: '{name} की चाल',
  watchEveryone: 'सब चाल चल रहे हैं',
  winnerIs: '{name} जीते',
  draw: 'बराबर',
  remove: 'हटाएँ',
  removeName: '{name} को रूम से हटाएँ',
  removeConfirm: '{name} को हटाएँ?',
  removeFail: 'खिलाड़ी को हटाया नहीं जा सका।',
  kicked: 'होस्ट ने आपको इस रूम से हटा दिया।'
};

export const SOCIAL_STRINGS = { en, hi };

function fill(entry, vars) {
  if (entry && typeof entry === 'object') {
    const n = Number(vars?.count);
    entry = n === 1 ? entry.one : entry.other;
  }
  if (typeof entry !== 'string') return '';
  if (!vars) return entry;
  return entry.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined || vars[k] === null ? m : String(vars[k])));
}

export function socialText(lang, key, vars) {
  const dict = SOCIAL_STRINGS[lang] || en;
  return fill(dict[key] !== undefined ? dict[key] : en[key] !== undefined ? en[key] : key, vars);
}

export function useS() {
  const lang = useLang();
  return useCallback((key, vars) => socialText(lang, key, vars), [lang]);
}

export function agoText(s, at, now = Date.now()) {
  const m = Math.max(0, Math.round((now - at) / 60000));
  if (m < 1) return s('justNow');
  if (m < 60) return s('minAgo', { n: m });
  const h = Math.round(m / 60);
  if (h < 24) return s('hourAgo', { n: h });
  return s('dayAgo', { n: Math.round(h / 24) });
}
