import { useNavigate } from 'react-router-dom';
import { useSocket } from '../context/SocketContext';
import { useT, useLang } from '../i18n';
import { gameName, isPlayable } from '../play/catalog';
import { tierText, seasonText, useRankMe } from '../play/ranked';
import RankBadge from './RankBadge';

const ORDER = ['bronze', 'silver', 'gold', 'platinum', 'diamond'];
const score = (c) => (c.placed ? ORDER.indexOf(c.tier) * 3 + (3 - (c.div || 1)) : -1);

// Profile sheet: your best ranked tiers this season, and a way to the Ranked page.
export default function ProfileRanked({ onClose }) {
  const t = useT();
  const lang = useLang();
  const navigate = useNavigate();
  const { socket, connected } = useSocket() || {};
  const { data } = useRankMe(socket, connected);
  const list = Object.entries(data?.games || {}).filter(([id]) => isPlayable(id))
    .sort((a, b) => score(b[1]) - score(a[1]) || (b[1].played - a[1].played)).slice(0, 3);
  const open = () => { onClose?.(); navigate('/ranked'); };

  return (
    <section className="profile-section" aria-labelledby="profile-ranked">
      <h4 id="profile-ranked" className="eyebrow">{t('rank.title')}</h4>
      {data?.season && <p className="profile-empty">{seasonText(t, data.season, lang)}</p>}
      {list.length === 0 ? (
        <p className="profile-empty">{t('rank.none')}</p>
      ) : (
        <ul className="profile-ranked-list">
          {list.map(([id, card]) => (
            <li key={id}>
              {card.placed ? <RankBadge tier={card.tier} div={card.div} size={28} /> : <RankBadge size={28} />}
              <span className="pr-name">{gameName(id, lang, t)}</span>
              <span className="pr-tier">{tierText(t, card)}</span>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="btn btn-sm btn-secondary profile-ranked-more" onClick={open}>{t('rank.seeAll')}</button>
    </section>
  );
}
