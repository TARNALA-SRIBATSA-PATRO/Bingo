import { useState, useRef } from 'react';
import { useGame } from '../context/GameContext';
import './LeaveModal.css';
import useModalA11y from '../hooks/useModalA11y';
import { useT, tServer } from '../i18n';

export default function LeaveModal({ onClose }) {
  const t = useT();
  const { roomData, playerId, isCreator, actualLeaveRoom, transferCreator } = useGame();
  const panelRef = useRef(null);
  useModalA11y(panelRef, onClose, Boolean(roomData));
  const [selectedTarget, setSelectedTarget] = useState('');
  const [error, setError] = useState('');

  if (!roomData) return null;

  const isBot = Boolean(roomData.isBot);
  // Only a player who is connected right now can take over as host.
  const otherPlayers = Object.values(roomData.players || {}).filter(
    p => p.id !== playerId && !p.id.startsWith('bot') && p.id !== 'bot-opponent' && p.connected !== false
  );
  // Everyone else still seated, here or away: the room stays open while any of them is.
  const seatedOthers = isBot ? [] : Object.values(roomData.players || {}).filter(p => p.id !== playerId);

  // Leaving a running round: with one other player left in it they win the round; with more it
  // goes on without you.
  let roundNote = '';
  if (!isBot && roomData.status === 'playing' && (roomData.turnOrder || []).includes(playerId)) {
    const seatedIds = new Set(Object.values(roomData.players || {}).map(p => p.id));
    const inRound = (roomData.turnOrder || []).filter(id => seatedIds.has(id));
    roundNote = inRound.length === 2
      ? t('leave.roundOther')
      : t('leave.roundOthers');
  }

  const handleTransferAndLeave = () => {
    if (!selectedTarget) {
      setError(t('leave.pickPlayer'));
      return;
    }
    transferCreator(selectedTarget, (res) => {
      if (res?.success) {
        onClose?.();
        actualLeaveRoom(true);
      } else {
        setError(tServer(res?.error) || t('leave.hostFail'));
      }
    });
  };

  const handleEndAndLeave = () => {
    onClose?.();
    actualLeaveRoom(true);
  };

  const handleDirectLeave = () => {
    onClose?.();
    actualLeaveRoom(true);
  };

  return (
    <div className="modal-overlay">
      <div ref={panelRef} className="modal-content leave-modal">
        <h3>{isBot ? t('leave.titleGame') : t('leave.titleRoom')}</h3>
        
        {isBot ? (
          <div>
            <p className="leave-modal-subtext">
              {t('leave.botBody', { name: roomData.disguised ? (roomData.players || []).find(p => p.id === 'bot-opponent')?.name || t('leave.yourOpponent') : t('leave.theBot') })}
            </p>
            <div className="modal-actions">
              <button className="btn btn-danger" onClick={handleDirectLeave} type="button">
                {t('leave.leave')}
              </button>
              <button className="btn btn-ghost" onClick={onClose} type="button">
                {t('leave.keepPlaying')}
              </button>
            </div>
          </div>
        ) : isCreator ? (
          <div className="creator-warning">
            <p className="warning-text">
              {seatedOthers.length > 0
                ? t('leave.hostOthers')
                : t('leave.onlyYou')}
            </p>
            {roundNote && <p className="leave-modal-subtext">{roundNote}</p>}

            {otherPlayers.length > 0 ? (
              <div className="transfer-section">
                <p>{t('leave.chooseHost')}</p>
                <select
                  value={selectedTarget}
                  onChange={(e) => { setSelectedTarget(e.target.value); setError(''); }}
                  className="player-select"
                >
                  <option value="">{t('leave.pickOption')}</option>
                  {otherPlayers.map(p => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
                {error && <div className="modal-error">{error}</div>}

                <div className="modal-actions">
                  <button className="btn btn-primary" onClick={handleTransferAndLeave} type="button">
                    {t('leave.makeHost')}
                  </button>
                  <button className="btn btn-danger" onClick={handleEndAndLeave} type="button">
                    {t('leave.leave')}
                  </button>
                </div>
              </div>
            ) : (
              <div className="modal-actions">
                <button className="btn btn-danger" onClick={handleEndAndLeave} type="button">
                  {seatedOthers.length > 0 ? t('leave.leave') : t('leave.closeLeave')}
                </button>
              </div>
            )}
            <button className="btn btn-ghost cancel-btn" onClick={onClose} type="button">{t('leave.cancel')}</button>
          </div>
        ) : (
          <div>
            <p>{t('leave.guestBody')}</p>
            {roundNote && <p className="leave-modal-subtext">{roundNote}</p>}
            <div className="modal-actions">
              <button className="btn btn-danger" onClick={handleDirectLeave} type="button">{t('leave.leave')}</button>
              <button className="btn btn-ghost" onClick={onClose} type="button">{t('leave.cancel')}</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
