import { useEffect } from 'react';
import { useSocket } from '../context/SocketContext';
import { useGame } from '../context/GameContext';
import { ACHIEVEMENT_EVENT, markFriendAdded, hasFriendAchievement } from '../utils/achievements';
import { getStreak, STREAK_EVENT, STREAK_MILESTONES } from '../utils/streak';
import { grantReward, hasReward } from '../utils/rewards';
import { FRIENDS_CHANGED_EVENT } from '../utils/friends';
import { queueProgressNotice, setProgressNotifier, resetProgressNotices } from '../utils/progressNotices';
import { t } from '../i18n';

const SYNC_DELAY_MS = 1500; // after presence:hello on a new connection

// App-wide progress plumbing, mounted once in App: unlock notices for achievements, streak
// milestones and the invite reward, and the reward:invite / progress:sync socket events
// (server/leaderboard.js). Renders nothing. Notices go through utils/progressNotices.js: one at a
// time, and inside the result popup while it is open instead of on top of it.
const enqueue = (text) => queueProgressNotice(text);

export default function ProgressLayer() {
  const { socket } = useSocket() || {};
  const { showNotif } = useGame() || {};
  useEffect(() => { setProgressNotifier(showNotif); }, [showNotif]);
  useEffect(() => () => { setProgressNotifier(null); resetProgressNotices(); }, []);

  // Achievements and streak milestones (device-local).
  useEffect(() => {
    const onAchievement = (e) => {
      const label = e?.detail?.label;
      if (label) enqueue(t('progress.achievement', { label }));
    };
    let lastStreak = getStreak().current;
    const onStreak = () => {
      const now = getStreak().current;
      if (now > lastStreak && STREAK_MILESTONES.some(m => m.days === now)) {
        enqueue(t('progress.streak', { count: now }));
      }
      lastStreak = now;
    };
    window.addEventListener(ACHIEVEMENT_EVENT, onAchievement);
    window.addEventListener(STREAK_EVENT, onStreak);
    return () => {
      window.removeEventListener(ACHIEVEMENT_EVENT, onAchievement);
      window.removeEventListener(STREAK_EVENT, onStreak);
    };
  }, []);

  // Server rewards and the friend achievement.
  useEffect(() => {
    if (!socket) return undefined;
    let syncTimer = null;
    const needsSync = () => !hasReward('invite') || !hasFriendAchievement();
    const sync = () => {
      clearTimeout(syncTimer);
      if (!needsSync()) return;
      syncTimer = setTimeout(() => {
        if (!socket.connected) return;
        socket.emit('progress:sync', {}, (res) => {
          if (!res || !res.success) return;
          if (res.inviteReward && grantReward('invite')) enqueue(t('progress.invite'));
          if (res.friends > 0) markFriendAdded();
        });
      }, SYNC_DELAY_MS);
    };
    const onInviteReward = () => {
      if (grantReward('invite')) enqueue(t('progress.invite'));
    };
    const onFriends = (msg = {}) => {
      if (msg.kind === 'accepted') markFriendAdded();
    };
    // Accepting a request in the Friends panel: ask the server once rather than guess.
    const onLocalFriends = () => { if (!hasFriendAchievement()) sync(); };
    socket.on('connect', sync);
    socket.on('reward:invite', onInviteReward);
    socket.on('friends:changed', onFriends);
    window.addEventListener(FRIENDS_CHANGED_EVENT, onLocalFriends);
    if (socket.connected) sync();
    return () => {
      clearTimeout(syncTimer);
      socket.off('connect', sync);
      socket.off('reward:invite', onInviteReward);
      socket.off('friends:changed', onFriends);
      window.removeEventListener(FRIENDS_CHANGED_EVENT, onLocalFriends);
    };
  }, [socket]);

  return null;
}
