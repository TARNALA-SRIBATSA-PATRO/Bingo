import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { useAudio } from '../context/AudioContext';
import useModalA11y from '../hooks/useModalA11y';
import { useSetting } from '../utils/settings';
import { isSfxMuted, setSfxMuted, playSfx } from '../utils/sfx';
import useBackClosable from '../hooks/useBackClosable';
import { BookIcon, InfoIcon, ShareIcon, DownloadIcon, ChevronRightIcon } from './Icons';
import LegalModal from './LegalModal';
import SupportModal from './SupportModal';
import { FriendsMenuItem, TurnNotifyToggle } from './FriendsMenuItems';
import { RecoveryMenuItem } from './TrustLayer';
import { ProfileMenuItem, ProfileLayer, VibrationToggle } from './ProfileMenuItems';
import { TutorialMenuItem } from './TutorialLayer';
import { useT, LANGUAGES } from '../i18n';
import BrandLogo from './BrandLogo';
import { openWhatsNew } from '../utils/whatsNew';
import { announcementsOn, setAnnouncements } from '../services/analytics';
import './AppMenu.css';

const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '';

function SupportIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    </svg>
  );
}

function HelpIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3" />
      <line x1="12" y1="17" x2="12.01" y2="17" />
    </svg>
  );
}

function ShieldIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    </svg>
  );
}

function CloseIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <line x1="6" y1="6" x2="18" y2="18" />
      <line x1="18" y1="6" x2="6" y2="18" />
    </svg>
  );
}

// Slide-in menu from the top-right button: pages, support, settings and the
// app version. In the installed app it replaces the website footer.
export default function AppMenu({ open, onClose, onShare, canInstall = false, onInstall }) {
  const navigate = useNavigate();
  const { isMuted, toggleMute } = useAudio();
  const [coach, setCoach] = useSetting('coach');
  const [phoneLayout, setPhoneLayout] = useSetting('phoneLayout');
  const [lang, setLang] = useSetting('lang');
  const t = useT();
  const [sfxMuted, setSfxMutedState] = useState(() => isSfxMuted());
  const [announce, setAnnounce] = useState(announcementsOn);
  const [supportOpen, setSupportOpen] = useState(false);
  const [legalOpen, setLegalOpen] = useState(false);
  const panelRef = useRef(null);

  const close = useCallback(() => onClose?.(), [onClose]);
  const closeSupport = useCallback(() => setSupportOpen(false), []);
  const closeLegal = useCallback(() => setLegalOpen(false), []);
  useModalA11y(panelRef, close, open);

  useEffect(() => {
    if (open) setSfxMutedState(isSfxMuted());
  }, [open]);

  // Back closes whatever this menu has open, latest first.
  useBackClosable(open, close);
  useBackClosable(supportOpen, closeSupport);
  useBackClosable(legalOpen, closeLegal);

  const go = (path) => {
    close();
    navigate(path);
  };

  const openSupport = () => {
    close();
    setSupportOpen(true);
  };

  const openLegal = () => {
    close();
    setLegalOpen(true);
  };

  const share = () => {
    close();
    onShare?.();
  };

  const install = () => {
    close();
    onInstall?.();
  };

  const toggleSfx = () => {
    const next = !sfxMuted;
    setSfxMuted(next);
    setSfxMutedState(next);
    if (!next) playSfx('select');
  };

  return (
    <>
      {open && createPortal(
        <div className="app-menu-scrim" onClick={close}>
          <aside
            ref={panelRef}
            className="app-menu"
            role="dialog"
            aria-modal="true"
            aria-label={t('menu.title')}
            onClick={(e) => e.stopPropagation()}
          >
            <header className="app-menu-head">
              <BrandLogo size={28} className="app-menu-brand" />
              <button className="icon-btn sm plain" type="button" onClick={close} aria-label={t('menu.closeMenu')} title={t('common.close')}>
                <CloseIcon />
              </button>
            </header>

            <nav className="app-menu-list" aria-label={t('menu.pages')}>
              <button type="button" className="app-menu-item" onClick={() => go('/how-to-play')}>
                <BookIcon size={18} />
                <span>{t('common.howToPlay')}</span>
                <ChevronRightIcon size={16} className="app-menu-chevron" />
              </button>
              <button type="button" className="app-menu-item" onClick={() => { close(); openWhatsNew(); }}>
                <InfoIcon size={18} />
                <span>{t('menu.whatsNew')}</span>
                <ChevronRightIcon size={16} className="app-menu-chevron" />
              </button>
              <ProfileMenuItem onNavigate={close} />
              <FriendsMenuItem onNavigate={close} />
              <RecoveryMenuItem onNavigate={close} />
              <button type="button" className="app-menu-item" onClick={() => go('/help')}>
                <HelpIcon />
                <span>{t('menu.help')}</span>
                <ChevronRightIcon size={16} className="app-menu-chevron" />
              </button>
              <button type="button" className="app-menu-item" onClick={openSupport}>
                <SupportIcon />
                <span>{t('menu.support')}</span>
                <ChevronRightIcon size={16} className="app-menu-chevron" />
              </button>
              <button type="button" className="app-menu-item" onClick={openLegal}>
                <ShieldIcon />
                <span>{t('menu.legal')}</span>
                <ChevronRightIcon size={16} className="app-menu-chevron" />
              </button>
              <button type="button" className="app-menu-item" onClick={share}>
                <ShareIcon size={17} />
                <span>{t('menu.shareApp')}</span>
              </button>
              {canInstall && (
                <button type="button" className="app-menu-item" onClick={install}>
                  <DownloadIcon size={18} />
                  <span>{t('menu.install')}</span>
                </button>
              )}
            </nav>

            <section className="app-menu-section" aria-labelledby="app-menu-settings">
              <h2 id="app-menu-settings" className="app-menu-eyebrow">{t('menu.settings')}</h2>
              <label className="app-menu-toggle">
                <span className="app-menu-toggle-text"><span>{t('menu.music')}</span></span>
                <input type="checkbox" role="switch" checked={!isMuted} onChange={toggleMute} />
              </label>
              <label className="app-menu-toggle">
                <span className="app-menu-toggle-text"><span>{t('menu.effects')}</span></span>
                <input type="checkbox" role="switch" checked={!sfxMuted} onChange={toggleSfx} />
              </label>
              <VibrationToggle />
              {/* Alerts for every game (friends.js on the server): turn, rematch, match found, room waiting. */}
              <TurnNotifyToggle />
              <label className="app-menu-toggle">
                <span className="app-menu-toggle-text">
                  <span>{t('menu.announcements')}</span>
                  <small>{t('menu.announcementsHint')}</small>
                </span>
                <input type="checkbox" role="switch" checked={announce} onChange={(e) => { setAnnounce(e.target.checked); setAnnouncements(e.target.checked); }} />
              </label>
              <label className="app-menu-toggle">
                <span className="app-menu-toggle-text">
                  <span>{t('menu.phoneLayout')}</span>
                  <small>{t('menu.phoneLayoutHint')}</small>
                </span>
                <select
                  className="app-menu-select"
                  value={phoneLayout || 'auto'}
                  onChange={(e) => setPhoneLayout(e.target.value)}
                >
                  <option value="auto">{t('menu.layoutAuto')}</option>
                  <option value="on">{t('menu.layoutOn')}</option>
                  <option value="off">{t('menu.layoutOff')}</option>
                </select>
              </label>
              <label className="app-menu-toggle">
                <span className="app-menu-toggle-text">
                  <span>{t('menu.language')}</span>
                  <small>{t('menu.languageHint')}</small>
                </span>
                <select
                  className="app-menu-select"
                  value={lang === 'hi' ? 'hi' : 'en'}
                  onChange={(e) => setLang(e.target.value)}
                  aria-label={t('menu.language')}
                >
                  {LANGUAGES.map(l => <option key={l.id} value={l.id} lang={l.id}>{l.label}</option>)}
                </select>
              </label>
            </section>

            <section className="app-menu-section" aria-labelledby="app-menu-bingo">
              <h2 id="app-menu-bingo" className="app-menu-eyebrow">{t('menu.bingo')}</h2>
              <TutorialMenuItem onNavigate={close} />
              <label className="app-menu-toggle">
                <span className="app-menu-toggle-text">
                  <span>{t('menu.coach')}</span>
                  <small>{t('menu.coachHint')}</small>
                </span>
                <input type="checkbox" role="switch" checked={Boolean(coach)} onChange={(e) => setCoach(e.target.checked)} />
              </label>
            </section>

            <footer className="app-menu-foot">
              <InfoIcon size={14} />
              <span>{t('hub.brand')} {t('menu.version', { version: APP_VERSION })}</span>
              <span aria-hidden="true">&middot;</span>
              <span>&copy; {new Date().getFullYear()} Tarnala Sribatsa Patro</span>
            </footer>
          </aside>
        </div>
      , document.body)}

      {createPortal(<SupportModal isOpen={supportOpen} onClose={closeSupport} />, document.body)}
      {createPortal(<LegalModal isOpen={legalOpen} onClose={closeLegal} />, document.body)}
      <ProfileLayer />
    </>
  );
}
