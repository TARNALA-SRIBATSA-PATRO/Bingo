import { useStreak } from '../utils/streak';
import { FlameIcon } from './AchievementIcon';
import { openProfile } from './ProfileMenuItems';
import { useT } from '../i18n';
import './StreakChip.css';

// Home screen: the daily play streak as a small chip; opens the Profile sheet. Hidden with no streak.
export default function StreakChip({ className = '' }) {
  const s = useStreak();
  const t = useT();
  if (!s.current) return null;
  const label = t('streak.chip', { count: s.current });
  return (
    <button
      type="button"
      className={`streak-chip ${s.playedToday ? 'today' : 'pending'} ${className}`}
      onClick={() => openProfile()}
      title={s.playedToday ? t('streak.chipToday') : t('streak.chipPending')}
    >
      <FlameIcon size={14} />
      <span>{label}</span>
      {!s.playedToday && <span className="streak-chip-note">{t('streak.playToday')}</span>}
    </button>
  );
}
