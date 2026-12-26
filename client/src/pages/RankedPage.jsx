import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import TopActions from '../components/TopActions';
import RankBadge from '../components/RankBadge';
import { ArrowLeftIcon } from '../components/Icons';
import { useSocket } from '../context/SocketContext';
import { useT, useLang } from '../i18n';
import { gameName, isPlayable } from '../play/catalog';
import GameArt from '../play/GameArt';
import { socketCall } from '../play/socketCall';
import { getDeviceId } from '../utils/identity';
import { tierText, seasonText, seasonName, useRankMe } from '../play/ranked';
import { RANK_UPDATE_EVENT } from '../components/RankedLayer';
import './LegalPage.css';
import './RankedPage.css';

// /ranked: this season, your tier in each game you have played ranked, past seasons, and the top
// players of one game. Tiers only, never rating numbers (server/ranked.js).
export default function RankedPage() {
  const t = useT();
  const lang = useLang();
  const navigate = useNavigate();
  const { socket, connected } = useSocket() || {};
  const [bump, setBump] = useState(0);
  useEffect(() => {
    const on = () => setBump((n) => n + 1);
    window.addEventListener(RANK_UPDATE_EVENT, on);
    return () => window.removeEventListener(RANK_UPDATE_EVENT, on);
  }, []);
  const { loading, data } = useRankMe(socket, connected, null, bump);

  const mine = useMemo(() => Object.entries(data?.games || {}).filter(([id]) => isPlayable(id))
    .sort((a, b) => (b[1].played || 0) - (a[1].played || 0)), [data]);
  const boardGames = useMemo(() => (data?.rankedGames || []).filter((id) => isPlayable(id))
    .sort((a, b) => gameName(a, lang, t).localeCompare(gameName(b, lang, t))), [data, lang, t]);
  const [boardGame, setBoardGame] = useState('');
  useEffect(() => {
    if (!boardGame && boardGames.length) setBoardGame(mine[0]?.[0] || (boardGames.includes('chess') ? 'chess' : boardGames[0]));
  }, [boardGames, mine, boardGame]);
  const [board, setBoard] = useState(null);
  useEffect(() => {
    if (!socket || !connected || !boardGame) return undefined;
    let alive = true;
    setBoard(null);
    socketCall(socket, 'rank:board', { deviceId: getDeviceId(), gameId: boardGame }).then((res) => { if (alive) setBoard(res?.success ? res : { rows: [], failed: true }); });
    return () => { alive = false; };
  }, [socket, connected, boardGame, bump]);

  const past = Object.entries(data?.past || {}).sort((a, b) => b[0].localeCompare(a[0]));

  return (
    <div className="legal-page ranked-page">
      <TopActions />
      <button type="button" className="btn btn-ghost back-btn legal-back-btn" onClick={() => navigate('/')}>
        <ArrowLeftIcon size={16} />
        <span>{t('common.back')}</span>
      </button>

      <main className="legal-page-container">
        <header className="legal-page-header ranked-head">
          <RankBadge tier="gold" div={1} size={40} />
          <div>
            <h1 className="legal-page-h1">{t('rank.title')}</h1>
            {data?.season && <p className="ranked-season">{seasonText(t, data.season, lang)}</p>}
          </div>
        </header>

        <section className="legal-page-card ranked-card" aria-labelledby="ranked-mine">
          <h2 id="ranked-mine">{t('rank.yourRanks')}</h2>
          {!connected ? <p className="ranked-note">{t('play.offline')}</p>
            : loading ? <p className="ranked-note">{t('common.loading')}</p>
              : mine.length === 0 ? <p className="ranked-note">{t('rank.none')}</p> : (
                <ul className="ranked-list">
                  {mine.map(([id, card]) => (
                    <li key={id}>
                      <button type="button" className="ranked-row" onClick={() => navigate(`/play/${id}?tab=ranked`)}>
                        <span className="ranked-art"><GameArt id={id} size={36} /></span>
                        <span className="ranked-row-text">
                          <strong>{gameName(id, lang, t)}</strong>
                          <span>{tierText(t, card)}</span>
                          {card.placed && (
                            <span className="ranked-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={card.pct} aria-label={t('rank.toNext')}>
                              <span style={{ width: `${card.pct}%` }} />
                            </span>
                          )}
                        </span>
                        <span className="ranked-row-side">
                          {card.placed ? <RankBadge tier={card.tier} div={card.div} size={36} label={tierText(t, card)} /> : <RankBadge size={36} label={tierText(t, card)} />}
                          <small>{t('rank.record', { w: card.w, l: card.l })}</small>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
        </section>

        <section className="legal-page-card ranked-card" aria-labelledby="ranked-top">
          <div className="ranked-card-head">
            <h2 id="ranked-top">{t('rank.top')}</h2>
            {boardGames.length > 0 && (
              <select value={boardGame} onChange={(e) => setBoardGame(e.target.value)} aria-label={t('rank.pickGame')}>
                {boardGames.map((id) => <option key={id} value={id}>{gameName(id, lang, t)}</option>)}
              </select>
            )}
          </div>
          {!board ? <p className="ranked-note">{connected ? t('common.loading') : t('play.offline')}</p>
            : board.rows.length === 0 ? <p className="ranked-note">{t('rank.boardEmpty')}</p> : (
              <ol className="ranked-board">
                {board.rows.map((r) => (
                  <li key={r.rank} className={r.me ? 'is-me' : ''}>
                    <span className="ranked-pos">{r.rank}</span>
                    <span className="ranked-name">{r.name || t('rank.player')}{r.me ? ` (${t('rank.you')})` : ''}</span>
                    <RankBadge tier={r.tier} div={r.div} size={28} />
                    <span className="ranked-tier">{tierText(t, { placed: true, tier: r.tier, div: r.div })}</span>
                  </li>
                ))}
              </ol>
            )}
          {board?.mine && !board.rows.some((r) => r.me) && (
            <p className="ranked-note ranked-mine-pos">{t('rank.yourPlace', { n: board.mine.rank })}</p>
          )}
        </section>

        {past.length > 0 && (
          <section className="legal-page-card ranked-card" aria-labelledby="ranked-past">
            <h2 id="ranked-past">{t('rank.past')}</h2>
            {past.map(([season, best]) => (
              <div key={season} className="ranked-past">
                <h3>{seasonName(t, season)}</h3>
                <ul>
                  {Object.entries(best).filter(([id]) => isPlayable(id)).map(([id, b]) => (
                    <li key={id}><RankBadge tier={b.tier} div={b.div} size={24} /> <span>{gameName(id, lang, t)}</span> <span className="ranked-tier">{tierText(t, { placed: true, ...b })}</span></li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        )}

        <section className="legal-page-card ranked-card" aria-labelledby="ranked-how">
          <h2 id="ranked-how">{t('rank.howTitle')}</h2>
          <ul className="ranked-how">
            {[1, 2, 3, 4, 5].map((n) => <li key={n}>{t(`rank.how${n}`)}</li>)}
          </ul>
        </section>
      </main>
    </div>
  );
}
