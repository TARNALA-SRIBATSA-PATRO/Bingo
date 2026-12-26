import { useEffect, useRef, useState } from 'react';
import { useGame } from '../context/GameContext';
import { useT, useLang } from '../i18n';
import GameArt from '../play/GameArt';
import { gameName } from '../play/catalog';
import { appName } from '../utils/appName';
import { canShareFiles } from '../utils/resultImage';
import { renderShareCard } from '../utils/shareCard';
import { ShareIcon } from './Icons';
import './ShareCard.css';

// "Share" after a game: a picture card through the device's share sheet where it takes files,
// otherwise a WhatsApp link with the text and a button that saves the picture.
// resultKey / vars: the result line in i18n (share.<resultKey>).
export default function ShareCard({ gameId, resultKey, vars, className = '' }) {
  const t = useT();
  const lang = useLang();
  const { playerName } = useGame();
  const artRef = useRef(null);
  const file = useRef(null);
  const [more, setMore] = useState(false);
  const game = gameName(gameId, lang, t);
  const app = appName(lang);
  const result = t(`share.${resultKey}`, { ...vars, game });
  const url = `${window.location.origin}/play/${gameId}`;
  const text = `${t('share.message', { line: result, app })} ${url}`;

  // Drawn ahead of the tap: a share sheet only opens straight from the tap.
  const draw = () => renderShareCard({ art: artRef.current?.querySelector('svg'), game, result, name: playerName?.trim(), app, site: window.location.host })
    .then(blob => new File([blob], `${gameId}-result.png`, { type: 'image/png' }));
  useEffect(() => {
    let live = true;
    file.current = null;
    draw().then(f => { if (live) file.current = f; }).catch(() => {});
    return () => { live = false; };
  }, [gameId, result, playerName, lang]); // eslint-disable-line react-hooks/exhaustive-deps

  const onShare = async () => {
    if (!canShareFiles()) { setMore(true); return; }
    try {
      await navigator.share({ files: [file.current || await draw()], text });
    } catch (err) {
      if (err?.name !== 'AbortError') setMore(true);
    }
  };

  const save = async () => {
    const f = file.current || await draw().catch(() => null);
    if (!f) return;
    const href = URL.createObjectURL(f);
    const a = document.createElement('a');
    a.href = href;
    a.download = f.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 4000);
  };

  return (
    <div className={`share-card ${className}`}>
      <span ref={artRef} hidden><GameArt id={gameId} /></span>
      {more ? (
        <div className="share-card-more">
          <a className="btn btn-secondary" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">{t('share.whatsapp')}</a>
          <button type="button" className="btn btn-secondary" onClick={save}>{t('share.save')}</button>
        </div>
      ) : (
        <button type="button" className="btn btn-secondary share-card-btn" onClick={onShare} aria-label={t('result.shareLabel')}>
          <ShareIcon size={16} />
          <span>{t('result.share')}</span>
        </button>
      )}
    </div>
  );
}
