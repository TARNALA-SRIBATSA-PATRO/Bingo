import { Component, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import useModalA11y from '../hooks/useModalA11y';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useGame } from '../context/GameContext';
import { useSocket } from '../context/SocketContext';
import useFixedScreen from '../hooks/useFixedScreen';
import useBackClosable from '../hooks/useBackClosable';
import useConnectionStatus from '../hooks/useConnectionStatus';
import ConnectionBar from '../components/ConnectionBar';
import ChatPanel from '../components/ChatPanel';
import PlayerSafetySheet from '../components/PlayerSafety';
import ConfirmModal from '../components/ConfirmModal';
import RouteLoading from '../components/RouteLoading';
import { BOT_NAMES } from '../utils/botNames';
import { copyToClipboard } from '../utils/shareUtils';
import { setPersistentPlayerName } from '../utils/storageUtils';
import {
  catalogEntry, isPlayable, loadGame, seatColor, errorText, errText, gameName, shellFlags
} from '../play/catalog';
import { createLocalRoom, clientRng } from '../play/localEngine';
import { loadLocalGame, saveLocalGame, dropLocalGame } from '../play/localSave';
import { workerBots } from '../play/botWorkerClient';
import useOnlineRoom from '../play/useOnlineRoom';
import WatchRoom from '../social/WatchRoom';
import { socialText } from '../social/strings';
import '../social/social.css';
import usePageBack from '../play/usePageBack';
import { recordGameResult, queueBotResult, takeBotResults } from '../play/gameStats';
import { dailyFromSearch, dailyMoves, keepDailyMoves, finishDaily } from '../progress/daily';
import { dailyRng } from '../../../games/progressRules.js';
import { socketCall } from '../play/socketCall';
import GameArt from '../play/GameArt';
import ShareCard from '../components/ShareCard';
import {
  LogOutIcon, CopyIcon, ShareIcon, ChatIcon, TrophyIcon, RefreshIcon, BotIcon, CloseIcon, UsersIcon, AlertIcon, RotateIcon, UndoIcon
} from '../play/icons';
import { gameAllowsUndo, soloWithBots } from '../../../games/undoable.js';
import { useT, useLang } from '../i18n';
import '../components/GameOverModal.css';
import './GameRoom.css';
import useImmersive from '../play/useImmersive';
import ImmersiveLayer from '../play/ImmersiveLayer';
import { STRINGS as IMM_STRINGS } from '../play/immersive';
import { TutorialButton } from '../play/tutorial';
import PlayerAvatar from '../play/feel/PlayerAvatar';
import useRoomFeel, { playResult } from '../play/feel/useRoomFeel';
import { ResultBadge, Celebration, EmoteButton, ReactionLayer } from '../play/feel/RoomFeel';
import useReactionFlash from '../hooks/useReactionFlash';
import { useReal, calm } from '../play/real';
import { RoomClock, ResultTrophy, Medallion, useTableFit } from './RoomObjects';
import { useResultLog } from '../play/resultLog';
import RoundLog from '../games/cards/RoundLog.jsx';

const DIFFS = ['easy', 'medium', 'hard'];
const CODE_RE = /^[A-Z0-9]{4,8}$/;

// A board that throws shows a message instead of taking the whole app down.
class BoardBoundary extends Component {
  constructor(props) { super(props); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(err) { console.error('[room] board crashed:', err); }
  render() {
    if (this.state.failed) return <div className="room-board-error"><AlertIcon size={22} /><p>{this.props.message}</p></div>;
    return this.props.children;
  }
}

// /play/:gameId/room/:code (online) and /play/:gameId/bot (offline, on this device).
export default function GameRoom() {
  const { gameId, code: rawCode } = useParams();
  const location = useLocation();
  const isBot = location.pathname.endsWith('/bot');
  const watch = !isBot && new URLSearchParams(location.search).get('watch') === '1'; // a friend's room, read only
  const code = String(rawCode || '').toUpperCase();
  const t = useT();
  const navigate = useNavigate();
  const [game, setGame] = useState(null);
  const [failed, setFailed] = useState(false);
  useFixedScreen();

  useEffect(() => {
    let alive = true;
    setFailed(false);
    loadGame(gameId).then(g => alive && setGame(g)).catch(() => alive && setFailed(true));
    return () => { alive = false; };
  }, [gameId]);

  if (!catalogEntry(gameId) || !isPlayable(gameId) || (!isBot && !CODE_RE.test(code)) || failed) {
    return (
      <div className="room-page room-message">
        <p>{failed ? t('play.loadFail') : t('play.notAvailable')}</p>
        <button type="button" className="btn btn-primary" onClick={() => navigate(isPlayable(gameId) ? `/play/${gameId}` : '/')}>{t('common.back')}</button>
      </div>
    );
  }
  if (!game) return <RouteLoading />;
  if (watch) return <WatchRoom gameId={gameId} game={game} code={code} />;
  return isBot ? <LocalRoom gameId={gameId} game={game} /> : <OnlineRoom gameId={gameId} game={game} code={code} />;
}

// ---- offline bot game -------------------------------------------------------------------------
function parseOptions(rules, raw) {
  const spec = rules.options || {};
  const given = {};
  for (const part of String(raw || '').split(',')) {
    const i = part.indexOf('.');
    if (i > 0) {
      try { given[decodeURIComponent(part.slice(0, i))] = decodeURIComponent(part.slice(i + 1)); } catch {}
    }
  }
  const out = {};
  for (const [k, o] of Object.entries(spec)) {
    if (!o || !Array.isArray(o.values)) continue;
    const hit = o.values.find(v => String(v) === given[k]);
    out[k] = hit !== undefined ? hit : (o.default !== undefined ? o.default : o.values[0]);
  }
  return out;
}

function LocalRoom({ gameId, game }) {
  const t = useT();
  const location = useLocation();
  const { playerName } = useGame();
  const { socket } = useSocket() || {};
  const [frame, setFrame] = useState(null);
  const engineRef = useRef(null);
  // A game this tab was playing before a reload (play/localSave.js) continues from where it was.
  const saved = useRef(undefined);
  // The daily challenge (progress/daily.js): a seeded deal, alone; its moves are kept, not the state.
  const daily = useMemo(() => dailyFromSearch(gameId, location.search), []); // eslint-disable-line react-hooks/exhaustive-deps
  const dailyLog = useRef([]);
  if (saved.current === undefined) saved.current = daily ? null : loadLocalGame(gameId, location.search);
  const instance = useRef(saved.current?.instance || Math.floor(clientRng() * 1e9).toString(36));

  const setup = useMemo(() => {
    const q = new URLSearchParams(location.search);
    const difficulty = DIFFS.includes(q.get('d')) ? q.get('d') : 'medium';
    if (daily) return { difficulty, players: [{ id: 'me', name: playerName || t('room.you'), color: 0, isBot: false }], options: daily.options };
    if (saved.current) return { difficulty, players: saved.current.players, options: parseOptions(game.rules, q.get('o')) };
    const min = Number(game.rules.minPlayers) || 2;
    const max = Number(game.rules.maxPlayers) || 2;
    // Opponents: n from the link (0 = play alone, for games whose minPlayers is 1), default 1.
    const asked = parseInt(q.get('n'), 10);
    const n = Math.min(max - 1, Math.max(min - 1, Number.isFinite(asked) ? asked : 1));
    const used = new Set([String(playerName || '').toLowerCase()]);
    const players = [{ id: 'me', name: playerName || t('room.you'), color: 0, isBot: false }];
    for (let i = 0; i < n; i++) {
      let name = BOT_NAMES[Math.floor(clientRng() * BOT_NAMES.length)];
      for (let k = 0; k < 20 && used.has(name.toLowerCase()); k++) name = BOT_NAMES[Math.floor(clientRng() * BOT_NAMES.length)];
      used.add(name.toLowerCase());
      players.push({ id: `bot-${instance.current}-${i + 1}`, name, color: i + 1, isBot: true, difficulty });
    }
    return { difficulty, players, options: parseOptions(game.rules, q.get('o')) };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const engine = createLocalRoom({
      gameId, rules: game.rules, botMove: game.botMove, botObserve: game.botObserve, botForget: game.botForget,
      players: setup.players, me: 'me', options: setup.options,
      worker: game.botMove ? workerBots(gameId) : null,
      undo: gameAllowsUndo(gameId, game.rules) && soloWithBots(setup.players, 'me'),
      restore: saved.current?.snap || null,
      setupRng: daily ? () => dailyRng(daily.day) : null
    });
    engineRef.current = engine;
    // Keep the running game for a reload: at most every 400 ms, and when the page is hidden.
    let saveTimer = null;
    const keep = () => {
      saveTimer = null;
      if (daily) return;
      const snap = engine.snapshot();
      if (snap) saveLocalGame({ gameId, search: location.search, instance: instance.current, players: setup.players, snap });
      else dropLocalGame();
    };
    const onFrame = (f) => {
      setFrame(f);
      if (f.status !== 'playing') { clearTimeout(saveTimer); saveTimer = null; dropLocalGame(); return; }
      if (!saveTimer) saveTimer = setTimeout(keep, 400);
    };
    const onHide = () => { if (document.visibilityState === 'hidden') { clearTimeout(saveTimer); keep(); } };
    const off = engine.subscribe(onFrame);
    if (!engine.resume()) engine.start();
    if (daily) dailyLog.current = dailyMoves(daily.day).filter(m => engine.move(m).success);
    const onPageHide = () => { clearTimeout(saveTimer); keep(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onPageHide);
      clearTimeout(saveTimer);
      // Leaving the room screen ends this game (a reload never gets here).
      dropLocalGame();
      // Leaving a running game: counted for the admin numbers only.
      if (engine.isPlaying()) reportBot(socket, { gameId, difficulty: setup.difficulty, outcome: 'left', durationMs: 0, solo: setup.players.length === 1, moved: movedRef.current });
      off();
      engine.destroy();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const movedRef = useRef(false); // for the admin quit stages
  const onMove = useCallback((move) => {
    movedRef.current = true;
    const res = engineRef.current?.move(move) || { success: false };
    if (daily && res.success) keepDailyMoves(daily.day, dailyLog.current = [...dailyLog.current, move]);
    return Promise.resolve(res);
  }, [daily]);
  const clearDaily = useCallback(() => { if (daily) keepDailyMoves(daily.day, dailyLog.current = []); }, [daily]);
  const onRematch = useCallback(() => { clearDaily(); engineRef.current?.rematch(); return Promise.resolve({ success: true }); }, [clearDaily]);
  const onRestart = useCallback((extra) => { clearDaily(); engineRef.current?.restart(daily ? undefined : extra); }, [clearDaily, daily]);
  const onUndo = useCallback(() => Promise.resolve(engineRef.current?.undo() || { success: false }), []);
  const onFinished = useCallback((f, outcome) => {
    movedRef.current = false;
    if (daily) finishDaily(game.rules, daily.day, dailyLog.current);
    reportBot(socket, { gameId, difficulty: setup.difficulty, outcome, durationMs: Date.now() - (f.startedAt || Date.now()), solo: setup.players.length === 1 });
  }, [socket, gameId, setup.difficulty, daily, game]);

  if (!frame) return <RouteLoading />;
  return (
    <RoomShell
      gameId={gameId}
      game={game}
      frame={frame}
      online={false}
      statsKey={`local:${instance.current}:${frame.round}`}
      onMove={onMove}
      onRematch={onRematch}
      onRestart={onRestart}
      onUndo={onUndo}
      onLeave={() => Promise.resolve()}
      onFinished={onFinished}
    />
  );
}

function reportBot(socket, entry) {
  if (socket?.connected) {
    for (const old of takeBotResults()) socket.emit('g:botResult', old, () => {});
    socket.emit('g:botResult', entry, () => {});
  } else {
    queueBotResult(entry);
  }
}

// ---- online room ------------------------------------------------------------------------------
function OnlineRoom({ gameId, game, code }) {
  const t = useT();
  const lang = useLang();
  const navigate = useNavigate();
  const { playerName, setPlayerName } = useGame();
  const [typed, setTyped] = useState('');
  const room = useOnlineRoom({ enabled: true, gameId, code, name: playerName });
  const conn = useConnectionStatus();

  const chatSource = useMemo(() => {
    const f = room.frame;
    if (!f) return null;
    return {
      roomData: { id: f.code, players: f.players.filter(p => !p.left).map(p => ({ id: p.id, name: p.name, connected: p.connected })) },
      playerId: f.you,
      chatMessages: room.chat,
      sendChat: room.sendChat,
      safetyKind: 'game'
    };
  }, [room.frame, room.chat, room.sendChat]);

  const backToGame = () => navigate(`/play/${gameId}`, { replace: true });

  if (room.phase === 'need-name') {
    const submit = (e) => {
      e.preventDefault();
      const n = typed.replace(/\s+/g, ' ').trim().slice(0, 20);
      if (!n) return;
      setPlayerName?.(n);
      setPersistentPlayerName(n).catch(() => {});
    };
    return (
      <div className="room-page room-message">
        <span className="room-message-art"><GameArt id={gameId} size={48} /></span>
        <h1>{t('room.joinTitle', { code })}</h1>
        <form className="room-name-form" onSubmit={submit}>
          <input type="text" value={typed} maxLength={20} onChange={e => setTyped(e.target.value)} placeholder={t('play.namePlaceholder')} aria-label={t('play.yourName')} autoFocus />
          <button type="submit" className="btn btn-primary" disabled={!typed.trim()}>{t('room.joinBtn')}</button>
        </form>
        <button type="button" className="btn btn-ghost" onClick={backToGame}>{t('common.back')}</button>
      </div>
    );
  }
  if (room.phase === 'error' || room.phase === 'closed' || room.phase === 'elsewhere') {
    const msg = room.phase === 'closed' ? t('room.closed') : room.phase === 'elsewhere' ? t('room.elsewhere') : room.error === 'kicked' ? socialText(lang, 'kicked') : errText(t, room.error);
    return (
      <div className="room-page room-message">
        <span className="room-message-art"><GameArt id={gameId} size={48} /></span>
        <p>{msg}</p>
        {room.phase === 'elsewhere' && <button type="button" className="btn btn-primary" onClick={room.retake}>{t('room.useHere')}</button>}
        <button type="button" className="btn btn-secondary" onClick={backToGame}>{t('room.backTo', { game: gameName(gameId, lang, t) })}</button>
      </div>
    );
  }
  if (!room.frame) {
    return (
      <div className="room-page room-message">
        <ConnectionBar status={conn} onLobby={backToGame} />
        <p>{t('room.connecting')}</p>
      </div>
    );
  }
  return (
    <RoomShell
      gameId={gameId}
      game={game}
      frame={room.frame}
      online
      conn={conn}
      statsKey={`${code}:${room.frame.round}`}
      chatSource={chatSource}
      onMove={room.move}
      onRematch={room.rematch}
      onUndo={room.undo}
      onLeave={room.leave}
      waiting={{ start: room.start, addBot: room.addBot, invite: room.invite, kick: room.kick }}
    />
  );
}

// ---- the shared room screen ---------------------------------------------------------------------
function useNow(active, ms = 500) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return undefined;
    const i = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(i);
  }, [active, ms]);
  return now;
}

function RoomShell({ gameId, game, frame, online, conn, statsKey, chatSource, onMove, onRematch, onRestart, onUndo, onLeave, onFinished, waiting }) {
  const t = useT();
  const lang = useLang();
  const navigate = useNavigate();
  const { showNotif } = useGame();
  const entry = catalogEntry(gameId);
  const { Board, meta } = game;
  // A board that draws its own players or turn line says so in meta.shell; the shell then leaves
  // that piece out so each screen has exactly one of each (the waiting room always has the strip).
  const shell = shellFlags(gameId);
  const shellTimer = shell.timer;
  useReal();
  const pageRef = useRef(null);
  const headRef = useRef(null);
  const boardRef = useRef(null);
  useTableFit(pageRef, headRef, boardRef);
  const me = frame.you;
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [kickFor, setKickFor] = useState(null); // host removing a seat from the waiting room
  const [chatOpen, setChatOpen] = useState(false);
  const [safetyFor, setSafetyFor] = useState(null); // report or block a player (PlayerSafety.jsx)
  const [seenChat, setSeenChat] = useState(0);
  const [resultHidden, setResultHidden] = useState(null); // round whose result was put aside
  const [busy, setBusy] = useState(false);
  const [lastMove, setLastMove] = useState(null);

  const players = useMemo(() => frame.players.map(p => ({
    id: p.id, name: p.name, color: seatColor(p.color).solid, isBot: Boolean(p.isBot), left: Boolean(p.left)
  })), [frame.players]);
  const playing = frame.status === 'playing';
  const finished = frame.status === 'finished';
  const actors = frame.actors || [];
  const myTurn = playing && actors.includes(me);
  const down = online && conn?.down;

  // Clock: the frame carries the server's time; deadlines are measured against it.
  const skew = (frame.serverNow || 0) - (frame.receivedAt || Date.now());
  // The turn timer for every game: the engine's deadline, or one the view carries (server time).
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 1e12 ? v : null);
  const deadlineAt = num(frame.deadline) || num(frame.view?.deadline) || num(frame.view?.deadlineAt) || num(frame.view?.turnDeadline);
  const now = useNow(playing && Boolean(deadlineAt));
  const secsLeft = playing && deadlineAt ? Math.max(0, Math.ceil((deadlineAt - (now + skew)) / 1000)) : null;

  // One result per round: record it, play a sound.
  const recorded = useRef('');
  useEffect(() => {
    if (!finished || !frame.result || frame.errorCode || recorded.current === statsKey) return;
    recorded.current = statsKey;
    const r = frame.result;
    const outcome = r.draw ? 'draw' : (r.winners || []).includes(me) ? 'win' : 'loss';
    recordGameResult(gameId, outcome, statsKey);
    onFinished?.(frame, outcome);
    playResult(outcome);
  }, [finished, frame, statsKey, gameId, me, onFinished]);

  const move = useCallback(async (m) => {
    if (!playing || down) return;
    setLastMove(m);
    const res = await onMove(m);
    if (res && !res.success && res.code !== 'not-playing') {
      const text = errorText(meta, res.code, lang) || (t(`play.err.${res.code}`) !== `play.err.${res.code}` ? t(`play.err.${res.code}`) : t('room.moveRefused'));
      showNotif?.(text, 'warning', 2500);
    }
  }, [playing, down, onMove, meta, lang, t, showNotif]);

  // Undo against the computer only (games/undoable.js): every other seat is a visible bot.
  const undoable = Boolean(onUndo) && playing && gameAllowsUndo(gameId, game.rules) && soloWithBots(frame.players, me);
  const [undoBusy, setUndoBusy] = useState(false);
  const undo = useCallback(async () => {
    if (undoBusy || !frame.canUndo) return;
    setUndoBusy(true);
    const res = await onUndo();
    setUndoBusy(false);
    setLastMove(null);
    if (res && !res.success) showNotif?.(t('room.undoNone'), 'warning', 2500);
  }, [undoBusy, frame.canUndo, onUndo, showNotif, t]);

  const doLeave = useCallback(async () => {
    setLeaveOpen(false);
    await onLeave();
    navigate(`/play/${gameId}`, { replace: true });
  }, [onLeave, navigate, gameId]);

  const askLeave = useCallback(() => {
    if (playing) setLeaveOpen(true);
    else doLeave();
  }, [playing, doLeave]);
  const imm = useImmersive({ gameId, meta, status: frame.status, runOver: Boolean(frame.view?.runs?.[me]?.end), blocked: leaveOpen });
  usePageBack(() => { if (!imm.onBack()) askLeave(); });
  useBackClosable(leaveOpen, () => setLeaveOpen(false));
  useBackClosable(chatOpen, () => setChatOpen(false));

  const chatCount = chatSource?.chatMessages?.length || 0;
  useEffect(() => { if (chatOpen) setSeenChat(chatCount); }, [chatOpen, chatCount]);
  const unread = Math.max(0, chatCount - seenChat);

  const nameOf = (id) => (id === me ? t('room.you') : frame.players.find(p => p.id === id)?.name || '');

  let statusText = '';
  if (playing) {
    if (myTurn) statusText = actors.length > 1 ? t('room.everyone') : t('room.yourTurn');
    else if (actors.length === 1) statusText = t('room.theirTurn', { name: nameOf(actors[0]) });
    else statusText = t('room.waitOthers');
  }

  const scoreOf = (id) => {
    const s = frame.view?.scores;
    if (s && typeof s === 'object' && Number.isFinite(Number(s[id]))) return Number(s[id]);
    return null;
  };

  // A board may ask for a moment to finish its own win animation before the result card
  // (meta.resultDelayMs).
  const hold = finished && !calm() ? Number(meta?.resultDelayMs?.(frame.view, me)) || 0 : 0;
  const [released, setReleased] = useState(null);
  useEffect(() => {
    if (!hold) return undefined;
    const t = setTimeout(() => setReleased(frame.round), hold);
    return () => clearTimeout(t);
  }, [hold, frame.round]);
  const showResult = finished && resultHidden !== frame.round && (!hold || released === frame.round);
  const showSecs = secsLeft !== null && secsLeft <= 600;
  const sideChat = online && chatSource;

  // Game feel (play/feel): turn chime, banner and ticks, opponents' move sound, reaction bursts.
  const turnFlash = useRoomFeel({ frame, me, myTurn, playing, secsLeft });
  const bursts = useReactionFlash(chatSource?.chatMessages);
  const stripRef = useRef(null);
  const shownPlayers = frame.players.filter(p => !p.left || playing);
  const leaderId = useMemo(() => {
    let best = null;
    let top = 0;
    let tie = false;
    for (const p of frame.players) {
      if (p.left) continue;
      const v = scoreOf(p.id) ?? (Number(p.wins) || 0);
      if (v > top) { top = v; best = p.id; tie = false; } else if (v === top && v > 0) tie = true;
    }
    return tie ? null : best;
  }, [frame.players, frame.view?.scores]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div ref={pageRef} className={`room-page is-table${sideChat ? ' has-side' : ''}${shell.portrait && frame.status !== 'waiting' ? ' wants-portrait' : ''}${imm.active ? ' is-immersive' : ''}`} style={{ '--accent': entry.accent }}>
      <div className="room-table rl-mat rl-wood-dark" aria-hidden="true" />
      {shell.portrait && frame.status !== 'waiting' && (
        <div className="room-rotate" role="status"><RotateIcon size={36} /><p>{t('room.rotate')}</p></div>
      )}
      {imm.enabled && <ImmersiveLayer imm={imm} onLeave={askLeave} />}
      <div className="room-main">
        <header className="room-head" ref={headRef}>
          <button type="button" className="icon-btn leave-btn" onClick={askLeave} aria-label={t('room.leave')} title={t('room.leave')}>
            <LogOutIcon size={18} />
          </button>
          <span className="room-head-art" aria-hidden="true"><GameArt id={gameId} size={28} /></span>
          <div className="room-head-text">
            <h1>{gameName(gameId, lang, t)}</h1>
            {online ? <span className="room-head-sub">{t('room.code', { code: frame.code })}</span> : <span className="room-head-sub">{t('play.vsBotTitle')}</span>}
          </div>
          {undoable && shell.undoInHead && (
            <button type="button" className="icon-btn room-undo-head" onClick={undo} disabled={!frame.canUndo || undoBusy} aria-label={t('room.undo')} title={t('room.undoHint')}>
              <UndoIcon size={18} />
            </button>
          )}
          <TutorialButton gameId={gameId} />
          {online && frame.watchers > 0 && <span className="room-watchers" role="status">{socialText(lang, 'watchers', { count: frame.watchers })}</span>}
          {online && chatSource && frame.status !== 'waiting' && (
            <EmoteButton sendChat={chatSource.sendChat} onError={(msg) => showNotif?.(msg, 'warning', 3000)} />
          )}
          {online && (
            <button type="button" className="icon-btn room-chat-btn" onClick={() => setChatOpen(true)} aria-label={t('room.chat')} title={t('room.chat')}>
              <ChatIcon size={18} />
              {unread > 0 && <span className="room-badge">{unread > 9 ? '9+' : unread}</span>}
            </button>
          )}
        </header>

        {online && <ConnectionBar status={conn} onLobby={doLeave} />}

        {(shell.players || frame.status === 'waiting') && <ul className="room-players" ref={stripRef} aria-label={t('hub.players', { n: players.length })}>
          {shownPlayers.map(p => {
            const active = playing && actors.includes(p.id);
            const score = scoreOf(p.id);
            return (
              <li key={p.id} className={`room-player rl-mat rl-wood-dark${active ? ' is-active' : ''}${p.connected === false || p.left ? ' is-away' : ''}${p.id === me ? ' is-me' : ''}`} style={{ '--seat': seatColor(p.color).solid }}>
                <PlayerAvatar
                  name={p.name}
                  color={seatColor(p.color).solid}
                  size={24}
                  active={active}
                  deadline={active && deadlineAt ? deadlineAt - skew : null}
                  low={active && secsLeft !== null && secsLeft <= 5}
                  thinking={active && p.id !== me}
                  presence={online && !p.isBot ? (p.connected === false || p.left ? 'off' : 'on') : null}
                  away={p.connected === false || p.left}
                  leader={p.id === leaderId}
                  isBot={p.isBot}
                />
                {online && p.id !== me && !p.isBot ? (
                  <button type="button" className="room-player-name rl-engrave room-player-btn" onClick={() => setSafetyFor({ id: p.id, name: p.name })} aria-label={t('trust.menuFor', { name: p.name })} title={p.name}>{p.name}</button>
                ) : <span className="room-player-name rl-engrave" title={p.id === me ? undefined : p.name}>{p.id === me ? t('room.you') : p.name}</span>}
                {p.isBot && <span className="room-tag" title={t('room.bot')}><BotIcon size={12} /><span className="room-tag-text">{t('room.bot')}</span></span>}
                {p.id === frame.hostId && online && frame.status === 'waiting' && <span className="room-tag">{t('room.host')}</span>}
                {online && frame.status === 'waiting' && frame.hostId === me && p.id !== me && waiting?.kick && (
                  <button type="button" className="room-kick-btn" onClick={() => setKickFor({ id: p.id, name: p.name })} aria-label={socialText(lang, 'removeName', { name: p.name })} title={socialText(lang, 'removeName', { name: p.name })}>
                    <CloseIcon size={16} />
                  </button>
                )}
                {(p.connected === false || p.left) && <span className="room-tag is-dim">{t('room.away')}</span>}
                {score !== null && <span className="room-player-score rl-mat rl-brass">{score}</span>}
                {score === null && p.wins > 0 && <span className="room-player-score rl-mat rl-brass" title={t('result.wins', { n: p.wins })}>{p.wins}</span>}
              </li>
            );
          })}
        </ul>}
        {online && <ReactionLayer bursts={bursts} playerIds={(shell.players || frame.status === 'waiting') ? shownPlayers.map(p => p.id) : []} stripRef={(shell.players || frame.status === 'waiting') ? stripRef : null} />}

        {((undoable && !shell.undoInHead) || (playing && (shell.turnLine || (shellTimer && showSecs)))) && <div className="room-status-row">
        {playing && (shell.turnLine || (shellTimer && showSecs)) && (
          <div className={`room-status rl-mat rl-plaque${myTurn ? ' is-mine rl-brass' : ' rl-wood-dark'}${shell.turnLine ? '' : ' is-timer'}`} role="status" aria-live="polite">
            {/* The turn cue lives in this line (it pops when the turn arrives), never over the board. A
                board that draws its own turn (meta.shell.turnLine false) gets only the chime. */}
            {shell.turnLine && <span key={`${statusText}-${myTurn ? turnFlash : 0}`} className={`room-status-text${myTurn && turnFlash ? ' is-flash' : ''}`}>{statusText}</span>}
            {shellTimer && showSecs && (
              <span className={`room-secs${secsLeft <= 5 ? ' is-low' : ''}`}>
                <RoomClock secs={secsLeft} low={secsLeft <= 5} />
                <span className="room-secs-text">{t('room.secs', { n: secsLeft })}</span>
              </span>
            )}
          </div>
        )}
        {undoable && !shell.undoInHead && (
          <button type="button" className="btn btn-secondary room-undo" onClick={undo} disabled={!frame.canUndo || undoBusy} title={t('room.undoHint')}>
            <UndoIcon size={16} /> {t('room.undo')}
          </button>
        )}
        </div>}

        <main className="room-board" ref={boardRef} onContextMenu={e => e.preventDefault()}>
          {frame.status === 'waiting' ? (
            <WaitingPanel gameId={gameId} frame={frame} waiting={waiting} />
          ) : frame.errorCode ? (
            <div className="room-board-error"><AlertIcon size={22} /><p>{t('room.gameError')}</p></div>
          ) : frame.view ? (
            <BoardBoundary message={t('room.gameError')}>
              <Suspense fallback={<RouteLoading />}>
                <Board
                  key={frame.round}
                  view={frame.view}
                  me={me}
                  players={players}
                  onMove={move}
                  // Not gated on the turn: some moves are valid any time (resign, offer a draw);
                  // the rules module validates every move.
                  disabled={!playing || down}
                  myTurn={myTurn}
                  clockSkew={skew}
                  lastMove={frame.view?.lastMove ?? lastMove}
                  actors={actors}
                  status={frame.status}
                  deadline={deadlineAt ? deadlineAt - skew : null}
                  options={frame.options}
                  result={frame.result}
                  onRestart={onRestart}
                />
              </Suspense>
            </BoardBoundary>
          ) : null}
        </main>

        {finished && resultHidden === frame.round && (
          <button type="button" className="btn btn-accent room-result-bar" onClick={() => setResultHidden(null)}>
            <TrophyIcon size={16} /> {t('result.scores')}
          </button>
        )}
      </div>

      {safetyFor && online && <PlayerSafetySheet kind="game" room={frame.code} player={safetyFor} onClose={() => setSafetyFor(null)} />}
      {sideChat && (
        <aside className={`room-side${chatOpen ? ' is-open' : ''}`}>
          <div className="room-chat-scrim" onClick={() => setChatOpen(false)} />
          <div className="room-chat-sheet">
            <div className="room-chat-head">
              <span className="eyebrow">{t('room.chat')}</span>
              <button type="button" className="icon-btn sm" onClick={() => setChatOpen(false)} aria-label={t('common.close')}><CloseIcon size={16} /></button>
            </div>
            <ChatPanel className="room-chat-panel" source={chatSource} />
          </div>
        </aside>
      )}

      {showResult && (
        <ResultSheet
          gameId={gameId}
          meta={meta}
          frame={frame}
          online={online}
          busy={busy}
          onAgain={async () => {
            setBusy(true);
            const res = await onRematch();
            setBusy(false);
            if (res && !res.success) showNotif?.(errText(t, res.code), 'error', 3000);
          }}
          onHide={() => setResultHidden(frame.round)}
          onGamePage={doLeave}
          onHome={imm.enabled ? async () => { await onLeave(); navigate('/', { replace: true }); } : null}
        />
      )}

      <ConfirmModal
        isOpen={Boolean(kickFor)}
        title={kickFor ? socialText(lang, 'removeConfirm', { name: kickFor.name }) : ''}
        message=""
        confirmText={socialText(lang, 'remove')}
        cancelText={t('common.cancel')}
        onConfirm={async () => {
          const target = kickFor;
          setKickFor(null);
          const res = target && await waiting.kick(target.id);
          if (res && !res.success) showNotif?.(socialText(lang, 'removeFail'), 'error', 3000);
        }}
        onCancel={() => setKickFor(null)}
      />
      <ConfirmModal
        isOpen={leaveOpen}
        title={t('room.leaveTitle')}
        message={t('room.leaveText')}
        confirmText={t('room.leave')}
        cancelText={t('room.stay')}
        onConfirm={doLeave}
        onCancel={() => setLeaveOpen(false)}
      />
    </div>
  );
}

function ResultSheet({ gameId, meta, frame, online, busy, onAgain, onHide, onGamePage, onHome }) {
  const t = useT();
  const lang = useLang();
  const me = frame.you;
  const r = frame.result || { winners: [], draw: true, scores: {} };
  const stopped = Boolean(frame.errorCode);
  const won = !stopped && !r.draw && (r.winners || []).includes(me);
  // Alone (solitaire, runs) or a solo game nobody won: never a "draw".
  const soloEnd = !stopped && !won && (frame.players.length === 1 || (!r.draw && !(r.winners || []).length));
  const nameOf = (id) => (id === me ? t('room.you') : frame.players.find(p => p.id === id)?.name || '');
  const title = stopped ? t('result.stoppedTitle') : soloEnd ? t('result.soloLostTitle') : r.draw ? t('result.drawTitle') : won ? t('result.youWon') : t('result.wonBy', { name: (r.winners || []).map(nameOf).join(', ') });
  const sub = stopped ? t('room.gameError') : soloEnd ? t('result.soloLostText') : r.draw ? t('result.drawText') : won ? t('result.youWonText') : t('result.lostText');
  useBackClosable(true, onHide);
  const panelRef = useRef(null);
  useModalA11y(panelRef, onHide);
  // A card game's hand-by-hand table (games/cards/RoundLog.jsx), which this sheet would cover.
  const handLog = useResultLog();
  // Optional per game breakdown under each name (meta.resultDetail(view, playerId, lang) -> short text).
  const detailOf = (id) => {
    try { return typeof meta?.resultDetail === 'function' ? String(meta.resultDetail(frame.view, id, lang === 'hi' ? 'hi' : 'en') || '') : ''; } catch { return ''; }
  };

  const scores = Object.entries(r.scores || {}).filter(([, v]) => Number.isFinite(Number(v)));
  const rows = scores.length
    ? scores.sort((a, b) => Number(b[1]) - Number(a[1])).map(([id, v]) => ({ id, value: Number(v) }))
    : frame.players.filter(p => !p.left).map(p => ({ id: p.id, value: p.wins })).sort((a, b) => b.value - a.value);
  const ready = new Set(frame.rematch || []);
  const iReady = online && ready.has(me);
  const waitingFor = online ? frame.players.filter(p => !p.left && !p.isBot && p.connected !== false && !ready.has(p.id) && p.id !== me).map(p => p.name) : [];
  const colorOf = (id) => seatColor(frame.players.find(p => p.id === id)?.color).solid;
  // The share card's result line. Runner scores are metres.
  const opponents = frame.players.length - 1;
  const metres = gameId === 'galirunner' || gameId === 'pahadidash' ? Number(r.scores?.[me]) : NaN;
  const shareKey = Number.isFinite(metres) ? 'run' : soloEnd ? 'played' : opponents < 1 ? 'finished' : r.draw ? 'drew' : won ? 'won' : 'lost';
  const shareVars = { count: opponents, m: Number.isFinite(metres) ? Math.round(metres).toLocaleString('en-IN') : '' };

  return (
    <>
      {won && <Celebration />}
      <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="room-result-title" onClick={onHide}>
        <div ref={panelRef} className={`modal-content game-over-modal room-result rl-mat rl-wood-dark rl-frame${won ? ' is-winner' : ''}${r.draw || stopped ? ' is-draw' : ''}`} onClick={e => e.stopPropagation()}>
          <div className="room-result-felt rl-mat rl-felt rl-surface">
            <button type="button" className="icon-btn sm room-result-close" onClick={onHide} aria-label={t('common.close')}><CloseIcon size={16} /></button>
            <div className="game-over-badge">
              {won ? (
                <span className="rr-win">
                  <span className="rr-medals" aria-hidden="true">
                    {[0, 1, 2].map(i => <span key={i} className={`rr-medal m${i}`}><Medallion size={i === 1 ? 26 : 20} /></span>)}
                  </span>
                  <span className="rr-trophy-wrap"><ResultTrophy size={70} /></span>
                </span>
              ) : <ResultBadge kind={r.draw || stopped ? 'draw' : 'lose'} />}
            </div>
            <div className="game-over-head">
              <h2 id="room-result-title" className="rl-engrave">{title}</h2>
              <p>{sub}</p>
            </div>
            {rows.length > 0 && (
              <div className="winners-list">
                <div className="winners-head"><span className="eyebrow">{t('result.scores')}</span></div>
                {rows.map(row => {
                  const top = (r.winners || []).includes(row.id) && !r.draw;
                  return (
                    <div key={row.id} className={`winner-row room-score-row rl-mat rl-plaque ${top ? 'rl-brass is-top' : 'rl-wood-dark'}${row.id === me ? ' is-you' : ''}`} style={{ '--seat': colorOf(row.id) }}>
                      <span className="room-player-dot" aria-hidden="true" />
                      <span className="winner-name">{nameOf(row.id)}{detailOf(row.id) ? <small className="room-score-detail">{detailOf(row.id)}</small> : null}</span>
                      {top && <TrophyIcon size={14} />}
                      <span className="room-score-val">{row.value}</span>
                    </div>
                  );
                })}
              </div>
            )}
            {handLog && <RoundLog lang={lang === 'hi' ? 'hi' : 'en'} cols={handLog.cols} rows={handLog.rows} publish={false} className="room-result-log" />}
            <div className="game-over-actions">
              <button type="button" className="btn btn-primary rl-key rl-key-brass room-key" data-primary onClick={onAgain} disabled={busy || iReady}>
                <RefreshIcon size={16} /> {iReady ? t('result.youReady') : t('result.playAgain')}
              </button>
              {iReady && waitingFor.length > 0 && (
                <div className="waiting-host" role="status"><span className="waiting-dot" aria-hidden="true" /><span>{t('result.waitingFor', { names: waitingFor.join(', ') })}</span></div>
              )}
              {!stopped && <ShareCard gameId={gameId} resultKey={shareKey} vars={shareVars} />}
              <button type="button" className="btn btn-secondary rl-key room-key" onClick={onHome || onGamePage}>{onHome ? (IMM_STRINGS[lang] || IMM_STRINGS.en).home : t('result.gamePage')}</button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

function WaitingPanel({ gameId, frame, waiting }) {
  const t = useT();
  const lang = useLang();
  const { showNotif } = useGame();
  const { socket } = useSocket() || {};
  const [friends, setFriends] = useState(null);
  const [invited, setInvited] = useState({});
  const [busy, setBusy] = useState(false);
  const seated = frame.players.filter(p => !p.left);
  const isHost = frame.hostId === frame.you;
  const enough = seated.length >= frame.minPlayers;
  const full = seated.length >= frame.maxPlayers;
  const url = `${window.location.origin}/play/${gameId}/room/${frame.code}`;
  const title = gameName(gameId, lang, t);

  const copy = () => copyToClipboard(url).then(() => showNotif?.(t('room.linkCopied'), 'success', 2500)).catch(() => {});
  const share = async () => {
    if (navigator.share) {
      try { await navigator.share({ title, text: t('room.shareText', { game: title, code: frame.code }), url }); return; } catch { return; }
    }
    copy();
  };

  const openFriends = async () => {
    setFriends([]);
    const res = await socketCall(socket, 'friends:list', {});
    setFriends(res?.success ? (res.friends || []).filter(f => f.status && f.status !== 'offline') : []);
  };
  const invite = async (f) => {
    const res = await waiting.invite(f.id);
    if (res?.success) setInvited(v => ({ ...v, [f.id]: true }));
    else showNotif?.(res?.error || t('play.err.server'), 'error', 3000);
  };
  const act = async (fn) => {
    if (busy) return;
    setBusy(true);
    const res = await fn();
    setBusy(false);
    if (res && !res.success) showNotif?.(errText(t, res.code), 'error', 3000);
  };

  return (
    <div className="room-wait">
      <span className="room-wait-art" aria-hidden="true"><GameArt id={gameId} size={52} /></span>
      <h2>{t('room.waiting')}</h2>
      <p className="room-wait-text">{t('room.waitingText', { n: seated.length, max: frame.maxPlayers })}</p>
      {!enough && <p className="room-wait-text">{t('room.needText', { n: frame.minPlayers })}</p>}
      <div className="room-code" aria-label={t('room.code', { code: frame.code })}>{frame.code}</div>
      <div className="room-wait-row">
        <button type="button" className="btn btn-secondary" onClick={copy}><CopyIcon size={16} /> {t('room.copyLink')}</button>
        <button type="button" className="btn btn-secondary" onClick={share}><ShareIcon size={16} /> {t('room.share')}</button>
      </div>
      <button type="button" className="btn btn-outline" onClick={openFriends}><UsersIcon size={16} /> {t('room.inviteFriends')}</button>
      {friends && (
        <ul className="room-friends">
          {friends.length === 0 && <li className="room-wait-text">{t('room.noFriends')}</li>}
          {friends.map(f => (
            <li key={f.id}>
              <span>{f.name}</span>
              <button type="button" className="btn btn-sm btn-accent" disabled={invited[f.id]} onClick={() => invite(f)}>{invited[f.id] ? t('room.invited') : t('room.invite')}</button>
            </li>
          ))}
        </ul>
      )}
      {isHost ? (
        <div className="room-wait-row">
          {frame.canBot && !full && (
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => act(() => waiting.addBot('medium'))}><BotIcon size={16} /> {t('room.addBot')}</button>
          )}
          {enough ? (
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => act(() => waiting.start(false))}>{t('room.start')}</button>
          ) : frame.canBot ? (
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => act(() => waiting.start(true))}>{t('room.startBots')}</button>
          ) : null}
        </div>
      ) : (
        <p className="room-wait-text">{t('room.hostStarts')}</p>
      )}
    </div>
  );
}
