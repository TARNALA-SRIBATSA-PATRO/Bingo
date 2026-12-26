import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSocket } from '../context/SocketContext';
import { useGame } from '../context/GameContext';
import useModalA11y from '../hooks/useModalA11y';
import useBackClosable from '../hooks/useBackClosable';
import { socketCall } from '../play/socketCall';
import { getDeviceId } from '../utils/identity';
import { copyToClipboard } from '../utils/shareUtils';
import { setPersistentPlayerName } from '../utils/storageUtils';
import {
  collectSnapshot, applySnapshot, resetIdentity, takeMovedNotice, hasRecoveryCode, setRecoveryFlag, formatCode
} from '../play/identitySync';
import { KeyIcon, CopyIcon, ShareIcon, ChevronRightIcon } from './Icons';
import { CloseIcon } from '../play/icons';
import { useT } from '../i18n';
import './TrustLayer.css';

const OPEN_EVENT = 'khelo:open-recovery';
const SYNC_GAP_MS = 10 * 60 * 1000;
const FAV_EVENT = 'khelo:favs-change';

function openRecovery() {
  try { window.dispatchEvent(new Event(OPEN_EVENT)); } catch {}
}

// Menu entry (AppMenu.jsx).
export function RecoveryMenuItem({ onNavigate }) {
  const t = useT();
  return (
    <button type="button" className="app-menu-item" onClick={() => { onNavigate?.(); openRecovery(); }}>
      <KeyIcon size={18} />
      <span>{t('trust.menu')}</span>
      <ChevronRightIcon size={16} className="app-menu-chevron" />
    </button>
  );
}

// Always mounted (App.jsx): checks whether this device's identity moved away, keeps the progress
// copy of a device with a recovery code fresh, and shows the recovery sheet.
export default function TrustLayer() {
  const { socket } = useSocket() || {};
  const { showNotif, setPlayerName } = useGame();
  const t = useT();
  const [open, setOpen] = useState(false);
  const lastSync = useRef(0);
  const timer = useRef(null);

  useEffect(() => {
    if (takeMovedNotice()) setTimeout(() => showNotif?.(t('trust.movedNotice'), 'info', 7000), 800);
    const onOpen = () => setOpen(true);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_EVENT, onOpen);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sync = useCallback((force = false) => {
    if (!socket || !hasRecoveryCode()) return;
    if (!force && Date.now() - lastSync.current < SYNC_GAP_MS) return;
    lastSync.current = Date.now();
    socketCall(socket, 'recovery:sync', { deviceId: getDeviceId(), snapshot: collectSnapshot() }).then((res) => {
      if (res?.code === 'no-code') setRecoveryFlag(false);
    });
  }, [socket]);

  useEffect(() => {
    if (!socket) return undefined;
    const moved = async () => {
      await resetIdentity();
      window.location.reload();
    };
    const check = () => {
      socketCall(socket, 'recovery:status', { deviceId: getDeviceId() }).then((res) => {
        if (!res?.success) return;
        if (res.moved) { moved(); return; }
        if (res.hasCode !== hasRecoveryCode()) setRecoveryFlag(res.hasCode);
      });
    };
    const renamed = ({ name } = {}) => {
      if (typeof name !== 'string' || !name) return;
      setPlayerName?.(name);
      setPersistentPlayerName(name).catch(() => {});
    };
    // A favourite changed: save it soon (favourites survive a lost phone only through this copy).
    const favs = () => {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => sync(true), 5000);
    };
    const hidden = () => { if (document.visibilityState === 'hidden') sync(false); };
    socket.on('connect', check);
    socket.on('identity:moved', moved);
    socket.on('identity:renamed', renamed);
    window.addEventListener(FAV_EVENT, favs);
    document.addEventListener('visibilitychange', hidden);
    if (socket.connected) check();
    return () => {
      socket.off('connect', check);
      socket.off('identity:moved', moved);
      socket.off('identity:renamed', renamed);
      window.removeEventListener(FAV_EVENT, favs);
      document.removeEventListener('visibilitychange', hidden);
      clearTimeout(timer.current);
    };
  }, [socket, sync, setPlayerName]);

  return open ? <RecoverySheet onClose={() => setOpen(false)} /> : null;
}

function RecoverySheet({ onClose }) {
  const t = useT();
  const { socket } = useSocket() || {};
  const { showNotif } = useGame();
  const [status, setStatus] = useState(null);
  const [code, setCode] = useState('');
  const [typed, setTyped] = useState('');
  const [confirmUse, setConfirmUse] = useState(false);
  const [blocked, setBlocked] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const panelRef = useRef(null);
  const close = useCallback(() => onClose?.(), [onClose]);
  useModalA11y(panelRef, close, true);
  useBackClosable(true, close);
  const dev = getDeviceId();

  const errText = (res) => (res?.code === 'limit' ? t('trust.limit') : res?.code === 'not-found' || res?.code === 'bad-code' ? t('trust.badCode')
    : res?.code === 'offline' || res?.code === 'timeout' ? t('trust.offline') : t('trust.failed'));

  useEffect(() => {
    socketCall(socket, 'recovery:status', { deviceId: dev }).then(res => setStatus(res?.success ? res : { hasCode: false }));
    socketCall(socket, 'trust:blockList', { deviceId: dev }).then(res => setBlocked(res?.success ? res.list : []));
  }, [socket, dev]);

  const make = async () => {
    if (busy) return;
    setBusy('make'); setError('');
    const res = await socketCall(socket, 'recovery:create', { deviceId: dev, snapshot: collectSnapshot() });
    setBusy('');
    if (!res?.success) { setError(errText(res)); return; }
    setRecoveryFlag(true);
    setCode(res.code);
    setStatus(s => ({ ...(s || {}), hasCode: true, at: Date.now(), syncedAt: Date.now() }));
  };

  const copy = () => copyToClipboard(code).then(() => showNotif?.(t('trust.codeCopied'), 'success', 2500)).catch(() => {});
  const share = async () => {
    if (navigator.share) {
      try { await navigator.share({ title: t('trust.shareTitle'), text: t('trust.shareText', { code }) }); return; } catch { return; }
    }
    copy();
  };

  const use = async () => {
    if (busy) return;
    if (!confirmUse) { setConfirmUse(true); return; }
    setBusy('use'); setError('');
    const res = await socketCall(socket, 'recovery:redeem', { deviceId: dev, code: typed });
    if (!res?.success) { setBusy(''); setConfirmUse(false); setError(errText(res)); return; }
    await applySnapshot(res.snapshot, res.name);
    showNotif?.(t('trust.restored'), 'success', 3000);
    setTimeout(() => window.location.reload(), 900);
  };

  const unblock = async (b) => {
    await socketCall(socket, 'trust:unblock', { deviceId: dev, id: b.id });
    setBlocked(list => (list || []).filter(x => x.id !== b.id));
  };

  const fmtDate = (ms) => { try { return new Date(ms).toLocaleDateString(); } catch { return ''; } };
  const typedOk = typed.replace(/[^A-Za-z0-9]/g, '').length === 16;

  return createPortal(
    <div className="modal-overlay trust-overlay" onClick={close} role="dialog" aria-modal="true" aria-labelledby="trust-title">
      <div ref={panelRef} className="modal-content trust-panel" onClick={e => e.stopPropagation()}>
        <header className="trust-head">
          <h3 id="trust-title">{t('trust.title')}</h3>
          <button type="button" className="icon-btn sm plain" onClick={close} aria-label={t('common.close')}><CloseIcon size={16} /></button>
        </header>
        <p className="trust-text">{t('trust.intro')}</p>

        {code ? (
          <section className="trust-card" aria-live="polite">
            <p className="trust-strong">{t('trust.codeOnce')}</p>
            <div className="trust-code" translate="no">{code}</div>
            <div className="trust-row">
              <button type="button" className="btn btn-secondary" onClick={copy}><CopyIcon size={16} /> {t('common.copy')}</button>
              <button type="button" className="btn btn-secondary" onClick={share}><ShareIcon size={16} /> {t('common.share')}</button>
            </div>
            <p className="trust-text">{t('trust.codeKeep')}</p>
          </section>
        ) : (
          <section className="trust-card">
            {status?.hasCode ? (
              <p className="trust-text">{t('trust.hasCode', { date: fmtDate(status.at) })}</p>
            ) : (
              <p className="trust-text">{t('trust.noCode')}</p>
            )}
            <button type="button" className="btn btn-primary" onClick={make} disabled={!status || Boolean(busy)}>
              {status?.hasCode ? t('trust.newCode') : t('trust.makeCode')}
            </button>
            {status?.hasCode && <p className="trust-small">{t('trust.newCodeNote')}</p>}
          </section>
        )}

        <section className="trust-card" aria-labelledby="trust-use-title">
          <h4 id="trust-use-title" className="trust-sub">{t('trust.useTitle')}</h4>
          <p className="trust-text">{t('trust.useText')}</p>
          <input
            className="trust-input"
            type="text"
            inputMode="text"
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            translate="no"
            placeholder="XXXX-XXXX-XXXX-XXXX"
            aria-label={t('trust.useTitle')}
            value={typed}
            maxLength={19}
            onChange={e => { setTyped(formatCode(e.target.value)); setConfirmUse(false); }}
          />
          {confirmUse && <p className="trust-warn" role="alert">{t('trust.useConfirm')}</p>}
          <button type="button" className={`btn ${confirmUse ? 'btn-danger' : 'btn-outline'}`} onClick={use} disabled={!typedOk || Boolean(busy)}>
            {busy === 'use' ? t('trust.working') : confirmUse ? t('trust.useYes') : t('trust.useBtn')}
          </button>
        </section>

        {error && <div className="form-error" role="alert">{error}</div>}

        <section className="trust-card" aria-labelledby="trust-blocked-title">
          <h4 id="trust-blocked-title" className="trust-sub">{t('trust.blockedTitle')}</h4>
          {blocked === null ? null : blocked.length === 0 ? (
            <p className="trust-text">{t('trust.blockedNone')}</p>
          ) : (
            <ul className="trust-blocked">
              {blocked.map(b => (
                <li key={b.id}>
                  <span className="trust-name">{b.name || t('chat.player')}</span>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => unblock(b)}>{t('trust.unblock')}</button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>,
    document.body
  );
}
