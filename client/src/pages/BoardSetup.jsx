import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useGame } from '../context/GameContext';
import StartGameModal from '../components/StartGameModal';
import ReturningPanel from '../components/ReturningPanel';
import {
  CopyIcon, CheckIcon, ShuffleIcon, TrashIcon, PencilIcon, CrownIcon, ClockIcon,
  PlayIcon, TrophyIcon, LogOutIcon, TriangleDownIcon, TriangleUpIcon, BotIcon
} from '../components/Icons';
import { triggerShare, copyToClipboard } from '../utils/shareUtils';
import { useSetting } from '../utils/settings';
import { historyLine } from '../utils/roundResult';
import { CoachTip } from '../components/Coach';
import { RoomChip, HeaderMore } from '../components/RoomHeader';
import ChatPanel from '../components/ChatPanel';
import VoiceSlot from '../components/VoiceSlot';
import { AddFriendButton } from '../components/FriendButton';
import { openFriends, isBotPlayer } from '../utils/friends';
import useFixedScreen from '../hooks/useFixedScreen';
import useBackClosable from '../hooks/useBackClosable';
import { ChatIcon } from '../components/Icons';
import { isDisguised, opponentName } from '../utils/opponent';
import ModePicker from '../components/ModePicker';
import RoomSettings, { KickButton } from '../components/RoomSettings';
import ConnectionBar from '../components/ConnectionBar';
import useConnectionStatus from '../hooks/useConnectionStatus';
import { roomSettings, modeLabel } from '../utils/gameModes';
import { useT, tOr, tServer } from '../i18n';
import './BoardSetup.css';

const EMPTY_BOARD = () => Array.from({ length: 5 }, () => Array(5).fill(null));
// Shown whenever the card in state belongs to another room or round. Never changed in place.
const BLANK_BOARD = EMPTY_BOARD();

function generateRandomBoard() {
  const nums = Array.from({ length: 25 }, (_, i) => i + 1);
  for (let i = nums.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [nums[i], nums[j]] = [nums[j], nums[i]];
  }
  return Array.from({ length: 5 }, (_, r) => nums.slice(r * 5, r * 5 + 5));
}

function isFullBoard(b) {
  return Array.isArray(b) && b.length === 5 && b.flat().filter(Boolean).length === 25;
}

export default function BoardSetup() {
  const navigate = useNavigate();
  const t = useT();
  const {
    roomData, myPlayer, playerName, isCreator, playerId, sessionPending,
    submitBoard, startGame, leaveRoom, showNotif, setShareModalData, setRoomSettings, actualLeaveRoom
  } = useGame();
  const conn = useConnectionStatus();
  // Game mode: shown to everyone, changeable by the host until the round starts.
  const [modePending, setModePending] = useState(false);
  const changeMode = (next) => {
    if (modePending || !setRoomSettings) return;
    setModePending(true);
    setRoomSettings(next, (res) => {
      setModePending(false);
      if (res && !res.success && res.error) showNotif(res.error, 'error');
    });
  };

  // The card being arranged, tagged with the room and round it belongs to, so a card from an
  // earlier round is never shown, locked or saved as this round's.
  const [card, setCard] = useState({ roomId: null, gameIndex: null, board: BLANK_BOARD });
  const [manualMode, setManualMode] = useState(false);
  const [manualInput, setManualInput] = useState('');
  const [manualTarget, setManualTarget] = useState(null); // { r, c }
  const [inputError, setInputError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [startError, setStartError] = useState('');
  const [historyExpanded, setHistoryExpanded] = useState(false);
  const [showStartModal, setShowStartModal] = useState(false);
  const promptedRef = useRef(false);
  const [coach] = useSetting('coach');
  // Phones: the players list, chat and scores open as a bottom sheet instead of scrolling the page.
  const [sheetOpen, setSheetOpen] = useState(false);
  useFixedScreen();
  // Back closes the sheet or the start prompt before it offers to leave.
  useBackClosable(sheetOpen, () => setSheetOpen(false));
  useBackClosable(showStartModal && !roomData?.isBot, () => setShowStartModal(false));
  const MAX_HISTORY_ROWS = 3;

  useEffect(() => {
    if (!roomData && !sessionPending && !window.__BINGO_EXITING__) navigate('/lobby');
  }, [roomData, sessionPending, navigate]);

  const isBot = Boolean(roomData?.isBot);
  // Quick match against the computer opponent (shown under its name) and the daily challenge.
  const disguised = isDisguised(roomData);
  const dailyBoard = roomData?.daily?.suggestedBoard || null;
  const roomId = roomData?.id || null;
  const gameIndex = roomData?.currentGameIndex ?? 0;
  const stableName = myPlayer?.name || playerName || '';
  const storageKey = roomId ? `bingo_setup_${roomId}_${stableName}` : null;
  const legacyKey = roomId && playerId ? `bingo_setup_${roomId}_${playerId}` : null;

  // The lock comes from the server alone: the card is locked while the server holds it as ready
  // for this round. Against the bot the card stays editable.
  const serverBoard = myPlayer?.board;
  const serverHasCard = !isBot && myPlayer?.ready === true && isFullBoard(serverBoard);
  const cardIsCurrent = card.roomId === roomId && card.gameIndex === gameIndex;
  const board = serverHasCard ? serverBoard : cardIsCurrent ? card.board : BLANK_BOARD;
  const setBoard = (next) => setCard({ roomId, gameIndex, board: next });

  const totalFilled = board.flat().filter(Boolean).length;
  const isBoardFull = totalFilled === 25;
  const isLocked = serverHasCard;

  // A new round (or the first render for this room) picks up its card: the one the server holds,
  // else the local draft saved for this very round, else a blank card.
  useEffect(() => {
    if (!roomId || cardIsCurrent) return;
    let next = null;
    if (isFullBoard(serverBoard)) next = serverBoard;
    if (!next) {
      try {
        const saved = (storageKey && localStorage.getItem(storageKey)) || (legacyKey && localStorage.getItem(legacyKey));
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed.gameIndex === gameIndex && Array.isArray(parsed.board) && parsed.board.length === 5) next = parsed.board;
        }
      } catch {}
    }
    setCard({ roomId, gameIndex, board: next || EMPTY_BOARD() });
    setManualMode(false);
    setManualInput('');
    setManualTarget(null);
    setInputError('');
    setStartError('');
    setSubmitting(false);
  }, [roomId, gameIndex, cardIsCurrent, serverBoard, storageKey, legacyKey]);

  // Keep the in-progress card in local storage so a refresh does not lose it. Only a card for the
  // current round is saved, and once the server holds the card the draft is not needed.
  useEffect(() => {
    if (!storageKey || !cardIsCurrent) return;
    try {
      if (serverHasCard) localStorage.removeItem(storageKey);
      else localStorage.setItem(storageKey, JSON.stringify({ gameIndex, board: card.board }));
    } catch {}
  }, [storageKey, cardIsCurrent, serverHasCard, gameIndex, card.board]);

  function handleCellClick(r, c) {
    if (isLocked) return;
    if (manualMode) {
      setManualTarget({ r, c });
      setInputError('');
      return;
    }
    const next = board.map(row => [...row]);
    if (board[r][c] !== null) {
      next[r][c] = null;
      setBoard(next);
      return;
    }
    const used = new Set(board.flat().filter(Boolean));
    let n = 1;
    while (n <= 25 && used.has(n)) n++;
    if (n > 25) return;
    next[r][c] = n;
    setBoard(next);
  }

  function handleManualInput() {
    if (!manualTarget) { setInputError(t('setup.pickCell')); return; }
    const num = parseInt(manualInput, 10);
    if (Number.isNaN(num) || num < 1 || num > 25) { setInputError(t('setup.enterNumber')); return; }
    const current = board[manualTarget.r][manualTarget.c];
    if (board.flat().includes(num) && current !== num) { setInputError(t('setup.alreadyOn', { n: num })); return; }
    const next = board.map(row => [...row]);
    next[manualTarget.r][manualTarget.c] = num;
    setBoard(next);
    setManualInput('');
    setManualTarget(null);
    setInputError('');
  }

  function handleShuffle() {
    // The daily challenge offers the same card to everyone; any other game shuffles at random.
    setBoard(dailyBoard ? dailyBoard.map(row => row.slice()) : generateRandomBoard());
    setManualTarget(null);
    setManualInput('');
  }

  function handleClearBoard() {
    setBoard(EMPTY_BOARD());
    setManualTarget(null);
    setManualInput('');
  }

  function handleSubmit() {
    if (submitting) return;
    const flat = board.flat();
    if (flat.some(n => n === null || n === undefined)) {
      showNotif(t('setup.fillAll'), 'warning');
      return;
    }
    if (new Set(flat).size !== 25) {
      showNotif(t('setup.once'), 'error');
      return;
    }
    setSubmitting(true);
    submitBoard(board, (res) => {
      setSubmitting(false);
      if (!res.success) showNotif(tServer(res.error), 'error');
      // The lock follows from the next room update, where the server marks this card as ready.
    });
  }

  function handleStartGame() {
    setStartError('');
    startGame((res) => { if (!res.success) setStartError(tServer(res.error)); });
  }

  const handleShare = () => triggerShare({ roomId: roomData?.id, showNotif, onFallbackModal: setShareModalData });
  const handleCopyId = async () => {
    try {
      await copyToClipboard(roomData?.id || '');
      showNotif(t('game.codeCopied'), 'success');
    } catch {
      showNotif(t('game.codeIs', { code: roomData?.id }), 'info');
    }
  };

  const players = roomData?.players || [];
  // Away players sit the round out (the server starts without them), so they do not hold up the prompt.
  const here = players.filter(p => p.connected !== false);
  const readyCount = here.filter(p => p.ready).length;
  const allReady = here.length >= 2 && here.every(p => p.ready);

  useEffect(() => {
    if (!isBot && isCreator && allReady) {
      if (!promptedRef.current) {
        promptedRef.current = true;
        setShowStartModal(true);
      }
    } else {
      promptedRef.current = false;
      setShowStartModal(false);
    }
  }, [isBot, isCreator, allReady, roomData?.currentGameIndex]);

  if (!roomData) return sessionPending ? <ReturningPanel /> : null;

  // What the guide says on this screen: fill the card, then share the code and start.
  let coachLines = null;
  let coachAction = null;
  if (coach) {
    const others = players.filter(p => p.id !== playerId).length;
    if (!isLocked && !isBoardFull) {
      coachLines = [
        totalFilled === 0 ? t('setup.coachFill') : t('setup.coachLeft', { count: 25 - totalFilled })
      ];
      coachAction = (
        <button type="button" className="btn btn-sm btn-outline" onClick={handleShuffle}>
          <ShuffleIcon size={14} />
          <span>{t('setup.shuffle')}</span>
        </button>
      );
    } else if (!isLocked && isBoardFull) {
      coachLines = [isBot ? t('setup.readyBot') : t('setup.readyRoom')];
    } else if (!isBot && others === 0) {
      coachLines = [t('setup.shareCode')];
      coachAction = (
        <button type="button" className="btn btn-sm btn-outline" onClick={handleCopyId}>
          <CopyIcon size={14} />
          <span>{t('setup.copyCode')}</span>
        </button>
      );
    } else if (!isBot && isCreator) {
      coachLines = [allReady ? t('setup.allReadyHost') : t('setup.waitAllHost', { ready: readyCount, total: here.length })];
    } else if (!isBot) {
      coachLines = [allReady ? t('setup.allReadyGuest') : t('setup.waitOthers', { ready: readyCount, total: here.length })];
    }
  }

  const historyList = roomData?.gameHistory || [];
  const shouldTruncate = historyList.length > MAX_HISTORY_ROWS;
  const visibleHistory = shouldTruncate && !historyExpanded ? historyList.slice(0, MAX_HISTORY_ROWS) : historyList;
  const standings = [
    ...players.map(p => ({ id: p.id, name: p.name, wins: p.wins || 0, active: true })),
    ...Object.values(roomData?.leftPlayers || {}).map((p, idx) => ({ id: `left-${idx}`, name: p.name, wins: p.wins || 0, active: false }))
  ].sort((a, b) => b.wins - a.wins);

  return (
    <div className="board-setup-page">
      {!isBot && showStartModal && (
        <StartGameModal
          onStart={() => { setShowStartModal(false); handleStartGame(); }}
          onNotNow={() => setShowStartModal(false)}
          playerCount={players.length}
          roundIndex={roomData?.currentGameIndex || 1}
        />
      )}

      <header className="setup-header">
        <button className="icon-btn sm leave-btn" onClick={leaveRoom} type="button" title={t('setup.leaveRoom')} aria-label={t('setup.leaveRoom')}>
          <LogOutIcon size={18} className="flip-x" />
        </button>
        <RoomChip
          kind={disguised ? 'quick' : isBot ? 'bot' : 'room'}
          code={disguised ? roomData?.displayCode : roomData?.id}
          difficulty={roomData?.difficulty}
          onCopy={handleCopyId}
        />
        <span className="tag round-tag">{t('game.round', { n: roomData?.currentGameIndex })}</span>
        <div className="setup-header-actions">
          <VoiceSlot part="toggle" />
          <VoiceSlot part="talk" className="is-labeled" />
          <HeaderMore onShare={!isBot && !disguised ? handleShare : null} />
        </div>
      </header>

      {!isBot && <ConnectionBar status={conn} paused={t('setup.paused')} onLobby={() => actualLeaveRoom(true)} />}

      <div className="setup-main">
        <section className="board-section" aria-label={t('game.yourCard')}>
          <div className="setup-title">
            {isLocked ? (
              <span className="ready-badge"><CheckIcon size={16} /> {t('setup.submitted')}</span>
            ) : (
              <>
                <h2>{t('setup.arrange')}</h2>
                <span className="fill-count">{t('setup.filled', { count: totalFilled })}</span>
              </>
            )}
            {!roomData?.isBot && <span className="tag tag-brass setup-mode-tag" title={t('setup.gameMode')}>{modeLabel(roomSettings(roomData))}</span>}
          </div>

          {coachLines && <CoachTip lines={coachLines} action={coachAction} />}

          <div className="setup-fit">
          <div className={`board-grid ${isLocked ? 'locked' : ''}`} role="grid" data-tour="setup-card">
            {board.map((row, r) =>
              row.map((val, c) => {
                const isTarget = manualTarget?.r === r && manualTarget?.c === c;
                return (
                  <button
                    key={`${r}-${c}`}
                    className={`board-cell ${val === null ? 'empty' : 'filled'} ${isTarget ? 'targeted' : ''}`}
                    onClick={() => handleCellClick(r, c)}
                    disabled={isLocked}
                    type="button"
                    aria-label={val === null ? t('setup.cellEmpty', { r: r + 1, c: c + 1 }) : t('setup.cellValue', { r: r + 1, c: c + 1, n: val })}
                  >
                    {val ?? ''}
                  </button>
                );
              })
            )}
          </div>
          </div>

          {!isLocked && (
            <div className="board-controls">
              <p className="board-help">
                {manualMode
                  ? t('setup.hintManual')
                  : t('setup.hintTap')}
              </p>
              <div className="controls-row">
                <button
                  className={`btn btn-sm ${manualMode ? 'btn-accent' : 'btn-outline'}`}
                  onClick={() => { setManualMode(!manualMode); setManualTarget(null); setInputError(''); }}
                  type="button"
                  aria-pressed={manualMode}
                >
                  <PencilIcon size={14} />
                  <span>{t('setup.typeNumbers')}</span>
                </button>
                <button className="btn btn-sm btn-outline" onClick={handleShuffle} type="button" data-tour="setup-shuffle">
                  <ShuffleIcon size={14} />
                  <span>{t('setup.shuffle')}</span>
                </button>
                <button className="icon-btn sm clear-btn" onClick={handleClearBoard} type="button" title={t('setup.clear')} aria-label={t('setup.clear')}>
                  <TrashIcon size={16} />
                </button>
              </div>

              {manualMode && (
                <div className="manual-input-row">
                  <span className="manual-hint">
                    {manualTarget ? t('setup.cellPos', { r: manualTarget.r + 1, c: manualTarget.c + 1 }) : t('setup.noCell')}
                  </span>
                  <div className="manual-input-group">
                    <input
                      type="number"
                      min={1}
                      max={25}
                      inputMode="numeric"
                      placeholder={t('setup.placeholder')}
                      aria-label={t('setup.numberFor')}
                      value={manualInput}
                      onChange={e => setManualInput(e.target.value)}
                      onKeyDown={e => e.key === 'Enter' && handleManualInput()}
                    />
                    <button className="btn btn-sm btn-primary" onClick={handleManualInput} type="button">{t('setup.place')}</button>
                  </div>
                  {inputError && <div className="input-error" role="alert">{inputError}</div>}
                </div>
              )}

              <button className="btn btn-primary submit-board-btn" data-tour="setup-submit" onClick={handleSubmit} disabled={!isBoardFull || submitting} type="button">
                <CheckIcon size={18} />
                <span>{isBot ? t('setup.startMatch') : submitting ? t('setup.submitting') : t('setup.submit')}</span>
              </button>
            </div>
          )}
        </section>

        <div className="setup-phone-bar">
          <button type="button" className="btn btn-secondary setup-sheet-btn" onClick={() => setSheetOpen(true)}>
            {isBot && !disguised ? <BotIcon size={16} /> : <ChatIcon size={16} />}
            <span>{isBot ? t('setup.matchInfo') : t('setup.playersChat', { ready: readyCount, total: here.length })}</span>
          </button>
          {!isBot && isCreator && isLocked && (
            <button type="button" className="btn btn-primary" onClick={handleStartGame} disabled={!allReady}>
              <PlayIcon size={16} />
              <span>{t('setup.start')}</span>
            </button>
          )}
        </div>
        {startError && <div className="form-error setup-phone-error">{startError}</div>}

        {sheetOpen && <div className="sheet-scrim" onClick={() => setSheetOpen(false)} aria-hidden="true" />}
        <aside className={`players-sidebar ${sheetOpen ? 'sheet-open' : ''}`} role={sheetOpen ? 'dialog' : undefined} aria-label={sheetOpen ? t('setup.playersAndChat') : undefined}>
          <div className="sheet-head">
            <strong>{isBot ? t('setup.matchInfo') : t('setup.playersAndChat')}</strong>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setSheetOpen(false)}>{t('game.close')}</button>
          </div>
          {isBot ? (
            <div className="bot-info">
              <div className="bot-info-head">
                <span className="mode-icon">{disguised ? <strong>{opponentName(roomData).charAt(0)}</strong> : <BotIcon size={20} />}</span>
                <div>
                  <h3>{disguised ? opponentName(roomData) : dailyBoard ? t('setup.daily') : t('setup.againstBot')}</h3>
                  <p>{disguised ? t('game.ready') : dailyBoard ? t('setup.dailySame') : t('setup.difficulty', { level: tOr(`game.level.${roomData?.difficulty || 'pro'}`, roomData?.difficulty || 'pro') })}</p>
                </div>
              </div>
              <p className="bot-info-tip">
                {disguised
                  ? t('setup.tipDisguised', { name: opponentName(roomData) })
                  : dailyBoard
                    ? t('setup.tipDaily')
                    : t('setup.tipBot')}
              </p>
            </div>
          ) : (
            <>
              {isCreator && roomData?.status === 'filling' ? (
                <div className="setup-mode">
                  <ModePicker value={roomSettings(roomData)} onChange={changeMode} disabled={modePending} idPrefix="setup-mode" />
                </div>
              ) : (
                <p className="setup-mode-line"><span className="eyebrow">{t('setup.gameMode')}</span> {modeLabel(roomSettings(roomData))}</p>
              )}
              <div className="setup-room-settings"><RoomSettings /></div>
              <h3 className="eyebrow">{t('game.players')}</h3>
              <div className="players-list">
                {players.map(p => (
                  <div key={p.id} className={`player-row ${p.id === playerId ? 'me' : ''}`} data-voice-pid={p.id}>
                    <span className="player-name">
                      {p.name}
                      {p.id === roomData?.creatorId && <CrownIcon size={13} className="host-icon" title={t('setup.host')} />}
                      {p.id === playerId && <span className="you-note">{t('setup.youNote')}</span>}
                    </span>
                    {p.id !== playerId && !isBotPlayer(p, roomData) && <AddFriendButton roomId={roomData?.id} playerId={p.id} className="player-row-friend" />}
                    <KickButton player={p} />
                    <span className={`player-status ${p.ready ? 'ready' : ''}`}>
                      {p.connected === false
                        ? <><ClockIcon size={13} /> {t('game.away')}</>
                        : p.ready ? <><CheckIcon size={13} /> {t('game.ready')}</> : <><ClockIcon size={13} /> {t('setup.arranging')}</>}
                    </span>
                  </div>
                ))}
              </div>

              <p className="ready-summary">{t('setup.readyCount', { ready: readyCount, total: here.length })}</p>
              {players.length < 4 && (
                <button type="button" className="btn btn-ghost btn-sm invite-friends-btn" onClick={() => openFriends('friends')}>{t('game.inviteFriends')}</button>
              )}

              {isCreator && (
                <div className="start-section">
                  <button
                    className="btn btn-primary"
                    onClick={handleStartGame}
                    disabled={!allReady}
                    title={!allReady ? t('setup.waitEveryCard') : t('setup.startTheRound')}
                    type="button"
                  >
                    <PlayIcon size={18} />
                    <span>{t('setup.startRound')}</span>
                  </button>
                  {!allReady && (
                    <p className="start-hint">
                      {players.length < 2 ? t('setup.need2') : t('setup.waitSubmit')}
                    </p>
                  )}
                  {startError && <div className="form-error">{startError}</div>}
                </div>
              )}

              {!isCreator && allReady && (
                <p className="waiting-creator"><ClockIcon size={14} /> {t('setup.waitHost')}</p>
              )}

              <ChatPanel className="setup-chat" />
            </>
          )}

          {historyList.length > 0 && (
            <div className="history-mini">
              <h4 className="eyebrow">{t('game.rounds')}</h4>
              <ul className="round-list">
                {visibleHistory.map(g => (
                  <li key={g.gameIndex}>
                    <span className="round-num">{t('game.round', { n: g.gameIndex })}</span>
                    <span className="round-winner">
                      {(() => {
                        const h = historyLine(g, { isBot: isBot && !disguised });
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
              <h4 className="eyebrow standings-head">{t('game.wins')}</h4>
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
