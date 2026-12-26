// Watching a friend's online game room (server/social.js g:watch). Read only: the board gets the
// spectator view, view(state, null), so hidden cards, ships, roles and picks never reach this screen,
// and every move from here is ignored. Opened from the Friends panel at
// /play/:gameId/room/:code?watch=1.
import { Component, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSocket } from '../context/SocketContext';
import { socketCall } from '../play/socketCall';
import { catalogEntry, gameName, seatColor } from '../play/catalog';
import { LogOutIcon, AlertIcon } from '../play/icons';
import GameArt from '../play/GameArt';
import PlayerAvatar from '../play/feel/PlayerAvatar';
import RouteLoading from '../components/RouteLoading';
import usePageBack from '../play/usePageBack';
import { useT, useLang } from '../i18n';
import { useS } from './strings';
import '../pages/GameRoom.css';
import './social.css';

function EyeIcon({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

class Boundary extends Component {
  constructor(props) { super(props); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(err) { console.error('[watch] board crashed:', err); }
  render() {
    if (this.state.failed) return <div className="room-board-error"><AlertIcon size={22} /><p>{this.props.message}</p></div>;
    return this.props.children;
  }
}

const ERRORS = { 'not-friend': 'watchNotFriend', 'watch-full': 'watchFull', seated: 'watchSeated', 'no-room': 'watchNoRoom', 'bad-code': 'watchNoRoom' };
const noop = () => {};

export default function WatchRoom({ gameId, game, code }) {
  const t = useT();
  const s = useS();
  const lang = useLang();
  const navigate = useNavigate();
  const { socket } = useSocket() || {};
  const [frame, setFrame] = useState(null);
  const [phase, setPhase] = useState('connecting'); // connecting | watching | error | closed
  const [err, setErr] = useState(null);
  const lastSeq = useRef(-1);
  const entry = catalogEntry(gameId);
  const { Board } = game;

  useEffect(() => {
    if (!socket) return undefined;
    let alive = true;
    lastSeq.current = -1;
    const start = async () => {
      const res = await socketCall(socket, 'g:watch', { code });
      if (!alive) return;
      if (res.success) {
        if (res.gameId && res.gameId !== gameId) { setPhase('error'); setErr('no-room'); return; }
        setPhase('watching');
      } else if (res.code !== 'offline' && res.code !== 'timeout') {
        setPhase('error');
        setErr(res.code || 'server');
      }
    };
    const onFrame = (f) => {
      if (!f || f.code !== code) return;
      if (typeof f.seq === 'number') {
        if (f.seq < lastSeq.current) return;
        lastSeq.current = f.seq;
      }
      setFrame({ ...f, receivedAt: Date.now() });
    };
    const onClosed = (m) => { if (m?.code === code) setPhase(m.reason === 'not-allowed' ? 'error' : 'closed'); if (m?.reason === 'not-allowed') setErr('not-friend'); };
    socket.on('g:watchFrame', onFrame);
    socket.on('g:watchClosed', onClosed);
    socket.on('connect', start);
    if (socket.connected) start();
    return () => {
      alive = false;
      socket.off('g:watchFrame', onFrame);
      socket.off('g:watchClosed', onClosed);
      socket.off('connect', start);
      if (socket.connected) socket.emit('g:unwatch', {});
    };
  }, [socket, code, gameId]);

  const leave = () => navigate(`/play/${gameId}`, { replace: true });
  usePageBack(leave);

  const players = useMemo(() => (frame?.players || []).map(p => ({
    id: p.id, name: p.name, color: seatColor(p.color).solid, isBot: Boolean(p.isBot), left: Boolean(p.left)
  })), [frame?.players]);

  const title = gameName(gameId, lang, t);
  if (phase === 'error' || phase === 'closed') {
    return (
      <div className="room-page room-message">
        <span className="room-message-art"><GameArt id={gameId} size={48} /></span>
        <p>{phase === 'closed' ? s('watchClosed') : s(ERRORS[err] || 'watchFail')}</p>
        <button type="button" className="btn btn-secondary" onClick={leave}>{t('room.backTo', { game: title })}</button>
      </div>
    );
  }
  if (!frame) {
    return (
      <div className="room-page room-message">
        <span className="room-message-art"><GameArt id={gameId} size={48} /></span>
        <p>{s('watchConnecting')}</p>
        <button type="button" className="btn btn-ghost" onClick={leave}>{t('common.back')}</button>
      </div>
    );
  }

  const playing = frame.status === 'playing';
  const finished = frame.status === 'finished';
  const actors = frame.actors || [];
  const nameOf = (id) => frame.players.find(p => p.id === id)?.name || '';
  const skew = (frame.serverNow || 0) - (frame.receivedAt || Date.now());
  let status = '';
  if (playing && actors.length === 1) status = s('watchTurn', { name: nameOf(actors[0]) });
  else if (playing && actors.length > 1) status = s('watchEveryone');
  let resultText = '';
  if (finished && frame.result) {
    const w = (frame.result.winners || []).map(nameOf).filter(Boolean);
    resultText = frame.result.draw || w.length === 0 ? s('draw') : s('winnerIs', { name: w.join(', ') });
  }

  return (
    <div className="room-page is-table" style={{ '--accent': entry?.accent }}>
      <div className="room-table rl-mat rl-wood-dark" aria-hidden="true" />
      <div className="room-main">
        <header className="room-head">
          <button type="button" className="icon-btn leave-btn" onClick={leave} aria-label={s('watchStop')} title={s('watchStop')}>
            <LogOutIcon size={18} />
          </button>
          <span className="room-head-art" aria-hidden="true"><GameArt id={gameId} size={28} /></span>
          <div className="room-head-text">
            <h1>{title}</h1>
            <span className="room-head-sub">{s('watchingCode', { code: frame.code })}</span>
          </div>
          {frame.watchers > 0 && <span className="room-watchers"><EyeIcon size={14} />{s('watchers', { count: frame.watchers })}</span>}
        </header>

        <div className="watch-banner" role="status">
          <span className="watch-banner-text">
            <span className="watch-eye"><EyeIcon size={16} />{s('watching')}</span>
            <span>{s('watchReadOnly')}</span>
          </span>
        </div>

        <ul className="room-players" aria-label={t('hub.players', { n: players.length })}>
          {frame.players.filter(p => !p.left || playing).map(p => {
            const active = playing && actors.includes(p.id);
            return (
              <li key={p.id} className={`room-player rl-mat rl-wood-dark${active ? ' is-active' : ''}${p.connected === false || p.left ? ' is-away' : ''}`} style={{ '--seat': seatColor(p.color).solid }}>
                <PlayerAvatar name={p.name} color={seatColor(p.color).solid} size={24} active={active} away={p.connected === false || p.left} isBot={p.isBot} />
                <span className="room-player-name rl-engrave">{p.name}</span>
              </li>
            );
          })}
        </ul>

        {status && <div className="room-status-row"><div className="room-status rl-mat rl-plaque rl-wood-dark" role="status" aria-live="polite"><span className="room-status-text">{status}</span></div></div>}
        {finished && resultText && <div className="watch-result" role="status">{resultText}</div>}

        <main className="room-board watch-board" aria-readonly="true">
          {frame.status === 'waiting' || !frame.view ? (
            <div className="room-board-error"><p>{frame.status === 'waiting' ? s('watchWaiting') : finished ? s('watchEnded') : s('watchConnecting')}</p></div>
          ) : (
            <Boundary message={t('room.gameError')}>
              <Suspense fallback={<RouteLoading />}>
                <Board
                  key={frame.round}
                  view={frame.view}
                  me={null}
                  players={players}
                  onMove={noop}
                  disabled
                  myTurn={false}
                  clockSkew={skew}
                  lastMove={frame.view?.lastMove ?? null}
                  actors={actors}
                  status={frame.status}
                  deadline={frame.deadline ? frame.deadline - skew : null}
                  options={frame.options}
                  result={frame.result}
                  onRestart={noop}
                  spectator
                />
              </Suspense>
            </Boundary>
          )}
        </main>
      </div>
    </div>
  );
}
