import { useCallback, useEffect, useState } from 'react';
import { useGame } from '../context/GameContext';
import SoundMenu from './SoundMenu';
import AppMenu from './AppMenu';
import { ShareIcon, DownloadIcon } from './Icons';
import { getDeferredInstallPrompt, clearDeferredInstallPrompt } from './InstallPwaButton';
import { registerPushNotifications } from '../services/analytics';
import { isInstalledApp, useIsInstalledApp } from '../utils/phoneLayout';
import { useT } from '../i18n';
import './TopActions.css';

function isIos() {
  const ua = (navigator.userAgent || '').toLowerCase();
  return /iphone|ipad|ipod/.test(ua) && !window.MSStream;
}

function MenuIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <line x1="4" y1="7" x2="20" y2="7" />
      <line x1="4" y1="12" x2="20" y2="12" />
      <line x1="4" y1="17" x2="20" y2="17" />
    </svg>
  );
}

// Top-right cluster on the home, lobby, rules and legal pages:
// install the app (when the browser allows it), share, sound, and the menu.
// In the installed app, share lives in the menu so the cluster stays small.
export default function TopActions() {
  const { showNotif } = useGame() || {};
  const installed = useIsInstalledApp();
  const [canInstall, setCanInstall] = useState(() => !isInstalledApp() && (Boolean(getDeferredInstallPrompt()) || isIos()));
  const [menuOpen, setMenuOpen] = useState(false);
  const t = useT();
  const closeMenu = useCallback(() => setMenuOpen(false), []);

  useEffect(() => {
    if (installed) { setCanInstall(false); return undefined; }
    const onPrompt = () => setCanInstall(true);
    const onInstalled = () => setCanInstall(false);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, [installed]);

  const handleInstall = async () => {
    const prompt = getDeferredInstallPrompt();
    if (prompt) {
      try {
        await prompt.prompt();
        const choice = await prompt.userChoice;
        if (choice?.outcome === 'accepted') {
          setCanInstall(false);
          setTimeout(() => registerPushNotifications().catch(() => {}), 1500);
        }
      } catch {}
      clearDeferredInstallPrompt();
      return;
    }
    if (isIos()) {
      showNotif?.(t('top.iosInstall'), 'info', 6000);
      return;
    }
    showNotif?.(t('top.browserInstall'), 'info', 5000);
  };

  const handleShare = async () => {
    const url = window.location.origin + '/';
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Khel Mandi', text: t('top.shareText'), url });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(`${t('top.shareText')} ${url}`);
      showNotif?.(t('top.linkCopied'), 'success');
    } catch {
      showNotif?.(url, 'info', 6000);
    }
  };

  return (
    <div className="top-actions">
      {canInstall && (
        <button className="icon-btn" onClick={handleInstall} type="button" title={t('top.install')} aria-label={t('top.install')}>
          <DownloadIcon size={18} />
        </button>
      )}
      {!installed && (
        <button className="icon-btn" onClick={handleShare} type="button" title={t('top.share')} aria-label={t('top.share')}>
          <ShareIcon size={17} />
        </button>
      )}
      <SoundMenu />
      <button
        className="icon-btn"
        onClick={() => setMenuOpen(true)}
        type="button"
        title={t('top.menu')}
        aria-label={t('top.openMenu')}
        aria-haspopup="dialog"
        aria-expanded={menuOpen}
      >
        <MenuIcon />
      </button>
      <AppMenu
        open={menuOpen}
        onClose={closeMenu}
        onShare={handleShare}
        canInstall={canInstall}
        onInstall={handleInstall}
      />
    </div>
  );
}
