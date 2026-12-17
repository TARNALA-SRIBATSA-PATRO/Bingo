import { useEffect, useState } from 'react';
import { useSocket } from '../context/SocketContext';
import { CrownIcon } from './Icons';
import { t as tg, useT, tServer } from '../i18n';

function ask(socket, event, timeoutMs = 8000) {
  return new Promise((resolve) => {
    if (!socket || !socket.connected) { resolve({ success: false, error: tg('weekly.notConnected') }); return; }
    let done = false;
    const t = setTimeout(() => { if (!done) { done = true; resolve({ success: false, error: tg('weekly.noAnswer') }); } }, timeoutMs);
    socket.emit(event, {}, (res) => {
      if (done) return;
      done = true;
      clearTimeout(t);
      resolve(res || { success: false, error: tg('weekly.noAnswer') });
    });
  });
}

// Cache between openings of the panel: the board changes only when rounds finish.
let cache = { at: 0, rows: null };
const FRESH_MS = 30 * 1000;

// Friends panel "This week" tab: wins in multiplayer rounds this week (Monday to Sunday, India
// time) for you and your friends. Counted by the server (server/leaderboard.js); fetched when the
// tab opens, at most once every 30 seconds.
export default function WeeklyBoard() {
  const { socket, connected } = useSocket() || {};
  const [rows, setRows] = useState(cache.rows);
  const [error, setError] = useState('');
  const t = useT();

  useEffect(() => {
    if (cache.rows && Date.now() - cache.at < FRESH_MS) return undefined;
    let live = true;
    ask(socket, 'leaderboard:week').then((res) => {
      if (!live) return;
      if (res.success && Array.isArray(res.rows)) {
        cache = { at: Date.now(), rows: res.rows };
        setRows(res.rows);
        setError('');
      } else if (!res.throttled) {
        setError(res.error ? tServer(res.error) : tg('weekly.loadFail'));
      }
    });
    return () => { live = false; };
  }, [socket, connected]);

  if (!rows) return <p className="friends-empty">{error || t('common.loading')}</p>;
  const anyone = rows.some(r => r.played > 0);
  return (
    <>
      <p className="friends-sub">{t('weekly.intro')}</p>
      <ol className="friends-list weekly-list">
        {rows.map((r, i) => (
          <li key={`${r.name}-${i}`} className={`friends-row weekly-row${r.me ? ' is-me' : ''}`}>
            <span className={`weekly-rank${r.rank === 1 && r.wins > 0 ? ' first' : ''}`}>
              {r.rank === 1 && r.wins > 0 ? <CrownIcon size={14} /> : r.rank}
            </span>
            <span className="friends-who">
              <span className="friends-name">{r.me ? t('common.you') : r.name}</span>
              <small>{t('weekly.rounds', { count: r.played })}</small>
            </span>
            <span className="weekly-wins"><strong>{r.wins}</strong> {t('weekly.wins', { count: r.wins })}</span>
          </li>
        ))}
      </ol>
      {!anyone && <p className="friends-empty">{t('weekly.empty')}</p>}
    </>
  );
}
