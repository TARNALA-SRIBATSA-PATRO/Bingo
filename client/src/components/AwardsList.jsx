import { joinNames } from '../utils/roundResult';
import { useT, tOr } from '../i18n';
import './ReplaySheet.css';

// Server awards carry English text; the known keys are worded here, the numbers taken from detail.
function awardText(t, a) {
  const title = tOr(`award.${a.key}.title`, a.title);
  const nums = String(a.detail || '').match(/\d+/g) || [];
  let detail = a.detail;
  if (a.key === 'fastest-line' && nums.length === 1) detail = t('award.fastest-line.detail', { n: nums[0] });
  else if (a.key === 'closest-call' && nums.length === 2) {
    detail = t('game.progressOf', { count: nums[0], target: nums[1], unit: t(/pattern/.test(a.detail) ? 'game.unit.cells' : 'game.unit.lines') });
  } else if (a.key === 'lucky-caller' && nums.length === 1) detail = t('award.lucky-caller.detail', { count: Number(nums[0]) });
  return { title, detail };
}

// End-of-round awards from the server (game:over awards): 1-3 compact rows, names only.
export default function AwardsList({ awards, playerId = null, isBot = false }) {
  const t = useT();
  const list = Array.isArray(awards) ? awards.slice(0, 3) : [];
  if (!list.length) return null;
  const nameOf = (a, i) => {
    const id = (a.ids || [])[i];
    if (id && id === playerId) return t('common.you');
    if (isBot && id === 'bot-opponent') return t('awards.theBot');
    return a.names[i];
  };
  return (
    <ul className="awards-list" aria-label={t('awards.label')}>
      {list.map(a => { const text = awardText(t, a); return (
        <li key={a.key} className="award-row">
          <span className="award-title">{text.title}</span>
          <span className="award-who">{joinNames((a.names || []).map((_, i) => nameOf(a, i)))}</span>
          {text.detail && <span className="award-detail">{text.detail}</span>}
        </li>
      ); })}
    </ul>
  );
}
