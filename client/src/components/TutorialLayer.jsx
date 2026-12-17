import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { useGame } from '../context/GameContext';
import useBackClosable from '../hooks/useBackClosable';
import useModalA11y from '../hooks/useModalA11y';
import ConfirmModal from './ConfirmModal';
import { BotIcon, PlayIcon, PlusIcon, CompassIcon, ChevronRightIcon } from './Icons';
import { suggestCall } from '../utils/botEngine';
import { getPersistentPlayerNameSync } from '../utils/storageUtils';
import { TUTORIAL_COPY as BASE_COPY, fmt, localizeCopy } from '../utils/tutorialCopy';
import { t as translate, useLang } from '../i18n';
import {
  STEPS, COUNTED, stepAt, initialState, sync, next as nextStep, back as backStep, cancelExit,
  skipToEnd, nextState, placeBubble
} from '../utils/tutorialSteps';
import {
  shouldOfferTutorial, markTutorial, setTutorialRunning, TUTORIAL_START_EVENT, requestTutorial, useTutorialRunning
} from '../utils/tutorial';
import './TutorialLayer.css';

const BOT_ID = 'bot-opponent';
const TICK_MS = 200;
const HOLE_PAD = 6;
const FINAL_DELAY_MS = 1400;
const OFFER_DELAY_MS = 450;
const PENDING_INVITE_KEY = 'bingo_pending_invite';

function screenOf(pathname) {
  if (pathname === '/board-setup') return 'setup';
  if (pathname === '/game') return 'game';
  return null;
}

// The page may be zoomed to a phone width (utils/phoneLayout.js); positions are in page pixels.
function zoomOf() {
  try { return parseFloat(document.documentElement.style.zoom) || 1; } catch { return 1; }
}

function rectOf(el, z) {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return null;
  return { left: r.left / z, top: r.top / z, width: r.width / z, height: r.height / z };
}

function padRect(r, pad) {
  return r && { left: r.left - pad, top: r.top - pad, width: r.width + pad * 2, height: r.height + pad * 2 };
}

function firstVisible(selector) {
  const list = document.querySelectorAll(selector);
  for (const el of list) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return el;
  }
  return null;
}

function hasPendingInvite() {
  if (typeof window !== 'undefined' && window.__BINGO_INVITE_CODE__) return true;
  try {
    const p = JSON.parse(sessionStorage.getItem(PENDING_INVITE_KEY) || 'null');
    return Boolean(p && p.code);
  } catch { return false; }
}

// The guided practice game: offered once on a new player's first visit to the lobby, and started
// any time from the app menu or How to play. Mounted once in App.jsx.
export default function TutorialLayer() {
  const lang = useLang();
  const COPY = useMemo(() => localizeCopy(translate), [lang]); // eslint-disable-line react-hooks/exhaustive-deps
  const { roomData, myPlayer, playerId, isMyTurn, gameOver, sessionPending, startBotGame, actualLeaveRoom, setPlayerName } = useGame();
  const location = useLocation();
  const navigate = useNavigate();
  const screen = screenOf(location.pathname);

  const [offer, setOffer] = useState(false);
  const [machine, setMachine] = useState(null);
  const [layout, setLayout] = useState(null);
  const [bubbleSize, setBubbleSize] = useState(null);
  const [viewport, setViewport] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  const [finalShown, setFinalShown] = useState(false);

  const bubbleRef = useRef(null);
  const offerRef = useRef(null);
  const finalRef = useRef(null);
  const sawRoomRef = useRef(false);
  const endingRef = useRef(false);
  const live = useRef({});
  live.current = { roomData, myPlayer, playerId, isMyTurn, screen, machine };

  const running = Boolean(machine);
  const step = machine ? stepAt(machine.index) : null;
  const tutorialRoom = Boolean(roomData?.tutorial);

  // ---- Element lookup -------------------------------------------------------------------------
  const resolveEl = useCallback((key) => {
    if (!key) return null;
    if (key === 'suggested') {
      const card = firstVisible('[data-tour="game-card"]');
      if (!card) return null;
      const selected = card.querySelector('.game-cell.selected');
      if (selected) return selected;
      const { roomData: room, myPlayer: me, isMyTurn: mine } = live.current;
      if (!mine || !Array.isArray(me?.board) || me.board.length !== 5) return null;
      const s = suggestCall(me.board, room?.calledNumbers || []);
      if (!s) return null;
      return card.children[s.row * 5 + s.col] || null;
    }
    return firstVisible(`[data-tour="${key}"]`);
  }, []);

  const snapshot = useCallback(() => {
    const { roomData: room, playerId: me, screen: scr } = live.current;
    const history = room?.calledHistory || [];
    const myId = me || 'player-user';
    return {
      screen: scr,
      status: room?.status || null,
      cardFull: Boolean(document.querySelector('[data-tour="setup-submit"]:not(:disabled)')),
      myCalls: history.filter(h => h.calledById === myId).length,
      botCalls: history.filter(h => h.calledById === BOT_ID).length
    };
  }, []);

  // ---- Start, end ------------------------------------------------------------------------------
  const start = useCallback(() => {
    setOffer(false);
    setFinalShown(false);
    endingRef.current = false;
    sawRoomRef.current = false;
    const name = (getPersistentPlayerNameSync() || '').trim() || BASE_COPY.playerName;
    setMachine(initialState());
    startBotGame(name, 'beginner', null, { tutorial: true });
  }, [startBotGame]);

  // A name used only for the practice game is not left behind for the lobby form.
  const forgetPracticeName = useCallback(() => {
    if (!(getPersistentPlayerNameSync() || '').trim()) setPlayerName('');
  }, [setPlayerName]);

  const finish = useCallback((status, mode = null) => {
    markTutorial(status);
    endingRef.current = true;
    setMachine(null);
    setFinalShown(false);
    if (live.current.roomData?.tutorial) actualLeaveRoom(true);
    forgetPracticeName();
    if (mode) navigate('/lobby', { replace: true, state: { mode } });
    else if (!live.current.roomData?.tutorial) navigate('/lobby');
  }, [actualLeaveRoom, forgetPracticeName, navigate]);

  useEffect(() => {
    const onStart = () => start();
    window.addEventListener(TUTORIAL_START_EVENT, onStart);
    return () => window.removeEventListener(TUTORIAL_START_EVENT, onStart);
  }, [start]);

  useEffect(() => { setTutorialRunning(running); }, [running]);
  useEffect(() => () => setTutorialRunning(false), []);

  // The practice room came and went: resume after a reload, stop when it was left another way.
  useEffect(() => {
    if (tutorialRoom) {
      sawRoomRef.current = true;
      if (!machine && !endingRef.current && screen) setMachine(initialState());
      return;
    }
    endingRef.current = false;
    if (machine && sawRoomRef.current && !step?.final) {
      markTutorial('skipped');
      setMachine(null);
      forgetPracticeName();
    }
  }, [tutorialRoom, machine, screen, step, forgetPracticeName]);

  // ---- The offer on a new player's first lobby visit ---------------------------------------------
  useEffect(() => {
    if (location.pathname !== '/lobby' || machine || roomData?.id || sessionPending) return undefined;
    if (!shouldOfferTutorial()) return undefined;
    const t = setTimeout(() => {
      if (hasPendingInvite() || !document.querySelector('.mode-select')) return;
      setOffer(true);
    }, OFFER_DELAY_MS);
    return () => clearTimeout(t);
  }, [location.pathname, machine, roomData?.id, sessionPending]);

  useEffect(() => {
    if (offer && location.pathname !== '/lobby') setOffer(false);
  }, [offer, location.pathname]);

  const skipOffer = useCallback(() => {
    markTutorial('skipped');
    setOffer(false);
  }, []);
  useBackClosable(offer, skipOffer);
  useModalA11y(offerRef, skipOffer, offer);

  // ---- Following the game ------------------------------------------------------------------------
  const measure = useCallback(() => {
    const m = live.current.machine;
    if (!m) return;
    const st = stepAt(m.index);
    const z = zoomOf();
    const anchorEl = resolveEl(st.anchor) || st.holes.map(resolveEl).find(Boolean) || null;
    const next = {
      anchor: st.free ? null : rectOf(anchorEl, z),
      holes: st.holes.map(k => rectOf(resolveEl(k), z)).filter(Boolean),
      avoid: (st.avoid || []).map(k => rectOf(resolveEl(k), z)).filter(Boolean),
      selected: Number(document.querySelector('[data-tour="game-card"] .game-cell.selected')?.textContent) || null
    };
    setLayout(prev => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    const vw = window.innerWidth / z;
    const vh = window.innerHeight / z;
    setViewport(prev => (prev.w === vw && prev.h === vh ? prev : { w: vw, h: vh }));
  }, [resolveEl]);

  const tick = useCallback(() => {
    if (!live.current.machine) return;
    const snap = snapshot();
    setMachine(m => (m ? sync(m, snap) : m));
    measure();
  }, [snapshot, measure]);

  useEffect(() => {
    if (!running) return undefined;
    tick();
    const id = setInterval(tick, TICK_MS);
    const onResize = () => requestAnimationFrame(tick);
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    window.visualViewport?.addEventListener('resize', onResize);
    return () => {
      clearInterval(id);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      window.visualViewport?.removeEventListener('resize', onResize);
    };
  }, [running, tick]);

  // Re-measure right after a step or the game changes, without waiting for the next tick.
  useLayoutEffect(() => { if (running) measure(); }, [running, machine?.index, roomData?.calledNumbers, roomData?.status, location.pathname, measure]);

  useLayoutEffect(() => {
    const el = bubbleRef.current;
    if (!el) return;
    const size = { w: el.offsetWidth, h: el.offsetHeight };
    setBubbleSize(prev => (prev && prev.w === size.w && prev.h === size.h ? prev : size));
  });

  // The closing card waits a moment so the finished card can be seen.
  useEffect(() => {
    if (!step?.final) return undefined;
    markTutorial('done');
    if (machine?.skipped) { setFinalShown(true); return undefined; }
    const t = setTimeout(() => setFinalShown(true), FINAL_DELAY_MS);
    return () => clearTimeout(t);
  }, [step?.final, machine?.skipped]);

  // ---- Input -------------------------------------------------------------------------------------
  const guided = running && step && !step.free && !step.final && !machine.exitAsk;

  // While a tip is up, only the lit element (and dialogs) can be pressed.
  useEffect(() => {
    if (!guided) return undefined;
    const allowKeys = step.allow || [];
    const onClick = (e) => {
      const t = e.target;
      if (!(t instanceof Element)) return;
      if (t.closest('.tut-ui, [role="dialog"], .modal-overlay, .notification, .update-banner')) return;
      if (allowKeys.some(k => resolveEl(k)?.contains(t))) return;
      e.preventDefault();
      e.stopPropagation();
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [guided, step, resolveEl]);

  const handleBack = useCallback(() => {
    if (!machine) return;
    if (stepAt(machine.index).final) { finish('done'); return; }
    setMachine(m => (m ? backStep(m) : m));
  }, [machine, finish]);
  useBackClosable(running, handleBack);

  const finalOpen = Boolean(step?.final && finalShown);
  useModalA11y(finalRef, () => finish('done'), finalOpen);

  // ---- Render ------------------------------------------------------------------------------------
  const offerNode = offer && (
    <div className="modal-overlay tut-modal-overlay" onClick={skipOffer}>
      <div ref={offerRef} className="modal-content tut-modal" role="dialog" aria-modal="true" aria-labelledby="tut-offer-title" onClick={e => e.stopPropagation()}>
        <span className="tut-badge" aria-hidden="true"><CompassIcon size={22} /></span>
        <span className="eyebrow">{COPY.offer.eyebrow}</span>
        <h2 id="tut-offer-title" className="tut-modal-title">{COPY.offer.title}</h2>
        <p className="tut-modal-body">{COPY.offer.body}</p>
        <div className="tut-modal-actions">
          <button type="button" className="btn btn-primary btn-large" onClick={start}>
            <PlayIcon size={18} />
            <span>{COPY.offer.learn}</span>
          </button>
          <button type="button" className="btn btn-ghost" onClick={skipOffer}>{COPY.offer.skip}</button>
        </div>
      </div>
    </div>
  );

  if (!running) return offerNode ? createPortal(offerNode, document.body) : null;

  if (step.final) {
    if (!finalOpen) return null;
    const won = gameOver?.winners?.some(w => w.id === (playerId || 'player-user'));
    const lead = machine.skipped ? COPY.steps.ready.skipped
      : gameOver?.draw || (won && gameOver?.winners?.length > 1) ? COPY.steps.ready.draw
      : won ? COPY.steps.ready.won : COPY.steps.ready.lost;
    return createPortal(
      <div className="modal-overlay tut-modal-overlay tut-final-overlay">
        <div ref={finalRef} className="modal-content tut-modal" role="dialog" aria-modal="true" aria-labelledby="tut-final-title">
          <div className="brand sm tut-final-brand" aria-hidden="true">
            {'BINGO'.split('').map(l => <span key={l} className="brand-tile">{l}</span>)}
          </div>
          <h2 id="tut-final-title" className="tut-modal-title">{COPY.steps.ready.title}</h2>
          <p className="tut-modal-body">{lead} {COPY.steps.ready.body}</p>
          <div className="tut-modal-actions">
            <button type="button" className="btn btn-primary btn-large" onClick={() => finish('done', 'bot')}>
              <BotIcon size={18} />
              <span>{COPY.buttons.playBot}</span>
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => finish('done', 'quick')}>
              <PlayIcon size={16} />
              <span>{COPY.buttons.quick}</span>
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => finish('done', 'create')}>
              <PlusIcon size={16} />
              <span>{COPY.buttons.room}</span>
            </button>
          </div>
        </div>
      </div>,
      document.body
    );
  }

  // Words for this step, following the game.
  const words = COPY.steps[step.id];
  let body = words.body;
  if (step.id === 'turn') {
    if (layout?.selected) body = fmt(words.confirm, { n: layout.selected });
    else if (!isMyTurn) body = words.waiting;
  } else if (step.id === 'bot') {
    const lastBot = [...(roomData?.calledHistory || [])].reverse().find(h => h.calledById === BOT_ID);
    body = lastBot ? fmt(words.body, { n: lastBot.number }) : words.waiting;
  } else if (step.id === 'finish') {
    body = isMyTurn ? words.body : words.waiting;
  }

  const nx = nextState(machine, snapshot());
  const prev = machine.index > 0 ? STEPS[machine.index - 1] : null;
  const canBack = Boolean(prev && prev.screen === step.screen);
  const anchor = layout?.anchor || null;
  const holes = (layout?.holes || []).map(r => padRect(r, HOLE_PAD));
  const pos = bubbleSize
    ? placeBubble({ anchor: anchor && padRect(anchor, HOLE_PAD), holes: step.free ? (layout?.avoid || []) : holes, bubble: bubbleSize, viewport, margin: 8, gap: 10 })
    : null;
  const caretX = pos && anchor ? Math.max(18, Math.min(bubbleSize.w - 18, anchor.left + anchor.width / 2 - pos.left)) : null;
  const dim = !step.free && !machine.exitAsk;
  const bubbleWidth = step.free ? 360 : 320;

  return createPortal(
    <>
      <div className={`tut-ui${step.free ? ' is-free' : ''}`}>
        {dim && (
          <svg className="tut-dim" width="100%" height="100%" aria-hidden="true">
            <defs>
              <mask id="tut-mask">
                <rect x="0" y="0" width="100%" height="100%" fill="white" />
                {holes.map((r, i) => (
                  <rect key={i} x={r.left} y={r.top} width={r.width} height={r.height} rx="12" ry="12" fill="black" />
                ))}
              </mask>
            </defs>
            <rect x="0" y="0" width="100%" height="100%" fill="currentColor" mask="url(#tut-mask)" />
          </svg>
        )}
        {dim && anchor && (
          <div
            className="tut-ring"
            aria-hidden="true"
            style={{ left: anchor.left - HOLE_PAD, top: anchor.top - HOLE_PAD, width: anchor.width + HOLE_PAD * 2, height: anchor.height + HOLE_PAD * 2 }}
          />
        )}
        <div
          ref={bubbleRef}
          className={`tut-bubble side-${(anchor && pos?.side) || 'none'}${step.free ? ' is-compact' : ''}`}
          role="dialog"
          aria-label={words.title}
          data-tour-step={step.id}
          style={{
            width: `min(${bubbleWidth}px, calc(100vw / var(--zoom, 1) - 16px))`,
            left: pos ? pos.left : 8,
            top: pos ? pos.top : 8,
            visibility: pos ? 'visible' : 'hidden',
            ...(caretX !== null ? { '--caret-x': `${caretX}px` } : {})
          }}
        >
          <div className="tut-bubble-head">
            <span className="tut-progress">{fmt(COPY.progress, { i: Math.min(machine.index + 1, COUNTED), total: COUNTED })}</span>
            <span className="tut-dots" aria-hidden="true">
              {STEPS.slice(0, COUNTED).map((s, i) => <span key={s.id} className={i <= machine.index ? 'on' : ''} />)}
            </span>
          </div>
          <strong className="tut-title">{words.title}</strong>
          <p className="tut-body" aria-live="polite">{body}</p>
          <div className="tut-actions">
            {canBack && (
              <button type="button" className="btn btn-sm btn-ghost" onClick={handleBack}>{COPY.buttons.back}</button>
            )}
            {step.free ? (
              <button type="button" className="btn btn-sm btn-outline tut-skip" onClick={() => setMachine(m => (m ? skipToEnd(m) : m))}>
                {COPY.buttons.skipToEnd}
              </button>
            ) : (
              <button type="button" className="btn btn-sm btn-ghost tut-skip" onClick={() => finish('skipped')}>{COPY.buttons.skip}</button>
            )}
            {nx.show && (
              <button type="button" className="btn btn-sm btn-primary tut-next" disabled={!nx.enabled} onClick={() => setMachine(m => (m ? nextStep(m, snapshot()) : m))}>
                <span>{COPY.buttons.next}</span>
                <ChevronRightIcon size={14} />
              </button>
            )}
          </div>
        </div>
      </div>
      <ConfirmModal
        isOpen={machine.exitAsk}
        title={COPY.exit.title}
        message={COPY.exit.body}
        confirmText={COPY.exit.confirm}
        cancelText={COPY.exit.cancel}
        onConfirm={() => finish('skipped')}
        onCancel={() => setMachine(m => (m ? cancelExit(m) : m))}
      />
    </>,
    document.body
  );
}

// "Practice with guide" in the app menu. Hidden while a game is open, so it never pulls anyone
// out of a room.
export function TutorialMenuItem({ onNavigate }) {
  const { roomData } = useGame();
  const runningNow = useTutorialRunning();
  useLang();
  if (roomData?.id || runningNow) return null;
  return (
    <button type="button" className="app-menu-item" onClick={() => { onNavigate?.(); requestTutorial(); }}>
      <CompassIcon size={18} />
      <span>{translate('tutorial.menuItem')}</span>
      <ChevronRightIcon size={16} className="app-menu-chevron" />
    </button>
  );
}

