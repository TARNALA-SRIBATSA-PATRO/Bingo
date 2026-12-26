import { useNavigate } from 'react-router-dom';
import BrandLogo from '../components/BrandLogo';
import TopActions from '../components/TopActions';
import { ArrowLeftIcon } from '../components/Icons';
import { useT, useLang } from '../i18n';
import { appName } from '../utils/appName';
import { HELP } from './helpContent';
import './LegalPage.css';
import './HelpPage.css';

// /help: the common questions, each a row that opens.
export default function HelpPage() {
  const t = useT();
  const lang = useLang();
  const navigate = useNavigate();
  const app = appName(lang);
  const site = window.location.host;
  const fill = (s) => s.replaceAll('{app}', app).replaceAll('{site}', site);

  return (
    <div className="legal-page">
      <TopActions />

      <button className="btn btn-ghost back-btn legal-back-btn" onClick={() => navigate('/')}>
        <ArrowLeftIcon size={16} />
        <span>{t('common.back')}</span>
      </button>

      <main className="legal-page-container">
        <header className="legal-page-header">
          <BrandLogo size={40} />
          <h1 className="legal-page-h1">{t('menu.help')}</h1>
        </header>

        <div className="legal-page-card help-card">
          {(HELP[lang] || HELP.en).map(group => (
            <section key={group.topic} className="help-group">
              <h2>{group.topic}</h2>
              {group.items.map(([q, a]) => (
                <details key={q}>
                  <summary>{q}</summary>
                  <p>{fill(a)}</p>
                </details>
              ))}
            </section>
          ))}
        </div>
      </main>
    </div>
  );
}
