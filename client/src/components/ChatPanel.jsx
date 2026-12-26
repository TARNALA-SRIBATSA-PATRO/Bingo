import { useEffect, useMemo, useRef, useState } from 'react';
import { useGame } from '../context/GameContext';
import { buildPlayerColorMap } from '../utils/playerColors';
import { REACTIONS, PRESETS, CHAT_MAX_LENGTH, clampChars, charCount, reactionLabel, presetText } from '../utils/chat';
import { useT, tServer } from '../i18n';
import { ChatIcon, SendIcon, ListIcon, LockIcon } from './Icons';
import useBackClosable from '../hooks/useBackClosable';
import { chatOff } from '../utils/roomExtras';
import { useSocket } from '../context/SocketContext';
import { useBlockedIn } from '../play/blocks';
import PlayerSafetySheet from './PlayerSafety';
import './ChatPanel.css';

// Room chat: quick reactions, preset phrases, free text, and private messages to one player.
// Only for rooms with other people; a bot game has no chat.
// `source` lets another room screen (pages/GameRoom.jsx) supply { roomData, playerId,
// chatMessages, sendChat } instead of the Bingo room in GameContext.
export default function ChatPanel({ className = 'side-panel', source = null }) {
  const game = useGame();
  const { showNotif } = game;
  const { roomData, playerId, chatMessages: allMessages, sendChat } = source || game;
  const safetyKind = source?.safetyKind || 'bingo';
  const t = useT();
  const { socket } = useSocket() || {};
  // Report and block from a sender's name; lines from blocked players are hidden (server/trust.js
  // already stops new ones).
  const [safetyFor, setSafetyFor] = useState(null);
  const blocked = useBlockedIn(socket, safetyKind, roomData?.id, (roomData?.players || []).map(p => p.id).join(','));
  const chatMessages = useMemo(
    () => (blocked.size ? (allMessages || []).filter(m => m.fromId === playerId || !blocked.has(m.fromId)) : (allMessages || [])),
    [allMessages, blocked, playerId]
  );
  const [text, setText] = useState('');
  const [to, setTo] = useState('all');
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const listRef = useRef(null);
  const presetsRef = useRef(null);

  const players = useMemo(() => roomData?.players || [], [roomData?.players]);
  const colorMap = useMemo(() => buildPlayerColorMap(players), [players]);
  const recipients = players.filter(p => p.id !== playerId && p.connected !== false);
  const recipientKey = recipients.map(p => p.id).join(',');

  // A recipient who leaves or drops out: back to everyone.
  useEffect(() => {
    if (to === 'all') return;
    if (!recipientKey.split(',').includes(to)) {
      const gone = players.find(p => p.id === to);
      setTo('all');
      showNotif(t('chat.goneTo', { name: gone?.name || t('chat.thatPlayer') }), 'info', 3000);
    }
  }, [recipientKey, to]); // eslint-disable-line react-hooks/exhaustive-deps

  // Newest message in view.
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chatMessages.length, chatMessages[chatMessages.length - 1]?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Close the preset list on an outside tap or Escape.
  useEffect(() => {
    if (!presetsOpen) return;
    const onDown = (e) => {
      if (presetsRef.current && !presetsRef.current.contains(e.target)) setPresetsOpen(false);
    };
    const onKey = (e) => { if (e.key === 'Escape') setPresetsOpen(false); };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [presetsOpen]);
  useBackClosable(presetsOpen, () => setPresetsOpen(false));

  if (!roomData || (roomData.isBot && !roomData.disguised)) return null;

  const recipientName = to === 'all' ? null : players.find(p => p.id === to)?.name;

  function send(kind, body, after) {
    const clean = String(body || '').trim();
    if (!clean || sending) return;
    setSending(true);
    sendChat({ kind, text: clean, to: to === 'all' ? null : to }, (res) => {
      setSending(false);
      if (!res?.success) showNotif(res?.error ? tServer(res.error) : t('chat.sendFail'), 'warning', 3000);
      else if (after) after();
    });
  }

  function handleSubmit(e) {
    e.preventDefault();
    send('text', text, () => setText(''));
  }

  function nameLine(m) {
    const mine = m.fromId === playerId;
    if (m.to) {
      return mine ? t('chat.toName', { name: m.toName || t('chat.player') }) : t('chat.fromPrivate', { name: m.fromName });
    }
    return mine ? t('common.you') : m.fromName;
  }

  return (
    <section className={`${className} chat-panel`} aria-label={t('chat.region')}>
      <h3 className="eyebrow chat-head"><ChatIcon size={13} /> {t('chat.title')}</h3>

      <div className="chat-list" ref={listRef} role="log" aria-live="polite">
        {chatMessages.length === 0 ? (
          <p className="chat-empty">{t('chat.empty')}</p>
        ) : chatMessages.map(m => {
          const color = colorMap[m.fromId];
          const isPrivate = Boolean(m.to);
          return (
            <div key={m.id} className={`chat-msg ${m.kind === 'reaction' ? 'is-reaction' : ''} ${isPrivate ? 'is-private' : ''}`}>
              {m.fromId !== playerId && roomData?.id && !roomData?.isBot && players.some(p => p.id === m.fromId && !p.isBot) ? (
                <button type="button" className="chat-from chat-from-btn" style={!isPrivate ? { color: color?.text } : undefined}
                  onClick={() => setSafetyFor({ id: m.fromId, name: m.fromName })} aria-label={t('trust.menuFor', { name: m.fromName })}>
                  {isPrivate && <LockIcon size={11} />}
                  {nameLine(m)}
                </button>
              ) : (
                <span className="chat-from" style={!isPrivate ? { color: color?.text } : undefined}>
                  {isPrivate && <LockIcon size={11} />}
                  {nameLine(m)}
                </span>
              )}
              {m.kind === 'reaction' ? (
                <span className="chat-reacted">
                  {isPrivate ? t('chat.sent') : t('chat.reacted')}{' '}
                  <span className="chat-reaction" role="img" aria-label={reactionLabel(m.text) || t('chat.reaction')}>{m.text}</span>
                </span>
              ) : <span className="chat-text">{m.text}</span>}
            </div>
          );
        })}
      </div>

      {chatOff(roomData) ? (
        <p className="chat-off-note" role="status">{t('chat.off')}</p>
      ) : (<>
      <div className="chat-reactions" role="group" aria-label={t('chat.quickReactions')}>
        {REACTIONS.map(r => (
          <button
            key={r.emoji}
            type="button"
            className="chat-reaction-btn"
            onClick={() => send('reaction', r.emoji)}
            disabled={sending}
            title={recipientName ? t('chat.reactionTo', { label: reactionLabel(r.emoji), name: recipientName }) : reactionLabel(r.emoji)}
            aria-label={recipientName ? t('chat.sendReactionTo', { label: reactionLabel(r.emoji), name: recipientName }) : t('chat.sendReaction', { label: reactionLabel(r.emoji) })}
          >
            {r.emoji}
          </button>
        ))}
      </div>

      <form className="chat-form" onSubmit={handleSubmit}>
        <label className="chat-to">
          <span>{t('chat.to')}</span>
          <select value={to} onChange={e => setTo(e.target.value)} aria-label={t('chat.sendTo')}>
            <option value="all">{t('chat.everyone')}</option>
            {recipients.map(p => <option key={p.id} value={p.id}>{t('chat.only', { name: p.name })}</option>)}
          </select>
        </label>
        <div className="chat-input-row">
          <div className="chat-presets" ref={presetsRef}>
            <button
              type="button"
              className="icon-btn sm"
              onClick={() => setPresetsOpen(v => !v)}
              aria-expanded={presetsOpen}
              aria-haspopup="menu"
              title={t('chat.quickMessages')}
              aria-label={t('chat.quickMessages')}
            >
              <ListIcon size={16} />
            </button>
            {presetsOpen && (
              <div className="chat-preset-menu" role="menu">
                {PRESETS.map((p, i) => (
                  <button
                    key={p}
                    type="button"
                    role="menuitem"
                    onClick={() => { setPresetsOpen(false); send('text', presetText(i)); }}
                  >
                    {presetText(i)}
                  </button>
                ))}
              </div>
            )}
          </div>
          <input
            type="text"
            value={text}
            onChange={e => setText(clampChars(e.target.value))}
            placeholder={recipientName ? t('chat.messageTo', { name: recipientName }) : t('chat.messageEveryone')}
            aria-label={t('chat.message')}
            enterKeyHint="send"
            autoComplete="off"
          />
          <button type="submit" className="icon-btn sm chat-send" disabled={!text.trim() || sending} title={t('chat.send')} aria-label={t('chat.send')}>
            <SendIcon size={16} />
          </button>
        </div>
        {charCount(text) > CHAT_MAX_LENGTH - 20 && (
          <span className="chat-count">{t('chat.count', { n: charCount(text), max: CHAT_MAX_LENGTH })}</span>
        )}
      </form>
      </>)}
      {safetyFor && <PlayerSafetySheet kind={safetyKind} room={roomData?.id} player={safetyFor} onClose={() => setSafetyFor(null)} />}
    </section>
  );
}
