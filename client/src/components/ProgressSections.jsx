import { useStreak } from '../utils/streak';
import { useAchievements } from '../utils/achievements';
import AchievementIcon, { FlameIcon } from './AchievementIcon';
import { t as tg, useT, tOr } from '../i18n';
import './ProgressSections.css';

function streakNote(s) {
  if (s.current > 0 && !s.playedToday) return tg('streak.keepGoing');
  if (s.next) return tg('streak.next', { days: s.next.days, bonus: s.next.bonusWins });
  return tg('streak.allDone');
}

// Profile sheet: the daily play streak and the achievements grid.
export default function ProgressSections() {
  const t = useT();
  const streak = useStreak();
  const list = useAchievements();
  const unlocked = list.filter(a => a.done).length;

  return (
    <>
      <section className="profile-section" aria-labelledby="profile-streak">
        <h4 id="profile-streak" className="eyebrow">{t('streak.title')}</h4>
        <div className={`ps-streak ${streak.current > 0 ? 'on' : ''}`}>
          <span className="ps-streak-icon"><FlameIcon size={20} /></span>
          <span className="ps-streak-text">
            <strong>{t('streak.days', { count: streak.current })}</strong>
            <small>{streakNote(streak)}</small>
          </span>
          <span className="ps-streak-best">
            <strong>{streak.best}</strong>
            <small>{t('streak.best')}</small>
          </span>
        </div>
        {streak.bonusWins > 0 && (
          <p className="ps-note">{t('streak.bonus', { count: streak.bonusWins })}</p>
        )}
      </section>

      <section className="profile-section" aria-labelledby="profile-achievements">
        <h4 id="profile-achievements" className="eyebrow">{t('ach.title', { done: unlocked, total: list.length })}</h4>
        <ul className="ps-grid">
          {list.map(a => {
            const label = tOr(`ach.${a.id}`, a.label);
            return (
            <li key={a.id} className={`ps-ach ${a.done ? 'done' : 'locked'}`} aria-label={a.done ? t('ach.unlocked', { label }) : t('ach.locked', { label, progress: a.progress, target: a.target })}>
              <span className="ps-ach-icon"><AchievementIcon name={a.icon} size={18} /></span>
              <span className="ps-ach-text">
                <span className="ps-ach-name">{label}</span>
                <small>{tOr(`ach.${a.id}.desc`, a.desc)}</small>
                {!a.done && a.target > 1 && (
                  <span className="ps-progress" aria-hidden="true">
                    <span className="ps-bar"><span style={{ width: `${Math.round((a.progress / a.target) * 100)}%` }} /></span>
                    <span className="ps-ach-count">{a.progress}/{a.target}</span>
                  </span>
                )}
              </span>
            </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}
