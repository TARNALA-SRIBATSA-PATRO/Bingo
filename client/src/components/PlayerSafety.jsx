import { useCallback, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import useModalA11y from '../hooks/useModalA11y';
import useBackClosable from '../hooks/useBackClosable';
import { useSocket } from '../context/SocketContext';
import { useGame } from '../context/GameContext';
import { socketCall } from '../play/socketCall';
import { blockedIn, markBlocked } from '../play/blocks';
import { getDeviceId } from '../utils/identity';
import { useT } from '../i18n';
import './ReportPlayer.css';

const REASONS = ['abusive-chat', 'cheating', 'bad-name', 'other'];
const NOTE_MAX = 200;

// Report or block another player in a room. kind: 'bingo' (room id) or 'game' (game room code).
// Every room uses this one sheet (player chips and chat names).
export default function PlayerSafetySheet({ kind, room, player, onClose }) {
  const t = useT();
  const { socket } = useSocket() || {};
  const { showNotif } = useGame();
  const [reason, setReason] = useState(REASONS[0]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [blocked, setBlocked] = useState(() => blockedIn(kind, room).has(player.id));
  const panelRef = useRef(null);
  const close = useCallback(() => onClose?.(), [onClose]);
  useModalA11y(panelRef, close, true);
  useBackClosable(true, close);

  const base = { kind, room, playerId: player.id, deviceId: getDeviceId() };
  const failText = (res) => (res?.code === 'limit' ? t('trust.limit') : res?.code === 'offline' || res?.code === 'timeout' ? t('trust.offline') : t('trust.failed'));

  const report = async () => {
    if (busy) return;
    setBusy('report');
    setError('');
    const res = await socketCall(socket, 'trust:report', { ...base, reason, note: note.trim().slice(0, NOTE_MAX) });
    setBusy('');
    if (!res?.success) { setError(failText(res)); return; }
    showNotif?.(t('trust.reported', { name: player.name }), 'success', 3500);
    close();
  };

  const toggleBlock = async () => {
    if (busy) return;
    setBusy('block');
    setError('');
    const want = !blocked;
    const res = await socketCall(socket, 'trust:block', { ...base, block: want });
    setBusy('');
    if (!res?.success) { setError(failText(res)); return; }
    markBlocked(kind, room, player.id, want);
    setBlocked(want);
    showNotif?.(t(want ? 'trust.blockedNote' : 'trust.unblockedNote', { name: player.name }), 'success', 3500);
    if (want) close();
  };

  return createPortal(
    <div className="modal-overlay report-overlay" onClick={close} role="dialog" aria-modal="true" aria-labelledby="safety-title">
      <div ref={panelRef} className="modal-content report-panel" onClick={e => e.stopPropagation()}>
        <h3 id="safety-title">{player.name}</h3>

        <section className="safety-block">
          <p className="report-sub">{t(blocked ? 'trust.unblockText' : 'trust.blockText')}</p>
          <button type="button" className={`btn ${blocked ? 'btn-secondary' : 'btn-outline'}`} onClick={toggleBlock} disabled={Boolean(busy)}>
            {blocked ? t('trust.unblock') : t('trust.block')}
          </button>
        </section>

        <section className="safety-report" aria-labelledby="safety-report-title">
          <h4 id="safety-report-title" className="safety-head">{t('trust.reportTitle')}</h4>
          <p className="report-sub">{t('trust.reportSub')}</p>
          <div className="report-reasons" role="radiogroup" aria-label={t('trust.reason')}>
            {REASONS.map(r => (
              <label key={r} className={`report-reason ${reason === r ? 'active' : ''}`}>
                <input type="radio" name="safety-reason" value={r} checked={reason === r} onChange={() => setReason(r)} />
                <span>{t(`trust.reason.${r}`)}</span>
              </label>
            ))}
          </div>
          <textarea
            className="report-details"
            rows={2}
            maxLength={NOTE_MAX}
            placeholder={t('trust.notePlaceholder')}
            aria-label={t('trust.notePlaceholder')}
            value={note}
            onChange={e => setNote(e.target.value.slice(0, NOTE_MAX))}
          />
        </section>

        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="report-actions">
          <button type="button" className="btn btn-ghost" onClick={close} disabled={Boolean(busy)}>{t('common.cancel')}</button>
          <button type="button" className="btn btn-danger" onClick={report} disabled={Boolean(busy)}>{busy === 'report' ? t('trust.sending') : t('trust.sendReport')}</button>
        </div>
      </div>
    </div>,
    document.body
  );
}
