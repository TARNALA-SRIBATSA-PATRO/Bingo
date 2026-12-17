import { useNavigate } from 'react-router-dom';
import TopActions from '../components/TopActions';
import { ArrowLeftIcon, PlayIcon, CopyIcon, CrownIcon, ShuffleIcon, CheckIcon, CrosshairIcon, TrophyIcon, RefreshIcon } from '../components/Icons';
import { requestTutorial } from '../utils/tutorial';
import { useT } from '../i18n';
import './HowToPlay.css';

const SAMPLE_CARD = [14, 7, 22, 3, 19, 11, 25, 1, 16, 8, 4, 20, 13, 6, 24, 17, 9, 2, 21, 12, 5, 15, 18, 10, 23];

const buildSteps = (t) => [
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
          <span className="htp-chip" style={{ '--chip': '#e8775d' }}><CrownIcon size={12} /> Alex</span>
          <span className="htp-chip" style={{ '--chip': '#5fb3e6' }}>Sam</span>
          <span className="htp-chip" style={{ '--chip': '#63cfa3' }}>Jordan</span>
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
          <div className="htp-call" style={{ '--chip': '#e8775d' }}>17</div>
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

export default function HowToPlay() {
  const navigate = useNavigate();
  const t = useT();
  const steps = buildSteps(t);

  return (
    <div className="htp-page">
      <TopActions />

      <header className="htp-header">
        <button className="btn btn-ghost back-btn" onClick={() => navigate('/')}>
          <ArrowLeftIcon size={16} />
          <span>{t('common.back')}</span>
        </button>
        <h1>{t('htp.title')}</h1>
        <p>{t('htp.lead')}</p>
      </header>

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

      <div className="htp-footer">
        <button className="btn btn-primary btn-large" onClick={() => navigate('/lobby')}>
          <PlayIcon size={18} />
          {t('common.play')}
        </button>
        <button className="btn btn-secondary btn-large" onClick={requestTutorial} type="button">
          <CrosshairIcon size={18} />
          {t('tutorial.howToPlayButton')}
        </button>
      </div>
    </div>
  );
}
