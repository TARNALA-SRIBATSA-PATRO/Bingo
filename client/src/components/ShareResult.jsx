import { useState } from 'react';
import { useGame } from '../context/GameContext';
import { ShareIcon } from './Icons';
import { resultImageData, shareResultImage } from '../utils/resultImage';
import { useT } from '../i18n';
import './ShareResult.css';

// "Share" in the corner of the result popup: a picture of the round (utils/resultImage.js), shared
// where the device can share files and saved otherwise. Hidden when there is no card to draw.
export default function ShareResultButton({ className = '' }) {
  const { roomData, gameOver, playerId, showNotif } = useGame();
  const [busy, setBusy] = useState(false);
  const t = useT();
  // The daily challenge shares from its own row (DailyResult.jsx), with the same picture.
  const data = roomData?.daily?.key ? null : resultImageData({ roomData, gameOver, playerId });
  if (!data) return null;

  const onClick = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const how = await shareResultImage(data);
      if (how === 'downloaded') showNotif?.(t('result.pictureSaved'), 'success', 3000);
    } catch {
      showNotif?.(t('result.pictureFail'), 'error', 4000);
    } finally {
      setBusy(false);
    }
  };

  return (
    <button type="button" className={`share-result-btn ${className}`} onClick={onClick} disabled={busy} aria-label={t('result.shareLabel')} title={t('result.shareTitle')}>
      <ShareIcon size={14} />
      <span>{busy ? t('result.oneMoment') : t('result.share')}</span>
    </button>
  );
}
