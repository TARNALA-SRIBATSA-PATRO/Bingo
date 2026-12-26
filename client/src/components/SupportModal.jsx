import { useEffect, useRef, useState } from 'react';
import { CheckIcon, AlertIcon, WifiOffIcon } from './Icons';
import useModalA11y from '../hooks/useModalA11y';
import { getPersistentPlayerNameSync } from '../utils/storageUtils';
import { getOrCreateSecretUserId, isInstalledPwa } from '../services/analytics';
import { useT, tServer } from '../i18n';
import './SupportModal.css';

const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.0.0';
// Labels: support.topic.<value> in i18n/en.js.
const TOPICS = ['bug', 'feedback', 'other']; // 'feedback' is shown as Idea
const MESSAGE_MAX = 500;
const MESSAGE_MIN = 3;
const CONTACT_MAX = 120;
const COOLDOWN_MS = 60 * 1000;
const LAST_SENT_KEY = 'bingo_support_last_sent';

function readLastSent() {
  try {
    return Number(localStorage.getItem(LAST_SENT_KEY)) || 0;
  } catch {
    return 0;
  }
}

function isOnline() {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}

export default function SupportModal({ isOpen, onClose }) {
  const panelRef = useRef(null);
  const t = useT();
  useModalA11y(panelRef, onClose, isOpen);

  const [topic, setTopic] = useState('bug');
  const [message, setMessage] = useState('');
  const [contact, setContact] = useState('');
  const [device, setDevice] = useState(false);
  const [website, setWebsite] = useState(''); // honeypot, hidden from people
  const [status, setStatus] = useState('idle'); // idle | sending | sent | error
  const [error, setError] = useState('');
  const [online, setOnline] = useState(isOnline);
  const [now, setNow] = useState(() => Date.now());
  const [lastSent, setLastSent] = useState(readLastSent);

  useEffect(() => {
    if (!isOpen) return undefined;
    const update = () => setOnline(isOnline());
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, [isOpen]);

  // Refresh the cooldown and connection state each time the dialog opens; reset a finished send.
  useEffect(() => {
    if (!isOpen) return undefined;
    const timer = setTimeout(() => {
      setOnline(isOnline());
      setLastSent(readLastSent());
      setNow(Date.now());
      setStatus(s => (s === 'sent' || s === 'error' ? 'idle' : s));
      setError('');
    }, 0);
    return () => clearTimeout(timer);
  }, [isOpen]);

  const cooldownLeft = Math.max(0, lastSent + COOLDOWN_MS - now);

  // Tick while a cooldown is running so the button comes back on its own.
  useEffect(() => {
    if (!isOpen || cooldownLeft <= 0) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [isOpen, cooldownLeft]);

  if (!isOpen) return null;

  const trimmed = message.trim();
  const tooShort = trimmed.length < MESSAGE_MIN;
  const sending = status === 'sending';
  const canSend = !sending && !tooShort && online && cooldownLeft <= 0;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canSend) return;
    if (!isOnline()) {
      setOnline(false);
      return;
    }
    setStatus('sending');
    setError('');
    let playerName = '';
    let playerId = '';
    try { playerName = getPersistentPlayerNameSync(); } catch {}
    try { playerId = getOrCreateSecretUserId(); } catch {}
    try {
      const res = await fetch('/api/support', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic,
          message: trimmed.slice(0, MESSAGE_MAX),
          contact: contact.trim().slice(0, CONTACT_MAX),
          website,
          playerName,
          playerId,
          device,
          ...(device ? {
            version: APP_VERSION,
            path: window.location.pathname,
            standalone: isInstalledPwa(),
            userAgent: String(navigator.userAgent || '').slice(0, 200)
          } : {})
        })
      });
      let json = null;
      try { json = await res.json(); } catch {}
      if (!res.ok || !json || json.success === false) {
        if (res.status === 429) {
          setError(t('support.errLimit'));
        } else {
          setError(json?.error ? tServer(json.error) : t('support.errSend'));
        }
        setStatus('error');
        return;
      }
      const sentAt = Date.now();
      try { localStorage.setItem(LAST_SENT_KEY, String(sentAt)); } catch {}
      setLastSent(sentAt);
      setNow(sentAt);
      setMessage('');
      setContact('');
      setStatus('sent');
    } catch {
      setError(isOnline() ? t('support.errSend') : t('support.errOffline'));
      setOnline(isOnline());
      setStatus('error');
    }
  };

  return (
    <div className="modal-overlay support-modal-overlay" onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="support-modal-title">
      <div ref={panelRef} className="modal-content support-modal" onClick={e => e.stopPropagation()}>
        <div className="support-modal-header">
          <h3 id="support-modal-title">{t('support.title')}</h3>
          <button className="support-close-btn" onClick={onClose} type="button" aria-label={t('common.close')}>
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {status === 'sent' ? (
          <div className="support-sent" role="status">
            <div className="support-sent-badge"><CheckIcon size={22} /></div>
            <p className="support-sent-title">{t('support.sent')}</p>
            <p className="support-modal-subtitle">{t('support.sentText')}</p>
            <button type="button" className="btn btn-primary support-full-btn" onClick={onClose}>{t('support.done')}</button>
          </div>
        ) : (
          <form className="support-form" onSubmit={handleSubmit} noValidate>
            <p className="support-modal-subtitle">{t('support.intro')}</p>

            {!online && (
              <div className="support-offline" role="status">
                <WifiOffIcon size={16} />
                <span>{t('support.offline')}</span>
              </div>
            )}

            <div className="form-group">
              <label htmlFor="support-topic">{t('support.topic')}</label>
              <select id="support-topic" value={topic} onChange={e => setTopic(e.target.value)} disabled={sending}>
                {TOPICS.map(v => <option key={v} value={v}>{t(`support.topic.${v}`)}</option>)}
              </select>
            </div>

            <div className="form-group">
              <div className="support-label-row">
                <label htmlFor="support-message">{t('support.message')}</label>
                <span className={`support-counter ${message.length > MESSAGE_MAX - 50 ? 'near' : ''}`} aria-live="polite">
                  {message.length}/{MESSAGE_MAX}
                </span>
              </div>
              <textarea
                id="support-message"
                className="support-textarea"
                value={message}
                maxLength={MESSAGE_MAX}
                rows={5}
                required
                disabled={sending}
                placeholder={t('support.messagePlaceholder')}
                onChange={e => setMessage(e.target.value.slice(0, MESSAGE_MAX))}
              />
            </div>

            <div className="form-group">
              <label htmlFor="support-contact">{t('support.contact')}</label>
              <input
                id="support-contact"
                type="text"
                inputMode="email"
                autoComplete="email"
                value={contact}
                maxLength={CONTACT_MAX}
                disabled={sending}
                placeholder={t('support.contactPlaceholder')}
                onChange={e => setContact(e.target.value.slice(0, CONTACT_MAX))}
              />
            </div>

            <input
              type="text"
              name="website"
              className="support-hp"
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              value={website}
              onChange={e => setWebsite(e.target.value)}
            />

            <label className="support-device">
              <input type="checkbox" checked={device} disabled={sending} onChange={e => setDevice(e.target.checked)} />
              <span>{t('support.device')}</span>
            </label>

            <p className="support-note">{t('support.note')}</p>

            {status === 'error' && error && (
              <div className="form-error" role="alert">
                <AlertIcon size={16} />
                <span>{error}</span>
              </div>
            )}

            <div className="support-actions">
              <button type="submit" className="btn btn-primary support-full-btn" disabled={!canSend}>
                {sending ? t('support.sending') : cooldownLeft > 0 ? t('support.again', { s: Math.ceil(cooldownLeft / 1000) }) : t('support.send')}
              </button>
              <button type="button" className="btn btn-ghost support-full-btn" onClick={onClose} disabled={sending}>
                {t('common.cancel')}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
