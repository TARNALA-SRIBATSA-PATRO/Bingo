import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useSocket } from '../context/SocketContext';
import { useGame } from '../context/GameContext';
import { InfoIcon, AlertIcon } from './Icons';
import { useT } from '../i18n';
import './AnnouncementBanner.css';

const DISMISSED_KEY = 'bingo_announcement_dismissed';
// Routes where the card fills the screen: the banner never takes space there. It shows once as the
// usual short notice instead, and as a bar again once the player is back in the lobby.
const GAME_ROUTES = ['/game', '/board-setup', '/watch'];
const IN_GAME_MS = 5000;

function readDismissed() {
  try { return localStorage.getItem(DISMISSED_KEY) || ''; } catch { return ''; }
}

// The admin's announcement. Fetched once on load, then kept current by the server's
// 'announcement:update' push; no polling. Dismissal is remembered per announcement.
export default function AnnouncementBanner() {
  const { socket } = useSocket() || {};
  const { showNotif } = useGame() || {};
  const { pathname } = useLocation();
  const [announcement, setAnnouncement] = useState(null);
  const [dismissed, setDismissed] = useState(readDismissed);
  const [now, setNow] = useState(() => Date.now());
  const t = useT();
  const [shownInGame, setShownInGame] = useState('');
  const barRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/announcement')
      .then(r => (r.ok ? r.json() : null))
      .then(json => { if (!cancelled && json && json.success) setAnnouncement(json.announcement || null); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!socket) return undefined;
    const onUpdate = (payload) => setAnnouncement(payload?.announcement || null);
    socket.on('announcement:update', onUpdate);
    return () => socket.off('announcement:update', onUpdate);
  }, [socket]);

  // Hide on time without a server round trip.
  const expiresAt = announcement?.expiresAt || null;
  useEffect(() => {
    if (!expiresAt) return undefined;
    const wait = expiresAt - Date.now();
    if (wait <= 0) return undefined;
    const t = setTimeout(() => setNow(Date.now()), Math.min(wait + 100, 2 ** 31 - 1));
    return () => clearTimeout(t);
  }, [expiresAt]);

  const live = Boolean(announcement && announcement.text && (!expiresAt || expiresAt > now) && announcement.id !== dismissed);
  const inGame = GAME_ROUTES.includes(pathname);
  const isAdmin = pathname.startsWith('/sys-admin');

  // In a round: one short notice per announcement, through the shared notice slot.
  useEffect(() => {
    if (!live || !inGame || shownInGame === announcement.id) return;
    setShownInGame(announcement.id);
    showNotif?.(announcement.text, announcement.level === 'warning' ? 'warning' : 'info', IN_GAME_MS);
  }, [live, inGame, announcement, shownInGame, showNotif]);

  const visible = live && !inGame && !isAdmin;

  // Tell viewport-sized pages how tall the bar is, so it never covers their last button.
  useEffect(() => {
    const root = document.documentElement;
    const el = barRef.current;
    if (!visible || !el) return undefined;
    const set = () => root.style.setProperty('--announcement-h', `${el.offsetHeight}px`);
    set();
    root.classList.add('has-announcement');
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(set) : null;
    ro?.observe(el);
    return () => {
      ro?.disconnect();
      root.classList.remove('has-announcement');
      root.style.removeProperty('--announcement-h');
    };
  }, [visible]);

  if (!visible) return null;

  const dismiss = () => {
    try { localStorage.setItem(DISMISSED_KEY, announcement.id); } catch {}
    setDismissed(announcement.id);
  };
  const Icon = announcement.level === 'warning' ? AlertIcon : InfoIcon;

  return (
    <div ref={barRef} className={`announcement-bar ${announcement.level === 'warning' ? 'warning' : 'info'}`} role="status" aria-live="polite">
      <Icon size={16} />
      <span className="announcement-text">{announcement.text}</span>
      <button type="button" className="announcement-close" onClick={dismiss} aria-label={t('announce.dismiss')} title={t('common.dismiss')}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <line x1="6" y1="6" x2="18" y2="18" />
          <line x1="18" y1="6" x2="6" y2="18" />
        </svg>
      </button>
    </div>
  );
}
