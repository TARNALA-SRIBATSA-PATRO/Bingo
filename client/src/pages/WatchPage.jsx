import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useGame } from '../context/GameContext';
import { useSocket } from '../context/SocketContext';
import { getPersistentPlayerNameSync, setPersistentPlayerName } from '../utils/storageUtils';
import { buildPlayerColorMap } from '../utils/playerColors';
import { roomSettings, modeLabel, targetOf } from '../utils/gameModes';
import { describeRound } from '../utils/roundResult';
import TurnTimer from '../components/TurnTimer';
import AwardsList from '../components/AwardsList';
import { ReactionBursts } from '../components/ReactionBurst';
import useReactionFlash from '../hooks/useReactionFlash';
import useFixedScreen from '../hooks/useFixedScreen';
import { ArrowLeftIcon, EyeIcon } from '../components/Icons';
import './WatchPage.css';
import ConnectionBar from '../components/ConnectionBar';
import useConnectionStatus from '../hooks/useConnectionStatus';
import { useT, tServer } from '../i18n';

const CHAT_KEEP = 30;

// Watching a running round (server spectators.js). A watcher sees the calls, whose turn it is,
// every player's progress, public chat and reactions. No card is ever sent here. Once the round
// ends, "Join next round" takes a seat with the ordinary join.
export default function WatchPage() {
  const navigate = useNavigate();
  const { socket, connected } = useSocket() || {};
  const { joinRoom, playerName } = useGame();
  useFixedScreen();
  const conn = useConnectionStatus();
  const t = useT();

  const code = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return (params.get('room') || '').trim().toUpperCase();
  }, []);
  const [view, setView] = useState(null);
  const [error, setError] = useState('');
  const [closed, setClosed] = useState(false);
  const [result, setResult] = useState(null);
  const [chat, setChat] = useState([]);
  const [name, setName] = useState(() => playerName || getPersistentPlayerNameSync() || '');
  const [joining, setJoining] = useState(false);
  const receivedAt = useRef(Date.now());

  useEffect(() => {
    if (!socket || !code) return undefined;
    const watch = () => {
      socket.emit('room:watch', { roomId: code, name: (name || '').trim() || undefined }, (res) => {
        if (!res || !res.success) {
          if (res?.seated) { navigate('/game'); return; }
          setError(res?.error ? tServer(res.error) : t('watch.fail'));
          return;
        }
        setError('');
        receivedAt.current = Date.now();
        setView(res.view);
      });
    };
    const onUpdate = (v) => {
      if (!v || v.id !== code) return;
      receivedAt.current = Date.now();
      setView(v);
      if (v.status === 'playing') setResult(null);
    };
    const onChat = (m) => {
      if (!m || m.roomId !== code || m.to) return; // watchers only ever get public messages
      setChat(prev => (prev.some(x => x.id === m.id) ? prev : [...prev, m].slice(-CHAT_KEEP)));
    };
    const onOver = (p) => { if (p && p.roomId === code) setResult(p); };
    const onClosed = (p) => { if (p && p.roomId === code) setClosed(true); };

    socket.on('connect', watch);
    socket.on('watch:update', onUpdate);
    socket.on('chat:message', onChat);
    socket.on('game:over', onOver);
    socket.on('watch:closed', onClosed);
    if (socket.connected) watch();
    return () => {
      socket.off('connect', watch);
      socket.off('watch:update', onUpdate);
      socket.off('chat:message', onChat);
      socket.off('game:over', onOver);
      socket.off('watch:closed', onClosed);
      socket.emit('room:unwatch');
    };
  }, [socket, code]); // eslint-disable-line react-hooks/exhaustive-deps

  const bursts = useReactionFlash(chat);
  const players = view?.players || [];
  const colors = useMemo(() => buildPlayerColorMap(players), [players]);
  const chatEndRef = useRef(null);
  useEffect(() => { chatEndRef.current?.scrollIntoView({ block: 'end' }); }, [chat.length]);

  function handleJoin(e) {
    e?.preventDefault();
    const clean = (name || '').trim();
    if (!clean) { setError(t('lobby.errName')); return; }
    setPersistentPlayerName(clean);
    setJoining(true);
    setError('');
    joinRoom(clean, code, (res) => {
      setJoining(false);
      if (!res.success) setError(res.error ? tServer(res.error) : t('lobby.errJoin'));
    });
  }

  const back = (
    <button type="button" className="btn btn-ghost back-btn" onClick={() => navigate('/lobby')}>
      <ArrowLeftIcon size={16} />
      <span>{t('watch.lobby')}</span>
    </button>
  );

  if (!code || closed || (!view && error)) {
    return (
      <div className="watch-page">
        {back}
        <div className="watch-empty">
          <h2>{closed ? t('watch.closed') : t('watch.nothing')}</h2>
          <p>{closed ? t('watch.everyoneLeft') : error || t('watch.openLink')}</p>
          <button type="button" className="btn btn-primary" onClick={() => navigate('/lobby')}>{t('watch.backLobby')}</button>
        </div>
      </div>
    );
  }
  if (!view) {
    return (
      <div className="watch-page">
        {back}
        <div className="watch-empty"><p>{connected === false ? t('watch.connecting') : t('watch.opening')}</p></div>
      </div>
    );
  }

  const settings = roomSettings(view);
  const target = targetOf(settings);
  const playing = view.status === 'playing';
  const turnId = playing ? view.turnOrder[view.currentTurnIndex] : null;
  const turnPlayer = players.find(p => p.id === turnId);
  const called = new Set(view.calledNumbers || []);
  const history = view.calledHistory || [];
  const last = history.length ? history[history.length - 1] : null;
  const callerOf = Object.fromEntries(history.map(h => [h.number, h.calledById]));
  const skew = view.serverNow ? view.serverNow - receivedAt.current : 0;
  const lastRound = (view.gameHistory || [])[(view.gameHistory || []).length - 1];
  const finishedResult = !playing ? (result || (lastRound && lastRound.gameIndex === view.currentGameIndex ? lastRound : null)) : null;
  const summary = finishedResult ? describeRound(finishedResult, { round: view.currentGameIndex, t }) : null;
  const seatsFree = players.length < 4;

  return (
    <div className="watch-page">
      <header className="watch-top">
        {back}
        <div className="watch-head">
          <span className="tag tag-brass"><EyeIcon size={13} /> {t('watch.watching')}</span>
          <span className="watch-code">{view.id}</span>
          <span className="tag">{t('watch.round', { n: view.currentGameIndex })}</span>
          <span className="tag">{modeLabel(settings)}</span>
          <span className="watch-count">{t('watch.watchers', { count: view.watchers })}</span>
        </div>
      </header>

      <ConnectionBar status={conn} paused={t('watch.paused')} onLobby={() => navigate('/lobby')} />

      <section className="watch-players" aria-label={t('watch.players')}>
        {players.map(p => {
          const progress = settings.mode === 'pattern' ? (p.patternHits ?? 0) : p.lines;
          const isTurn = p.id === turnId;
          return (
            <div key={p.id} className={`watch-chip burst-anchor ${isTurn ? 'is-turn' : ''} ${p.connected ? '' : 'is-away'}`} style={isTurn ? { borderColor: colors[p.id]?.border } : undefined}>
              <span className="watch-chip-name" style={{ color: colors[p.id]?.text }}>{p.name}</span>
              <span className="watch-chip-lines">{!p.connected ? t('watch.away') : p.inRound || !playing ? `${progress}/${target}` : t('watch.nextRound')}</span>
              {isTurn && view.turnDeadline && view.turnTotalMs && (
                <TurnTimer deadline={view.turnDeadline} totalMs={view.turnTotalMs} skew={skew} />
              )}
              <ReactionBursts items={bursts[p.id]} side="bottom" />
            </div>
          );
        })}
      </section>

      <section className="watch-board" aria-label={t('watch.called')}>
        <div className="watch-status" aria-live="polite">
          {playing
            ? (turnPlayer ? <><strong style={{ color: colors[turnId]?.text }}>{turnPlayer.name}</strong> {t('watch.isCalling')}</> : t('watch.waitingCall'))
            : view.status === 'filling' ? t('watch.settingUp') : summary ? t('watch.roundOverSub', { sub: summary.subtitle }) : t('watch.roundOver')}
        </div>
        {last && (
          <div className="watch-last">
            <span className="watch-ball" style={{ '--ball': colors[last.calledById]?.solid }}>{last.number}</span>
            <span>{t('watch.lastCall', { name: players.find(p => p.id === last.calledById)?.name || t('watch.aPlayer'), count: history.length })}</span>
          </div>
        )}
        <div className="watch-grid">
          {Array.from({ length: 25 }, (_, i) => i + 1).map(n => (
            <span key={n} className={`watch-num ${called.has(n) ? 'called' : ''} ${last && last.number === n ? 'is-last' : ''}`} style={called.has(n) ? { '--ball': colors[callerOf[n]]?.solid } : undefined}>{n}</span>
          ))}
        </div>
      </section>

      <section className="watch-bottom">
        {!playing && finishedResult && Array.isArray(finishedResult.awards) && finishedResult.awards.length > 0 && (
          <AwardsList awards={finishedResult.awards} />
        )}
        {!playing && (
          seatsFree ? (
            <form className="watch-join" onSubmit={handleJoin}>
              <input value={name} onChange={e => setName(e.target.value)} maxLength={20} placeholder={t('watch.yourName')} aria-label={t('watch.yourName')} />
              <button type="submit" className="btn btn-primary" disabled={joining}>{joining ? t('watch.oneMoment') : t('watch.joinNext')}</button>
            </form>
          ) : <p className="watch-note">{t('watch.full')}</p>
        )}
        {error && view && <div className="form-error" role="alert">{error}</div>}
        <div className="watch-chat" aria-label={t('watch.chatRO')}>
          {chat.length === 0 ? <p className="watch-note">{t('watch.chatEmpty')}</p> : chat.map(m => (
            <p key={m.id} className={m.kind === 'reaction' ? 'is-reaction' : ''}>
              <strong style={{ color: colors[m.fromId]?.text }}>{m.fromName}</strong> {m.text}
            </p>
          ))}
          <span ref={chatEndRef} />
        </div>
      </section>
    </div>
  );
}
