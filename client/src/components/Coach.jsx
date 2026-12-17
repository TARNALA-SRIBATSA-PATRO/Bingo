import { useSetting, setSetting } from '../utils/settings';
import { CompassIcon } from './Icons';
import { useT } from '../i18n';
import './Coach.css';

// The in-game guide. The same `coach` setting is also switched from the app menu; this toggle
// lets the player turn it on right where the tips appear.
export function GuideToggle() {
  const t = useT();
  const [coach] = useSetting('coach');
  const on = Boolean(coach);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      className={`guide-toggle ${on ? 'on' : ''}`}
      onClick={() => setSetting('coach', !on)}
      title={on ? t('coach.guideOff') : t('coach.guideOn')}
    >
      <CompassIcon size={15} />
      <span className="guide-toggle-label">{t('game.guide')}</span>
      <span className="guide-switch" aria-hidden="true"><span className="guide-knob" /></span>
    </button>
  );
}

// One or two short lines of advice, with an optional action button.
export function CoachTip({ lines, action }) {
  const list = (Array.isArray(lines) ? lines : [lines]).filter(Boolean);
  if (list.length === 0) return null;
  return (
    <div className="coach-tip" role="status" aria-live="polite">
      <CompassIcon size={16} className="coach-tip-icon" />
      <div className="coach-tip-text">
        {list.map((line, i) => <p key={i}>{line}</p>)}
      </div>
      {action}
    </div>
  );
}
