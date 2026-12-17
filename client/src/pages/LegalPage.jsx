import { useNavigate } from 'react-router-dom';
import LegalContent from '../components/LegalContent';
import TopActions from '../components/TopActions';
import { ArrowLeftIcon } from '../components/Icons';
import { useT } from '../i18n';
import './LegalPage.css';

export default function LegalPage() {
  const t = useT();
  const navigate = useNavigate();

  return (
    <div className="legal-page">
      <TopActions />

      <button className="btn btn-ghost back-btn legal-back-btn" onClick={() => navigate('/')}>
        <ArrowLeftIcon size={16} />
        <span>{t('common.back')}</span>
      </button>

      <main className="legal-page-container">
        <header className="legal-page-header">
          <div className="brand" aria-label="Bingo">
            {'BINGO'.split('').map((letter) => (
              <span key={letter} className="brand-tile">{letter}</span>
            ))}
          </div>
          <h1 className="legal-page-h1">{t('legalChrome.pageTitle')}</h1>
          <p className="legal-page-tagline">{t('legalChrome.tagline')}</p>
        </header>

        <div className="legal-page-card">
          <LegalContent />
        </div>
      </main>
    </div>
  );
}
