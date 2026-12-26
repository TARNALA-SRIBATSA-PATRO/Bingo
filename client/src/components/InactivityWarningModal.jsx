import React, { useState, useEffect, useRef } from 'react';
import useModalA11y from '../hooks/useModalA11y';
import { useGame } from '../context/GameContext';
import { useT } from '../i18n';
import './InactivityWarningModal.css';

export default function InactivityWarningModal() {
  const { inactivityWarning, keepRoomAlive, deleteRoomNow } = useGame() || {};
  const [secondsLeft, setSecondsLeft] = useState(10);
  const t = useT();
  const cardRef = useRef(null);
  useModalA11y(cardRef, keepRoomAlive, Boolean(inactivityWarning));

  useEffect(() => {
    if (!inactivityWarning) {
      setSecondsLeft(10);
      return;
    }

    const initial = typeof inactivityWarning.countdown === 'number' ? inactivityWarning.countdown : 10;
    setSecondsLeft(initial);

    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [inactivityWarning]);

  if (!inactivityWarning) return null;

  return (
    <div 
      className="inactivity-modal-overlay"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="inactivity-title"
      aria-describedby="inactivity-desc"
    >
      <div className="inactivity-modal-card" ref={cardRef}>
        <div className="inactivity-pulse-circle">
          <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="36" height="36" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10" />
            <polyline points="12 6 12 12 16 14" />
          </svg>
        </div>

        <h3 id="inactivity-title" className="inactivity-title">
          {t('idle.title')}
        </h3>
        
        <p id="inactivity-desc" className="inactivity-desc">
          {inactivityWarning.isSolo === false
            ? t('idle.group')
            : t('idle.solo')}
        </p>

        <div className="inactivity-countdown-box">
          <span className="inactivity-countdown-label">{t('idle.deleting')}</span>
          <span className="inactivity-timer-num">{t('idle.seconds', { n: secondsLeft })}</span>
          <div className="inactivity-progress-track">
            <div 
              className="inactivity-progress-fill" 
              style={{ width: `${Math.max(0, Math.min(100, (secondsLeft / 10) * 100))}%` }}
            />
          </div>
        </div>

        <div className="inactivity-actions">
          <button 
            type="button" 
            className="btn btn-primary inactivity-keep-btn"
            onClick={keepRoomAlive}
            autoFocus
          >
            {t('idle.keep')}
          </button>
          
          <button 
            type="button" 
            className="btn btn-ghost inactivity-delete-btn"
            onClick={deleteRoomNow}
          >
            {t('idle.leave')}
          </button>
        </div>
      </div>
    </div>
  );
}
