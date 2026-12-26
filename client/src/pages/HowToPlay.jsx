import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import TopActions from '../components/TopActions';
import BrandLogo from '../components/BrandLogo';
import { ArrowLeftIcon, PlayIcon, CopyIcon, CrownIcon, ShuffleIcon, CheckIcon, CrosshairIcon, TrophyIcon, RefreshIcon, BotIcon, BookIcon, ChatIcon, GridIcon } from '../components/Icons';
import { requestTutorial } from '../utils/tutorial';
import { useSetting } from '../utils/settings';
import { CATALOG, isPlayable, gameName } from '../play/catalog';
import { openTutorial, hasTutorial } from '../play/tutorial';
import { useT, useLang } from '../i18n';
import './HowToPlay.css';

const SAMPLE_CARD = [14, 7, 22, 3, 19, 11, 25, 1, 16, 8, 4, 20, 13, 6, 24, 17, 9, 2, 21, 12, 5, 15, 18, 10, 23];

// Bingo's own steps (it keeps its rooms and 5x5 card screens).
const buildBingoSteps = (t) => [
  {
    title: t('htp.s1'),
    desc: t('htp.s1d'),
    visual: (
      <div className="htp-visual">
        <div className="htp-code">
          <span className="eyebrow">{t('htp.room')}</span>
          <span className="htp-code-value">ABCD12</span>
          <CopyIcon size={14} />
        </div>
        <div className="htp-chips">
          <span className="htp-chip" style={{ '--chip': '#ee6a4f' }}><CrownIcon size={12} /> Alex</span>
          <span className="htp-chip" style={{ '--chip': '#3d8bf2' }}>Sam</span>
          <span className="htp-chip" style={{ '--chip': '#27c2a0' }}>Jordan</span>
        </div>
      </div>
    )
  },
  {
    title: t('htp.s2'),
    desc: t('htp.s2d'),
    visual: (
      <div className="htp-visual">
        <div className="htp-grid">
          {SAMPLE_CARD.map((n, i) => (
            <div key={n} className={`htp-cell ${i === 7 || i === 15 ? 'hi' : ''}`}>{n}</div>
          ))}
        </div>
        <div className="htp-row">
          <span className="tag"><ShuffleIcon size={12} /> {t('htp.shuffle')}</span>
          <span className="tag tag-ok"><CheckIcon size={12} /> {t('htp.filled')}</span>
        </div>
      </div>
    )
  },
  {
    title: t('htp.s3'),
    desc: t('htp.s3d'),
    visual: (
      <div className="htp-visual">
        <div className="htp-turn"><CrosshairIcon size={14} /> {t('htp.yourTurn')}</div>
        <div className="htp-row">
          <div className="htp-call" style={{ '--chip': '#ee6a4f' }}>17</div>
          <div className="htp-call-text">
            <strong>{t('htp.called17')}</strong>
            <span>{t('htp.markedAll')}</span>
          </div>
        </div>
      </div>
    )
  },
  {
    title: t('htp.s4'),
    desc: t('htp.s4d'),
    visual: (
      <div className="htp-visual">
        <div className="htp-letters">
          {['B', 'I', 'N', 'G', 'O'].map((l, i) => (
            <span key={l} className={`htp-letter ${i < 3 ? 'lit' : ''}`}>{l}</span>
          ))}
        </div>
        <ul className="htp-lines">
          <li className="done">{t('htp.row2')}</li>
          <li className="done">{t('htp.col4')}</li>
          <li className="done">{t('htp.diagonal')}</li>
          <li>{t('htp.twoMore')}</li>
        </ul>
      </div>
    )
  },
  {
    title: t('htp.s5'),
    desc: t('htp.s5d'),
    visual: (
      <div className="htp-visual">
        <div className="htp-win"><TrophyIcon size={16} /> {t('htp.alexWins')}</div>
        <div className="htp-scores">
          <span className="eyebrow">{t('htp.wins')}</span>
          <div className="htp-row">
            <span className="lead">Alex 2</span>
            <span>Sam 1</span>
            <span>Jordan 0</span>
          </div>
        </div>
        <span className="tag"><RefreshIcon size={12} /> {t('htp.hostStarts')}</span>
      </div>
    )
  }
];

// Platform steps: the same for all games.
function usePlatformSteps({ t, lang, setLang }) {
  const tutorialGames = CATALOG.filter(g => isPlayable(g.id) && hasTutorial(g.id));
  const [pick, setPick] = useState(() => (tutorialGames.find(g => g.id === 'ludo') || tutorialGames[0])?.id || '');
  const sample = ['ludo', 'chess', 'carrom', 'callbreak', 'bingo', 'tictactoe']
    .map(id => CATALOG.find(g => g.id === id))
    .filter(g => g && (g.id === 'bingo' || isPlayable(g.id)));
  return [
    {
      title: t('htp.p1'), desc: t('htp.p1d'),
      visual: (
        <div className="htp-visual">
          <div className="htp-games">
            {sample.map(g => (
              <span key={g.id} className="htp-game" style={{ '--chip': g.accent }}>{gameName(g.id, lang, t)}</span>
            ))}
          </div>
        </div>
      )
    },
    {
      title: t('htp.p2'), desc: t('htp.p2d'),
      visual: (
        <div className="htp-visual">
          <span className="tag"><BotIcon size={12} /> {t('htp.modeBot')}</span>
          <div className="htp-code">
            <span className="eyebrow">{t('htp.room')}</span>
            <span className="htp-code-value">ABCD12</span>
            <CopyIcon size={14} />
          </div>
          <span className="tag tag-brass"><ShuffleIcon size={12} /> {t('htp.modeQuick')}</span>
        </div>
      )
    },
    {
      title: t('htp.p3'), desc: t('htp.p3d'),
      visual: (
        <div className="htp-visual">
          {tutorialGames.length > 0 ? (
            <>
              <label className="htp-pick">
                <span className="eyebrow">{t('htp.game')}</span>
                <select className="app-menu-select" value={pick} onChange={e => setPick(e.target.value)}>
                  {tutorialGames.map(g => <option key={g.id} value={g.id}>{gameName(g.id, lang, t)}</option>)}
                </select>
              </label>
              <button type="button" className="btn btn-secondary" onClick={() => openTutorial(pick, lang)}>
                <PlayIcon size={16} /> {t('htp.watch')}
              </button>
            </>
          ) : <span className="tag"><PlayIcon size={12} /> {t('htp.watch')}</span>}
        </div>
      )
    },
    {
      title: t('htp.p4'), desc: t('htp.p4d'),
      visual: (
        <div className="htp-visual">
          <div className="htp-row">
            <span className="htp-icon"><PlayIcon size={18} /></span>
            <span className="htp-icon"><BookIcon size={18} /></span>
          </div>
          <span className="htp-call-text"><span>{t('htp.iconsNote')}</span></span>
        </div>
      )
    },
    {
      title: t('htp.p5'), desc: t('htp.p5d'),
      visual: (
        <div className="htp-visual">
          <div className="htp-bubble"><ChatIcon size={14} /> {t('htp.chatSample')}</div>
          <div className="htp-chips">
            <span className="htp-chip" style={{ '--chip': '#27c2a0' }}><CheckIcon size={12} /> {t('htp.friendAdded')}</span>
          </div>
        </div>
      )
    },
    {
      title: t('htp.p6'), desc: t('htp.p6d'),
      visual: (
        <div className="htp-visual">
          <div className="htp-row" role="group" aria-label={t('menu.language')}>
            <button type="button" className={`btn btn-sm ${lang !== 'hi' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setLang('en')} lang="en">English</button>
            <button type="button" className={`btn btn-sm ${lang === 'hi' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setLang('hi')} lang="hi">हिन्दी</button>
          </div>
        </div>
      )
    }
  ];
}

function StepList({ steps }) {
  return (
    <ol className="htp-steps">
      {steps.map((step, i) => (
        <li key={i} className="htp-step">
          <div className="htp-step-head">
            <span className="step-num">{i + 1}</span>
            <h2>{step.title}</h2>
          </div>
          <div className="htp-step-body">
            <p>{step.desc}</p>
            {step.visual}
          </div>
        </li>
      ))}
    </ol>
  );
}

export default function HowToPlay() {
  const navigate = useNavigate();
  const t = useT();
  const lang = useLang();
  const [, setLang] = useSetting('lang');
  const steps = usePlatformSteps({ t, lang, setLang });
  const bingoSteps = buildBingoSteps(t);

  return (
    <div className="htp-page">
      <TopActions />

      <header className="htp-header">
        <button className="btn btn-ghost back-btn" onClick={() => navigate('/')}>
          <ArrowLeftIcon size={16} />
          <span>{t('common.back')}</span>
        </button>
        <BrandLogo size={36} className="htp-brand" />
        <h1>{t('htp.title')}</h1>
        <p>{t('htp.lead')}</p>
      </header>

      <StepList steps={steps} />

      <div className="htp-footer">
        <button className="btn btn-primary btn-large" onClick={() => navigate('/')}>
          <GridIcon size={18} />
          {t('htp.explore')}
        </button>
      </div>

      <section className="htp-bingo" aria-labelledby="htp-bingo-title">
        <h2 id="htp-bingo-title" className="htp-section-title">{t('htp.bingoTitle')}</h2>
        <p className="htp-section-lead">{t('htp.bingoLead')}</p>
        <details className="htp-details">
          <summary>{t('htp.bingoSteps')}</summary>
          <StepList steps={bingoSteps} />
        </details>
        <div className="htp-footer">
          <button className="btn btn-secondary" onClick={() => navigate('/lobby')}>
            <PlayIcon size={16} />
            {t('htp.playBingo')}
          </button>
          <button className="btn btn-secondary" onClick={requestTutorial} type="button">
            <CrosshairIcon size={16} />
            {t('tutorial.howToPlayButton')}
          </button>
        </div>
      </section>
    </div>
  );
}
