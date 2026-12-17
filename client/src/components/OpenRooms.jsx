import { useCallback, useEffect, useRef, useState } from 'react';
import { useSocket } from '../context/SocketContext';
import { emitAck } from '../utils/roomExtras';
import { modeLabel } from '../utils/gameModes';
import { RefreshIcon } from './Icons';
import { useT, tServer } from '../i18n';
import './OpenRooms.css';

// Public rooms waiting for players (Lobby, Join tab). Asked for once when the tab opens and again
// on Refresh; no polling. onJoin(code) joins straight away.
export default function OpenRooms({ onJoin, disabled = false }) {
  const { socket, connected } = useSocket() || {};
  const t = useT();
  const [state, setState] = useState({ loading: false, rooms: null, error: '' });
  const asked = useRef(false);

  const load = useCallback(() => {
    if (!socket) return;
    setState(s => ({ ...s, loading: true, error: '' }));
    emitAck(socket, 'rooms:public', {}, (res) => {
      if (res?.success) setState({ loading: false, rooms: Array.isArray(res.rooms) ? res.rooms : [], error: '' });
      else setState(s => ({ ...s, loading: false, error: res?.offline ? 'open.connect' : (res?.error || 'open.loadFail') }));
    });
  }, [socket]);

  // Once when shown, and once more when the connection comes up if it was down at first.
  useEffect(() => {
    if (asked.current || !connected) return;
    asked.current = true;
    load();
  }, [connected, load]);

  const rooms = state.rooms || [];
  return (
    <section className="open-rooms" aria-labelledby="open-rooms-title">
      <div className="open-rooms-head">
        <span id="open-rooms-title" className="open-rooms-title">{t('open.title')}</span>
        <button
          type="button"
          className="icon-btn sm plain open-rooms-refresh"
          onClick={load}
          disabled={state.loading || !connected}
          aria-label={t('open.refreshLabel')}
          title={t('open.refresh')}
        >
          <RefreshIcon size={15} className={state.loading ? 'is-spinning' : ''} />
        </button>
      </div>
      {state.error ? (
        <p className="open-rooms-empty">{state.error.startsWith('open.') ? t(state.error) : tServer(state.error)}</p>
      ) : state.rooms === null ? (
        <p className="open-rooms-empty">{connected ? t('open.looking') : t('open.connect')}</p>
      ) : rooms.length === 0 ? (
        <p className="open-rooms-empty">{t('open.empty')}</p>
      ) : (
        <ul className="open-rooms-list">
          {rooms.map(r => (
            <li key={r.id}>
              <button type="button" className="open-room" onClick={() => onJoin?.(r.id)} disabled={disabled}>
                <span className="open-room-main">
                  <span className="open-room-host">{r.hostName}</span>
                  <span className="open-room-meta">
                    {modeLabel(r.settings || {})}{r.chat === false ? t('open.chatOff') : ''}
                  </span>
                </span>
                <span className="open-room-seats" aria-label={t('open.seats', { players: r.players, max: r.maxPlayers })}>
                  {r.players}/{r.maxPlayers}
                </span>
                <span className="open-room-join">{t('open.join')}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
