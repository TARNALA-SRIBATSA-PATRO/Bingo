import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useGame } from '../context/GameContext';
import TryGamesStrip from './TryGamesStrip';
import { TrophyIcon, RefreshIcon, LogOutIcon, CrownIcon, EyeIcon, CheckIcon, GridIcon, DrawIcon } from './Icons';
import { describeRound, isDrawResult, isAbandoned } from '../utils/roundResult';
import BotBoardModal from './BotBoardModal';
import useBotFinalCard from '../hooks/useBotFinalCard';
import useModalA11y from '../hooks/useModalA11y';
import useBackClosable from '../hooks/useBackClosable';
import Confetti from './Confetti';
import { playSfx } from '../utils/sfx';
import AwardsList from './AwardsList';
import { openReplay } from '../utils/replayEvents';
import DailyResult from './DailyResult';
import ShareResultButton from './ShareResult';
import { useRematch } from './Rematch';
import { REMATCH_WINDOW_MS } from '../utils/roomExtras';
import { isDisguised, opponentName } from '../utils/opponent';
import { useProgressHold } from '../utils/progressNotices';
import { useT, tServer } from '../i18n';
import './GameOverModal.css';

// After this long without the host, a ready player may start the next round (the server enforces it too).
const HOST_AWAY_START_MS = 20 * 1000;

export default function GameOverModal() {
  const t = useT();
  const {
    gameOver, isCreator, replayGame, setNextReady, actualLeaveRoom, roomData, playerId, showNotif,
    resultHidden, setResultHidden
  } = useGame();
  const [showBotBoard, setShowBotBoard] = useState(false);
  const navigate = useNavigate();
  // "Try another game": leave this Bingo room the usual way, then open the other game.
  const openOtherGame = (id) => {
    actualLeaveRoom(true);
    setTimeout(() => navigate(`/play/${id}`), 0);
  };
  // Next round is sent once; the button waits for the answer so a second tap cannot follow.
  const [replayPending, setReplayPending] = useState(false);
  const [readyPending, setReadyPending] = useState(false);
  // Ticks once a second while the host is away, so the start-without-them option appears on time.
  const [now, setNow] = useState(() => Date.now());

  const handleNextRound = () => {
    if (replayPending) return;
    setReplayPending(true);
    replayGame((res) => {
      setReplayPending(false);
      if (res && !res.success && res.error) showNotif(tServer(res.error), 'error');
    });
  };

  // One sound when the result appears.
  useEffect(() => {
    if (!gameOver) return;
    const ws = gameOver.winners || [];
    const draw = Boolean(gameOver.draw) || ws.length > 1;
    const won = !draw && ws.some(w => w.id === playerId);
    playSfx(won ? 'win' : draw ? 'line' : 'lose');
    // A short buzz for a win on phones that allow it (after the player has touched the page).
    if (won) { try { if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate([60, 40, 120]); } catch {} }
  }, [gameOver, playerId]);

  const isBot = Boolean(roomData?.isBot);
  // Quick match against the computer opponent: shown under its name, never as "the bot".
  const disguised = isDisguised(roomData);
  const botLabels = isBot && !disguised;
  const botCard = useBotFinalCard(gameOver, roomData);

  // Who is ready for the next round, and whether the host is here.
  const players = roomData?.players || [];
  const me = players.find(p => p.id === playerId) || null;
  const host = players.find(p => p.id === roomData?.creatorId) || null;
  const hostAway = !isBot && Boolean(host && host.connected === false);
  // The room frame carries the server's clock; the host's absence is measured against that, not
  // against this device's clock.
  const clockSkew = roomData?.serverNow && roomData?.receivedAt ? roomData.serverNow - roomData.receivedAt : 0;
  const hostAwayMs = hostAway && host.awaySince ? Math.max(0, now + clockSkew - host.awaySince) : 0;
  const hostAwayLong = hostAway && hostAwayMs >= HOST_AWAY_START_MS;
  const iAmReady = Boolean(me?.nextReady);

  useEffect(() => {
    if (!gameOver || !hostAway) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [gameOver, hostAway]);

  const handleToggleReady = () => {
    if (readyPending) return;
    const next = !iAmReady;
    setReadyPending(true);
    setNextReady(next, (res) => {
      setReadyPending(false);
      if (res && !res.success && res.error) showNotif(tServer(res.error), 'error');
    });
  };

  // Everyone else has left: a new room with them is the way to play on (server/roomExtras.js).
  const rematch = useRematch();

  // Back puts the result aside (like View card) instead of offering to leave.
  useBackClosable(Boolean(gameOver) && !resultHidden, () => setResultHidden(true));
  const panelRef = useRef(null);
  useModalA11y(panelRef, () => setResultHidden(true), Boolean(gameOver) && !resultHidden);
  // Unlocks and event progress from this round show here, not as toasts over the popup.
  const progressNotes = useProgressHold(Boolean(gameOver) && !resultHidden);

  // Hooks above run on every render; only now is it safe to bail out.
  // Put aside to look at the final card; the bar on the game screen brings it back.
  if (!gameOver || resultHidden) return null;

  const winners = gameOver.winners || [];
  const isDraw = isDrawResult(gameOver);
  const ended = !isDraw && isAbandoned(gameOver);
  const amIWinner = !isDraw && !ended && winners.some(w => w.id === playerId);
  const round = roomData?.currentGameIndex || 1;
  // Someone who joined between rounds has no card in the finished round.
  const spectator = !isBot && Boolean(me) && !(Array.isArray(me.board) && me.board.length === 5);
  const { title, subtitle } = describeRound(gameOver, { playerId, isBot: botLabels, round });

  // "Alpha ready, Bravo not yet, Charlie away"
  const readyList = !isBot && players.length > 0 && (
    <div className="ready-list" role="status" aria-live="polite">
      <span className="eyebrow">{t('game.nextRound')}</span>
      <p>
        {players.map((p, i) => {
          const state = p.connected === false ? 'away' : p.nextReady ? 'ready' : 'not yet';
          const stateText = state === 'ready' ? t('result.stateReady') : state === 'away' ? t('result.stateAway') : t('result.notYet');
          const cls = state === 'ready' ? 'is-ready' : state === 'away' ? 'is-away' : 'is-waiting';
          const who = p.id === playerId ? t('game.you') : p.name;
          return (
            <span key={p.id}>
              {i > 0 && ', '}
              <span className={`ready-item ${cls}`}>
                {who}{!isBot && p.id === roomData?.creatorId ? t('result.host') : ''} {stateText}
              </span>
            </span>
          );
        })}
      </p>
    </div>
  );

  // Replay of this round on your own card (the game screen opens the sheet).
  const canReplay = Boolean(me && Array.isArray(me.board) && me.board.length === 5 && (roomData?.calledHistory || []).length > 0);
  const replayButton = (
    <button className="btn btn-secondary" onClick={() => { setResultHidden(true); openReplay(); }} type="button" disabled={!canReplay}>
      <RefreshIcon size={16} />
      <span>{t('game.replay')}</span>
    </button>
  );

  // Host left alone after the others went: offer a new room with the same people.
  const canRematch = !isBot && !players.some(p => p.id !== playerId)
    && Object.values(roomData?.leftPlayers || {}).some(p => p.leftAt && Date.now() - p.leftAt < REMATCH_WINDOW_MS);

  const readyStatus = (
    <div className="waiting-host" role="status">
      <span className="waiting-dot" aria-hidden="true" />
      <span>{t('result.readyWaiting')}</span>
      <button type="button" className="btn btn-sm btn-ghost" onClick={handleToggleReady} disabled={readyPending}>
        {t('game.cancel')}
      </button>
    </div>
  );

  return (
    <>
      {amIWinner && <Confetti />}
      <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="game-over-title">
        <div ref={panelRef} className={`modal-content game-over-modal ${amIWinner ? 'is-winner' : ''} ${isDraw || ended ? 'is-draw' : ''}`}>
          <ShareResultButton />
          <div className="game-over-badge">
            {isDraw ? <DrawIcon size={28} /> : <TrophyIcon size={28} />}
          </div>

          <div className="game-over-head">
            <h2 id="game-over-title">{title}</h2>
            <p>{subtitle}</p>
            {spectator && <p className="host-note">{t('result.spectator')}</p>}
          </div>

          {(isDraw || ended) ? (
            <div className="draw-note">
              <span className="eyebrow">{t('game.round', { n: round })}</span>
              <p>{t('result.noWinner')}</p>
            </div>
          ) : (
          <div className="winners-list">
            <div className="winners-head">
              <span className="eyebrow">{t('result.winner')}</span>
              <span className="tag">{t('game.round', { n: round })}</span>
            </div>
            {winners.map(w => (
              <div key={w.id} className={`winner-row ${w.id === playerId ? 'is-you' : ''}`}>
                <TrophyIcon size={16} />
                <span className="winner-name">{botLabels && w.id === 'bot-opponent' ? t('game.theBot') : w.name}</span>
                {w.id === playerId && <span className="tag tag-brass">{t('game.you')}</span>}
                {!isBot && w.id === roomData?.creatorId && (
                  <span className="winner-host" title={t('setup.host')}><CrownIcon size={12} /></span>
                )}
              </div>
            ))}
          </div>
          )}

          <AwardsList awards={gameOver.awards} playerId={playerId} isBot={botLabels} />
          {progressNotes.length > 0 && (
            <ul className="progress-notes" aria-live="polite">
              {progressNotes.map(n => (
                <li key={n.id} className={`progress-note is-${n.type}`}>
                  {n.type === 'success' ? <CheckIcon size={14} /> : <TrophyIcon size={14} />}
                  <span>{n.text}</span>
                </li>
              ))}
            </ul>
          )}
          <DailyResult />

          <div className="game-over-actions">
            {isBot ? (
              <>
                <button className="btn btn-primary" onClick={() => replayGame()} type="button">
                  <RefreshIcon size={16} />
                  <span>{t('game.nextRound')}</span>
                </button>
                <div className="game-over-row game-over-row-3">
                  <button className="btn btn-secondary" onClick={() => setResultHidden(true)} type="button">
                    <GridIcon size={16} />
                    <span>{t('result.viewCard')}</span>
                  </button>
                  {replayButton}
                  <button className="btn btn-secondary" onClick={() => setShowBotBoard(true)} type="button" disabled={!botCard.available}>
                    <EyeIcon size={16} />
                    <span>{disguised ? t('game.namesCard', { name: opponentName(roomData) }) : t('game.botsCard')}</span>
                  </button>
                </div>
                <button className="btn btn-ghost" onClick={() => actualLeaveRoom(true)} type="button">
                  <LogOutIcon size={15} />
                  <span>{t('result.leave')}</span>
                </button>
              </>
            ) : isCreator ? (
              <>
                {readyList}
                <p className="host-note">{t('result.hostNote')}</p>
                <button className="btn btn-primary" onClick={handleNextRound} disabled={replayPending} type="button">
                  <RefreshIcon size={16} />
                  <span>{replayPending ? t('game.starting') : t('game.nextRound')}</span>
                </button>
                {iAmReady ? readyStatus : (
                  <button className="btn btn-secondary" onClick={handleToggleReady} disabled={readyPending} type="button">
                    <CheckIcon size={16} />
                    <span>{t('result.readyNext')}</span>
                  </button>
                )}
                <div className="game-over-row">
                  <button className="btn btn-secondary" onClick={() => setResultHidden(true)} type="button">
                    <GridIcon size={16} />
                    <span>{t('result.viewCard')}</span>
                  </button>
                  {replayButton}
                </div>
                {canRematch && (
                  <button className="btn btn-secondary" onClick={() => rematch.start(roomData.id)} disabled={rematch.pending} type="button">
                    <RefreshIcon size={16} />
                    <span>{rematch.pending ? t('result.settingUp') : t('result.playAgainThem')}</span>
                  </button>
                )}
                <button className="btn btn-ghost" onClick={() => actualLeaveRoom(true)} type="button">
                  <LogOutIcon size={15} />
                  <span>{players.some(p => p.id !== playerId) ? t('result.leave') : t('result.closeLeave')}</span>
                </button>
              </>
            ) : (
              <>
                {readyList}
                {iAmReady ? readyStatus : (
                  <button className="btn btn-primary" onClick={handleToggleReady} disabled={readyPending} type="button">
                    <CheckIcon size={16} />
                    <span>{t('result.readyNext')}</span>
                  </button>
                )}
                {hostAway && !hostAwayLong && (
                  <p className="host-note">{t('result.hostAway20')}</p>
                )}
                {hostAwayLong && !iAmReady && (
                  <p className="host-note">{t('result.hostAwayMark')}</p>
                )}
                {hostAwayLong && iAmReady && (
                  <button className="btn btn-primary host-away-start" onClick={handleNextRound} disabled={replayPending} type="button">
                    <RefreshIcon size={16} />
                    <span>{replayPending ? t('game.starting') : t('result.startWithout')}</span>
                  </button>
                )}
                <div className="game-over-row">
                  <button className="btn btn-secondary" onClick={() => setResultHidden(true)} type="button">
                    <GridIcon size={16} />
                    <span>{t('result.viewCard')}</span>
                  </button>
                  {replayButton}
                </div>
                <button className="btn btn-ghost" onClick={() => actualLeaveRoom(true)} type="button">
                  <LogOutIcon size={15} />
                  <span>{t('result.leaveRoom')}</span>
                </button>
              </>
            )}
          </div>
          <TryGamesStrip onPick={openOtherGame} />
        </div>
      </div>

      {showBotBoard && (
        <BotBoardModal
          board={botCard.board}
          markedCells={botCard.markedCells}
          bingoLines={botCard.bingoLines}
          lastMove={botCard.lastMove}
          difficulty={botCard.difficulty}
          opponentName={disguised ? opponentName(roomData) : null}
          onClose={() => setShowBotBoard(false)}
        />
      )}
    </>
  );
}
