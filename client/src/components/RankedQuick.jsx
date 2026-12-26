import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSocket } from '../context/SocketContext';
import { useT } from '../i18n';
import RankBadge from './RankBadge';
import { RANK_UPDATE_EVENT } from './RankedLayer';
import { tierText, useRankMe } from '../play/ranked';

// Casual or Ranked, inside the game page's quick match panel (pages/GamePlay.jsx), with your tier
// for this game. Renders nothing for a game without ranked play.
export default function RankedQuick({ gameId, ranked, setRanked }) {
  const t = useT();
  const { socket, connected } = useSocket() || {};
  const [bump, setBump] = useState(0);
  useEffect(() => {
    const on = () => setBump((n) => n + 1);
    window.addEventListener(RANK_UPDATE_EVENT, on);
    return () => window.removeEventListener(RANK_UPDATE_EVENT, on);
  }, []);
  const { data } = useRankMe(socket, connected, gameId, bump);
  const rankable = Boolean(data?.rankable);
  useEffect(() => { if (data && !rankable && ranked) setRanked(false); }, [data, rankable, ranked, setRanked]);
  if (!rankable) return null;

  const card = data.card;
  const blocked = data.blocked;
  let blockText = '';
  if (blocked?.code === 'ranked-cooldown' && blocked.until) {
    const mins = Math.max(1, Math.ceil((blocked.until - Date.now()) / 60000));
    blockText = t('rank.err.cooldownMins', { n: mins });
  } else if (blocked?.code) blockText = t(`rank.err.${blocked.code}`);

  return (
    <div className="play-field ranked-quick">
      <span className="play-label">{t('rank.mode')}</span>
      <div className="play-seg" role="radiogroup" aria-label={t('rank.mode')}>
        <button type="button" role="radio" aria-checked={!ranked} className={!ranked ? 'is-on' : ''} onClick={() => setRanked(false)}>{t('rank.casual')}</button>
        <button type="button" role="radio" aria-checked={ranked} className={ranked ? 'is-on' : ''} onClick={() => setRanked(true)}>{t('rank.ranked')}</button>
      </div>
      {ranked && (
        <div className="ranked-quick-card">
          {card?.placed ? <RankBadge tier={card.tier} div={card.div} size={34} /> : <RankBadge size={34} />}
          <span className="ranked-quick-text">
            <strong>{tierText(t, card)}</strong>
            <span>{blockText || (card?.placed ? t('rank.quickNote') : t('rank.placementNote'))}</span>
          </span>
          <Link to="/ranked" className="ranked-quick-link">{t('rank.seeAll')}</Link>
        </div>
      )}
    </div>
  );
}
