import { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useGame } from '../context/GameContext';
import { useSocket } from '../context/SocketContext';
import {
  getPersistentPlayerName,
  getPersistentPlayerNameSync,
  setPersistentPlayerName
} from '../utils/storageUtils';
import TopActions from '../components/TopActions';
import { isAppExiting } from '../components/BackNavigationHandler';
import useFixedScreen from '../hooks/useFixedScreen';
import { reportLobbyOpen } from '../services/analytics';
import { ArrowLeftIcon, PlusIcon, KeyIcon, BotIcon, ChevronRightIcon, PlayIcon, TrophyIcon } from '../components/Icons';
import useQuickMatch from '../hooks/useQuickMatch';
import {
  QuickMatchSearching, QuickMatchIntro, BotStyleField, DailyChallengeInfo, useDailySummary
} from '../components/LobbyExtras';
import ModePicker from '../components/ModePicker';
import EventLobbyRow from '../components/EventLobbyRow';
import OpenRooms from '../components/OpenRooms';
import { RematchPanel } from '../components/Rematch';
import { CLASSIC } from '../utils/gameModes';
import { useT, tServer } from '../i18n';
import './Lobby.css';

// Labels: bot.level.<id> and bot.levelDesc.<id> in i18n/en.js.
const DIFFICULTIES = [{ id: 'beginner' }, { id: 'intermediate' }, { id: 'pro' }];

// An invite link joins on its own after a short pause, so the player sees what is happening and
// can step in. On a fresh page load the socket may still be connecting; it gets this long.
const AUTO_JOIN_DELAY_MS = 600;
const AUTO_JOIN_CONNECT_MS = 8000;
// An invite code read from the address, kept across a remount or a reload until it is used or dropped.
const PENDING_INVITE_MS = 30000;
const PENDING_INVITE_KEY = 'bingo_pending_invite';
let pendingInvite = null;
// Mirrored in sessionStorage so the code also survives a page reload during start-up.
function setPendingInvite(value) {
  pendingInvite = value;
  try {
    if (value) sessionStorage.setItem(PENDING_INVITE_KEY, JSON.stringify(value));
    else sessionStorage.removeItem(PENDING_INVITE_KEY);
  } catch {}
}
function getPendingInvite() {
  if (pendingInvite) return pendingInvite;
  try { return JSON.parse(sessionStorage.getItem(PENDING_INVITE_KEY) || 'null'); } catch { return null; }
}

export default function Lobby() {
  const navigate = useNavigate();
  const { createRoom, joinRoom, startBotGame, playerName } = useGame();
  const { connected } = useSocket();
  const t = useT();
  // On phones the lobby is one fixed screen like the game; only a form panel scrolls if it must.
  useFixedScreen();

  // The practice game's closing card can open a form directly (location state { mode }).
  const location = useLocation();
  const [mode, setMode] = useState(() => (['quick', 'bot', 'create'].includes(location.state?.mode) ? location.state.mode : null)); // 'quick' | 'bot' | 'daily' | 'create' | 'join'
  const [botStyle, setBotStyle] = useState('balanced');
  // Quick match search (socket events only; Back cancels it) and today's daily challenge status.
  const quick = useQuickMatch();
  const dailyToday = useDailySummary();
  const [name, setName] = useState(() => playerName || getPersistentPlayerNameSync() || '');
  const [difficulty, setDifficulty] = useState('pro');
  const [roomId, setRoomId] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [isOffline, setIsOffline] = useState(() => typeof navigator !== 'undefined' && !navigator.onLine);
  // Invite link with a saved name: { code, name, status: 'pending' | 'joining', at }.
  const [autoJoin, setAutoJoin] = useState(null);
  // Game mode for a new room (Make room form). Bot games stay Classic.
  const [roomMode, setRoomMode] = useState(CLASSIC);
  // A join refused because a round is running offers to watch it: the room code to watch.
  const [watchCode, setWatchCode] = useState(null);

  useEffect(() => { reportLobbyOpen(); }, []);

  useEffect(() => {
    if (!name) {
      getPersistentPlayerName().then(saved => {
        if (saved) setName(saved);
      });
    }
    const params = new URLSearchParams(window.location.search);
    const urlCode = (params.get('room') || params.get('join') || '').trim().toUpperCase();
    // The page can start again before the join is sent (it used to reload when the service worker
    // first took control, see main.jsx) after the first mount already removed the code from the
    // address, so an unconsumed invite is kept until the join settles or the player steps out of it.
    const pending = getPendingInvite();
    const remembered = pending && pending.code && Date.now() - pending.at < PENDING_INVITE_MS ? String(pending.code) : '';
    const code = urlCode || remembered;
    if (!code) return;
    if (urlCode) setPendingInvite({ code: urlCode, at: Date.now() });
    // The link is used once: drop the code from the address so returning to this entry later
    // (Back, Exit, a reload) does not join again.
    window.__BINGO_INVITE_CODE__ = code;
    if (urlCode) {
      try {
        params.delete('room');
        params.delete('join');
        const qs = params.toString();
        window.history.replaceState(window.history.state, '', `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`);
      } catch {}
    }
    // Leaving the app through Exit can pass through this entry: no join then.
    if (isAppExiting()) return;
    setRoomId(code);
    setMode('join');
    // With a saved name and a connection the link lands in the room; otherwise the form waits,
    // with the code filled in and nothing focused.
    const saved = (playerName || getPersistentPlayerNameSync() || '').trim();
    const online = typeof navigator === 'undefined' || navigator.onLine;
    if (saved && online) setAutoJoin({ code, name: saved, status: 'pending', at: Date.now() });
  }, []);

  useEffect(() => {
    if (!autoJoin || autoJoin.status !== 'pending') return;
    const elapsed = Date.now() - autoJoin.at;
    if (!connected) {
      const giveUp = setTimeout(() => {
        setAutoJoin(null);
        setError(t('lobby.errServer'));
      }, Math.max(0, AUTO_JOIN_CONNECT_MS - elapsed));
      return () => clearTimeout(giveUp);
    }
    const start = setTimeout(() => {
      setAutoJoin(a => (a && a.status === 'pending' ? { ...a, status: 'joining' } : a));
      setError('');
      joinRoom(autoJoin.name, autoJoin.code, (res) => {
        setPendingInvite(null);
        if (res.success) return; // joinRoom moves to the room
        setAutoJoin(null);
        setWatchCode(res.canWatch ? autoJoin.code : null);
        setError(res.error || t('lobby.errJoin'));
      });
    }, Math.max(0, AUTO_JOIN_DELAY_MS - elapsed));
    return () => clearTimeout(start);
  }, [autoJoin, connected, joinRoom, t]);

  // Step out of the automatic join: back to the form with the code kept, or drop the code entirely.
  function cancelAutoJoin({ clearCode = false } = {}) {
    setPendingInvite(null);
    setAutoJoin(null);
    setError('');
    if (clearCode) {
      setRoomId('');
      setMode(null);
      try { window.history.replaceState(null, '', window.location.pathname); } catch {}
    } else {
      setMode('join');
    }
  }

  useEffect(() => {
    const handleOnline = () => { setIsOffline(false); setError(''); };
    const handleOffline = () => setIsOffline(true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // The browser back button inside a form returns to the mode list instead of leaving the lobby.
  useEffect(() => {
    const handleLobbyBack = (e) => {
      if (autoJoin) {
        e.preventDefault();
        cancelAutoJoin({ clearCode: true });
      } else if (mode) {
        e.preventDefault();
        setPendingInvite(null);
        setMode(null);
        setError('');
      }
    };
    window.addEventListener('bingo:lobby-back', handleLobbyBack);
    return () => window.removeEventListener('bingo:lobby-back', handleLobbyBack);
  }, [mode, autoJoin]);

  function requireName() {
    const cleanName = name.trim();
    if (!cleanName) {
      setError(t('lobby.errName'));
      return null;
    }
    setPersistentPlayerName(cleanName);
    return cleanName;
  }

  function handleCreate(e) {
    e.preventDefault();
    const cleanName = requireName();
    if (!cleanName) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return setError(t('lobby.errOfflineCreate'));
    }
    setLoading(true);
    setError('');
    createRoom(cleanName, (res) => {
      setLoading(false);
      if (!res.success) setError(res.error);
    }, roomMode);
  }

  function handleJoin(e) {
    e.preventDefault();
    const cleanName = requireName();
    if (!cleanName) return;
    if (!roomId.trim()) return setError(t('lobby.errCode'));
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return setError(t('lobby.errOfflineJoin'));
    }
    setLoading(true);
    setError('');
    setWatchCode(null);
    setPendingInvite(null);
    joinRoom(cleanName, roomId.trim().toUpperCase(), (res) => {
      setLoading(false);
      if (!res.success) {
        setWatchCode(res.canWatch ? roomId.trim().toUpperCase() : null);
        setError(res.error);
      }
    });
  }

  // A room picked from the open rooms list joins straight away.
  function handleJoinOpen(code) {
    const cleanName = requireName();
    if (!cleanName || loading) return;
    setRoomId(code);
    setLoading(true);
    setError('');
    setWatchCode(null);
    setPendingInvite(null);
    joinRoom(cleanName, code, (res) => {
      setLoading(false);
      if (!res.success) {
        setWatchCode(res.canWatch ? code : null);
        setError(res.error);
      }
    });
  }

  function handleQuick(e) {
    e.preventDefault();
    if (quick.searching) return;
    const cleanName = requireName();
    if (!cleanName) return;
    setError('');
    quick.setError('');
    quick.start(cleanName);
  }

  function handleDaily(e) {
    e.preventDefault();
    const cleanName = requireName();
    if (!cleanName) return;
    setLoading(true);
    setError('');
    startBotGame(cleanName, 'intermediate', (res) => {
      setLoading(false);
      if (res && !res.success) setError(res.error || t('lobby.errDaily'));
    }, { daily: true });
  }

  function handleBot(e) {
    e.preventDefault();
    const cleanName = requireName();
    if (!cleanName) return;
    setLoading(true);
    setError('');
    startBotGame(cleanName, difficulty, (res) => {
      setLoading(false);
      if (res && !res.success) setError(res.error || t('lobby.errBot'));
    }, { style: botStyle });
  }

  const levelIndex = Math.max(0, DIFFICULTIES.findIndex(d => d.id === difficulty));
  const level = { id: DIFFICULTIES[levelIndex].id, label: t(`bot.level.${DIFFICULTIES[levelIndex].id}`), desc: t(`bot.levelDesc.${DIFFICULTIES[levelIndex].id}`) };

  const submitLabel = loading
    ? t('lobby.oneMoment')
    : mode === 'quick'
      ? t('lobby.findMatch')
    : mode === 'daily'
      ? (dailyToday.scored ? t('lobby.practiseDaily') : t('lobby.playDaily'))
    : mode === 'bot'
      ? t('lobby.startBot', { level: level.label.toLowerCase() })
      : mode === 'create'
        ? t('lobby.makeRoomBtn')
        : t('lobby.joinRoomBtn');

  function handleBack() {
    if (quick.searching) return quick.cancel();
    if (autoJoin) return cancelAutoJoin({ clearCode: true });
    if (mode) return setMode(null);
    navigate('/');
  }

  return (
    <div className="lobby-page">
      <button className="btn btn-ghost back-btn" onClick={handleBack}>
        <ArrowLeftIcon size={16} />
        <span>{mode || autoJoin ? t('common.back') : t('lobby.home')}</span>
      </button>

      <TopActions />

      <div className={`lobby-content${mode || autoJoin ? ' has-form' : ''}`}>
        <div className="lobby-title">
          <div className="brand" aria-label="Bingo">
            {'BINGO'.split('').map((l) => (
              <span key={l} className="brand-tile">{l}</span>
            ))}
          </div>
          <h1>{t('lobby.title')}</h1>
          <p>{t('lobby.subtitle')}</p>
        </div>

        {autoJoin && (
          <div className="side-panel auto-join-panel" role="status" aria-live="polite">
            <div className="auto-join-head">
              <span className="eyebrow">{t('lobby.inviteLink')}</span>
              <span className="tag tag-brass">{autoJoin.code}</span>
            </div>
            <p className="auto-join-text">
              <span className="auto-join-dot" aria-hidden="true" />
              <span>{t('lobby.joiningAs', { code: autoJoin.code })} <strong>{autoJoin.name}</strong></span>
            </p>
            <div className="auto-join-actions">
              <button
                type="button"
                className="btn btn-sm btn-outline auto-join-rename"
                onClick={() => cancelAutoJoin()}
                disabled={autoJoin.status === 'joining'}
              >
                {t('lobby.differentName')}
              </button>
              <button
                type="button"
                className="btn btn-sm btn-ghost auto-join-cancel"
                onClick={() => cancelAutoJoin({ clearCode: true })}
                disabled={autoJoin.status === 'joining'}
              >
                {t('common.cancel')}
              </button>
            </div>
          </div>
        )}

        {!mode && !autoJoin && (
          <div className="mode-select">
            <RematchPanel />
            <button className="mode-card mode-card-wide mode-card-primary" onClick={() => setMode('quick')}>
              <span className="mode-icon"><PlayIcon size={22} /></span>
              <span className="mode-text">
                <span className="mode-label">{t('lobby.quickMatch')}</span>
                <span className="mode-desc">{t('lobby.quickMatchDesc')}</span>
              </span>
              <ChevronRightIcon size={18} className="mode-arrow" />
            </button>

            {/* Festival event (only while one runs): Classic plays the bot, other modes open Make room preset. */}
            <EventLobbyRow onPick={(s) => { if (s.mode === 'classic') setMode('bot'); else { setRoomMode(s); setMode('create'); } }} />

            <div className="mode-grid">
              <button className="mode-card" onClick={() => setMode('bot')}>
                <span className="mode-icon"><BotIcon size={22} /></span>
                <span className="mode-text">
                  <span className="mode-label">
                    {t('lobby.playBot')}
                    <span className="tag tag-ok">{t('lobby.offlineTag')}</span>
                  </span>
                  <span className="mode-desc">{t('lobby.playBotDesc')}</span>
                </span>
              </button>

              <button className="mode-card" onClick={() => setMode('daily')}>
                <span className="mode-icon"><TrophyIcon size={20} /></span>
                <span className="mode-text">
                  <span className="mode-label">{t('lobby.daily')}</span>
                  <span className="mode-desc">
                    {dailyToday.scored ? t('lobby.dailyDone', { streak: dailyToday.streak }) : t('lobby.dailyDesc')}
                  </span>
                </span>
              </button>
            </div>

            <div className="mode-grid">
              <button className="mode-card" onClick={() => setMode('create')}>
                <span className="mode-icon"><PlusIcon size={22} /></span>
                <span className="mode-text">
                  <span className="mode-label">{t('lobby.makeRoom')}</span>
                  <span className="mode-desc">{t('lobby.makeRoomDesc')}</span>
                </span>
              </button>

              <button className="mode-card" onClick={() => setMode('join')}>
                <span className="mode-icon"><KeyIcon size={20} /></span>
                <span className="mode-text">
                  <span className="mode-label">{t('lobby.joinRoom')}</span>
                  <span className="mode-desc">{t('lobby.joinRoomDesc')}</span>
                </span>
              </button>
            </div>
          </div>
        )}

        {mode && !autoJoin && (
          <div className="lobby-form-wrap">
            {mode === 'daily' ? (
              <div className="form-mode-title">
                <span>{t('lobby.daily')}</span>
                <TrophyIcon size={16} />
              </div>
            ) : (
            <div className="form-mode-tabs" role="tablist">
              {[
                { id: 'quick', label: t('lobby.tabQuick'), icon: <PlayIcon size={16} /> },
                { id: 'bot', label: t('lobby.tabBot'), icon: <BotIcon size={16} /> },
                { id: 'create', label: t('lobby.tabCreate'), icon: <PlusIcon size={16} /> },
                { id: 'join', label: t('lobby.tabJoin'), icon: <KeyIcon size={16} /> }
              ].map(tab => (
                <button
                  key={tab.id}
                  role="tab"
                  aria-selected={mode === tab.id}
                  className={`mode-tab ${mode === tab.id ? 'active' : ''}`}
                  onClick={() => { setMode(tab.id); setError(''); }}
                  disabled={quick.searching && tab.id !== 'quick'}
                  type="button"
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              ))}
            </div>
            )}

            <form
              onSubmit={mode === 'quick' ? handleQuick : mode === 'daily' ? handleDaily : mode === 'bot' ? handleBot : mode === 'create' ? handleCreate : handleJoin}
              className="lobby-form"
            >
              <div className="lobby-form-fields">
              {mode === 'quick' && quick.searching ? (
                <QuickMatchSearching elapsed={quick.elapsed} waiting={quick.waiting} />
              ) : (
              <div className="form-group">
                <label htmlFor="name">{t('lobby.yourName')}</label>
                <input
                  id="name"
                  type="text"
                  placeholder={t('lobby.namePlaceholder')}
                  value={name}
                  onChange={e => setName(e.target.value)}
                  maxLength={20}
                />
              </div>
              )}

              {mode === 'quick' && !quick.searching && <QuickMatchIntro />}
              {mode === 'daily' && <DailyChallengeInfo summary={dailyToday} />}

              {mode === 'bot' && (
                <div className="form-group difficulty-group">
                  <div className="difficulty-head">
                    <label htmlFor="difficulty">{t('lobby.difficulty')}</label>
                    <span className="tag tag-brass">{level.label}</span>
                  </div>
                  <div
                    className="difficulty-slider"
                    style={{ '--frac': levelIndex / Math.max(1, DIFFICULTIES.length - 1) }}
                  >
                    <input
                      id="difficulty"
                      type="range"
                      min="0"
                      max={DIFFICULTIES.length - 1}
                      step="1"
                      value={levelIndex}
                      onChange={e => setDifficulty(DIFFICULTIES[Number(e.target.value)]?.id || 'pro')}
                      aria-valuetext={level.label}
                    />
                    <div className="difficulty-stops" aria-hidden="true">
                      {DIFFICULTIES.map((d, i) => (
                        <span key={d.id} className={`difficulty-stop ${i <= levelIndex ? 'filled' : ''}`} />
                      ))}
                    </div>
                  </div>
                  <div className="difficulty-labels">
                    {DIFFICULTIES.map((d, i) => (
                      <button
                        key={d.id}
                        type="button"
                        className={`difficulty-label ${i === levelIndex ? 'active' : ''}`}
                        aria-pressed={i === levelIndex}
                        onClick={() => setDifficulty(d.id)}
                      >
                        {t(`bot.level.${d.id}`)}
                      </button>
                    ))}
                  </div>
                  <p className="difficulty-desc">{level.desc}</p>
                </div>
              )}

              {mode === 'bot' && <BotStyleField value={botStyle} onChange={setBotStyle} />}

              {mode === 'create' && (
                <div className="form-group">
                  <ModePicker value={roomMode} onChange={setRoomMode} idPrefix="create-mode" />
                </div>
              )}

              {mode === 'join' && (
                <div className="form-group">
                  <label htmlFor="roomid">{t('lobby.roomCode')}</label>
                  <input
                    id="roomid"
                    type="text"
                    placeholder="ABCD12"
                    value={roomId}
                    onChange={e => setRoomId(e.target.value.replace(/\s+/g, '').toUpperCase())}
                    maxLength={6}
                    className="room-code-input"
                    autoCapitalize="characters"
                    autoComplete="off"
                    autoCorrect="off"
                    spellCheck="false"
                    inputMode="text"
                  />
                </div>
              )}

              {isOffline && (mode === 'create' || mode === 'join') && !error && (
                <div className="offline-notice" role="status">
                  {t('lobby.offlineNotice')}
                </div>
              )}

              {(error || (mode === 'quick' && quick.error)) && (
                <div className="form-error" role="alert">
                  <div className="form-error-body">
                    <span>{tServer(error || quick.error)}</span>
                    {mode === 'join' && watchCode && (
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={() => navigate(`/watch?room=${encodeURIComponent(watchCode)}`)}
                      >
                        <span>{t('lobby.watchRound')}</span>
                      </button>
                    )}
                    {mode !== 'bot' && mode !== 'daily' && !(mode === 'join' && watchCode) && (
                      <button
                        type="button"
                        className="btn btn-sm btn-outline"
                        onClick={() => { setMode('bot'); setError(''); }}
                      >
                        <BotIcon size={14} />
                        <span>{t('lobby.botInstead')}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {mode === 'join' && <OpenRooms onJoin={handleJoinOpen} disabled={loading} />}

              </div>

              <div className="lobby-form-actions">
                {mode === 'quick' && quick.searching ? (
                  <button type="button" className="btn btn-secondary submit-action-btn" onClick={quick.cancel}>
                    {t('common.cancel')}
                  </button>
                ) : (
                  <button type="submit" className="btn btn-primary submit-action-btn" disabled={loading}>
                    {submitLabel}
                  </button>
                )}
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
