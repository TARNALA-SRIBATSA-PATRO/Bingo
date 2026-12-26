import { lazy, Suspense, useEffect, useRef, useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useGame } from '../context/GameContext';
import { useSocket } from '../context/SocketContext';
import { buildPlayerColorMap } from '../utils/playerColors';
import ReturningPanel from '../components/ReturningPanel';
import ChatPanel from '../components/ChatPanel';
import ReportPlayerButton from '../components/ReportPlayer';
import BotBoardModal from '../components/BotBoardModal';
import { CoachTip } from '../components/Coach';
import { RoomChip, HeaderMore } from '../components/RoomHeader';
import { ReactionBursts, ReactionPicker } from '../components/ReactionBurst';
import {
  CrownIcon, TrophyIcon, CheckIcon, LogOutIcon,
  TriangleDownIcon, TriangleUpIcon, BotIcon, EyeIcon, RefreshIcon, DrawIcon,
  ChatIcon, ListIcon
} from '../components/Icons';
import useBotFinalCard from '../hooks/useBotFinalCard';
import useReactionFlash from '../hooks/useReactionFlash';
import useFixedScreen from '../hooks/useFixedScreen';
import useBackClosable from '../hooks/useBackClosable';
import { useSetting } from '../utils/settings';
import { suggestCall } from '../utils/botEngine';
import { describeRound, historyLine, joinNames } from '../utils/roundResult';
import { isDisguised, opponentName } from '../utils/opponent';
import { triggerShare, copyToClipboard } from '../utils/shareUtils';
import { getLayoutZoom } from '../utils/phoneLayout';
import { playSfx } from '../utils/sfx';
import TurnTimer from '../components/TurnTimer';
import ConnectionBar from '../components/ConnectionBar';
import useConnectionStatus from '../hooks/useConnectionStatus';
import VoiceSlot from '../components/VoiceSlot';
import { OPEN_REPLAY_EVENT } from '../utils/replayEvents';
import RouteLoading from '../components/RouteLoading';
import { roomSettings, modeLabel, targetOf, progressOf, patternIndexSet } from '../utils/gameModes';
import { openFriends } from '../utils/friends';
import { useT, tServer } from '../i18n';
import { coachReason } from '../utils/coachReason';
import './GamePage.css';

// Loads on first use (prefetched when the browser is idle, so it also opens offline).
const ReplaySheet = lazy(() => import('../components/ReplaySheet'));

const BINGO_LETTERS = ['B', 'I', 'N', 'G', 'O'];
const LINE_EXTEND = 20; // px the strike line runs past the first and last cell centre

function lineEndpoints(boardEl, lineKey) {
  const cells = boardEl.querySelectorAll('.game-cell');
  if (cells.length !== 25) return null;
  const gridRect = boardEl.getBoundingClientRect();
  const z = getLayoutZoom(); // rects are unzoomed; the SVG lives in the zoomed layout
  const center = (r, c) => {
    const rect = cells[r * 5 + c].getBoundingClientRect();
    return { x: (rect.left - gridRect.left + rect.width / 2) / z, y: (rect.top - gridRect.top + rect.height / 2) / z };
  };

  if (lineKey.startsWith('row-')) {
    const r = Number(lineKey.slice(4));
    const s = center(r, 0), e = center(r, 4);
    return { x1: s.x - LINE_EXTEND, y1: s.y, x2: e.x + LINE_EXTEND, y2: e.y };
  }
  if (lineKey.startsWith('col-')) {
    const c = Number(lineKey.slice(4));
    const s = center(0, c), e = center(4, c);
    return { x1: s.x, y1: s.y - LINE_EXTEND, x2: e.x, y2: e.y + LINE_EXTEND };
  }
  const d = LINE_EXTEND * Math.SQRT1_2;
  if (lineKey === 'diag-main') {
    const s = center(0, 0), e = center(4, 4);
    return { x1: s.x - d, y1: s.y - d, x2: e.x + d, y2: e.y + d };
  }
  if (lineKey === 'diag-anti') {
    const s = center(0, 4), e = center(4, 0);
    return { x1: s.x + d, y1: s.y - d, x2: e.x - d, y2: e.y + d };
  }
  return null;
}

// "Waiting for {name} to call." with the name as a node.
function withName(text, node) {
  const at = text.indexOf('{name}');
  if (at < 0) return text;
  return <>{text.slice(0, at)}{node}{text.slice(at + 6)}</>;
}

function vibrate(pattern) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function' && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(pattern);
  } catch {}
}

export default function GamePage() {
  const navigate = useNavigate();
  const t = useT();
  const { connected } = useSocket() || {};
  // Reconnecting line under the header; calls are paused while it shows (ConnectionBar).
  const conn = useConnectionStatus();
  const {
    roomData, myPlayer, playerId, isMyTurn, sessionPending, isCreator,
    callNumber, leaveRoom, showNotif, setShareModalData,
    gameOver, resultHidden, showResult, resultPending, replayGame, setNextReady,
    chatMessages, actualLeaveRoom
  } = useGame();
  const [coach] = useSetting('coach');
  const [showBotCard, setShowBotCard] = useState(false);
  // Next round / ready from the round-over bar is sent once and waits for the answer.
  const [barPending, setBarPending] = useState(false);
  const botCard = useBotFinalCard(gameOver, roomData);
  const reactionBursts = useReactionFlash(chatMessages);
  // Phones: secondary content lives in a bottom sheet ('chat' or 'info') instead of the page.
  const [sheet, setSheet] = useState(null);
  const [chatSeen, setChatSeen] = useState(null);
  const [chatPeek, setChatPeek] = useState(null);
  useFixedScreen();

  const [selectedNumber, setSelectedNumber] = useState(null);
  const [callError, setCallError] = useState('');
  // A call is sent once; the button waits for the answer so a second tap cannot follow it.
  const [callPending, setCallPending] = useState(false);
  // Ticks once a second while an away player's turn clock is running.
  const [clockNow, setClockNow] = useState(() => Date.now());
  const [svgSize, setSvgSize] = useState({ w: 0, h: 0 });
  const [lineCoords, setLineCoords] = useState({});
  const [historyExpanded, setHistoryExpanded] = useState(false);
  const boardRef = useRef(null);
  const prevLineCount = useRef(null); // null until the first count, so a rejoin with lines stays quiet
  const prevMyTurn = useRef(false);
  const prevCalledCount = useRef(null);
  const MAX_HISTORY_ROWS = 3;

  useEffect(() => { if (!roomData && !sessionPending && !window.__BINGO_EXITING__) navigate('/lobby'); }, [roomData, sessionPending, navigate]);

  const turnIndex = roomData?.currentTurnIndex;
  const calledCount = roomData?.calledNumbers?.length;
  const gameIndex = roomData?.currentGameIndex;

  // Any change of turn or a new call invalidates a pending selection.
  useEffect(() => {
    setSelectedNumber(null);
    setCallError('');
    setCallPending(false);
  }, [turnIndex, isMyTurn, calledCount, gameIndex]);

  const turnDeadline = roomData?.turnDeadline || null;
  // When everyone else in the round is away, the server names the moment the one left wins.
  const forfeitAt = roomData?.status === 'playing' ? (roomData?.forfeitAt || null) : null;
  useEffect(() => {
    if (!turnDeadline && !forfeitAt) return;
    setClockNow(Date.now());
    const t = setInterval(() => setClockNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [turnDeadline, forfeitAt]);

  const myLinesList = useMemo(() => {
    const lines = myPlayer?.bingoLines;
    if (!lines) return [];
    return Array.isArray(lines) ? lines : Array.from(lines);
  }, [myPlayer?.bingoLines]);
  const myLinesKey = myLinesList.slice().sort().join(',');

  // Strike lines are measured from the rendered cells so they follow any board size.
  useEffect(() => {
    const el = boardRef.current;
    if (!el || myLinesList.length === 0) {
      setLineCoords({});
      return;
    }
    const update = () => {
      const rect = el.getBoundingClientRect();
      const z = getLayoutZoom();
      setSvgSize({ w: rect.width / z, h: rect.height / z });
      const coords = {};
      for (const key of myLinesList) {
        const c = lineEndpoints(el, key);
        if (c) coords[key] = c;
      }
      setLineCoords(coords);
    };
    update();
    const raf = requestAnimationFrame(update);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    ro?.observe(el);
    window.addEventListener('resize', update);
    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [myLinesKey, myPlayer?.board]); // eslint-disable-line react-hooks/exhaustive-deps

  // Short vibration on phones when it becomes your turn and when you complete a line.
  useEffect(() => {
    if (isMyTurn && !prevMyTurn.current && roomData?.status === 'playing') { vibrate(30); playSfx('turn'); }
    prevMyTurn.current = Boolean(isMyTurn);
  }, [isMyTurn, roomData?.status]);

  useEffect(() => {
    if (prevLineCount.current !== null && myLinesList.length > prevLineCount.current) { vibrate([40, 60, 40]); playSfx('line'); }
    prevLineCount.current = myLinesList.length;
  }, [myLinesList.length]);

  // Stamp or call sound when a number is called.
  useEffect(() => {
    const called = roomData?.calledNumbers || [];
    const count = called.length;
    if (prevCalledCount.current === null || count <= prevCalledCount.current) {
      prevCalledCount.current = count;
      return;
    }
    prevCalledCount.current = count;
    const n = called[count - 1];
    const onMyCard = (myPlayer?.board || []).flat().includes(n);
    playSfx(onMyCard ? 'stamp' : 'call');
  }, [roomData?.calledNumbers?.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep the screen awake while a round is in progress so a phone does not sleep mid-game.
  const roomStatus = roomData?.status;
  useEffect(() => {
    if (roomStatus !== 'playing') return;
    if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
    let sentinel = null;
    let cancelled = false;
    const request = async () => {
      try {
        const lock = await navigator.wakeLock.request('screen');
        if (cancelled) { lock.release().catch(() => {}); return; }
        sentinel = lock;
      } catch {}
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') request();
    };
    request();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      if (sentinel) { sentinel.release().catch(() => {}); sentinel = null; }
    };
  }, [roomStatus]);

  // Nudge a backgrounded tab via the title when it becomes your turn.
  const originalTitle = useRef(typeof document !== 'undefined' ? document.title : '');
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const restore = () => { document.title = originalTitle.current; };
    if (!isMyTurn) return;
    if (document.hidden) document.title = t('game.docTitle');
    const onVisibility = () => {
      if (document.visibilityState === 'visible') restore();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      restore();
    };
  }, [isMyTurn]);

  const players = roomData?.players || [];
  const playerColorMap = useMemo(() => buildPlayerColorMap(players), [players]);
  const calledHistory = roomData?.calledHistory || [];
  const callerByNumber = useMemo(() => {
    const map = {};
    calledHistory.forEach(h => { map[h.number] = h.calledById; });
    return map;
  }, [calledHistory]);

  // The guide's pick for this turn: the bot's own policy run on this player's card and the public
  // calls. Nobody else's card is read.
  const coachBoard = myPlayer?.board;
  const coachCalled = roomData?.calledNumbers;
  const coachActive = Boolean(coach) && isMyTurn && roomData?.status === 'playing';
  const coachPick = useMemo(
    () => (coachActive ? suggestCall(coachBoard, coachCalled || []) : null),
    [coachActive, coachBoard, coachCalled]
  );

  // Unread chat for the chat button, and a short peek at a new message while the sheet is closed.
  // Counted from the id of the last message seen: the list is capped, so its length stops growing.
  const lastChatId = chatMessages.length ? chatMessages[chatMessages.length - 1].id : null;
  useEffect(() => {
    if (sheet === 'chat') setChatSeen(lastChatId);
  }, [sheet, lastChatId]);
  useEffect(() => {
    const last = chatMessages[chatMessages.length - 1];
    if (!last || last.fromId === playerId || last.kind === 'reaction' || sheet === 'chat') return;
    setChatPeek(last);
    const t = setTimeout(() => setChatPeek(null), 3500);
    return () => clearTimeout(t);
  }, [lastChatId]); // eslint-disable-line react-hooks/exhaustive-deps
  const chatUnread = useMemo(() => {
    const seenAt = chatSeen == null ? -1 : chatMessages.findIndex(m => m.id === chatSeen);
    // A seen id that has been trimmed away means everything still listed is newer.
    return chatMessages.slice(seenAt + 1).filter(m => m.fromId !== playerId).length;
  }, [chatMessages, chatSeen, playerId]);

  // A new round (or leaving the finished one) closes the bot's card.
  useEffect(() => { if (roomStatus !== 'finished') setShowBotCard(false); }, [roomStatus]);

  // Back closes an open sheet before it offers to leave (the bot's card,
  // BotBoardModal, registers itself).
  useBackClosable(Boolean(sheet), () => setSheet(null));

  // Replay of the finished round (ReplaySheet registers itself with useBackClosable). The result
  // popup opens it through OPEN_REPLAY_EVENT; a new round closes it.
  const [replayOpen, setReplayOpen] = useState(false);
  useEffect(() => {
    const open = () => setReplayOpen(true);
    window.addEventListener(OPEN_REPLAY_EVENT, open);
    return () => window.removeEventListener(OPEN_REPLAY_EVENT, open);
  }, []);
  useEffect(() => { if (roomStatus !== 'finished') setReplayOpen(false); }, [roomStatus]);

  if (!roomData) return sessionPending ? <ReturningPanel /> : null;
  if (!myPlayer) return null;

  const isBot = Boolean(roomData.isBot);
  // A quick match against the computer opponent shows it under its name, never as "the bot".
  const disguised = isDisguised(roomData);
  const botLabels = isBot && !disguised;
  const oppName = opponentName(roomData);
  const isPlaying = roomData.status === 'playing';
  const frozen = !isBot && connected === false && conn.phase === 'reconnecting';
  const calledNumbers = roomData.calledNumbers || [];
  const currentTurnId = roomData.turnOrder?.[roomData.currentTurnIndex];
  const currentTurnPlayer = players.find(p => p.id === currentTurnId);
  const myBoard = myPlayer.board || [];
  const myMarked = new Set(myPlayer.markedCells || []);
  const myBingoCount = myLinesList.length;
  const lastCalled = calledNumbers.length ? calledNumbers[calledNumbers.length - 1] : null;
  const lastCaller = lastCalled ? players.find(p => p.id === callerByNumber[lastCalled]) : null;
  const turnColor = playerColorMap[currentTurnId];

  // Game mode (server room.settings; bot games and old rooms are Classic).
  const settings = roomSettings(roomData);
  const isClassic = settings.mode === 'classic';
  const target = targetOf(settings);
  const myProgress = progressOf(myPlayer, settings, myBoard);
  const progressUnit = settings.mode === 'pattern' ? t('game.unit.cells') : t('game.unit.lines');
  const patternCells = patternIndexSet(settings);
  const watchers = roomData.watchers || 0;
  // Turn clock bar on the current player's chip, against the server's clock.
  const skewMs = roomData.serverNow && roomData.receivedAt ? roomData.serverNow - roomData.receivedAt : 0;
  const timerFor = (id) => (roomData.status === 'playing' && id === currentTurnId && roomData.turnDeadline && roomData.turnTotalMs
    ? <TurnTimer deadline={roomData.turnDeadline} totalMs={roomData.turnTotalMs} skew={skewMs} />
    : null);
  const canReplay = roomData.status === 'finished' && Array.isArray(myBoard) && myBoard.length === 5 && calledHistory.length > 0;
  const nameOfId = (id) => (id === playerId ? t('game.you') : (roomData.isBot && id === 'bot-opponent' && !roomData.disguised) ? t('game.theBot') : players.find(p => p.id === id)?.name || t('game.someone'));

  function handleCellClick(val) {
    if (frozen) return;
    if (!isMyTurn || !isPlaying) return;
    if (calledNumbers.includes(val) || myMarked.has(val)) return;
    setCallError('');
    if (selectedNumber !== val) playSfx('select');
    setSelectedNumber(prev => (prev === val ? null : val));
  }

  function handleCallConfirm() {
    if (!isMyTurn || !isPlaying || !selectedNumber || callPending || frozen) return;
    if (calledNumbers.includes(selectedNumber) || myMarked.has(selectedNumber)) {
      setCallError(t('game.alreadyCalled'));
      setSelectedNumber(null);
      return;
    }
    setCallError('');
    setCallPending(true);
    callNumber(selectedNumber, res => {
      setCallPending(false);
      if (!res.success) setCallError(tServer(res.error) || t('game.callFail'));
      else setSelectedNumber(null);
    });
  }

  // Arrow keys move between cells on the card; disabled cells are skipped.
  function handleGridKey(e) {
    const delta = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 5, ArrowUp: -5 }[e.key];
    if (!delta || !boardRef.current) return;
    const cells = Array.from(boardRef.current.querySelectorAll('.game-cell'));
    let i = cells.indexOf(document.activeElement);
    if (i < 0) return;
    e.preventDefault();
    for (let n = i + delta; n >= 0 && n < cells.length; n += delta) {
      if (!cells[n].disabled) { cells[n].focus(); return; }
    }
  }

  const handleShare = () => triggerShare({ roomId: roomData.id, showNotif, onFallbackModal: setShareModalData });
  const handleCopyId = async () => {
    try {
      await copyToClipboard(roomData.id || '');
      showNotif(t('game.codeCopied'), 'success');
    } catch {
      showNotif(t('game.codeIs', { code: roomData.id }), 'info');
    }
  };

  const turnPlayerDisconnected = currentTurnPlayer?.connected === false;
  const skipInSeconds = turnPlayerDisconnected && turnDeadline ? Math.max(0, Math.ceil((turnDeadline - clockNow) / 1000)) : null;
  const isFinished = roomData.status === 'finished';
  const turnLabel = isFinished
    ? t('game.roundOver')
    : isMyTurn
    ? t(myPlayer?.autoPlaying ? 'game.yourTurnAuto' : 'game.yourTurn')
    : botLabels
      ? t('game.botChoosing')
      : turnPlayerDisconnected
        ? t('game.isAway', { name: currentTurnPlayer?.name || t('game.someone') })
        : t('game.theirTurn', { name: currentTurnPlayer?.name || t('game.someone') });

  // Round over: the result can be put aside to look at the card; this bar stays until the next round.
  const lastGame = (roomData.gameHistory || [])[(roomData.gameHistory || []).length - 1];
  const roundResult = gameOver || (lastGame && lastGame.gameIndex === roomData.currentGameIndex ? lastGame : null);
  const roundSummary = isFinished && roundResult
    ? describeRound(roundResult, { playerId, isBot: botLabels, round: roomData.currentGameIndex })
    : null;
  const showRoundBar = isFinished && !resultPending && (resultHidden || !gameOver);
  const iAmNextReady = Boolean(myPlayer.nextReady);

  function handleBarNextRound() {
    if (barPending) return;
    setBarPending(true);
    replayGame((res) => {
      setBarPending(false);
      if (res && !res.success && res.error) showNotif(tServer(res.error), 'error');
    });
  }
  function handleBarReady() {
    if (barPending) return;
    setBarPending(true);
    setNextReady(!iAmNextReady, (res) => {
      setBarPending(false);
      if (res && !res.success && res.error) showNotif(tServer(res.error), 'error');
    });
  }

  // What the guide says right now.
  let coachLines = null;
  let coachAction = null;
  if (coach) {
    const linesNow = t('coach.linesNow', { count: myProgress, target, unit: progressUnit });
    if (isFinished) {
      coachLines = [
        showRoundBar ? t('coach.roundOverShow') : t('coach.roundOverView'),
        isBot ? t('coach.nextBot') : isCreator ? t('coach.nextHost') : t('coach.nextReady')
      ];
    } else if (isPlaying && isMyTurn && coachPick) {
      coachLines = [t('coach.try', { n: coachPick.number, reason: coachReason(t, coachPick) }), linesNow];
      if (selectedNumber !== coachPick.number) {
        coachAction = (
          <button type="button" className="btn btn-sm btn-outline" onClick={() => { setCallError(''); setSelectedNumber(coachPick.number); }}>
            {t('coach.pick', { n: coachPick.number })}
          </button>
        );
      }
    } else if (isPlaying) {
      coachLines = [botLabels ? t('coach.waitBot') : t('coach.waitName', { name: currentTurnPlayer?.name || t('coach.nextPlayer') }), linesNow];
    }
  }

  // "If Ravi does not come back, you win in 23 s."
  let forfeitLine = null;
  if (forfeitAt && isPlaying && !isBot) {
    const skew = roomData.serverNow && roomData.receivedAt ? roomData.serverNow - roomData.receivedAt : 0;
    const secs = Math.max(0, Math.ceil((forfeitAt - (clockNow + skew)) / 1000));
    const inRound = (roomData.turnOrder || []).map(id => players.find(p => p.id === id)).filter(Boolean);
    const away = inRound.filter(p => p.connected === false);
    const here = inRound.find(p => p.connected !== false);
    if (away.length && here) {
      const winnerText = here.id === playerId ? t('game.youWin') : t('game.nameWins', { name: here.name });
      forfeitLine = t(away.length > 1 ? 'game.forfeitMany' : 'game.forfeitOne', { names: joinNames(away.map(p => p.name)), winner: winnerText, secs });
    }
  }
  const hasCard = Array.isArray(myBoard) && myBoard.length === 5;

  const historyList = roomData.gameHistory || [];
  const shouldTruncate = historyList.length > MAX_HISTORY_ROWS;
  const visibleHistory = shouldTruncate && !historyExpanded ? historyList.slice(0, MAX_HISTORY_ROWS) : historyList;
  const standings = [
    ...players.map(p => ({ id: p.id, name: p.name, wins: p.wins || 0, active: true })),
    ...Object.values(roomData.leftPlayers || {}).map((p, idx) => ({ id: `left-${idx}`, name: p.name, wins: p.wins || 0, active: false }))
  ].sort((a, b) => b.wins - a.wins);

  return (
    <div className={`game-page${showRoundBar ? ' has-round-bar' : ''}${!isBot && conn.visible ? ' has-conn-bar' : ''}`}>
      <header className="game-topbar">
        <div className="topbar-left">
          <button className="icon-btn sm leave-btn" onClick={leaveRoom} type="button" title={t('game.leaveGame')} aria-label={t('game.leaveGame')}>
            <LogOutIcon size={18} className="flip-x" />
          </button>
          <RoomChip
            kind={disguised ? 'quick' : isBot ? 'bot' : 'room'}
            code={disguised ? roomData.displayCode : roomData.id}
            difficulty={roomData.difficulty}
            onCopy={handleCopyId}
          />
        </div>

        <div className="topbar-center">
          <span className="tag round-tag">{t('game.round', { n: roomData.currentGameIndex })}</span>
          {!isClassic && <span className="tag mode-tag">{modeLabel(settings)}</span>}
          {watchers > 0 && <span className="tag watch-tag">{t('game.watching', { count: watchers })}</span>}
          <div
            className={`turn-chip ${isMyTurn ? 'my-turn' : ''}`}
            data-tour="turn"
            style={!isMyTurn && !botLabels && turnColor ? { borderColor: turnColor.border, color: turnColor.text } : undefined}
            aria-live="polite"
          >
            {isMyTurn && <span className="turn-dot" aria-hidden="true" />}
            {turnLabel}
            {timerFor(currentTurnId)}
          </div>
        </div>

        <div className="topbar-right">
          <VoiceSlot part="toggle" />
          <HeaderMore onShare={!isBot && !disguised ? handleShare : null} />
        </div>
      </header>

      {!isBot && <ConnectionBar status={conn} onLobby={() => actualLeaveRoom(true)} />}

      {showRoundBar && (
        <div className={`round-bar ${roundSummary?.kind === 'draw' ? 'is-draw' : ''}`} role="status">
          <span className="round-bar-text">
            {roundSummary?.kind === 'draw' ? <DrawIcon size={16} /> : <TrophyIcon size={16} />}
            <span>{t('game.roundOver')}{roundSummary ? ` · ${roundSummary.short}` : ''}</span>
          </span>
          <div className="round-bar-actions">
            <button type="button" className="btn btn-sm btn-secondary" onClick={showResult}>{t('game.showResult')}</button>
            {canReplay && (
              <button type="button" className="btn btn-sm btn-outline" onClick={() => setReplayOpen(true)}>
                <RefreshIcon size={14} />
                <span>{t('game.replay')}</span>
              </button>
            )}
            {isBot && botCard.available && (
              <button type="button" className="btn btn-sm btn-outline" onClick={() => setShowBotCard(true)}>
                <EyeIcon size={14} />
                <span>{botLabels ? t('game.botsCard') : t('game.namesCard', { name: oppName })}</span>
              </button>
            )}
            {(isBot || isCreator) ? (
              <button type="button" className="btn btn-sm btn-primary" onClick={handleBarNextRound} disabled={barPending}>
                <RefreshIcon size={14} />
                <span>{barPending ? t('game.starting') : t('game.nextRound')}</span>
              </button>
            ) : (
              <button type="button" className={`btn btn-sm ${iAmNextReady ? 'btn-ghost' : 'btn-primary'}`} onClick={handleBarReady} disabled={barPending}>
                {iAmNextReady ? t('game.cancelReady') : <><CheckIcon size={14} /><span>{t('game.ready')}</span></>}
              </button>
            )}
          </div>
        </div>
      )}

      {replayOpen && canReplay && (
        <Suspense fallback={<RouteLoading inline />}>
        <ReplaySheet
          board={myBoard}
          calls={calledHistory}
          nameOf={nameOfId}
          colorOf={(id) => playerColorMap[id]}
          settings={settings}
          extraCard={isBot && !roomData.disguised && botCard.available ? { title: t('game.botsCard'), board: botCard.board } : null}
          onClose={() => setReplayOpen(false)}
        />
        </Suspense>
      )}

      {showBotCard && botCard.available && (
        <BotBoardModal
          board={botCard.board}
          markedCells={botCard.markedCells}
          bingoLines={botCard.bingoLines}
          lastMove={botCard.lastMove}
          difficulty={botCard.difficulty}
          opponentName={disguised ? oppName : null}
          onClose={() => setShowBotCard(false)}
        />
      )}

      <div className="game-main">
        <section className="game-board-section" aria-label={t('game.yourCard')}>
          <div className="board-owner">
            <span>{t('game.yourCard')}</span>
            <strong className="burst-anchor" style={{ color: playerColorMap[playerId]?.text }}>
              {myPlayer.name}
              <ReactionBursts items={reactionBursts[playerId]} side="left" />
            </strong>
            {(!isBot || disguised) && <ReactionPicker />}
            <VoiceSlot part="talk" />
          </div>

          <div className="player-strip" aria-label={t('game.players')}>
            <div className="strip-chip is-me burst-anchor" data-voice-pid={playerId} style={{ borderColor: isMyTurn ? 'var(--brass)' : undefined }}>
              <span className="strip-name" style={{ color: playerColorMap[playerId]?.text }}>{t('game.you')}</span>
              <span className="strip-lines">{myProgress}/{target}</span>
              {myPlayer?.autoPlaying && <span className="strip-auto">{t('game.autoTag')}</span>}
              {timerFor(playerId)}
              <ReactionBursts items={reactionBursts[playerId]} side="bottom" />
              {(!isBot || disguised) && <ReactionPicker />}
              <VoiceSlot part="talk" />
            </div>
            {players.filter(p => p.id !== playerId).map(p => {
              const pLines = new Set(p.bingoLines || []).size;
              const isTurn = p.id === currentTurnId && isPlaying;
              const color = playerColorMap[p.id];
              return (
                <div key={p.id} className={`strip-chip burst-anchor ${isTurn ? 'is-turn' : ''} ${p.connected === false ? 'is-away' : ''}`} data-voice-pid={p.id} style={isTurn ? { borderColor: color?.border } : undefined}>
                  {botLabels && <BotIcon size={13} />}
                  <span className="strip-name" style={{ color: color?.text }}>{botLabels ? t('game.bot') : p.name}</span>
                  <span className="strip-lines">{p.connected === false ? t('game.away') : `${progressOf(p, settings)}/${target}`}</span>
                  {p.connected !== false && p.autoPlaying && <span className="strip-auto">{t('game.autoTag')}</span>}
                  {timerFor(p.id)}
                  {!isBot && <ReportPlayerButton player={p} />}
                  <ReactionBursts items={reactionBursts[p.id]} side="bottom" />
                </div>
              );
            })}
          </div>

          {isClassic ? (
          <div className="bingo-tracker" data-tour="lines" aria-label={t('game.linesOf', { count: myBingoCount })}>
            {BINGO_LETTERS.map((letter, i) => (
              <span key={letter} className={`bingo-letter ${i < myBingoCount ? 'lit' : ''}`}>{letter}</span>
            ))}
          </div>
          ) : (
          <div className="bingo-tracker mode-tracker" data-tour="lines" aria-label={t('game.modeProgress', { mode: modeLabel(settings), count: myProgress, target, unit: progressUnit })}>
            <span className="mode-tracker-label">{modeLabel(settings)}</span>
            {settings.mode === 'pattern' ? (
              <span className="mode-tracker-count">{myProgress}/{target}</span>
            ) : (
              Array.from({ length: target }, (_, i) => (
                <span key={i} className={`bingo-letter ${i < myProgress ? 'lit' : ''}`}>{i + 1}</span>
              ))
            )}
          </div>
          )}
          {/* Phones: the last few calls, newest first and largest, in the space above the card. */}
          <ol className="recent-calls" aria-label={t('game.calledList')}>
            {calledHistory.length === 0 && <li className="recent-empty">{t('game.nothingCalled')}</li>}
            {calledHistory.slice(-6).reverse().map((h, i) => (
              <li key={h.number} className={i === 0 ? 'is-new' : undefined} style={{ '--ball': playerColorMap[h.calledById]?.solid }}>{h.number}</li>
            ))}
          </ol>

          <div className="board-fit">
          {!hasCard && (
            <div className="no-card" role="status">
              <strong>{t('game.joinNext')}</strong>
              <span>{isFinished ? t('game.getReady') : t('game.startedBefore')}</span>
            </div>
          )}
          <div className="board-wrap" hidden={!hasCard}>
            <div className={`game-board ${!isMyTurn ? 'waiting' : ''}`} data-tour="game-card" ref={boardRef} role="grid" onKeyDown={handleGridKey}>
              {myBoard.map((row, r) =>
                row.map((val, c) => {
                  const isMarked = myMarked.has(val);
                  const isCalled = calledNumbers.includes(val);
                  const canPick = isMyTurn && isPlaying && !isCalled && !isMarked && !frozen;
                  const isSelected = canPick && selectedNumber === val;
                  const isCoachPick = canPick && coachPick?.number === val;
                  const caller = isMarked ? playerColorMap[callerByNumber[val]] : null;
                  const label = isMarked
                    ? t('game.calledBy', { n: val, name: players.find(p => p.id === callerByNumber[val])?.name || t('game.someoneLower') })
                    : `${val}`;
                  return (
                    <button
                      key={`${r}-${c}`}
                      type="button"
                      className={['game-cell', isMarked && 'marked', isSelected && 'selected', isCoachPick && 'coach-pick', val === lastCalled && 'is-last', patternCells.has(r * 5 + c) && 'in-pattern'].filter(Boolean).join(' ')}
                      style={caller ? { '--caller': caller.solid, '--caller-bg': caller.bg } : undefined}
                      disabled={!canPick}
                      aria-pressed={isSelected}
                      aria-label={label}
                      onClick={() => handleCellClick(val)}
                    >
                      {val}
                    </button>
                  );
                })
              )}
            </div>

            {Object.keys(lineCoords).length > 0 && (
              <svg className="board-lines" width={svgSize.w} height={svgSize.h} aria-hidden="true">
                {Object.entries(lineCoords).map(([key, { x1, y1, x2, y2 }]) => (
                  <line key={key} className="line-sweep" pathLength="1" x1={x1} y1={y1} x2={x2} y2={y2} strokeWidth="4" strokeLinecap="round" />
                ))}
              </svg>
            )}
          </div>
          </div>

          <div className="game-bottom">
          {forfeitLine && <div className="forfeit-line" role="status">{forfeitLine}</div>}
          {coachLines && <CoachTip lines={coachLines} action={coachAction} />}

          {chatPeek && sheet !== 'chat' && (
            <button type="button" className="chat-peek" onClick={() => { setChatPeek(null); setSheet('chat'); }}>
              <strong>{chatPeek.to ? t('game.private', { name: chatPeek.fromName }) : chatPeek.fromName}</strong>
              <span>{chatPeek.text}</span>
            </button>
          )}

          <div className="bottom-row">
          {(!isBot || disguised) && (
            <button type="button" className="icon-btn phone-tab" data-tour="chat" onClick={() => setSheet('chat')} aria-label={chatUnread ? t('game.chatNew', { count: chatUnread }) : t('game.chat')} title={t('game.chat')}>
              <ChatIcon size={18} />
              {chatUnread > 0 && <span className="unread-badge">{chatUnread > 9 ? '9+' : chatUnread}</span>}
            </button>
          )}
          {isPlaying && (
            <div className="call-bar" data-tour="call-bar">
              {isMyTurn ? (
                selectedNumber ? (
                  <>
                    <button className="btn btn-primary" onClick={handleCallConfirm} disabled={callPending || frozen} type="button">
                      <CheckIcon size={16} />
                      <span>{callPending ? t('game.calling') : t('game.call', { n: selectedNumber })}</span>
                    </button>
                    <button className="btn btn-ghost" onClick={() => { setSelectedNumber(null); setCallError(''); }} type="button">
                      {t('game.cancel')}
                    </button>
                  </>
                ) : (
                  <span className="call-hint">{t('game.tapHint')}</span>
                )
              ) : (
                <span className="call-hint">
                  {botLabels ? t('game.botChoosingNumber') : turnPlayerDisconnected ? (
                    <>{withName(t('game.awayLine'), <strong style={{ color: turnColor?.text }}>{currentTurnPlayer?.name}</strong>)}{skipInSeconds !== null ? t('game.passesIn', { secs: skipInSeconds }) : ''}</>
                  ) : (
                    withName(t('game.waitingFor'), <strong style={{ color: turnColor?.text }}>{currentTurnPlayer?.name}</strong>)
                  )}
                </span>
              )}
              {callError && <div className="call-error" role="alert">{callError}</div>}
            </div>
          )}
          {!isPlaying && <div className="call-bar call-bar-idle"><span className="call-hint">{isFinished ? t('game.roundOverDot') : t('game.waitingRound')}</span></div>}
          <button type="button" className="icon-btn phone-tab" onClick={() => setSheet('info')} aria-label={t('game.callsPlayersScores')} title={t('game.callsScores')}>
            <ListIcon size={18} />
          </button>
          </div>
          </div>
        </section>

        {sheet && <div className="sheet-scrim" onClick={() => setSheet(null)} aria-hidden="true" />}

        <aside
          className={`game-side ${sheet ? 'sheet-open' : ''}`}
          data-tab={sheet || undefined}
          role={sheet ? 'dialog' : undefined}
          aria-label={sheet === 'chat' ? t('game.chat') : sheet === 'info' ? t('game.callsScores') : undefined}
        >
          <div className="sheet-head">
            <strong>{sheet === 'chat' ? t('game.chat') : t('game.callsScores')}</strong>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setSheet(null)}>{t('game.close')}</button>
          </div>
          {roomData.status === 'finished' && !isBot && (
            <div className="side-panel tab-info between-rounds">
              <h3 className="eyebrow">{t('game.betweenRounds')}</h3>
              <div className="between-actions">
                <button type="button" className="btn btn-sm btn-outline" onClick={() => { setSheet(null); openFriends('friends'); }}>
                  {t('game.inviteFriends')}
                </button>
                {canReplay && (
                  <button type="button" className="btn btn-sm btn-outline" onClick={() => { setSheet(null); setReplayOpen(true); }}>
                    <RefreshIcon size={14} />
                    <span>{t('game.replay')}</span>
                  </button>
                )}
              </div>
            </div>
          )}
          <div className="side-panel tab-info">
            <h3 className="eyebrow">{t('game.lastCall')}</h3>
            {lastCalled ? (
              <div className="last-call">
                <span className="last-call-num" style={{ '--ball': playerColorMap[callerByNumber[lastCalled]]?.solid }}>{lastCalled}</span>
                <div className="last-call-text">
                  <strong>{lastCalled}</strong>
                  {lastCaller && <span style={{ color: playerColorMap[lastCaller.id]?.text }}>{t('game.by', { name: botLabels && lastCaller.id === 'bot-opponent' ? t('game.theBotLower') : lastCaller.name })}</span>}
                </div>
              </div>
            ) : (
              <p className="side-empty">{t('game.nothingCalled')}</p>
            )}
            {calledHistory.length > 0 && (
              <ol className="called-list phone-only" aria-label={t('game.calledList')}>
                {calledHistory.slice().reverse().map(h => (
                  <li key={h.number} style={{ '--ball': playerColorMap[h.calledById]?.solid }}>{h.number}</li>
                ))}
              </ol>
            )}
          </div>

          <div className="side-panel tab-info">
            <h3 className="eyebrow">{botLabels ? t('game.opponent') : t('game.otherPlayers')}</h3>
            <div className="player-list">
              {players.filter(p => p.id !== playerId).map(p => {
                const pLines = new Set(p.bingoLines || []).size;
                const isTurn = p.id === currentTurnId;
                const color = playerColorMap[p.id];
                return (
                  <div key={p.id} className={`player-card ${isTurn ? 'is-turn' : ''}`} data-voice-pid={p.id} style={isTurn ? { borderColor: color?.border } : undefined}>
                    <div className="player-card-head">
                      <span className="player-name burst-anchor" style={{ color: color?.text }}>
                        {botLabels && <BotIcon size={14} />}
                        {botLabels ? t('game.theBot') : p.name}
                        {!isBot && p.id === roomData.creatorId && <CrownIcon size={12} className="host-icon" />}
                        <ReactionBursts items={reactionBursts[p.id]} side="right" />
                        {!isBot && <ReportPlayerButton player={p} />}
                      </span>
                      {p.connected === false
                        ? <span className="tag tag-bad">{t('game.away')}</span>
                        : isTurn && <span className="tag">{t('game.turn')}</span>}
                    </div>
                    <div className="player-card-foot">
                      {isClassic ? (
                      <span className="mini-letters" aria-label={t('game.linesOf', { count: pLines })}>
                        {BINGO_LETTERS.map((l, i) => (
                          <span key={l} className={i < pLines ? 'lit' : ''} style={i < pLines ? { background: color?.solid } : undefined}>{l}</span>
                        ))}
                      </span>
                      ) : (
                        <span className="mini-progress">{t('game.progressOf', { count: progressOf(p, settings), target, unit: progressUnit })}</span>
                      )}
                      <span className="player-wins"><TrophyIcon size={12} /> {p.wins || 0}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {(!isBot || disguised) && <ChatPanel className="side-panel tab-chat" />}

          {historyList.length > 0 && (
            <div className="side-panel tab-info">
              <h3 className="eyebrow">{t('game.rounds')}</h3>
              <ul className="round-list">
                {visibleHistory.map(g => (
                  <li key={g.gameIndex}>
                    <span className="round-num">{t('game.round', { n: g.gameIndex })}</span>
                    <span className="round-winner">
                      {(() => {
                        const h = historyLine(g, { isBot: botLabels });
                        if (h.draw) return <span className="tag tag-info">{t('game.draw')}</span>;
                        if (h.ended) return <span className="round-ended">{h.text}</span>;
                        return <><TrophyIcon size={12} />{' '}{h.text}</>;
                      })()}
                    </span>
                  </li>
                ))}
              </ul>
              {shouldTruncate && (
                <button type="button" className="history-toggle-row" onClick={() => setHistoryExpanded(v => !v)} aria-expanded={historyExpanded}>
                  <span>{historyExpanded ? t('game.showFewer') : t('game.showAll', { count: historyList.length })}</span>
                  {historyExpanded ? <TriangleUpIcon size={10} /> : <TriangleDownIcon size={10} />}
                </button>
              )}

              <h3 className="eyebrow standings-head">{t('game.wins')}</h3>
              <ul className="round-list">
                {standings.map(p => (
                  <li key={p.id} className={p.active ? '' : 'left'}>
                    <span>{p.name}{p.active ? '' : t('game.left')}</span>
                    <strong>{p.wins}</strong>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
