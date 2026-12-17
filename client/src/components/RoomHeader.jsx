import { useEffect, useRef, useState } from 'react';
import { useAudio } from '../context/AudioContext';
import { useSetting, setSetting } from '../utils/settings';
import useBackClosable from '../hooks/useBackClosable';
import { BotIcon, CopyIcon, CheckIcon, MoreIcon, ShareIcon, CompassIcon, VolumeIcon, VolumeMuteIcon } from './Icons';
import { useT, tOr } from '../i18n';
import './RoomHeader.css';

// Shared pieces of the room headers (card setup and game): the room code chip and the "more" menu.
// The headers keep the leave button, the room code, the turn and the mic in view; sharing, the
// guide and music live one tap away in the menu so a phone header fits in two short rows.

// kind: 'room' (tap to copy) | 'quick' (a disguised quick match: code shown, nothing to copy) | 'bot'
export function RoomChip({ kind, code, difficulty, onCopy }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  if (kind === 'bot') {
    return (
      <div className="room-chip">
        <BotIcon size={16} />
        <span className="room-chip-text">{t('game.bot')}</span>
        <span className="tag">{tOr(`game.level.${difficulty || 'pro'}`, difficulty || 'pro')}</span>
      </div>
    );
  }
  if (kind === 'quick') {
    return (
      <div className="room-chip">
        <span className="eyebrow">{t('game.room')}</span>
        <span className="room-code">{code || 'QUICK'}</span>
      </div>
    );
  }
  const copy = async () => {
    await onCopy?.();
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1400);
  };
  return (
    <button type="button" className={`room-chip room-chip-btn${copied ? ' is-copied' : ''}`} onClick={copy} title={t('game.copyCode')} aria-label={t('game.roomCopy', { code })}>
      <span className="eyebrow">{t('game.room')}</span>
      <span className="room-code">{code}</span>
      <span className="room-chip-copy" aria-hidden="true">{copied ? <CheckIcon size={14} /> : <CopyIcon size={14} />}</span>
    </button>
  );
}

// The overflow menu: share (rooms only), the guide and music switches.
export function HeaderMore({ onShare }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const wrap = useRef(null);
  const [coach] = useSetting('coach');
  const { isMuted, toggleMute } = useAudio();
  useBackClosable(open, () => setOpen(false));

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (wrap.current && !wrap.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      wrap.current?.querySelector('.more-btn')?.focus();
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    // Focus moves into the menu (keyboard and screen reader users); no ring shows after a tap.
    wrap.current?.querySelector('.more-item')?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const guideOn = Boolean(coach);
  return (
    <div className="more-wrap" ref={wrap}>
      <button
        type="button"
        className={`icon-btn sm more-btn${open ? ' is-open' : ''}`}
        onClick={() => setOpen(o => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t('game.moreOptions')}
        title={t('game.moreOptions')}
      >
        <MoreIcon size={18} />
      </button>
      {open && (
        <div className="more-menu" role="menu" aria-label={t('game.moreOptions')}>
          {onShare && (
            <button type="button" role="menuitem" className="more-item" onClick={() => { setOpen(false); onShare(); }}>
              <ShareIcon size={16} />
              <span>{t('game.shareRoom')}</span>
            </button>
          )}
          <button type="button" role="menuitemcheckbox" aria-checked={guideOn} className={`more-item${guideOn ? ' is-on' : ''}`} onClick={() => setSetting('coach', !guideOn)}>
            <CompassIcon size={16} />
            <span>{t('game.guide')}</span>
            <span className="more-switch" aria-hidden="true"><span className="more-knob" /></span>
          </button>
          <button type="button" role="menuitemcheckbox" aria-checked={!isMuted} className={`more-item${!isMuted ? ' is-on' : ''}`} onClick={toggleMute}>
            {isMuted ? <VolumeMuteIcon size={16} /> : <VolumeIcon size={16} />}
            <span>{t('game.music')}</span>
            <span className="more-switch" aria-hidden="true"><span className="more-knob" /></span>
          </button>
        </div>
      )}
    </div>
  );
}
