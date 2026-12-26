import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { useGame } from '../context/GameContext';
import useModalA11y from '../hooks/useModalA11y';
import useBackClosable from '../hooks/useBackClosable';
import { shouldShowWhatsNew, markWhatsNewSeen, WHATS_NEW_EVENT } from '../utils/whatsNew';
import { GridIcon, PlayIcon, BotIcon, CheckIcon } from './Icons';
import BrandLogo from './BrandLogo';
import { useT } from '../i18n';
import './WhatsNewSheet.css';

// Screens where the notice may open by itself: the hub, Bingo's lobby and the guide. Never over a
// room, a game or an invite link the player opened, and never on the admin page.
const QUIET_PATHS = ['/', '/lobby', '/how-to-play'];

function CloseIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <line x1="6" y1="6" x2="18" y2="18" />
      <line x1="18" y1="6" x2="6" y2="18" />
    </svg>
  );
}

// One-time "Bingo is now Khel Mandi" sheet for players of the old app (utils/whatsNew.js), and
// the same sheet on demand from the menu.
export default function WhatsNewSheet() {
  const t = useT();
  const navigate = useNavigate();
  const location = useLocation();
  const { roomData } = useGame() || {};
  const [open, setOpen] = useState(false);
  const panelRef = useRef(null);

  const inRoom = Boolean(roomData?.id);
  const quiet = QUIET_PATHS.includes(location.pathname) && !inRoom && !/[?&]room=/.test(location.search);

  useEffect(() => {
    if (!open && quiet && shouldShowWhatsNew()) {
      // A short pause lets the screen settle first, so the sheet does not pop up mid-load.
      const id = setTimeout(() => { if (shouldShowWhatsNew()) setOpen(true); }, 700);
      return () => clearTimeout(id);
    }
    return undefined;
  }, [open, quiet]);

  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(WHATS_NEW_EVENT, show);
    return () => window.removeEventListener(WHATS_NEW_EVENT, show);
  }, []);

  const close = useCallback(() => {
    markWhatsNewSeen();
    setOpen(false);
  }, []);
  useModalA11y(panelRef, close, open);
  useBackClosable(open, close);

  const go = (path) => {
    close();
    if (location.pathname !== path) navigate(path);
  };

  if (!open) return null;

  const points = [
    { icon: <GridIcon size={16} />, text: t('whatsNew.p1') },
    { icon: <CheckIcon size={16} />, text: t('whatsNew.p2') },
    { icon: <BotIcon size={16} />, text: t('whatsNew.p3') },
    { icon: <PlayIcon size={16} />, text: t('whatsNew.p4') }
  ];

  return createPortal(
    <div className="modal-overlay whats-new-overlay" onClick={close}>
      <div
        ref={panelRef}
        className="modal-content whats-new"
        role="dialog"
        aria-modal="true"
        aria-labelledby="whats-new-title"
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" className="icon-btn sm plain whats-new-close" onClick={close} aria-label={t('common.close')} title={t('common.close')}>
          <CloseIcon />
        </button>
        <div className="whats-new-head">
          <BrandLogo size={44} />
          <span className="tag tag-brass">{t('whatsNew.eyebrow')}</span>
        </div>
        <h2 id="whats-new-title" className="whats-new-title">{t('whatsNew.title')}</h2>
        <p className="whats-new-body">{t('whatsNew.body')}</p>
        <ul className="whats-new-points">
          {points.map((p, i) => (
            <li key={i}><span className="whats-new-icon" aria-hidden="true">{p.icon}</span><span>{p.text}</span></li>
          ))}
        </ul>
        <div className="whats-new-actions">
          <button type="button" className="btn btn-primary" onClick={() => go('/')}>{t('whatsNew.explore')}</button>
          <button type="button" className="btn btn-secondary" onClick={() => go('/lobby')}>{t('whatsNew.playBingo')}</button>
        </div>
      </div>
    </div>,
    document.body
  );
}
