import { useNavigate } from 'react-router-dom';
import { useT } from '../i18n';
import RankBadge from './RankBadge';

// Hub header key to the Ranked page (pages/RankedPage.jsx).
export default function HubRankedKey() {
  const t = useT();
  const navigate = useNavigate();
  return (
    <button type="button" className="btn btn-sm btn-secondary rl-key hub-key" onClick={() => navigate('/ranked')}>
      <RankBadge tier="gold" div={1} size={18} /> {t('rank.title')}
    </button>
  );
}
