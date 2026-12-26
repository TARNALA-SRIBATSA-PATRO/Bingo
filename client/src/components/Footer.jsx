import React, { useState } from 'react';
import { useLocation } from 'react-router-dom';
import LegalModal from './LegalModal';
import { useIsInstalledApp } from '../utils/phoneLayout';
import useBackClosable from '../hooks/useBackClosable';
import { useT } from '../i18n';
import './Footer.css';

export default function Footer() {
  const location = useLocation();
  const [showLegalModal, setShowLegalModal] = useState(false);
  const installed = useIsInstalledApp();
  const t = useT();
  useBackClosable(showLegalModal, () => setShowLegalModal(false));

  // No website footer on the admin console, or in the installed app (the
  // menu in the top-right holds the same links there).
  // Game pages and rooms (/play/...) are full screens without it.
  if (installed || location.pathname.startsWith('/sys-admin') || location.pathname.startsWith('/play/')) {
    return null;
  }

  const handleLegalClick = (e) => {
    // Prevent standard navigation if user is just clicking inside app,
    // allowing modal to open without refreshing or leaving active game room
    if (!e.ctrlKey && !e.metaKey && !e.shiftKey) {
      e.preventDefault();
      setShowLegalModal(true);
    }
  };

  return (
    <>
      <footer className="site-footer" role="contentinfo">
        <div className="footer-container">
          <p className="footer-text">
            <span className="copyright-part">
              &copy; {new Date().getFullYear()} Tarnala Sribatsa Patro. {t('footer.rights')}
            </span>
            <span className="footer-dot" aria-hidden="true">&middot;</span>
            <a 
              href="/legal" 
              className="footer-legal-link"
              onClick={handleLegalClick}
              title={t('footer.legalTitle')}
            >
              {t('footer.legal')}
            </a>
          </p>
        </div>
      </footer>

      <LegalModal 
        isOpen={showLegalModal} 
        onClose={() => setShowLegalModal(false)} 
      />
    </>
  );
}
