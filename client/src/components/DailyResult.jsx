import { useEffect, useState } from 'react';
import { useGame } from '../context/GameContext';
import { ShareIcon } from './Icons';
import { copyToClipboard } from '../utils/shareUtils';
import { recordDailyResult, dailyResultText, dailyShareText } from '../utils/dailyChallenge';
import { resultImageData, shareResultImage, canShareFiles } from '../utils/resultImage';
import { useT } from '../i18n';
import './LobbyExtras.css';

// Daily challenge result in the result popup: records the game once (the first finished game of
// the day is the scored one), shows "Bingo in N calls" with the streak, and shares it.
export default function DailyResult() {
  const { roomData, gameOver, playerId, showNotif } = useGame();
  const [result, setResult] = useState(null);
  const t = useT();
  const key = roomData?.daily?.key || null;
  const myId = playerId || 'player-user';

  useEffect(() => {
    if (!key || !gameOver) return;
    const calls = (gameOver.calledNumbers || roomData?.calledNumbers || []).length;
    const won = (gameOver.winners || []).some(w => w.id === myId);
    setResult(recordDailyResult({ key, attempt: `${roomData.id}:${roomData.currentGameIndex}`, calls, won }));
  }, [key, gameOver]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!key || !result) return null;

  async function share() {
    const text = dailyShareText({ key, calls: result.calls, won: result.won, streak: result.streak });
    const url = `${window.location.origin}/lobby`;
    // With a picture of the card (utils/resultImage.js): in the share sheet where files can be
    // shared, otherwise saved next to the copied text.
    const picture = resultImageData({ roomData, gameOver, playerId: myId, daily: key });
    if (picture && canShareFiles()) {
      try {
        const how = await shareResultImage(picture, `${text} ${url}`);
        if (how !== 'downloaded') return;
        showNotif(t('result.pictureSaved'), 'success');
        return;
      } catch {}
    } else if (picture) {
      shareResultImage(picture).catch(() => {});
    }
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try { await navigator.share({ title: t('result.dailyTitle'), text, url }); return; } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }
    try {
      await copyToClipboard(`${text} ${url}`);
      showNotif(t('result.copied'), 'success');
    } catch {
      showNotif(text, 'info', 5000);
    }
  }

  const streakText = t('result.streak', { count: result.streak });
  const bestText = result.best !== null ? t('result.bestToday', { count: result.best }) : null;
  return (
    <div className="daily-result">
      <div className="daily-result-text">
        <strong>{dailyResultText(result.calls, result.won)}</strong>
        <span>{[result.practice ? t('result.practice') : t('result.scored'), bestText, streakText].filter(Boolean).join(' · ')}</span>
      </div>
      <button type="button" className="btn btn-sm btn-outline" onClick={share}>
        <ShareIcon size={14} />
        <span>{t('result.share')}</span>
      </button>
    </div>
  );
}
