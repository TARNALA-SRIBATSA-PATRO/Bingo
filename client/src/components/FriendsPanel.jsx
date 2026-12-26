import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSocket } from '../context/SocketContext';
import { useGame } from '../context/GameContext';
import useModalA11y from '../hooks/useModalA11y';
import useBackClosable from '../hooks/useBackClosable';
import { CopyIcon, CheckIcon } from './Icons';
import WeeklyBoard from './WeeklyBoard';
import './WeeklyBoard.css';
import { getFriendCode } from '../utils/identity';
import {
  FRIENDS_CHANGED_EVENT, getRecentPlayers, isBotPlayer, setIncomingCount,
  notificationPermission, enableDevicePush, statusText
} from '../utils/friends';
import './FriendsPanel.css';
import { emitAck } from './FriendButton';
import { useT, tServer } from '../i18n';
import { FriendRoomActions, HeadToHead, ServerRecent, AppearOffline, useWhereText } from '../social/FriendExtras';

const MAX_PLAYERS = 4;
const POLL_MS = 20 * 1000;

function CloseIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <line x1="6" y1="6" x2="18" y2="18" />
      <line x1="18" y1="6" x2="6" y2="18" />
    </svg>
  );
}

export default function FriendsPanel({ open, onClose, initialTab = 'friends' }) {
  const { socket, connected } = useSocket() || {};
  const { roomData, playerId, showNotif } = useGame() || {};
  const panelRef = useRef(null);
  const t = useT();
  const [tab, setTab] = useState(initialTab);
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [code, setCode] = useState(() => getFriendCode());
  const [copied, setCopied] = useState(false);
  const [codeInput, setCodeInput] = useState('');
  const [codeMsg, setCodeMsg] = useState({ text: '', kind: '' });
  const [busy, setBusy] = useState({}); // id -> true while a call is running
  const [sentTo, setSentTo] = useState({}); // recent key / friend id -> note
  const [confirmRemove, setConfirmRemove] = useState(null);
  const [perm, setPerm] = useState(() => notificationPermission());
  const [recordFor, setRecordFor] = useState(null); // friend id whose head-to-head is open
  const [serverRecentN, setServerRecentN] = useState(0);
  const whereText = useWhereText();

  const close = useCallback(() => onClose?.(), [onClose]);
  useModalA11y(panelRef, close, open);

  useEffect(() => { if (open) setTab(initialTab || 'friends'); }, [open, initialTab]);

  const load = useCallback(async () => {
    if (!socket) return;
    const res = await emitAck(socket, 'friends:list', {});
    if (res.success) {
      setData(res);
      setLoadError('');
      if (res.code) setCode(res.code);
      setIncomingCount(res.incoming?.length || 0);
    } else {
      setLoadError(res.error ? tServer(res.error) : t('friends.loadFail'));
    }
  }, [socket, t]);

  useEffect(() => {
    if (!open) return undefined;
    setPerm(notificationPermission());
    load();
    const timer = setInterval(() => { if (!document.hidden) load(); }, POLL_MS);
    const onChanged = () => load();
    window.addEventListener(FRIENDS_CHANGED_EVENT, onChanged);
    return () => {
      clearInterval(timer);
      window.removeEventListener(FRIENDS_CHANGED_EVENT, onChanged);
    };
  }, [open, load, connected]);

  // Back closes the panel (or whatever was opened over it, first).
  useBackClosable(open, close);

  if (!open) return null;

  const friends = data?.friends || [];
  const incoming = data?.incoming || [];
  const outgoing = data?.outgoing || [];
  const inMultiplayer = Boolean(roomData && !roomData.isBot && roomData.id);
  const canInvite = inMultiplayer && roomData.status !== 'playing' && (roomData.players?.length || 0) < MAX_PLAYERS;
  const roomMates = inMultiplayer
    ? (roomData.players || []).filter(p => p.id !== playerId && !isBotPlayer(p, roomData))
    : [];
  const recent = getRecentPlayers().filter(r => !roomMates.some(p => p.id === r.playerId));
  const onlineCount = friends.filter(f => f.status !== 'offline').length;
  const sortedFriends = [...friends].sort((a, b) => {
    const rank = (f) => (f.status === 'offline' ? 1 : 0);
    return rank(a) - rank(b) || a.name.localeCompare(b.name);
  });
  const showPushAsk = perm === 'default' && (friends.length > 0 || outgoing.length > 0 || incoming.length > 0);

  const withBusy = async (id, fn) => {
    setBusy(b => ({ ...b, [id]: true }));
    try { await fn(); } finally { setBusy(b => { const n = { ...b }; delete n[id]; return n; }); }
  };

  const copyCode = async () => {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      showNotif?.(t('friends.yourCodeIs', { code }), 'info');
    }
  };

  const afterRequest = (res) => {
    if (res.accepted) return t('friends.nowFriends', { name: res.name });
    if (res.already) return t('friends.already', { name: res.name });
    return t('friends.requestSent', { name: res.name });
  };

  const addByCode = (e) => {
    e.preventDefault();
    const clean = codeInput.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!clean) return;
    withBusy('code', async () => {
      const res = await emitAck(socket, 'friends:requestByCode', { code: clean });
      if (res.success) {
        setCodeMsg({ text: afterRequest(res), kind: 'ok' });
        setCodeInput('');
        load();
      } else {
        setCodeMsg({ text: res.error ? tServer(res.error) : t('friends.requestFail'), kind: 'bad' });
      }
    });
  };

  const addFromRoom = (key, roomId, pid) => withBusy(key, async () => {
    const res = await emitAck(socket, 'friends:requestFromRoom', { roomId, playerId: pid });
    setSentTo(s => ({ ...s, [key]: res.success ? (res.accepted || res.already ? t('friends.noteFriends') : t('friends.noteRequested')) : (res.error ? tServer(res.error) : t('friends.noteAddFail')) }));
    if (res.success) load();
  });

  const respond = (id, accept) => withBusy(id, async () => {
    const res = await emitAck(socket, 'friends:respond', { id, accept });
    if (!res.success) showNotif?.(res.error ? tServer(res.error) : t('friends.answerFail'), 'error');
    else if (res.accepted) showNotif?.(t('friends.nowFriends', { name: res.name }), 'success');
    load();
  });

  const remove = (id) => withBusy(id, async () => {
    const res = await emitAck(socket, 'friends:remove', { id });
    if (!res.success) showNotif?.(res.error ? tServer(res.error) : t('friends.removeFail'), 'error');
    setConfirmRemove(null);
    load();
  });

  const invite = (f) => withBusy(`inv-${f.id}`, async () => {
    const res = await emitAck(socket, 'friends:invite', { id: f.id });
    if (!res.success) {
      showNotif?.(res.error ? tServer(res.error) : t('friends.inviteFail'), 'error');
      return;
    }
    setSentTo(s => ({ ...s, [`inv-${f.id}`]: t('friends.invited') }));
    if (!res.delivered && !res.pushed) showNotif?.(t('friends.offlineInvite', { name: f.name }), 'info', 5000);
  });

  const turnOnPush = async () => {
    const res = await enableDevicePush(socket);
    setPerm(notificationPermission());
    if (!res.ok && res.reason === 'denied') showNotif?.(t('friends.pushBlocked'), 'info', 5000);
    load();
  };

  const tabs = [
    { id: 'friends', label: t('friends.tab.friends'), count: friends.length },
    { id: 'requests', label: t('friends.tab.requests'), count: incoming.length },
    { id: 'recent', label: t('friends.tab.recent'), count: null },
    { id: 'week', label: t('friends.tab.week'), count: null }
  ];

  return createPortal(
    <div className="friends-scrim" onClick={close}>
      <section
        ref={panelRef}
        className="friends-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="friends-title"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="friends-head">
          <h2 id="friends-title">{t('friends.title')}</h2>
          <button className="icon-btn sm plain" type="button" onClick={close} aria-label={t('friends.close')} title={t('common.close')}>
            <CloseIcon />
          </button>
        </header>

        <div className="friends-code-row">
          <div className="friends-code">
            <span className="friends-code-label">{t('friends.yourCode')}</span>
            <strong className="friends-code-value">{code || '------'}</strong>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={copyCode} disabled={!code}>
            {copied ? <><CheckIcon size={14} /> {t('common.copied')}</> : <><CopyIcon size={14} /> {t('common.copy')}</>}
          </button>
        </div>

        <form className="friends-add" onSubmit={addByCode}>
          <input
            id="friend-code-input"
            type="text"
            aria-label={t('friends.codeLabel')}
            className="friends-input"
            value={codeInput}
            onChange={(e) => { setCodeInput(e.target.value.toUpperCase().slice(0, 8)); setCodeMsg({ text: '', kind: '' }); }}
            placeholder={t('friends.codePlaceholder')}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={8}
          />
          <button type="submit" className="btn btn-primary btn-sm" disabled={!codeInput.trim() || busy.code}>{t('friends.add')}</button>
        </form>
        {codeMsg.text && <p className={`friends-msg ${codeMsg.kind}`} role="status">{codeMsg.text}</p>}

        {showPushAsk && (
          <div className="friends-notice">
            <span>{t('friends.pushAsk')}</span>
            <button type="button" className="btn btn-outline btn-sm" onClick={turnOnPush}>{t('friends.turnOn')}</button>
          </div>
        )}

        <div className="friends-tabs" role="tablist" aria-label={t('friends.lists')}>
          {tabs.map(tb => (
            <button
              key={tb.id}
              type="button"
              role="tab"
              aria-selected={tab === tb.id}
              className={`friends-tab ${tab === tb.id ? 'active' : ''}`}
              onClick={() => setTab(tb.id)}
            >
              {tb.label}
              {tb.count ? <span className={`friends-tab-count ${tb.id === 'requests' ? 'alert' : ''}`}>{tb.count}</span> : null}
            </button>
          ))}
        </div>

        <div className="friends-body" role="tabpanel">
          {tab === 'week' && <WeeklyBoard />}
          {tab !== 'week' && !data && !loadError && <p className="friends-empty">{t('common.loading')}</p>}
          {tab !== 'week' && loadError && !data && <p className="friends-empty">{loadError}</p>}

          {data && tab === 'friends' && (
            <>
              {friends.length > 0 && (
                <p className="friends-sub">{t('friends.onlineCount', { online: onlineCount, total: friends.length })}{canInvite ? t('friends.inviteTo', { room: roomData.id }) : ''}</p>
              )}
              {friends.length === 0 && (
                <p className="friends-empty">{t('friends.empty')}</p>
              )}
              <ul className="friends-list">
                {sortedFriends.map(f => (
                  <Fragment key={f.id}>
                  <li className="friends-row">
                    <span className={`friends-dot ${f.status !== 'offline' ? 'on' : ''}`} aria-hidden="true" />
                    <button type="button" className="friends-who-btn" aria-expanded={recordFor === f.id} onClick={() => setRecordFor(r => (r === f.id ? null : f.id))}>
                      <span className="friends-name">{f.name}</span>
                      <small className={whereText(f) ? 'is-where' : ''}>{whereText(f) || statusText(f)}</small>
                    </button>
                    <span className="friends-actions">
                      {confirmRemove === f.id ? (
                        <>
                          <button type="button" className="btn btn-danger btn-sm" onClick={() => remove(f.id)} disabled={busy[f.id]}>{t('friends.remove')}</button>
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmRemove(null)}>{t('friends.keep')}</button>
                        </>
                      ) : (
                        <>
                          <FriendRoomActions friend={f} onGo={close} />
                          {canInvite && (
                            sentTo[`inv-${f.id}`]
                              ? <span className="friend-add-note ok">{sentTo[`inv-${f.id}`]}</span>
                              : <button type="button" className="btn btn-accent btn-sm" onClick={() => invite(f)} disabled={busy[`inv-${f.id}`]}>{t('friends.invite')}</button>
                          )}
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmRemove(f.id)} aria-label={t('friends.removeName', { name: f.name })}>{t('friends.remove')}</button>
                        </>
                      )}
                    </span>
                  </li>
                  {recordFor === f.id && <li className="social-h2h-row"><HeadToHead socket={socket} friend={f} /></li>}
                  </Fragment>
                ))}
              </ul>
              <AppearOffline socket={socket} value={data.invisible} onChange={(v) => setData(d => ({ ...d, invisible: v }))} />
            </>
          )}

          {data && tab === 'requests' && (
            <>
              {incoming.length === 0 && outgoing.length === 0 && <p className="friends-empty">{t('friends.noRequests')}</p>}
              {incoming.length > 0 && <h3 className="friends-eyebrow">{t('friends.askedYou')}</h3>}
              <ul className="friends-list">
                {incoming.map(r => (
                  <li key={r.id} className="friends-row">
                    <span className="friends-who"><span className="friends-name">{r.name}</span></span>
                    <span className="friends-actions">
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => respond(r.id, true)} disabled={busy[r.id]}>{t('friends.accept')}</button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => respond(r.id, false)} disabled={busy[r.id]}>{t('friends.decline')}</button>
                    </span>
                  </li>
                ))}
              </ul>
              {outgoing.length > 0 && <h3 className="friends-eyebrow">{t('friends.waiting')}</h3>}
              <ul className="friends-list">
                {outgoing.map(r => (
                  <li key={r.id} className="friends-row">
                    <span className="friends-who"><span className="friends-name">{r.name}</span><small>{t('friends.sent')}</small></span>
                    <span className="friends-actions">
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => remove(r.id)} disabled={busy[r.id]}>{t('common.cancel')}</button>
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}

          {data && tab === 'recent' && (
            <>
              <ServerRecent socket={socket} onChanged={load} onCount={setServerRecentN} />
              {roomMates.length > 0 && <h3 className="friends-eyebrow">{t('friends.inRoom', { room: roomData.id })}</h3>}
              <ul className="friends-list">
                {roomMates.map(p => {
                  const key = `${roomData.id}:${p.id}`;
                  return (
                    <li key={key} className="friends-row">
                      <span className="friends-who"><span className="friends-name">{p.name}</span></span>
                      <span className="friends-actions">
                        {sentTo[key]
                          ? <span className="friend-add-note">{sentTo[key]}</span>
                          : <button type="button" className="btn btn-outline btn-sm" onClick={() => addFromRoom(key, roomData.id, p.id)} disabled={busy[key]}>{t('friends.addFriend')}</button>}
                      </span>
                    </li>
                  );
                })}
              </ul>
              {recent.length > 0 && <h3 className="friends-eyebrow">{t('friends.playedRecently')}</h3>}
              {recent.length === 0 && roomMates.length === 0 && !serverRecentN && (
                <p className="friends-empty">{t('friends.recentEmpty')}</p>
              )}
              <ul className="friends-list">
                {recent.map(r => {
                  const key = `${r.roomId}:${r.playerId}`;
                  return (
                    <li key={key} className="friends-row">
                      <span className="friends-who">
                        <span className="friends-name">{r.name}</span>
                        <small>{t('friends.room', { room: r.roomId })}</small>
                      </span>
                      <span className="friends-actions">
                        {sentTo[key]
                          ? <span className="friend-add-note">{sentTo[key]}</span>
                          : <button type="button" className="btn btn-outline btn-sm" onClick={() => addFromRoom(key, r.roomId, r.playerId)} disabled={busy[key]}>{t('friends.addFriend')}</button>}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      </section>
    </div>,
    document.body
  );
}
