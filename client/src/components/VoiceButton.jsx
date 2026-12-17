import { useEffect, useMemo, useRef, useState } from 'react';
import { useGame } from '../context/GameContext';
import { useSocket } from '../context/SocketContext';
import useBackClosable from '../hooks/useBackClosable';
import useVoiceChat, {
  useVoiceRoom, startVoice, stopVoice, setTalking, toggleMute, clearVoiceError
} from '../hooks/useVoiceChat';
import { useT } from '../i18n';
import './VoiceButton.css';

// Push-to-talk room voice (loaded on demand through VoiceSlot.jsx).
//   part="toggle": the mic switch in the room header. Off: turns voice on (the browser asks for the
//     microphone only then). On: opens a small menu with each player's connection, a mute per
//     player and Turn voice off. Also draws the talking ring on players' chips.
//   part="talk": hold to talk, by the player's own chip. Space does the same on a keyboard.

function MicIcon({ size = 18, off = false }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="9" y="2" width="6" height="12" rx="3" />
      <path d="M5 10v1a7 7 0 0 0 14 0v-1" />
      <line x1="12" y1="18" x2="12" y2="22" />
      {off && <line x1="3" y1="3" x2="21" y2="21" />}
    </svg>
  );
}

function SpeakerIcon({ size = 15, muted = false }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M11 5 6 9H2v6h4l5 4V5z" />
      {muted
        ? <><line x1="22" y1="9" x2="16" y2="15" /><line x1="16" y1="9" x2="22" y2="15" /></>
        : <path d="M15.5 8.5a5 5 0 0 1 0 7" />}
    </svg>
  );
}

function cssId(id) {
  return typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(id) : String(id).replace(/[^a-zA-Z0-9_-]/g, '');
}

function useRoomBinding() {
  const { roomData, playerId, showNotif } = useGame();
  const { socket } = useSocket() || {};
  const players = useMemo(() => roomData?.players || [], [roomData?.players]);
  const seatedIds = useMemo(() => players.filter(p => p.connected !== false).map(p => p.id).sort(), [players]);
  useVoiceRoom({ socket, roomId: roomData?.id || null, selfId: playerId, seatedIds, notify: showNotif });
  return { players, playerId, showNotif };
}

function VoiceToggle({ className }) {
  const t = useT();
  const { players, playerId, showNotif } = useRoomBinding();
  const v = useVoiceChat();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const failedSeen = useRef(new Set());

  const isOn = v.status === 'on';
  const starting = v.status === 'starting';
  const nameOf = (id) => players.find(p => p.id === id)?.name || t('voice.aPlayer');
  const others = players.filter(p => p.id !== playerId);
  const othersOn = v.on.filter(id => id !== playerId && others.some(p => p.id === id));
  const anyFailed = isOn && Object.values(v.peers).includes('failed');

  // Errors (microphone blocked, server refused, background timeout) show once as a notice.
  useEffect(() => {
    if (!v.error) return;
    showNotif(v.error, 'warning', 6000);
    clearVoiceError();
  }, [v.error, showNotif]);

  // A peer that could not connect: say so once, keep the line in the menu.
  useEffect(() => {
    if (!isOn) { failedSeen.current.clear(); return; }
    for (const [id, s] of Object.entries(v.peers)) {
      if (s === 'failed' && !failedSeen.current.has(id)) {
        failedSeen.current.add(id);
        showNotif(t('voice.netFailFor', { name: nameOf(id) }), 'warning', 6000);
      } else if (s !== 'failed') {
        failedSeen.current.delete(id);
      }
    }
  }); // eslint-disable-line react-hooks/exhaustive-deps

  const menuOpen = open && isOn;
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);
  useBackClosable(menuOpen, () => setOpen(false));
  // Back while the browser asks for the microphone cancels turning voice on.
  useBackClosable(starting, () => stopVoice(''));

  const onClick = () => {
    if (starting) return;
    if (isOn) setOpen(o => !o);
    else { setOpen(false); startVoice(); }
  };

  // Talking ring on every chip or row marked data-voice-pid (GamePage, BoardSetup).
  const talkCss = isOn
    ? v.talkingIds
      .filter(id => id === playerId || v.on.includes(id))
      .map(id => `[data-voice-pid="${cssId(id)}"]`)
      .join(',')
    : '';

  const label = starting ? t('voice.turningOn') : isOn ? t('voice.options') : othersOn.length ? t('voice.turnOnCount', { count: othersOn.length }) : t('voice.turnOn');

  return (
    <span className={`voice-toggle ${className}`} ref={ref}>
      {talkCss && <style>{`${talkCss}{outline:2px solid var(--ok);outline-offset:1px}${talkCss.split(',').map(s => `${s}::after`).join(',')}{content:"";display:block}`}</style>}
      <button
        type="button"
        className={`voice-toggle-btn ${isOn ? 'is-on' : ''} ${starting ? 'is-busy' : ''}`}
        onClick={onClick}
        aria-label={label}
        title={label}
        aria-expanded={isOn ? menuOpen : undefined}
        aria-haspopup={isOn ? 'menu' : undefined}
        aria-busy={starting || undefined}
      >
        <MicIcon size={18} off={!isOn} />
        {!isOn && !starting && othersOn.length > 0 && <span className="voice-badge" aria-hidden="true">{othersOn.length}</span>}
        {anyFailed && <span className="voice-badge is-warn" aria-hidden="true">!</span>}
      </button>
      {menuOpen && (
        <div className="voice-menu" role="menu" aria-label={t('voice.voice')}>
          <p className="voice-menu-head">
            <span className="eyebrow">{t('voice.voice')}</span>
            <span className="voice-menu-hint">{t('voice.hint')}</span>
          </p>
          {others.length === 0 && <p className="voice-menu-empty">{t('voice.nobody')}</p>}
          {others.map(p => {
            const onVoice = v.on.includes(p.id);
            const peer = v.peers[p.id];
            const status = !onVoice ? t('voice.off')
              : peer === 'failed' ? t('voice.netFail')
                : peer === 'connected' ? (v.talkingIds.includes(p.id) ? t('voice.talking') : t('voice.connected'))
                  : t('voice.connecting');
            const muted = Boolean(v.muted[p.id]);
            return (
              <div key={p.id} className={`voice-row ${peer === 'failed' ? 'is-failed' : ''}`} role="none">
                <span className="voice-row-text">
                  <span className="voice-row-name">{p.name}</span>
                  <span className="voice-row-status">{status}</span>
                </span>
                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={muted}
                  className={`voice-mute ${muted ? 'is-muted' : ''}`}
                  onClick={() => toggleMute(p.id)}
                  aria-label={muted ? t('voice.unmute', { name: p.name }) : t('voice.mute', { name: p.name })}
                  title={muted ? t('voice.unmute', { name: p.name }) : t('voice.mute', { name: p.name })}
                  disabled={!onVoice}
                >
                  <SpeakerIcon muted={muted} />
                </button>
              </div>
            );
          })}
          <button type="button" role="menuitem" className="btn btn-sm btn-outline voice-off-btn" onClick={() => { setOpen(false); stopVoice(''); }}>
            {t('voice.turnOff')}
          </button>
        </div>
      )}
    </span>
  );
}

function TalkButton({ className }) {
  const t = useT();
  useRoomBinding();
  const v = useVoiceChat();
  const holding = useRef(false);
  if (v.status !== 'on') return null;

  const down = (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    holding.current = true;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
    setTalking(true);
  };
  const up = () => {
    if (!holding.current) return;
    holding.current = false;
    setTalking(false);
  };

  return (
    <button
      type="button"
      data-voice-talk=""
      className={`voice-talk-btn ${v.talking ? 'is-talking' : ''} ${className}`}
      onPointerDown={down}
      onPointerUp={up}
      onPointerCancel={up}
      onLostPointerCapture={up}
      onContextMenu={(e) => e.preventDefault()}
      aria-pressed={v.talking}
      aria-label={t('voice.hold')}
      title={t('voice.holdSpace')}
    >
      <MicIcon size={16} />
      <span className="voice-talk-label">{t('voice.talk')}</span>
    </button>
  );
}

export default function VoiceButton({ part = 'toggle', className = '' }) {
  return part === 'talk' ? <TalkButton className={className} /> : <VoiceToggle className={className} />;
}
