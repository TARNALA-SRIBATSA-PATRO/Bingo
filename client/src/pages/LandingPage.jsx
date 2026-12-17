import { useNavigate } from 'react-router-dom';
import TopActions from '../components/TopActions';
import StreakChip from '../components/StreakChip';
import { PlayIcon, BookIcon } from '../components/Icons';
import { useIsInstalledApp } from '../utils/phoneLayout';
import useFixedScreen from '../hooks/useFixedScreen';
import { useT } from '../i18n';
import './LandingPage.css';

// home.faq1q/home.faq1a ... home.faq5q/home.faq5a in i18n/en.js
const FAQ = [1, 2, 3, 4, 5];

// A finished-looking card for the hero: two players' marks and one completed row.
const HERO_CARD = [
  [14, 7, 22, 3, 19],
  [11, 25, 1, 16, 8],
  [4, 20, 13, 6, 24],
  [17, 9, 2, 21, 12],
  [5, 15, 18, 10, 23]
];
const CORAL = '#e8775d';
const SKY = '#5fb3e6';
const MARKS = { 14: CORAL, 7: SKY, 22: CORAL, 3: SKY, 19: CORAL, 25: SKY, 13: CORAL, 9: SKY, 21: CORAL, 18: SKY, 6: CORAL };

export default function LandingPage() {
  const navigate = useNavigate();
  const t = useT();
  // The installed app shows only the game: no how-it-works or FAQ sections,
  // which are there for people finding the site in a browser.
  const installed = useIsInstalledApp();
  // In the installed app the home screen is one fixed screen on phones. In a browser tab the
  // first screen still fits without scrolling, and the sections below stay for search.
  useFixedScreen(installed);

  return (
    <div className={`landing-page${installed ? ' is-app' : ''}`}>
      <TopActions />

      <main className="landing-content">
        <section className="hero">
          <div className="hero-text">
            <div className="brand" aria-label="Bingo">
              {'BINGO'.split('').map((letter) => (
                <span key={letter} className="brand-tile">{letter}</span>
              ))}
            </div>
            <h1 className="landing-h1">{installed ? t('home.h1App') : t('home.h1Web')}</h1>
            <p className="landing-lead">{t('home.lead')}</p>
            <StreakChip />
            <div className="landing-buttons">
              <button className="btn btn-primary btn-large" onClick={() => navigate('/lobby')}>
                <PlayIcon size={18} />
                {t('common.play')}
              </button>
              <button className="btn btn-secondary btn-large" onClick={() => navigate('/how-to-play')}>
                <BookIcon size={18} />
                {t('common.howToPlay')}
              </button>
            </div>
          </div>

          <div className="hero-card" aria-hidden="true">
            <div className="hero-letters">
              {['B', 'I', 'N', 'G', 'O'].map((l, i) => (
                <span key={l} className={i < 1 ? 'lit' : ''}>{l}</span>
              ))}
            </div>
            <div className="hero-grid">
              {HERO_CARD.flat().map((n) => (
                <span key={n} className={`hero-cell ${MARKS[n] ? 'marked' : ''}`} style={MARKS[n] ? { '--caller': MARKS[n] } : undefined}>
                  {n}
                </span>
              ))}
              <span className="hero-line" />
            </div>
            <div className="hero-call">
              <span className="hero-ball" style={{ '--ball': CORAL }}>6</span>
              <span className="hero-call-text">
                <strong>{t('home.heroCall')}</strong>
                <span>{t('home.heroRow')}</span>
              </span>
            </div>
          </div>
        </section>

        {!installed && (<>
        <section className="landing-steps" aria-label={t('home.stepsLabel')}>
          <ol>
            <li>
              <span className="step-num">1</span>
              <div>
                <strong>{t('home.step1')}</strong>
                <p>{t('home.step1Text')}</p>
              </div>
            </li>
            <li>
              <span className="step-num">2</span>
              <div>
                <strong>{t('home.step2')}</strong>
                <p>{t('home.step2Text')}</p>
              </div>
            </li>
            <li>
              <span className="step-num">3</span>
              <div>
                <strong>{t('home.step3')}</strong>
                <p>{t('home.step3Text')}</p>
              </div>
            </li>
          </ol>
        </section>

        <section className="landing-faq" aria-label={t('home.faqTitle')}>
          <h2 className="eyebrow">{t('home.faqTitle')}</h2>
          {FAQ.map((n) => (
            <details key={n} className="faq-item">
              <summary>{t(`home.faq${n}q`)}</summary>
              <p>{t(`home.faq${n}a`)}</p>
            </details>
          ))}
        </section>
        </>)}
      </main>
    </div>
  );
}
