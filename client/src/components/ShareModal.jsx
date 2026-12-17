import { useState, useRef } from 'react';
import { copyToClipboard } from '../utils/shareUtils';
import { CopyIcon, CheckIcon, ShareIcon } from './Icons';
import './ShareModal.css';
import useModalA11y from '../hooks/useModalA11y';
import useBackClosable from '../hooks/useBackClosable';
import { useT } from '../i18n';

export default function ShareModal({ data, onClose }) {
  const panelRef = useRef(null);
  const t = useT();
  useModalA11y(panelRef, onClose, Boolean(data));
  useBackClosable(Boolean(data), onClose);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  if (!data) return null;
  const { roomId, shareUrl, shareText } = data;

  const handleCopyLink = async () => {
    try {
      await copyToClipboard(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {}
  };

  const handleCopyCode = async () => {
    try {
      await copyToClipboard(roomId);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {}
  };

  const whatsappUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(
    shareText || t('share.joinText', { code: roomId, url: shareUrl })
  )}`;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div ref={panelRef} className="modal-content share-modal" onClick={e => e.stopPropagation()}>
        <div className="share-modal-header">
          <div className="share-modal-title">
            <ShareIcon size={20} />
            <h3>{t('share.title')}</h3>
          </div>
          <button className="share-close-btn" onClick={onClose} type="button" aria-label={t('common.close')}>
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <p className="share-modal-subtitle">{t('share.subtitle')}</p>

        {/* Room Code Box */}
        <div className="share-item-card">
          <div className="share-item-meta">
            <span className="share-item-label">{t('share.roomCode')}</span>
            <span className="share-code-value">{roomId}</span>
          </div>
          <button 
            className={`btn btn-sm ${copiedCode ? 'btn-success' : 'btn-primary'}`}
            onClick={handleCopyCode}
            type="button"
          >
            {copiedCode ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
            <span>{copiedCode ? t('common.copied') : t('common.copy')}</span>
          </button>
        </div>

        {/* Game Link Box */}
        <div className="share-item-card">
          <div className="share-item-meta">
            <span className="share-item-label">{t('share.inviteLink')}</span>
            <input 
              className="share-link-input" 
              readOnly 
              value={shareUrl} 
              onFocus={e => e.target.select()}
            />
          </div>
          <button 
            className={`btn btn-sm ${copiedLink ? 'btn-success' : 'btn-outline'}`}
            onClick={handleCopyLink}
            type="button"
          >
            {copiedLink ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
            <span>{copiedLink ? t('common.copied') : t('common.copy')}</span>
          </button>
        </div>

        {/* Actions */}
        <div className="share-modal-actions">
          <a 
            href={whatsappUrl} 
            target="_blank" 
            rel="noopener noreferrer" 
            className="btn btn-whatsapp"
          >
            {t('share.whatsapp')}
          </a>
          <button className="btn btn-ghost" onClick={onClose} type="button">
            {t('share.done')}
          </button>
        </div>
      </div>
    </div>
  );
}
