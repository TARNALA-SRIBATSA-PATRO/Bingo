// App-wide, renders only the level-up celebration: refreshes progress after a game, reports Bingo
// rounds, and tells the player what was earned (unless "Announcements and tips" is off).
import { Suspense, lazy, useEffect, useState } from 'react';
import { GAME_STATS_EVENT } from '../play/gameStats';
import { ROUND_EVENT, isBotMode } from '../utils/stats';
import { getDeviceId } from '../utils/identity';
import { queueProgressNotice } from '../utils/progressNotices';
import { announcementsOn } from '../services/analytics';
import { cached, keep, fetchProgress } from './store';
import { PROGRESS_EVENT, sendDaily } from './daily';
import { text } from './text';

const Celebration = lazy(() => import('../play/feel/RoomFeel').then(m => ({ default: m.Celebration })));
const WAIT_MS = 1500; // after the result, so the server has counted it

export default function ProgressWatcher() {
  const [party, setParty] = useState(0);

  useEffect(() => {
    let timer = null;
    let alive = true;
    const refresh = async () => {
      const progress = await fetchProgress();
      if (!alive || !progress) return;
      const { seen } = cached();
      const last = progress.last;
      if (last && last.seq > seen && announcementsOn()) {
        queueProgressNotice(text('earned', { xp: last.xp }), { buzz: false });
        if (last.levelUp) {
          queueProgressNotice(text('levelUp', { level: last.levelUp }));
          setParty(last.seq);
        }
      }
      keep({ progress, seen: last?.seq || 0 });
    };
    const later = () => { clearTimeout(timer); timer = setTimeout(refresh, WAIT_MS); };
    const onRound = async (e) => {
      const round = e?.detail;
      if (!round || round.result === 'left') return;
      try {
        await fetch('/api/progress/report', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ deviceId: getDeviceId(), result: round.result, vsBot: isBotMode(round.mode) })
        });
      } catch {}
      later();
    };
    window.addEventListener(GAME_STATS_EVENT, later);
    window.addEventListener(PROGRESS_EVENT, later);
    window.addEventListener(ROUND_EVENT, onRound);
    sendDaily();
    later();
    return () => {
      alive = false;
      clearTimeout(timer);
      window.removeEventListener(GAME_STATS_EVENT, later);
      window.removeEventListener(PROGRESS_EVENT, later);
      window.removeEventListener(ROUND_EVENT, onRound);
    };
  }, []);

  if (!party) return null;
  return <Suspense fallback={null}><Celebration key={party} /></Suspense>;
}
