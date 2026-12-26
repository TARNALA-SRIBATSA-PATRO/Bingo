import { useReal } from '../play/real';
import TopActions from '../components/TopActions';
import ProgressCard from '../progress/ProgressCard';
import { useIsInstalledApp } from '../utils/phoneLayout';
import { openFriends } from '../utils/friends';
import { openProfile } from '../components/ProfileMenuItems';
import HubRankedKey from '../components/HubRankedKey';
import HubShelves from '../components/HubShelves';
import BrandLogo from '../components/BrandLogo';
import { useT } from '../i18n';
import './LandingPage.css';

const FAQ = [1, 2, 3, 4];

function FriendsGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

function ProfileGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1" />
    </svg>
  );
}

// The Khel Mandi hub: header, then every game that is available (components/HubShelves.jsx).
export default function LandingPage() {
  const t = useT();
  const installed = useIsInstalledApp();
  useReal();

  return (
    <div className={`landing-page hub${installed ? ' is-app' : ''}`}>
      <TopActions />

      <main className="landing-content">
        <header className="hub-head">
          <div className="hub-brand">
            <BrandLogo size={40} />
          </div>
          <h1 className="hub-h1">{t('hub.h1')}</h1>
          <p className="hub-lead">{t('hub.lead')}</p>
          <div className="hub-quick">
            <button type="button" className="btn btn-sm btn-secondary rl-key hub-key" onClick={() => openFriends('friends')}>
              <FriendsGlyph /> {t('hub.friends')}
            </button>
            <button type="button" className="btn btn-sm btn-secondary rl-key hub-key" onClick={openProfile}>
              <ProfileGlyph /> {t('hub.profile')}
            </button>
            <HubRankedKey />
          </div>
        </header>

        <ProgressCard />

        <HubShelves />

        {!installed && (
          <section className="landing-faq" aria-label={t('hub.faqTitle')}>
            <h2 className="eyebrow">{t('hub.faqTitle')}</h2>
            {FAQ.map((n) => (
              <details key={n} className="faq-item">
                <summary>{t(`hub.faq${n}q`)}</summary>
                <p>{t(`hub.faq${n}a`)}</p>
              </details>
            ))}
          </section>
        )}
      </main>
    </div>
  );
}
