import { WifiOffIcon, CheckIcon } from './Icons';
import { useT } from '../i18n';
import './ConnectionBar.css';

// The room screens' connection line, in one slot under the header (status from
// hooks/useConnectionStatus.js). It takes no space while the connection is fine, appears only
// after 1.5 s without one, says what is paused, and offers the lobby after a minute.
export default function ConnectionBar({ status, paused, onLobby }) {
  const t = useT();
  if (!status || !status.visible) return null;
  if (status.phase === 'back') {
    return (
      <div className="conn-bar is-back" role="status" aria-live="polite">
        <CheckIcon size={15} />
        <span className="conn-bar-text">{t('conn.back')}</span>
      </div>
    );
  }
  return (
    <div className="conn-bar" role="status" aria-live="polite">
      <span className="conn-bar-dot" aria-hidden="true"><WifiOffIcon size={15} /></span>
      <span className="conn-bar-text">
        <strong>{status.longOffline ? t('conn.stillOffline') : t('conn.reconnecting')}</strong> {paused || t('conn.pausedDefault')}
      </span>
      {status.longOffline && onLobby && (
        <button type="button" className="btn btn-sm btn-outline conn-bar-btn" onClick={onLobby}>{t('conn.backLobby')}</button>
      )}
    </div>
  );
}
