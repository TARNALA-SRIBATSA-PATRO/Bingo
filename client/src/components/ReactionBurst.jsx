import { useEffect, useRef, useState } from 'react';
import { useGame } from '../context/GameContext';
import { REACTIONS, reactionLabel } from '../utils/chat';
import { useT, tServer } from '../i18n';
import useBackClosable from '../hooks/useBackClosable';
import { chatOff } from '../utils/roomExtras';
import './ReactionBurst.css';

// Each reaction gets its own one-shot motion.
const MOTION = {
  '\u{1F44D}': 'tilt',
  '\u{1F602}': 'shake',
  '\u{1F62E}': 'pop',
  '\u{1F525}': 'flicker',
  '\u{1F44F}': 'clap',
  '\u{1F622}': 'drop'
};

// Large reactions that pop out next to a player's name, play once and go. Several from the same
// player sit side by side instead of on top of each other.
export function ReactionBursts({ items, side = 'right' }) {
  if (!items || items.length === 0) return null;
  return (
    <span className={`reaction-bursts side-${side}`} aria-hidden="true">
      {items.map((b, i) => (
        <span
          key={b.key}
          className={`reaction-burst motion-${MOTION[b.emoji] || 'pop'}`}
          style={{ '--stack': i }}
        >
          <span className="reaction-burst-inner">{b.emoji}</span>
        </span>
      ))}
    </span>
  );
}

// One tap opens the six reactions, one more sends to everyone in the room.
export function ReactionPicker() {
  const { sendChat, showNotif, roomData } = useGame();
  const t = useT();
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  useBackClosable(open, () => setOpen(false));

  if (!roomData || (roomData.isBot && !roomData.disguised)) return null;

  const send = (emoji) => {
    if (sending) return;
    setSending(true);
    sendChat({ kind: 'reaction', text: emoji, to: null }, (res) => {
      setSending(false);
      if (!res?.success) showNotif(res?.error ? tServer(res.error) : t('chat.sendFail'), 'warning', 3000);
    });
    setOpen(false);
  };

  // The host's chat switch covers reactions too.
  if (chatOff(roomData)) return null;

  return (
    <span className="reaction-picker" ref={ref}>
      <button
        type="button"
        className="reaction-picker-btn"
        onClick={() => setOpen(v => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={t('chat.sendAReaction')}
        title={t('chat.sendAReaction')}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="10" />
          <path d="M8 14s1.5 2 4 2 4-2 4-2" />
          <line x1="9" y1="9" x2="9.01" y2="9" />
          <line x1="15" y1="9" x2="15.01" y2="9" />
        </svg>
      </button>
      {open && (
        <span className="reaction-picker-menu" role="menu">
          {REACTIONS.map(r => (
            <button key={r.emoji} type="button" role="menuitem" onClick={() => send(r.emoji)} aria-label={t('chat.sendReaction', { label: reactionLabel(r.emoji) })} title={reactionLabel(r.emoji)} disabled={sending}>
              {r.emoji}
            </button>
          ))}
        </span>
      )}
    </span>
  );
}
