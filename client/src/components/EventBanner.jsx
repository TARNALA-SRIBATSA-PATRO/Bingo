import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useSocket } from '../context/SocketContext';
import {
  useSeasonalEvent, refreshEvent, setCurrentEvent, festivalTheme, EVENT_CHANGE
} from '../utils/seasonalEvent';
import { queueProgressNotice } from '../utils/progressNotices';
import { t, useT } from '../i18n';
import { Medallion } from '../pages/RoomObjects';
import './EventBanner.css';

const DISMISSED_KEY = 'bingo_event_bar_dismissed';
// The bar only shows on the home and how-to pages. The lobby has its own Event row, and on the
// card screens the event only speaks through the shared short notice (progress, reward).
const BAR_ROUTES = ['/', '/how-to-play'];
const GAME_ROUTES = ['/game', '/board-setup', '/watch'];
const PROGRESS_TOAST_DELAY_MS = 2500; // after the round's own result notices

function readDismissed() {
  try { return localStorage.getItem(DISMISSED_KEY) || ''; } catch { return ''; }
}

export function EventSwatch({ themeId, className = '' }) {
  return (
    <span className={`ct-swatch event-swatch ${themeId} ${className}`} aria-hidden="true">
      {[0, 1, 2, 3, 4, 5].map(i => <span key={i} className={i === 1 || i === 3 ? 'on' : ''} />)}
    </span>
  );
}

// The running festival event: loads it (cached, see utils/seasonalEvent.js), follows the server's
// 'event:update', shows a slim bar on the home page, and short notices for goal progress.
// Mounted once in App.jsx, just above AnnouncementBanner; both bars stack, never overlap.
export default function EventBanner() {
  useT();
  const { socket } = useSocket() || {};
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { event, progress } = useSeasonalEvent();
  const [dismissed, setDismissed] = useState(readDismissed);
  const barRef = useRef(null);

  useEffect(() => { refreshEvent(); }, []);

  useEffect(() => {
    if (!socket) return undefined;
    const onUpdate = (payload) => setCurrentEvent(payload ? payload.event || null : null);
    // A broadcast missed while offline: check again on reconnect (at most every five minutes).
    const onConnect = () => refreshEvent();
    socket.on('event:update', onUpdate);
    socket.on('connect', onConnect);
    return () => {
      socket.off('event:update', onUpdate);
      socket.off('connect', onConnect);
    };
  }, [socket]);

  // Goal reached: one notice, wherever the player is.
  useEffect(() => {
    const onChange = (e) => {
      if (!e.detail || !e.detail.rewarded) return;
      const theme = festivalTheme(e.detail.themeId);
      queueProgressNotice(t('event.bar.goal', { theme: theme ? theme.label : t('event.bar.festival') }), { type: 'success', ms: 5000, delay: PROGRESS_TOAST_DELAY_MS });
    };
    window.addEventListener(EVENT_CHANGE, onChange);
    return () => window.removeEventListener(EVENT_CHANGE, onChange);
  }, []);

  // Progress after a finished round on the card screens: "Christmas Cup: 3 of 5 wins".
  const inGame = GAME_ROUTES.includes(pathname);
  const lastCount = useRef(null);
  const eventId = event ? event.id : null;
  const count = progress ? progress.count : null;
  const done = Boolean(progress && progress.done);
  useEffect(() => {
    const prev = lastCount.current;
    lastCount.current = eventId ? `${eventId}:${count}` : null;
    if (!eventId || !inGame || done || prev === null || prev === lastCount.current) return undefined;
    if (!prev.startsWith(`${eventId}:`) || Number(prev.split(':').pop()) >= count) return undefined;
    const label = `${event.name}: ${progress.label}`;
    queueProgressNotice(label, { type: 'info', ms: 3500, delay: PROGRESS_TOAST_DELAY_MS, buzz: false });
    return undefined;
  }, [eventId, count, done, inGame]); // eslint-disable-line react-hooks/exhaustive-deps

  const visible = Boolean(event) && BAR_ROUTES.includes(pathname) && dismissed !== event.id;

  // Tell viewport-sized pages how tall the bar is (see EventBanner.css), like AnnouncementBanner.
  useEffect(() => {
    const root = document.documentElement;
    const el = barRef.current;
    if (!visible || !el) return undefined;
    const set = () => root.style.setProperty('--event-bar-h', `${el.offsetHeight}px`);
    set();
    root.classList.add('has-event-bar');
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(set) : null;
    ro?.observe(el);
    return () => {
      ro?.disconnect();
      root.classList.remove('has-event-bar');
      root.style.removeProperty('--event-bar-h');
    };
  }, [visible]);

  if (!visible) return null;

  const dismiss = () => {
    try { localStorage.setItem(DISMISSED_KEY, event.id); } catch {}
    setDismissed(event.id);
  };

  return (
    <div ref={barRef} className="event-bar" role="region" aria-label={t('event.bar.label')}>
      <button type="button" className="event-bar-main" onClick={() => navigate('/lobby')} title={event.copy.banner}>
        <Medallion size={26} className="event-bar-medal" />
        <span className="event-bar-text">
          <strong className="event-bar-name">{event.name}</strong>
          <span className="event-bar-copy">{event.copy.banner}</span>
        </span>
        <span className={`tag ${done ? 'tag-ok' : 'tag-brass'} event-bar-progress`}>
          {done ? t('event.goalReached') : progress.label}
        </span>
      </button>
      <button type="button" className="event-bar-close" onClick={dismiss} aria-label={t('event.bar.hide')} title={t('event.bar.hideShort')}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <line x1="6" y1="6" x2="18" y2="18" />
          <line x1="18" y1="6" x2="6" y2="18" />
        </svg>
      </button>
    </div>
  );
}
