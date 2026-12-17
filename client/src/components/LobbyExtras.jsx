import { useEffect, useState } from 'react';
import { BOT_STYLES } from '../utils/botEngine';
import { QUICK_MATCH_FALLBACK_MS } from '../utils/quickMatch';
import { dailyKey, dailyLabel, dailySummary, dailyResultText, DAILY_CHANGED_EVENT } from '../utils/dailyChallenge';
import { t, useT } from '../i18n';
import './LobbyExtras.css';

// Lobby form sections for quick match, the daily challenge and the bot's playing style.

export const quickDisclosure = () => t('qm.disclosure');

// While the search runs: elapsed seconds, how many are waiting, and the disclosure.
export function QuickMatchSearching({ elapsed, waiting }) {
  const t = useT();
  const total = Math.round(QUICK_MATCH_FALLBACK_MS / 1000);
  const frac = Math.min(1, elapsed / total);
  return (
    <div className="qm-search" role="status" aria-live="polite">
      <div className="qm-balls" aria-hidden="true">
        {'BINGO'.split('').map((l, i) => (
          <span key={l} className="qm-ball" style={{ '--i': i }}>{l}</span>
        ))}
      </div>
      <strong className="qm-title">{t('qm.finding')}</strong>
      <span className="qm-time">{t('qm.seconds', { n: elapsed })}</span>
      <div className="qm-track" aria-hidden="true"><span style={{ '--frac': frac }} /></div>
      <p className="qm-sub">
        {waiting > 1 ? t('qm.waiting', { count: waiting }) : t('qm.looking')}
      </p>
      <p className="qm-note">{t('qm.disclosure')}</p>
    </div>
  );
}

export function QuickMatchIntro() {
  const t = useT();
  return (
    <div className="qm-intro">
      <p>{t('qm.intro')}</p>
      <p className="qm-note">{t('qm.disclosure')}</p>
    </div>
  );
}

// Cautious / Balanced / Aggressive for the regular bot game.
export function BotStyleField({ value, onChange }) {
  const t = useT();
  const current = BOT_STYLES.find(s => s.id === value) || BOT_STYLES[1];
  return (
    <div className="form-group style-group">
      <span className="style-head" id="bot-style-label">{t('bot.style')}</span>
      <div className="style-options" role="radiogroup" aria-labelledby="bot-style-label">
        {BOT_STYLES.map(s => (
          <button
            key={s.id}
            type="button"
            role="radio"
            aria-checked={s.id === current.id}
            className={`style-option ${s.id === current.id ? 'active' : ''}`}
            onClick={() => onChange(s.id)}
          >
            {t(`bot.style.${s.id}`)}
          </button>
        ))}
      </div>
      <p className="style-desc">{t(`bot.styleDesc.${current.id}`)}</p>
    </div>
  );
}

// Today's status: scored attempt or practice, the day's best and the streak.
export function useDailySummary() {
  const [summary, setSummary] = useState(() => dailySummary(dailyKey()));
  useEffect(() => {
    const refresh = () => setSummary(dailySummary(dailyKey()));
    window.addEventListener(DAILY_CHANGED_EVENT, refresh);
    window.addEventListener('focus', refresh);
    return () => {
      window.removeEventListener(DAILY_CHANGED_EVENT, refresh);
      window.removeEventListener('focus', refresh);
    };
  }, []);
  return summary;
}

export function DailyChallengeInfo({ summary }) {
  const t = useT();
  const { key, scored, best, streak } = summary;
  return (
    <div className="daily-info">
      <div className="daily-head">
        <span className="eyebrow">{t('daily.today')}</span>
        <span className="tag tag-brass">{dailyLabel(key)}</span>
      </div>
      <p className="daily-text">{t('daily.text')}</p>
      <dl className="daily-stats">
        <div><dt>{t('daily.today')}</dt><dd>{scored ? dailyResultText(scored.calls, scored.won) : t('daily.notPlayed')}</dd></div>
        <div><dt>{t('daily.best')}</dt><dd>{best !== null ? t('daily.calls', { count: best }) : t('daily.noneYet')}</dd></div>
        <div><dt>{t('daily.streak')}</dt><dd>{t('daily.days', { count: streak })}</dd></div>
      </dl>
      {scored && <p className="daily-practice">{t('daily.practice')}</p>}
    </div>
  );
}
