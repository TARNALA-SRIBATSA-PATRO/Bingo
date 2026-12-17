import { useEffect, useRef, useState } from 'react';
import { useSocket } from '../context/SocketContext';
import { useGame } from '../context/GameContext';
import { emitAck, accessOf } from '../utils/roomExtras';
import { useT, tServer } from '../i18n';
import './RoomSettings.css';

// Host's room options on the setup screen: who can find the room, and whether chat is on.
// Everyone else sees a one-line summary when something differs from the defaults.
export default function RoomSettings() {
  const { socket } = useSocket() || {};
  const { roomData, isCreator, showNotif } = useGame();
  const [pending, setPending] = useState(null); // 'visibility' | 'chat'
  const t = useT();
  if (!roomData || roomData.isBot) return null;
  const access = accessOf(roomData);

  if (!isCreator) {
    const notes = [access.visibility === 'public' ? t('room.listed') : null, access.chat ? null : t('room.chatOff')].filter(Boolean);
    if (!notes.length) return null;
    return <p className="room-settings-line"><span className="eyebrow">{t('room.room')}</span> {notes.join(' · ')}</p>;
  }

  const change = (field, value) => {
    if (pending) return;
    setPending(field);
    emitAck(socket, 'room:access', { [field]: value }, (res) => {
      setPending(null);
      if (!res?.success) showNotif?.(res?.error ? tServer(res.error) : t('room.changeFail'), 'error');
    });
  };

  return (
    <div className="room-settings" role="group" aria-labelledby="room-settings-label">
      <span id="room-settings-label" className="room-settings-label">{t('room.settings')}</span>
      <div className="room-settings-row">
        <span className="room-settings-name">{t('room.whoJoin')}</span>
        <div className="room-seg" role="radiogroup" aria-label={t('room.whoJoin')}>
          {[['private', t('room.codeOnly')], ['public', t('room.open')]].map(([v, label]) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={access.visibility === v}
              className={`room-seg-btn ${access.visibility === v ? 'active' : ''}`}
              disabled={Boolean(pending)}
              onClick={() => access.visibility !== v && change('visibility', v)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="room-settings-row">
        <span className="room-settings-name">{t('room.chat')}</span>
        <div className="room-seg" role="radiogroup" aria-label={t('room.chat')}>
          {[[true, t('common.on')], [false, t('common.off')]].map(([v, label]) => (
            <button
              key={String(v)}
              type="button"
              role="radio"
              aria-checked={access.chat === v}
              className={`room-seg-btn ${access.chat === v ? 'active' : ''}`}
              disabled={Boolean(pending)}
              onClick={() => access.chat !== v && change('chat', v)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <p className="room-settings-desc">
        {access.visibility === 'public'
          ? t('room.publicDesc')
          : t('room.privateDesc')}
      </p>
    </div>
  );
}

// Host only, before a round: remove a player. The first tap asks, the second within 4 s removes.
export function KickButton({ player }) {
  const { socket } = useSocket() || {};
  const { roomData, isCreator, playerId, showNotif } = useGame();
  const [armed, setArmed] = useState(false);
  const [pending, setPending] = useState(false);
  const t = useT();
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  if (!roomData || roomData.isBot || !isCreator || !player || player.id === playerId) return null;
  if (roomData.status === 'playing') return null;

  const onClick = () => {
    if (pending) return;
    if (!armed) {
      setArmed(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setArmed(false), 4000);
      return;
    }
    clearTimeout(timer.current);
    setPending(true);
    emitAck(socket, 'room:kick', { playerId: player.id }, (res) => {
      setPending(false);
      setArmed(false);
      if (res?.success) showNotif?.(t('room.kicked', { name: player.name }), 'info', 4000);
      else showNotif?.(res?.error ? tServer(res.error) : t('room.kickFail'), 'error');
    });
  };

  return (
    <button
      type="button"
      className={`kick-btn ${armed ? 'is-armed' : ''}`}
      onClick={onClick}
      disabled={pending}
      aria-label={armed ? t('room.kickConfirm', { name: player.name }) : t('room.kickName', { name: player.name })}
      title={armed ? t('room.tapAgain') : t('room.removeFromRoom')}
    >
      {armed ? t('room.remove') : (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
          <line x1="6" y1="6" x2="18" y2="18" />
          <line x1="18" y1="6" x2="6" y2="18" />
        </svg>
      )}
    </button>
  );
}
