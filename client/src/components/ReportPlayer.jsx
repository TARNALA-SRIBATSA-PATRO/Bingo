import { useCallback, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useGame } from '../context/GameContext';
import useModalA11y from '../hooks/useModalA11y';
import useBackClosable from '../hooks/useBackClosable';
import { getOrCreateSecretUserId, isInstalledPwa } from '../services/analytics';
import { useT } from '../i18n';
import './ReportPlayer.css';

const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.0.0';
// Sent in English (the admin reads them); shown in the player's language.
const REASONS = ['Abusive chat', 'Offensive name', 'Spam', 'Other'];
const REASON_KEYS = { 'Abusive chat': 'abusive', 'Offensive name': 'name', Spam: 'spam', Other: 'other' };
const DETAILS_MAX = 300;

function FlagIcon({ size = 14 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 22V4" />
      <path d="M4 4h12l-2 4 2 4H4" />
    </svg>
  );
}

// Small flag button on another player's chip. Sends a report to the admin's support inbox with the
// room code, the player's name and the last ten chat lines this device saw.
export default function ReportPlayerButton({ player }) {
  const t = useT();
  const { roomData, playerId, myPlayer, chatMessages, showNotif } = useGame();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState(REASONS[0]);
  const [details, setDetails] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const panelRef = useRef(null);
  const close = useCallback(() => { setOpen(false); setError(''); }, []);
  useModalA11y(panelRef, close, open);
  useBackClosable(open, close);

  if (!player || !roomData || roomData.isBot || player.id === playerId) return null;

  const send = async () => {
    setSending(true);
    setError('');
    const chat = (chatMessages || []).slice(-10).map(m => ({
      fromName: m.fromName, toName: m.toName || null, kind: m.kind, text: m.text, at: m.at
    }));
    const message = `Reported ${player.name} in room ${roomData.id}: ${reason}${details.trim() ? `. ${details.trim()}` : ''}`;
    let reporterId = '';
    try { reporterId = getOrCreateSecretUserId(); } catch {}
    try {
      const res = await fetch('/api/support', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: 'report',
          message: message.slice(0, 1000),
          playerName: myPlayer?.name || '',
          playerId: reporterId,
          version: APP_VERSION,
          path: window.location.pathname,
          standalone: isInstalledPwa(),
          report: { roomId: roomData.id, reportedName: player.name, reportedId: player.id, reason, chat }
        })
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json || json.success === false) {
        setError(res.status === 429 ? t('game.report.limit') : (json?.error || t('game.report.fail')));
        return;
      }
      setOpen(false);
      setDetails('');
      showNotif?.(t('game.report.sent', { name: player.name }), 'success', 3500);
    } catch {
      setError(t('game.report.offline'));
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <button
        type="button"
        className="report-flag"
        onClick={(e) => { e.stopPropagation(); setOpen(true); }}
        aria-label={t('game.report.title', { name: player.name })}
        title={t('game.report.title', { name: player.name })}
      >
        <FlagIcon />
      </button>
      {open && createPortal(
        <div className="modal-overlay report-overlay" onClick={close} role="dialog" aria-modal="true" aria-labelledby="report-title">
          <div ref={panelRef} className="modal-content report-panel" onClick={e => e.stopPropagation()}>
            <h3 id="report-title">{t('game.report.title', { name: player.name })}</h3>
            <p className="report-sub">{t('game.report.sub')}</p>
            <div className="report-reasons" role="radiogroup" aria-label={t('game.report.reason')}>
              {REASONS.map(r => (
                <label key={r} className={`report-reason ${reason === r ? 'active' : ''}`}>
                  <input type="radio" name="report-reason" value={r} checked={reason === r} onChange={() => setReason(r)} />
                  <span>{t(`game.report.reason.${REASON_KEYS[r]}`)}</span>
                </label>
              ))}
            </div>
            <textarea
              className="report-details"
              rows={3}
              maxLength={DETAILS_MAX}
              placeholder={t('game.report.placeholder')}
              value={details}
              onChange={e => setDetails(e.target.value.slice(0, DETAILS_MAX))}
            />
            {error && <div className="form-error" role="alert">{error}</div>}
            <div className="report-actions">
              <button type="button" className="btn btn-ghost" onClick={close} disabled={sending}>{t('game.report.cancel')}</button>
              <button type="button" className="btn btn-danger" onClick={send} disabled={sending}>{sending ? t('game.report.sending') : t('game.report.send')}</button>
            </div>
          </div>
        </div>
      , document.body)}
    </>
  );
}
