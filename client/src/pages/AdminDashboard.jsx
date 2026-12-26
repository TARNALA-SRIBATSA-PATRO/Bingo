import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { getOrCreateSecretUserId } from '../services/analytics';
import { getDeferredInstallPrompt, clearDeferredInstallPrompt } from '../components/InstallPwaButton';
import { useSocket } from '../context/SocketContext';
import AdminSeasonalEventsCard from '../components/AdminSeasonalEventsCard';
import { t as tI18n } from '../i18n';
import { gameName } from '../play/catalog';
import './AdminDashboard.css';

// SVG Icons
const LockIcon = ({ size = 20, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
  </svg>
);

const ClockIcon = ({ size = 20, color = "#f59e0b" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10" />
    <polyline points="12 6 12 12 16 14" />
  </svg>
);

const UsersIcon = ({ size = 20, color = "#6366f1" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
    <circle cx="9" cy="7" r="4" />
    <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
    <path d="M16 3.13a4 4 0 0 1 0 7.75" />
  </svg>
);

const DownloadIcon = ({ size = 20, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <polyline points="7 10 12 15 17 10" />
    <line x1="12" y1="15" x2="12" y2="3" />
  </svg>
);

const UploadIcon = ({ size = 20, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <polyline points="17 8 12 3 7 8" />
    <line x1="12" y1="3" x2="12" y2="15" />
  </svg>
);

const LogoutIcon = ({ size = 20, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
    <polyline points="16 17 21 12 16 7" />
    <line x1="21" y1="12" x2="9" y2="12" />
  </svg>
);

const TrashIcon = ({ size = 16, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="3 6 5 6 21 6" />
    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
  </svg>
);

const EditIcon = ({ size = 16, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
  </svg>
);

const BellIcon = ({ size = 20, color = "#f59e0b" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
    <path d="M13.73 21a2 2 0 0 1-3.46 0" />
  </svg>
);

const BotIcon = ({ size = 20, color = "#ec4899" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="11" width="18" height="10" rx="2" />
    <circle cx="12" cy="5" r="2" />
    <path d="M12 7v4" />
    <line x1="8" y1="16" x2="8" y2="16" />
    <line x1="16" y1="16" x2="16" y2="16" />
  </svg>
);

const TrophyIcon = ({ size = 20, color = "#eab308" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
    <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
    <path d="M4 22h16" />
    <path d="M10 14.66V17c0 .55-.45 1-1 1H8v4h8v-4h-1c-.55 0-1-.45-1-1v-2.34" />
    <path d="M4 4h16v7a8 8 0 0 1-16 0V4z" />
  </svg>
);

const RefreshIcon = ({ size = 16, className = "" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67" />
  </svg>
);

const SparklesIcon = ({ size = 16, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 3v3m0 12v3m9-9h-3M6 12H3m15.364-6.364l-2.121 2.121M7.757 16.243l-2.121 2.121m12.728 0l-2.121-2.121M7.757 7.757L5.636 5.636" />
  </svg>
);

const SettingsIcon = ({ size = 16, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
  </svg>
);

const CloseIcon = ({ size = 16, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <line x1="18" y1="6" x2="6" y2="18" />
    <line x1="6" y1="6" x2="18" y2="18" />
  </svg>
);

const EyeIcon = ({ size = 18, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);

const EyeOffIcon = ({ size = 18, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
    <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
    <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
    <line x1="1" y1="1" x2="23" y2="23" />
  </svg>
);

const InstallIcon = ({ size = 18, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="5" y="2" width="14" height="20" rx="2" ry="2" />
    <line x1="12" y1="7" x2="12" y2="14" />
    <polyline points="9 11 12 14 15 11" />
    <line x1="10" y1="18" x2="14" y2="18" />
  </svg>
);

// Password input with an inline show / hide toggle button
function PasswordField({ value, onChange, placeholder, disabled, required, autoFocus, autoComplete }) {
  const [isVisible, setIsVisible] = useState(false);
  return (
    <div className="admin-input-wrapper admin-input-has-toggle">
      <input
        type={isVisible ? 'text' : 'password'}
        className="admin-input"
        placeholder={placeholder}
        aria-label={placeholder || 'Password'}
        value={value}
        onChange={onChange}
        disabled={disabled}
        required={required}
        autoFocus={autoFocus}
        autoComplete={autoComplete}
      />
      <button
        type="button"
        className="admin-pw-toggle"
        onClick={() => setIsVisible((prev) => !prev)}
        aria-label={isVisible ? 'Hide password' : 'Show password'}
        title={isVisible ? 'Hide password' : 'Show password'}
        disabled={disabled}
      >
        {isVisible ? <EyeOffIcon size={18} /> : <EyeIcon size={18} />}
      </button>
    </div>
  );
}

function isRunningStandalone() {
  try {
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      window.navigator.standalone === true
    );
  } catch {
    return false;
  }
}

// Current 0-23 hour in Indian Standard Time (Asia/Kolkata), as a 2-digit string
function getCurrentHourIST() {
  try {
    const formatted = new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      hour12: false
    }).format(new Date());
    const hour = parseInt(formatted, 10);
    // Some engines return "24" for midnight; normalise to 00
    if (!Number.isFinite(hour) || hour >= 24 || hour < 0) return '00';
    return String(hour).padStart(2, '0');
  } catch {
    return '00';
  }
}

function formatDuration(seconds) {
  if (!seconds || seconds <= 0) return '0s';
  if (seconds < 60) return `${seconds}s`;
  const mins = Math.floor(seconds / 60);
  const remainingSecs = seconds % 60;
  if (mins < 60) {
    return remainingSecs > 0 ? `${mins}m ${remainingSecs}s` : `${mins}m`;
  }
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hrs}h ${remMins}m` : `${hrs}h`;
}

// Collapsible message content helper (shows preview up to limit, then collapses with toggle)
function CollapsibleMessage({ text, limit = 65 }) {
  const [isExpanded, setIsExpanded] = useState(false);
  if (!text) return null;
  if (text.length <= limit) {
    return <span>{text}</span>;
  }

  return (
    <div style={{ wordBreak: 'break-word', lineHeight: 1.45 }}>
      <span>{isExpanded ? text : `${text.slice(0, limit)}... `}</span>
      <button
        type="button"
        onClick={() => setIsExpanded(!isExpanded)}
        style={{
          background: 'rgba(99, 102, 241, 0.18)',
          border: '1px solid rgba(129, 140, 248, 0.35)',
          color: '#a5b4fc',
          cursor: 'pointer',
          padding: '1px 6px',
          borderRadius: '4px',
          fontSize: '0.72rem',
          fontWeight: 600,
          display: 'inline-block',
          marginLeft: '4px',
          transition: 'all 0.15s ease'
        }}
        title={isExpanded ? 'Collapse content' : 'Expand full content'}
      >
        {isExpanded ? 'Collapse ▲' : 'More ▼'}
      </button>
    </div>
  );
}

// ==========================================================================
// Operations sections: health, live rooms, event log, funnel, game balance
// ==========================================================================

const DASHBOARD_BUILD_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.0.0';
const OPS_REFRESH_MS = 15000;
const IST_TZ = 'Asia/Kolkata';

const istClockFmt = new Intl.DateTimeFormat('en-IN', { timeZone: IST_TZ, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
const istShortFmt = new Intl.DateTimeFormat('en-IN', { timeZone: IST_TZ, day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const istFullFmt = new Intl.DateTimeFormat('en-IN', { timeZone: IST_TZ, day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
const istDayFmt = new Intl.DateTimeFormat('en-IN', { timeZone: IST_TZ, day: '2-digit', month: 'short' });

function toDate(value) {
  if (value === null || value === undefined || value === '') return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

// IST HH:MM:SS
function fmtIstClock(value) {
  const d = toDate(value);
  return d ? istClockFmt.format(d) : '--';
}

// IST "20 Nov, 14:05"
function fmtIstShort(value) {
  const d = toDate(value);
  return d ? `${istShortFmt.format(d)} IST` : '--';
}

// IST "20 Nov 2026, 14:05:33"
function fmtIstFull(value) {
  const d = toDate(value);
  return d ? `${istFullFmt.format(d)} IST` : '--';
}

// "20 Nov" for a YYYY-MM-DD date string (treated as an IST calendar day)
function fmtIstDay(value) {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const d = new Date(`${value}T12:00:00+05:30`);
    return Number.isNaN(d.getTime()) ? value : istDayFmt.format(d);
  }
  const d = toDate(value);
  return d ? istDayFmt.format(d) : '--';
}

// 3725 -> "1h 2m", 125 -> "2m 5s", 40 -> "40s"
function fmtDuration(totalSec) {
  const sec = Math.max(0, Math.floor(Number(totalSec) || 0));
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

// 95 -> "1:35"
function fmtMinSec(totalSec) {
  const sec = Math.max(0, Math.round(Number(totalSec) || 0));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

// "just now", "40 s ago", "5 min ago", "3 h ago"
function fmtAgo(value, now = Date.now()) {
  const d = toDate(value);
  if (!d) return 'never';
  const diff = Math.max(0, Math.floor((now - d.getTime()) / 1000));
  if (diff < 5) return 'just now';
  if (diff < 60) return `${diff} s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} h ago`;
  return `${Math.floor(diff / 86400)} d ago`;
}

function secondsSince(value, now = Date.now()) {
  const d = toDate(value);
  if (!d) return null;
  return Math.max(0, Math.floor((now - d.getTime()) / 1000));
}

// Ratios may arrive as a fraction (0..1) or a percentage (0..100); null means "not enough data".
function fmtRatio(value, digits = 0) {
  if (value === null || value === undefined || value === '' || Number.isNaN(Number(value))) return 'n/a';
  const n = Number(value);
  const pctValue = n <= 1 ? n * 100 : n;
  return `${pctValue.toFixed(digits)}%`;
}

// Indian digit grouping (1,23,456) with a fixed number of decimals.
function fmtNum(value, digits = 0) {
  if (value === null || value === undefined || value === '' || Number.isNaN(Number(value))) return '--';
  return Number(value).toLocaleString('en-IN', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

// Polls an admin endpoint every OPS_REFRESH_MS while the tab is visible; pauses when asked.
function useAdminPoll(path, token, { paused = false, onUnauthorized } = {}) {
  const [data, setData] = useState(null);
  const [status, setStatus] = useState('loading'); // loading | ok | stale | unavailable
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [fetchedAt, setFetchedAt] = useState(0);
  const inFlightRef = useRef(false);
  const mountedRef = useRef(true);
  const hasDataRef = useRef(false);
  const onUnauthorizedRef = useRef(onUnauthorized);

  useEffect(() => {
    onUnauthorizedRef.current = onUnauthorized;
  }, [onUnauthorized]);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const refresh = useCallback(async () => {
    if (!token || inFlightRef.current) return;
    inFlightRef.current = true;
    setIsRefreshing(true);
    try {
      const res = await fetch(path, { headers: { 'x-admin-token': token } });
      if (!mountedRef.current) return;
      if (res.status === 401) {
        onUnauthorizedRef.current?.();
        return;
      }
      // A missing route answers 404, or 200 with the app's HTML shell: both mean "not available yet".
      const isJson = (res.headers.get('content-type') || '').includes('application/json');
      if (!res.ok || !isJson) {
        setStatus(hasDataRef.current ? 'stale' : 'unavailable');
        return;
      }
      const json = await res.json();
      if (!mountedRef.current) return;
      if (!json || json.success === false) {
        setStatus(hasDataRef.current ? 'stale' : 'unavailable');
        return;
      }
      hasDataRef.current = true;
      setData(json);
      setStatus('ok');
      setFetchedAt(Date.now());
    } catch {
      if (mountedRef.current) setStatus(hasDataRef.current ? 'stale' : 'unavailable');
    } finally {
      inFlightRef.current = false;
      if (mountedRef.current) setIsRefreshing(false);
    }
  }, [path, token]);

  // First load and whenever the path changes (deferred so the effect itself does not set state)
  useEffect(() => {
    if (!token) return;
    const timer = setTimeout(refresh, 0);
    return () => clearTimeout(timer);
  }, [token, refresh]);

  // Auto refresh while visible and not paused
  useEffect(() => {
    if (!token || paused) return;
    let timer = null;
    const stop = () => {
      if (timer !== null) {
        clearInterval(timer);
        timer = null;
      }
    };
    const start = () => {
      if (timer === null && !document.hidden) timer = setInterval(refresh, OPS_REFRESH_MS);
    };
    const onVisibility = () => {
      if (document.hidden) {
        stop();
      } else {
        refresh();
        start();
      }
    };
    start();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [token, paused, refresh]);

  return { data, status, isRefreshing, fetchedAt, refresh };
}

const CrownIcon = ({ size = 12, color = '#facc15' }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={color} stroke="none" aria-hidden="true">
    <path d="M3 18h18l-1.5-10-5 4L12 5l-2.5 7-5-4L3 18zm0 2h18v1H3v-1z" />
  </svg>
);

function OpsCardHeader({ title, subtitle, chip, onRefresh, isRefreshing, status, fetchedAt, paused }) {
  const stamp = status === 'unavailable'
    ? 'Not available yet'
    : (fetchedAt ? `${paused ? 'Paused, last' : 'Updated'} ${fmtIstClock(fetchedAt)}` : 'Loading');
  return (
    <div className="admin-chart-header admin-ops-header">
      <div style={{ minWidth: 0 }}>
        <h3 style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <span>{title}</span>
          {chip !== undefined && chip !== null && <span className="admin-peak-chip">{chip}</span>}
        </h3>
        {subtitle && (
          <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: '#94a3b8' }}>{subtitle}</p>
        )}
      </div>
      <div className="admin-ops-header-right">
        <span className={`admin-ops-stamp ${status === 'stale' ? 'stale' : ''}`}>
          {status === 'stale' ? `Could not refresh, showing ${fmtIstClock(fetchedAt)}` : stamp}
        </span>
        <button
          type="button"
          onClick={onRefresh}
          disabled={isRefreshing}
          className="admin-icon-btn admin-refresh-btn"
          title={`Refresh ${title.toLowerCase()}`}
          aria-label={`Refresh ${title.toLowerCase()}`}
        >
          <RefreshIcon size={16} className={isRefreshing ? 'admin-spin' : ''} />
        </button>
      </div>
    </div>
  );
}

function OpsEmpty({ status, children }) {
  if (status === 'loading') return <div className="admin-ops-empty">Loading...</div>;
  if (status === 'unavailable') return <div className="admin-ops-empty">Not available yet</div>;
  return <div className="admin-ops-empty">{children}</div>;
}

function OpsTile({ label, value, sub, tone, title }) {
  return (
    <div className={`admin-ops-tile ${tone || ''}`} title={title}>
      <span className="admin-ops-tile-label">{label}</span>
      <div className="admin-ops-tile-value">{value}</div>
      {sub !== undefined && sub !== null && <span className="admin-ops-tile-sub">{sub}</span>}
    </div>
  );
}

// A. Health strip
function AdminHealthStrip({ token, onUnauthorized }) {
  const { data, status, isRefreshing, fetchedAt, refresh } = useAdminPoll('/api/admin/health', token, { onUnauthorized });
  const h = data || null;
  const now = fetchedAt;
  const servedVersion = h?.version || '--';
  const versionDiffers = Boolean(h?.version) && h.version !== DASHBOARD_BUILD_VERSION;
  const lag = Number(h?.eventLoopLagMs);
  const lagTone = Number.isNaN(lag) ? '' : lag > 300 ? 'bad' : lag > 100 ? 'warn' : '';
  const storeOk = Boolean(h?.db?.connected) && h?.db?.lastFlushOk !== false;
  const rssMb = h?.memory?.rssMb;
  const heapMb = h?.memory?.heapUsedMb;

  return (
    <div className="admin-chart-card admin-ops-card">
      <OpsCardHeader
        title="Server Health"
        subtitle="Live process and store status, refreshed every 15 seconds"
        onRefresh={refresh}
        isRefreshing={isRefreshing}
        status={status}
        fetchedAt={fetchedAt}
      />
      {!h ? (
        <OpsEmpty status={status} />
      ) : (
        <div className="admin-ops-tiles">
          <OpsTile
            label="Version"
            value={servedVersion}
            tone={versionDiffers ? 'warn' : ''}
            sub={versionDiffers ? `build ${DASHBOARD_BUILD_VERSION}, deploy pending` : `build ${DASHBOARD_BUILD_VERSION}${h.node ? `, node ${h.node}` : ''}`}
            title={h.node ? `Node ${h.node}` : undefined}
          />
          <OpsTile
            label="Up since"
            value={fmtIstShort(h.startedAt).replace(/ IST$/, '')}
            sub={`IST, up ${fmtDuration(h.uptimeSec)}`}
            title={fmtIstFull(h.startedAt)}
          />
          <OpsTile label="Sockets" value={fmtNum(h.sockets)} sub="connected" />
          <OpsTile
            label="Rooms"
            value={`${fmtNum(h.roomsPlaying)}/${fmtNum(h.rooms)}`}
            sub="playing / total"
          />
          <OpsTile
            label="Memory"
            value={rssMb !== undefined && rssMb !== null ? `${fmtNum(rssMb)} MB` : '--'}
            sub={heapMb !== undefined && heapMb !== null ? `heap ${fmtNum(heapMb)} MB` : 'rss'}
          />
          <OpsTile
            label="Loop lag"
            value={Number.isNaN(lag) ? '--' : `${fmtNum(lag)} ms`}
            tone={lagTone}
            sub={lagTone === 'bad' ? 'event loop blocked' : lagTone === 'warn' ? 'getting slow' : 'event loop'}
          />
          <OpsTile
            label="Store"
            tone={storeOk ? 'good' : 'bad'}
            value={(
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                <span className={`admin-ops-dot ${storeOk ? 'green' : 'red'}`} aria-hidden="true" />
                <span>{h.db?.mode || 'unknown'}</span>
              </span>
            )}
            sub={h.db?.lastFlushAt
              ? `flushed ${fmtAgo(h.db.lastFlushAt, now)}${h.db?.lastFlushOk === false ? ', last flush failed' : ''}`
              : (h.db?.connected ? 'not flushed yet' : 'not connected')}
            title={h.db?.lastFlushAt ? fmtIstFull(h.db.lastFlushAt) : undefined}
          />
          <OpsTile
            label="Last snapshot"
            value={h.lastSnapshotAt ? fmtAgo(h.lastSnapshotAt, now) : 'none yet'}
            sub={`${fmtNum(h.eventsBuffered)} events buffered`}
            title={h.lastSnapshotAt ? fmtIstFull(h.lastSnapshotAt) : undefined}
          />
        </div>
      )}
    </div>
  );
}

// B. Live rooms
function AdminLiveRooms({ token, onUnauthorized }) {
  const { data, status, isRefreshing, fetchedAt, refresh } = useAdminPoll('/api/admin/rooms', token, { onUnauthorized });
  const rooms = Array.isArray(data?.rooms) ? data.rooms : [];
  const [now, setNow] = useState(() => Date.now());
  const [messageRoomId, setMessageRoomId] = useState(null);
  const [messageText, setMessageText] = useState('');
  const [busyRoomId, setBusyRoomId] = useState(null);
  const [feedback, setFeedback] = useState(null); // { roomId, type, text }

  // Tick the idle / away counters once a second while rooms are open
  useEffect(() => {
    if (rooms.length === 0) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [rooms.length]);

  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(null), 5000);
    return () => clearTimeout(timer);
  }, [feedback]);

  const postRoomAction = useCallback(async (roomId, action, body) => {
    setBusyRoomId(roomId);
    try {
      const res = await fetch(`/api/admin/rooms/${encodeURIComponent(roomId)}/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-token': token },
        body: JSON.stringify(body || {})
      });
      if (res.status === 401) {
        onUnauthorized?.();
        return false;
      }
      let json = null;
      try { json = await res.json(); } catch {}
      if (!res.ok || (json && json.success === false)) {
        setFeedback({ roomId, type: 'error', text: json?.error || json?.message || `Could not ${action} room ${roomId}.` });
        return false;
      }
      return true;
    } catch {
      setFeedback({ roomId, type: 'error', text: `Network error while trying to ${action} room ${roomId}.` });
      return false;
    } finally {
      setBusyRoomId(null);
    }
  }, [token, onUnauthorized]);

  const sendMessage = async (roomId) => {
    const text = messageText.trim().slice(0, 160);
    if (!text) return;
    const ok = await postRoomAction(roomId, 'message', { text });
    if (ok) {
      setFeedback({ roomId, type: 'success', text: `Message sent to room ${roomId}.` });
      setMessageRoomId(null);
      setMessageText('');
    }
  };

  const closeRoom = async (roomId) => {
    if (!window.confirm(`Close room ${roomId}? Everyone in it will be sent back to the lobby.`)) return;
    const ok = await postRoomAction(roomId, 'close');
    if (ok) {
      setFeedback({ roomId, type: 'success', text: `Room ${roomId} closed.` });
      if (messageRoomId === roomId) setMessageRoomId(null);
      refresh();
    }
  };

  const statusClass = (s) => {
    if (s === 'playing') return 'admin-metric-chip playing';
    if (s === 'finished') return 'admin-metric-chip finished';
    return 'admin-metric-chip active';
  };

  return (
    <div className="admin-chart-card admin-ops-card">
      <OpsCardHeader
        title="Live Rooms"
        chip={status === 'ok' || status === 'stale' ? `${rooms.length} open` : null}
        subtitle="Multiplayer rooms on the server right now"
        onRefresh={refresh}
        isRefreshing={isRefreshing}
        status={status}
        fetchedAt={fetchedAt}
      />
      {feedback && (
        <div className={`admin-push-status ${feedback.type}`} style={{ marginTop: 0 }}>{feedback.text}</div>
      )}
      {status === 'loading' || status === 'unavailable' ? (
        <OpsEmpty status={status} />
      ) : rooms.length === 0 ? (
        <OpsEmpty status={status}>No rooms open right now.</OpsEmpty>
      ) : (
        <div className="admin-table-wrapper admin-ops-rooms-wrapper" style={{ marginTop: 0 }}>
          <table className="admin-table admin-ops-rooms-table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Status</th>
                <th>Round</th>
                <th>Players</th>
                <th>Calls</th>
                <th>Idle</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rooms.map((room) => {
                const idle = secondsSince(room.lastActivityAt, now);
                const players = Array.isArray(room.players) ? room.players : [];
                const isMessaging = messageRoomId === room.id;
                const busy = busyRoomId === room.id;
                return (
                  <React.Fragment key={room.id}>
                    <tr>
                      <td>
                        <span style={{ fontFamily: 'monospace', fontWeight: 700, color: '#f8fafc', letterSpacing: '1px' }}>{room.id}</span>
                        {room.version !== undefined && (
                          <div style={{ fontSize: '0.72rem', color: '#64748b' }} title={fmtIstFull(room.createdAt)}>
                            v{room.version}, made {fmtIstClock(room.createdAt)}
                          </div>
                        )}
                      </td>
                      <td><span className={statusClass(room.status)}>{room.status || 'unknown'}</span></td>
                      <td>{room.round ?? '--'}</td>
                      <td>
                        <div className="admin-ops-players">
                          {players.length === 0 && <span style={{ color: '#64748b' }}>empty</span>}
                          {players.map((p, idx) => {
                            const away = p.awaySince ? secondsSince(p.awaySince, now) : null;
                            return (
                              <span key={`${room.id}-${p.name}-${idx}`} className={`admin-ops-player ${p.isTurn ? 'turn' : ''}`} title={p.isCreator ? `${p.name} (host)` : p.name}>
                                <span className={`admin-ops-dot ${p.connected ? 'green' : 'grey'}`} aria-hidden="true" />
                                {p.isCreator && <CrownIcon />}
                                <span className="admin-ops-player-name">{p.name}</span>
                                {room.status === 'playing' && (
                                  <span className="admin-ops-player-meta">lines {p.lines ?? 0}</span>
                                )}
                                {room.status === 'filling' && (
                                  <span className="admin-ops-player-meta">{p.ready ? 'ready' : 'not ready'}</span>
                                )}
                                {away !== null && (
                                  <span className="admin-ops-player-meta away">away {away}s</span>
                                )}
                              </span>
                            );
                          })}
                        </div>
                        {room.creatorName && (
                          <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '4px' }}>host {room.creatorName}, {room.playerCount ?? players.length} seated</div>
                        )}
                      </td>
                      <td>{room.calledCount ?? 0}</td>
                      <td title={fmtIstFull(room.lastActivityAt)}>
                        {idle === null ? '--' : idle < 60 ? `${idle}s` : fmtDuration(idle)}
                      </td>
                      <td>
                        <div className="admin-ops-actions">
                          <button
                            type="button"
                            className="admin-icon-btn admin-ops-btn"
                            disabled={busy || (room.status === 'finished' && players.length === 0)}
                            onClick={() => {
                              if (isMessaging) {
                                setMessageRoomId(null);
                              } else {
                                setMessageRoomId(room.id);
                                setMessageText('');
                              }
                            }}
                          >
                            {isMessaging ? 'Cancel' : 'Message'}
                          </button>
                          <button
                            type="button"
                            className="admin-icon-btn admin-ops-btn admin-danger"
                            disabled={busy}
                            onClick={() => closeRoom(room.id)}
                          >
                            Close
                          </button>
                        </div>
                      </td>
                    </tr>
                    {isMessaging && (
                      <tr className="admin-ops-message-row">
                        <td colSpan={7}>
                          <form
                            className="admin-ops-message-form"
                            onSubmit={(e) => {
                              e.preventDefault();
                              sendMessage(room.id);
                            }}
                          >
                            <input
                              type="text"
                              className="admin-input"
                              value={messageText}
                              maxLength={160}
                              autoFocus
                              placeholder={`Message to everyone in room ${room.id}`}
                              onChange={(e) => setMessageText(e.target.value.slice(0, 160))}
                            />
                            <span className="admin-ops-counter">{messageText.length}/160</span>
                            <button
                              type="submit"
                              className="admin-icon-btn admin-ops-btn admin-ops-btn-primary"
                              disabled={busy || messageText.trim().length === 0}
                            >
                              {busy ? 'Sending' : 'Send'}
                            </button>
                          </form>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// C. Event log
const EVENT_LEVELS = ['all', 'info', 'warn', 'error'];

function AdminEventLog({ token, onUnauthorized }) {
  const [queryInput, setQueryInput] = useState('');
  const [query, setQuery] = useState('');
  const [level, setLevel] = useState('all');
  const [expandedId, setExpandedId] = useState(null);
  const [searchFocused, setSearchFocused] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setQuery(queryInput.trim()), 300);
    return () => clearTimeout(timer);
  }, [queryInput]);

  const path = `/api/admin/events?limit=300&q=${encodeURIComponent(query)}&level=${level === 'all' ? '' : level}`;
  const paused = expandedId !== null || searchFocused;
  const { data, status, isRefreshing, fetchedAt, refresh } = useAdminPoll(path, token, { paused, onUnauthorized });
  const events = useMemo(() => (Array.isArray(data?.events) ? data.events.slice(0, 300) : []), [data]);

  const levelDot = (lvl) => {
    if (lvl === 'error') return 'red';
    if (lvl === 'warn') return 'amber';
    if (lvl === 'info') return 'blue';
    return 'grey';
  };

  return (
    <div className="admin-chart-card admin-ops-card">
      <OpsCardHeader
        title="Event Log"
        chip={status === 'ok' || status === 'stale' ? `${events.length} shown` : null}
        subtitle="Newest first. Click a row to see its details. Refresh pauses while you search or read one."
        onRefresh={refresh}
        isRefreshing={isRefreshing}
        status={status}
        fetchedAt={fetchedAt}
        paused={paused}
      />
      <div className="admin-ops-toolbar">
        <input
          type="search"
          className="admin-input admin-ops-search"
          placeholder="Search message, type or room code"
          value={queryInput}
          onChange={(e) => setQueryInput(e.target.value)}
          onFocus={() => setSearchFocused(true)}
          onBlur={() => setSearchFocused(false)}
          aria-label="Search events"
        />
        <div className="admin-range-pills" style={{ margin: 0 }}>
          {EVENT_LEVELS.map((lvl) => (
            <button
              key={lvl}
              type="button"
              className={`admin-range-pill ${level === lvl ? 'active' : ''}`}
              onClick={() => { setLevel(lvl); setExpandedId(null); }}
            >
              {lvl}
            </button>
          ))}
        </div>
      </div>
      {status === 'loading' || status === 'unavailable' ? (
        <OpsEmpty status={status} />
      ) : events.length === 0 ? (
        <OpsEmpty status={status}>No events match.</OpsEmpty>
      ) : (
        <div className="admin-ops-events" role="list">
          {events.map((ev, idx) => {
            const key = ev.id ?? `${ev.at}-${idx}`;
            const isOpen = expandedId === key;
            const hasMeta = ev.meta !== undefined && ev.meta !== null && !(typeof ev.meta === 'object' && Object.keys(ev.meta).length === 0);
            return (
              <div key={key} className={`admin-ops-event ${isOpen ? 'open' : ''}`} role="listitem">
                <button
                  type="button"
                  className="admin-ops-event-row"
                  onClick={() => setExpandedId(isOpen ? null : key)}
                  aria-expanded={isOpen}
                  title={fmtIstFull(ev.at)}
                >
                  <span className="admin-ops-event-time">{fmtIstClock(ev.at)}</span>
                  <span className={`admin-ops-dot ${levelDot(ev.level)}`} aria-label={ev.level || 'event'} />
                  <span className="admin-metric-chip admin-ops-event-type">{ev.type || 'event'}</span>
                  <span className="admin-ops-event-message">{ev.message || ''}</span>
                  {ev.roomId && <span className="admin-metric-chip active admin-ops-event-room">{ev.roomId}</span>}
                </button>
                {isOpen && (
                  <div className="admin-ops-event-meta">
                    <div style={{ fontSize: '0.74rem', color: '#64748b', marginBottom: '6px' }}>
                      {fmtIstFull(ev.at)}{ev.level ? `, ${ev.level}` : ''}{ev.id !== undefined ? `, id ${ev.id}` : ''}
                    </div>
                    {hasMeta ? (
                      <pre>{JSON.stringify(ev.meta, null, 2)}</pre>
                    ) : (
                      <span style={{ color: '#64748b', fontSize: '0.8rem' }}>No extra details.</span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// S. Support inbox (player messages sent from the app's Support dialog)
const SUPPORT_FILTERS = [
  { key: 'open', label: 'Open' },
  { key: 'unread', label: 'Unread' },
  { key: 'resolved', label: 'Resolved' },
  { key: 'reports', label: 'Reports' },
  { key: 'all', label: 'All' }
];
const SUPPORT_TOPIC_LABELS = { bug: 'Bug', feedback: 'Feedback', question: 'Question', other: 'Other', report: 'Report' };

function supportUrlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; ++i) out[i] = raw.charCodeAt(i);
  return out;
}

// The service worker is registered by main.jsx; in dev it may be missing, so never wait forever.
async function getSupportSwRegistration() {
  if (!('serviceWorker' in navigator)) return null;
  try {
    const existing = await navigator.serviceWorker.getRegistration();
    if (existing) return existing;
    return await Promise.race([
      navigator.serviceWorker.ready,
      new Promise(resolve => setTimeout(() => resolve(null), 4000))
    ]);
  } catch {
    return null;
  }
}

function supportBrowserLabel(ua) {
  const s = String(ua || '');
  const os = /Android/i.test(s) ? 'Android' : /iPhone|iPad|iPod/i.test(s) ? 'iOS' : /Windows/i.test(s) ? 'Windows' : /Mac OS X|Macintosh/i.test(s) ? 'macOS' : /Linux/i.test(s) ? 'Linux' : '';
  const br = /Edg\//.test(s) ? 'Edge' : /SamsungBrowser/.test(s) ? 'Samsung' : /Firefox\//.test(s) ? 'Firefox' : /Chrome\//.test(s) ? 'Chrome' : /Safari\//.test(s) ? 'Safari' : '';
  return [br, os].filter(Boolean).join(' on ') || 'Unknown';
}

function AdminSupportCard({ token, onUnauthorized, onUnreadChange }) {
  const { socket, connected } = useSocket() || {};
  const [filter, setFilter] = useState('open');
  const [expandedId, setExpandedId] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [feedback, setFeedback] = useState(null); // { type, text }
  const [notifyState, setNotifyState] = useState('checking'); // checking | unsupported | denied | off | on | local
  const [notifyBusy, setNotifyBusy] = useState(false);
  const [liveCount, setLiveCount] = useState(null);
  const notifyStateRef = useRef(notifyState);
  const { data, status, isRefreshing, fetchedAt, refresh } = useAdminPoll('/api/admin/support', token, { onUnauthorized });
  const messages = useMemo(() => (Array.isArray(data?.messages) ? data.messages : []), [data]);
  const unread = liveCount ?? (typeof data?.unread === 'number' ? data.unread : 0);

  useEffect(() => { notifyStateRef.current = notifyState; }, [notifyState]);

  // A fresh poll result replaces whatever the socket said last.
  useEffect(() => {
    const timer = setTimeout(() => setLiveCount(null), 0);
    return () => clearTimeout(timer);
  }, [data]);

  useEffect(() => {
    onUnreadChange?.(unread);
  }, [unread, onUnreadChange]);

  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(null), 5000);
    return () => clearTimeout(timer);
  }, [feedback]);

  // Live updates: join the admin support room on every (re)connect.
  useEffect(() => {
    if (!socket || !token) return undefined;
    const watch = () => socket.emit('admin:support:watch', token, () => {});
    if (socket.connected) watch();
    socket.on('connect', watch);
    const onNew = (payload) => {
      if (typeof payload?.unread === 'number') setLiveCount(payload.unread);
      refresh();
      const msg = payload?.message;
      // Fallback when web push is not set up on this device: a system notification from the open page.
      const pushOn = notifyStateRef.current === 'on';
      if (msg && document.hidden && !pushOn && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        const title = `Support: ${SUPPORT_TOPIC_LABELS[msg.topic] || 'Message'} from ${msg.playerName || 'a player'}`;
        const body = String(msg.message || '').slice(0, 140);
        getSupportSwRegistration().then((reg) => {
          const options = { body, tag: `bingo-support-${msg.id}`, icon: '/icons/icon-192-v3.png', data: { kind: 'support', url: `${window.location.pathname}#support` } };
          if (reg && reg.showNotification) return reg.showNotification(title, options);
          const n = new Notification(title, options);
          n.onclick = () => { window.focus(); n.close(); };
          return null;
        }).catch(() => {});
      }
    };
    const onChanged = (payload) => {
      if (typeof payload?.unread === 'number') setLiveCount(payload.unread);
    };
    socket.on('support:new', onNew);
    socket.on('support:changed', onChanged);
    return () => {
      socket.off('connect', watch);
      socket.off('support:new', onNew);
      socket.off('support:changed', onChanged);
      try { socket.emit('admin:support:unwatch'); } catch {}
    };
  }, [socket, connected, token, refresh]);

  // Work out whether this device already gets support notifications.
  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      if (typeof Notification === 'undefined') { if (!cancelled) setNotifyState('unsupported'); return; }
      if (Notification.permission === 'denied') { if (!cancelled) setNotifyState('denied'); return; }
      if (Notification.permission !== 'granted') { if (!cancelled) setNotifyState('off'); return; }
      const reg = await getSupportSwRegistration();
      const sub = reg && reg.pushManager ? await reg.pushManager.getSubscription().catch(() => null) : null;
      if (!sub) { if (!cancelled) setNotifyState('local'); return; }
      try {
        const res = await fetch('/api/admin/support/push/status', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-admin-token': token },
          body: JSON.stringify({ endpoint: sub.endpoint })
        });
        const json = await res.json().catch(() => null);
        if (!cancelled) setNotifyState(json?.subscribed ? 'on' : 'local');
      } catch {
        if (!cancelled) setNotifyState('local');
      }
    };
    if (token) check();
    return () => { cancelled = true; };
  }, [token]);

  const enableNotifications = async () => {
    if (typeof Notification === 'undefined') { setNotifyState('unsupported'); return; }
    setNotifyBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setNotifyState(permission === 'denied' ? 'denied' : 'off');
        setFeedback({ type: 'error', text: 'Notifications were not allowed. Allow them in the browser site settings to get support alerts.' });
        return;
      }
      const reg = await getSupportSwRegistration();
      if (!reg || !reg.pushManager) {
        setNotifyState('local');
        setFeedback({ type: 'success', text: 'Push is not available here. You will still get an alert while this dashboard is open in the background.' });
        return;
      }
      const keyRes = await fetch('/api/push/vapid-public-key');
      const { publicKey } = await keyRes.json();
      if (!publicKey) throw new Error('No VAPID key');
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: supportUrlBase64ToUint8Array(publicKey) });
      }
      const res = await fetch('/api/admin/support/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-token': token },
        body: JSON.stringify({ subscription: sub.toJSON ? sub.toJSON() : sub })
      });
      if (res.status === 401) { onUnauthorized?.(); return; }
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) throw new Error(json?.error || 'Subscribe failed');
      setNotifyState('on');
      setFeedback({ type: 'success', text: 'Support notifications are on for this device.' });
    } catch (err) {
      setNotifyState(typeof Notification !== 'undefined' && Notification.permission === 'granted' ? 'local' : 'off');
      setFeedback({ type: 'error', text: `Could not turn on push (${err?.message || 'unknown error'}). Alerts still show while this dashboard is open.` });
    } finally {
      setNotifyBusy(false);
    }
  };

  const disableNotifications = async () => {
    setNotifyBusy(true);
    try {
      const reg = await getSupportSwRegistration();
      const sub = reg && reg.pushManager ? await reg.pushManager.getSubscription() : null;
      if (sub) {
        await fetch('/api/admin/support/push/unsubscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-admin-token': token },
          body: JSON.stringify({ endpoint: sub.endpoint })
        });
      }
      setNotifyState('local');
      setFeedback({ type: 'success', text: 'Support push is off for this device.' });
    } catch {
      setFeedback({ type: 'error', text: 'Could not turn support push off.' });
    } finally {
      setNotifyBusy(false);
    }
  };

  const sendTest = async () => {
    setNotifyBusy(true);
    try {
      const res = await fetch('/api/admin/support/push/test', { method: 'POST', headers: { 'x-admin-token': token } });
      if (res.status === 401) { onUnauthorized?.(); return; }
      const json = await res.json().catch(() => null);
      setFeedback({ type: json?.delivered ? 'success' : 'error', text: `Test sent: ${json?.delivered || 0} delivered, ${json?.failed || 0} failed.` });
    } catch {
      setFeedback({ type: 'error', text: 'Could not send the test notification.' });
    } finally {
      setNotifyBusy(false);
    }
  };

  const act = useCallback(async (id, action) => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/admin/support/${encodeURIComponent(id)}`, {
        method: action === 'delete' ? 'DELETE' : 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-token': token },
        body: action === 'delete' ? undefined : JSON.stringify({ action })
      });
      if (res.status === 401) { onUnauthorized?.(); return false; }
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.success === false) {
        setFeedback({ type: 'error', text: json?.error || 'Could not update the message.' });
        return false;
      }
      if (typeof json?.unread === 'number') setLiveCount(json.unread);
      refresh();
      return true;
    } catch {
      setFeedback({ type: 'error', text: 'Network error while updating the message.' });
      return false;
    } finally {
      setBusyId(null);
    }
  }, [token, onUnauthorized, refresh]);

  const markAllRead = async () => {
    try {
      const res = await fetch('/api/admin/support-read-all', { method: 'POST', headers: { 'x-admin-token': token } });
      if (res.status === 401) { onUnauthorized?.(); return; }
      setLiveCount(0);
      refresh();
    } catch {}
  };

  const toggleOpen = (msg) => {
    const opening = expandedId !== msg.id;
    setExpandedId(opening ? msg.id : null);
    if (opening && !msg.read) act(msg.id, 'read');
  };

  const visible = messages.filter((m) => {
    if (filter === 'open') return !m.resolved;
    if (filter === 'unread') return !m.read;
    if (filter === 'resolved') return m.resolved;
    if (filter === 'reports') return m.topic === 'report';
    return true;
  });

  const notifyLabel = {
    checking: 'Checking notifications',
    unsupported: 'Notifications not supported in this browser',
    denied: 'Notifications blocked in browser settings',
    off: 'Notify me about support messages',
    local: 'Notify me about support messages',
    on: 'Turn off support push'
  }[notifyState];

  return (
    <div className="admin-chart-card admin-ops-card" id="support">
      <OpsCardHeader
        title="Support Inbox"
        chip={status === 'ok' || status === 'stale' ? `${unread} unread` : null}
        subtitle="Messages players send from the Support option in the app. Opening a message marks it read."
        onRefresh={refresh}
        isRefreshing={isRefreshing}
        status={status}
        fetchedAt={fetchedAt}
      />
      <div className="admin-ops-toolbar" style={{ flexWrap: 'wrap' }}>
        <div className="admin-range-pills" style={{ margin: 0 }}>
          {SUPPORT_FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              className={`admin-range-pill ${filter === f.key ? 'active' : ''}`}
              onClick={() => { setFilter(f.key); setExpandedId(null); }}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginLeft: 'auto' }}>
          {unread > 0 && (
            <button type="button" className="admin-icon-btn admin-ops-btn" onClick={markAllRead}>Mark all read</button>
          )}
          <button
            type="button"
            className={`admin-icon-btn admin-ops-btn ${notifyState === 'on' ? '' : 'admin-ops-btn-primary'}`}
            disabled={notifyBusy || notifyState === 'checking' || notifyState === 'unsupported' || notifyState === 'denied'}
            onClick={notifyState === 'on' ? disableNotifications : enableNotifications}
            title={notifyState === 'local' ? 'Alerts currently show only while this dashboard is open. Turn on push to get them when it is closed.' : undefined}
          >
            <BellIcon size={14} color="currentColor" />
            <span style={{ marginLeft: '6px' }}>{notifyBusy ? 'Working' : notifyLabel}</span>
          </button>
          {notifyState === 'on' && (
            <button type="button" className="admin-icon-btn admin-ops-btn" disabled={notifyBusy} onClick={sendTest}>Send test</button>
          )}
        </div>
      </div>
      {typeof data?.pushSubscribers === 'number' && (
        <div style={{ fontSize: '0.75rem', color: '#64748b', margin: '-4px 0 10px' }}>
          {data.pushSubscribers} admin device{data.pushSubscribers === 1 ? '' : 's'} get support push. Live updates {connected ? 'connected' : 'reconnecting'}.
        </div>
      )}
      {feedback && (
        <div className={`admin-push-status ${feedback.type}`} style={{ marginTop: 0, marginBottom: '10px' }}>{feedback.text}</div>
      )}
      {status === 'loading' || status === 'unavailable' ? (
        <OpsEmpty status={status} />
      ) : visible.length === 0 ? (
        <OpsEmpty status={status}>{messages.length === 0 ? 'No support messages yet.' : 'Nothing in this view.'}</OpsEmpty>
      ) : (
        <div className="admin-ops-events" role="list" style={{ maxHeight: '520px' }}>
          {visible.map((m) => {
            const isOpen = expandedId === m.id;
            const busy = busyId === m.id;
            return (
              <div key={m.id} className={`admin-ops-event ${isOpen ? 'open' : ''}`} role="listitem">
                <button
                  type="button"
                  className="admin-ops-event-row"
                  onClick={() => toggleOpen(m)}
                  aria-expanded={isOpen}
                  title={fmtIstFull(m.createdAt)}
                >
                  <span className={`admin-ops-dot ${m.read ? 'grey' : 'blue'}`} aria-label={m.read ? 'read' : 'unread'} />
                  <span className="admin-ops-event-time">{fmtAgo(m.createdAt)}</span>
                  <span className={`admin-metric-chip admin-ops-event-type ${m.topic === 'bug' ? 'playing' : 'active'}`}>{SUPPORT_TOPIC_LABELS[m.topic] || m.topic}</span>
                  <span className="admin-ops-event-message" style={{ fontWeight: m.read ? 400 : 700 }}>
                    <span style={{ color: '#e2e8f0' }}>{m.playerName || 'Anonymous'}</span>
                    <span style={{ color: '#64748b' }}> - </span>
                    {m.message}
                  </span>
                  {m.resolved && <span className="admin-metric-chip finished">resolved</span>}
                  <span className="admin-metric-chip" style={{ flexShrink: 0 }}>{m.standalone ? 'App' : 'Browser'}</span>
                </button>
                {isOpen && (
                  <div className="admin-ops-event-meta">
                    <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', color: '#e2e8f0', fontSize: '0.9rem', lineHeight: 1.5, marginBottom: '10px' }}>
                      {m.message}
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '6px 16px', fontSize: '0.78rem', color: '#94a3b8', marginBottom: '10px' }}>
                      <span>Sent: <span style={{ color: '#cbd5e1' }}>{fmtIstFull(m.createdAt)}</span></span>
                      <span>Reply to: <span style={{ color: '#cbd5e1', userSelect: 'all' }}>{m.contact || 'not given'}</span></span>
                      <span>Player: <span style={{ color: '#cbd5e1' }}>{m.playerName || 'unknown'}</span>{m.playerId ? <span style={{ fontFamily: 'monospace', color: '#64748b' }}> {m.playerId}</span> : null}</span>
                      <span>Version: <span style={{ color: '#cbd5e1' }}>{m.version || '--'}</span></span>
                      <span>Opened as: <span style={{ color: '#cbd5e1' }}>{m.standalone ? 'Installed app' : 'Browser tab'}</span></span>
                      <span>Device: <span style={{ color: '#cbd5e1' }}>{supportBrowserLabel(m.userAgent)}</span></span>
                      <span>Page: <span style={{ color: '#cbd5e1', fontFamily: 'monospace' }}>{m.path || '--'}</span></span>
                      {m.resolvedAt && <span>Resolved: <span style={{ color: '#cbd5e1' }}>{fmtIstFull(m.resolvedAt)}</span></span>}
                    </div>
                    {m.userAgent && (
                      <div style={{ fontSize: '0.7rem', color: '#64748b', fontFamily: 'monospace', overflowWrap: 'anywhere', marginBottom: '10px' }}>{m.userAgent}</div>
                    )}
                    {m.topic === 'report' && m.report && (
                      <AdminReportDetails report={m.report} token={token} onUnauthorized={onUnauthorized} />
                    )}
                    <div className="admin-ops-actions">
                      <button type="button" className="admin-icon-btn admin-ops-btn" disabled={busy} onClick={() => act(m.id, m.read ? 'unread' : 'read')}>
                        {m.read ? 'Mark unread' : 'Mark read'}
                      </button>
                      <button type="button" className="admin-icon-btn admin-ops-btn admin-ops-btn-primary" disabled={busy} onClick={() => act(m.id, m.resolved ? 'reopen' : 'resolve')}>
                        {m.resolved ? 'Reopen' : 'Resolve'}
                      </button>
                      <button
                        type="button"
                        className="admin-icon-btn admin-ops-btn admin-danger"
                        disabled={busy}
                        onClick={async () => {
                          if (!window.confirm('Delete this support message? This cannot be undone.')) return;
                          const ok = await act(m.id, 'delete');
                          if (ok) setExpandedId(null);
                        }}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// S2. A player report inside the support inbox: who, which room, the chat the reporter saw, and
// actions on the live room (server/moderation.js).
function AdminReportDetails({ report, token, onUnauthorized }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const run = async (action, body) => {
    if (!report.roomId) return;
    setBusy(true);
    setResult(null);
    try {
      const res = await fetch(`/api/admin/rooms/${encodeURIComponent(report.roomId)}/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-token': token },
        body: JSON.stringify({ playerId: report.reportedId, playerName: report.reportedName, ...body })
      });
      if (res.status === 401) { onUnauthorized?.(); return; }
      const json = await res.json().catch(() => null);
      setResult({ type: res.ok && json?.success ? 'success' : 'error', text: json?.message || json?.error || 'Could not reach the room.' });
    } catch {
      setResult({ type: 'error', text: 'Network error while acting on the room.' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div style={{ marginBottom: '10px', padding: '10px', border: '1px solid #334155', borderRadius: '8px' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 16px', fontSize: '0.78rem', color: '#94a3b8', marginBottom: '8px' }}>
        <span>Reported: <span style={{ color: '#e2e8f0', fontWeight: 600 }}>{report.reportedName || 'unknown'}</span></span>
        <span>Room: <span style={{ color: '#cbd5e1', fontFamily: 'monospace' }}>{report.roomId || '--'}</span></span>
        {report.reason && <span>Reason: <span style={{ color: '#cbd5e1' }}>{report.reason}</span></span>}
      </div>
      {Array.isArray(report.chat) && report.chat.length > 0 ? (
        <div style={{ fontSize: '0.8rem', lineHeight: 1.45, marginBottom: '8px', maxHeight: '180px', overflowY: 'auto' }}>
          {report.chat.map((c, i) => (
            <div key={i} style={{ color: c.fromName === report.reportedName ? '#fca5a5' : '#cbd5e1', overflowWrap: 'anywhere' }}>
              <span style={{ color: '#64748b' }}>{c.at ? fmtIstClock(c.at) : ''} </span>
              <strong>{c.fromName || '?'}</strong>{c.toName ? <span style={{ color: '#64748b' }}> to {c.toName}</span> : null}: {c.text}
            </div>
          ))}
        </div>
      ) : (
        <div style={{ fontSize: '0.78rem', color: '#64748b', marginBottom: '8px' }}>No chat messages were attached.</div>
      )}
      <div className="admin-ops-actions">
        <button type="button" className="admin-icon-btn admin-ops-btn" disabled={busy || !report.roomId} onClick={() => run('mute', { muted: true })}>Mute in room</button>
        <button type="button" className="admin-icon-btn admin-ops-btn" disabled={busy || !report.roomId} onClick={() => run('mute', { muted: false })}>Unmute</button>
        <button
          type="button"
          className="admin-icon-btn admin-ops-btn admin-danger"
          disabled={busy || !report.roomId}
          onClick={() => { if (window.confirm(`Remove ${report.reportedName || 'this player'} from room ${report.roomId}?`)) run('remove', {}); }}
        >
          Remove from room
        </button>
      </div>
      {result && <div className={`admin-push-status ${result.type}`} style={{ marginTop: '8px' }}>{result.text}</div>}
    </div>
  );
}

// S3. Announcement banner shown to every player (server/announcements.js).
const ANNOUNCE_EXPIRY = [
  { value: '', label: 'No expiry' },
  { value: '60', label: '1 hour' },
  { value: '360', label: '6 hours' },
  { value: '1440', label: '1 day' },
  { value: '10080', label: '7 days' }
];

function AdminAnnouncementCard({ token, onUnauthorized }) {
  const [current, setCurrent] = useState(null);
  const [active, setActive] = useState(false);
  const [status, setStatus] = useState('loading');
  const [fetchedAt, setFetchedAt] = useState(null);
  const [text, setText] = useState('');
  const [level, setLevel] = useState('info');
  const [expiry, setExpiry] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/announcement', { headers: { 'x-admin-token': token } });
      if (res.status === 401) { onUnauthorized?.(); return; }
      const json = await res.json();
      setCurrent(json.announcement || null);
      setActive(Boolean(json.active));
      setStatus('ok');
      setFetchedAt(Date.now());
    } catch {
      setStatus(s => (s === 'loading' ? 'unavailable' : 'stale'));
    }
  }, [token, onUnauthorized]);
  useEffect(() => { load(); }, [load]);

  const post = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/announcement', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-token': token },
        body: JSON.stringify({ text, level, expiresInMinutes: expiry ? Number(expiry) : null })
      });
      if (res.status === 401) { onUnauthorized?.(); return; }
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) { setFeedback({ type: 'error', text: json?.error || 'Could not post the announcement.' }); return; }
      setCurrent(json.announcement);
      setActive(true);
      setText('');
      setFeedback({ type: 'success', text: 'Announcement is live for every player.' });
    } catch {
      setFeedback({ type: 'error', text: 'Network error while posting.' });
    } finally {
      setBusy(false);
    }
  };

  const takeDown = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/announcement', { method: 'DELETE', headers: { 'x-admin-token': token } });
      if (res.status === 401) { onUnauthorized?.(); return; }
      setCurrent(null);
      setActive(false);
      setFeedback({ type: 'success', text: 'Announcement taken down.' });
    } catch {
      setFeedback({ type: 'error', text: 'Network error while taking it down.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="admin-chart-card admin-ops-card" id="announcement">
      <OpsCardHeader
        title="Announcement"
        chip={active ? 'live' : null}
        subtitle="A short bar shown to every player in the app. In a round it shows once as a brief notice."
        onRefresh={load}
        isRefreshing={busy}
        status={status}
        fetchedAt={fetchedAt}
      />
      {current && (
        <div style={{ fontSize: '0.85rem', color: '#e2e8f0', marginBottom: '10px', overflowWrap: 'anywhere' }}>
          <span className={`admin-metric-chip ${current.level === 'warning' ? 'playing' : 'active'}`} style={{ marginRight: '8px' }}>{current.level}</span>
          {current.text}
          <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '4px' }}>
            Posted {fmtIstFull(current.createdAt)}{current.expiresAt ? `, ${active ? 'expires' : 'expired'} ${fmtIstFull(current.expiresAt)}` : ', no expiry'}
          </div>
        </div>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <textarea
          className="admin-input"
          rows={2}
          maxLength={200}
          placeholder="Message for all players, up to 200 characters"
          value={text}
          onChange={(e) => setText(e.target.value)}
          style={{ resize: 'vertical', minHeight: '56px' }}
        />
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          <select className="admin-input" value={level} onChange={(e) => setLevel(e.target.value)} style={{ width: 'auto' }}>
            <option value="info">Info</option>
            <option value="warning">Warning</option>
          </select>
          <select className="admin-input" value={expiry} onChange={(e) => setExpiry(e.target.value)} style={{ width: 'auto' }}>
            {ANNOUNCE_EXPIRY.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <span style={{ fontSize: '0.75rem', color: '#64748b' }}>{text.length}/200</span>
          <div style={{ marginLeft: 'auto', display: 'flex', gap: '8px' }}>
            {current && active && (
              <button type="button" className="admin-icon-btn admin-ops-btn admin-danger" disabled={busy} onClick={takeDown}>Take down</button>
            )}
            <button type="button" className="admin-icon-btn admin-ops-btn admin-ops-btn-primary" disabled={busy || text.trim().length < 3} onClick={post}>
              {current && active ? 'Replace' : 'Post'}
            </button>
          </div>
        </div>
      </div>
      {feedback && <div className={`admin-push-status ${feedback.type}`} style={{ marginTop: '10px' }}>{feedback.text}</div>}
    </div>
  );
}

// D. Funnel and retention
const FUNNEL_STEPS = [
  { key: 'roomsCreated', label: 'Rooms created' },
  { key: 'seats', label: 'Players seated' },
  { key: 'cardsSubmitted', label: 'Cards submitted' },
  { key: 'roundsStarted', label: 'Rounds started' },
  { key: 'roundsFinished', label: 'Rounds finished' }
];

// C2. Client errors: browser errors reported by the app (utils/clientErrors.js), grouped by
// message and source on the server (server/clientErrors.js).
const CLIENT_ERROR_RANGES = [{ key: '24h', label: '24 hours' }, { key: '7d', label: '7 days' }];

// Player reports from every room (server/trust.js): grouped per player with counts, notes and the
// player's recent chat lines (kept 7 days). Actions: mute chat everywhere, rename, dismiss.
const TRUST_REASON_LABELS = { 'abusive-chat': 'Abusive chat', cheating: 'Cheating', 'bad-name': 'Bad name', other: 'Other' };
function AdminTrustReportsCard({ token, onUnauthorized }) {
  const [openKey, setOpenKey] = useState(null);
  const [busy, setBusy] = useState('');
  const [result, setResult] = useState(null);
  const { data, status, isRefreshing, fetchedAt, refresh } = useAdminPoll('/api/admin/trust/reports', token, { paused: openKey !== null, onUnauthorized });
  const players = Array.isArray(data?.players) ? data.players : [];

  const act = async (key, action, extra = {}) => {
    setBusy(`${key}:${action}`);
    setResult(null);
    try {
      const res = await fetch('/api/admin/trust/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-token': token },
        body: JSON.stringify({ key, action, ...extra })
      });
      if (res.status === 401) { onUnauthorized?.(); return; }
      const json = await res.json().catch(() => null);
      const ok = res.ok && json?.success;
      const text = !ok ? (json?.error || 'Action failed.')
        : action === 'mute' ? `Chat muted until ${fmtIstFull(json.mutedUntil)}.`
        : action === 'unmute' ? 'Chat unmuted.'
        : action === 'rename' ? `Renamed to ${json.renamed}.`
        : 'Reports dismissed.';
      setResult({ key, type: ok ? 'success' : 'error', text });
      if (ok && action === 'dismiss') setOpenKey(null);
      if (ok) refresh();
    } catch {
      setResult({ key, type: 'error', text: 'Network error.' });
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="admin-chart-card admin-ops-card" id="trust-reports">
      <OpsCardHeader
        title="Player Reports"
        chip={data ? `${data.open || 0} open` : null}
        subtitle="Reports from every game, grouped by player. Chat lines are the reported player's last messages in that room, kept for 7 days. Refresh pauses while one is open."
        onRefresh={refresh}
        isRefreshing={isRefreshing}
        status={status}
        fetchedAt={fetchedAt}
        paused={openKey !== null}
      />
      {!data ? (
        <OpsEmpty status={status} />
      ) : players.length === 0 ? (
        <OpsEmpty status={status}>No open reports.</OpsEmpty>
      ) : (
        <div className="admin-ops-events" role="list">
          {players.map((p) => {
            const isOpen = openKey === p.key;
            const reasons = Object.entries(p.reasons || {}).map(([r, n]) => `${TRUST_REASON_LABELS[r] || r} ${n}`).join(', ');
            return (
              <div key={p.key} className={`admin-ops-event ${isOpen ? 'open' : ''}`} role="listitem">
                <button type="button" className="admin-ops-event-row" onClick={() => setOpenKey(isOpen ? null : p.key)} aria-expanded={isOpen}>
                  <span className="admin-metric-chip" style={{ minWidth: '3.2em', justifyContent: 'center', color: '#f87171', background: 'rgba(248, 113, 113, 0.12)', borderColor: 'rgba(248, 113, 113, 0.3)' }} title="Reports (people)">{p.count} ({p.reporters})</span>
                  <span className="admin-ops-event-message" style={{ overflowWrap: 'anywhere' }}>
                    {p.name || 'unknown'}
                    <span style={{ display: 'block', fontSize: '0.74rem', color: '#94a3b8' }}>
                      {reasons}; last {fmtAgo(p.lastAt)}{p.games?.length ? `; ${p.games.join(', ')}` : ''}
                    </span>
                  </span>
                  {p.mutedUntil ? <span className="admin-metric-chip admin-ops-event-type">muted</span> : null}
                </button>
                {isOpen && (
                  <div className="admin-ops-event-meta" style={{ display: 'grid', gap: '8px' }}>
                    {p.names?.length > 1 && <span style={{ fontSize: '0.78rem', color: '#94a3b8' }}>Names seen: {p.names.join(', ')}</span>}
                    {p.renamed && <span style={{ fontSize: '0.78rem', color: '#94a3b8' }}>Renamed to {p.renamed}</span>}
                    {p.notes?.length > 0 && (
                      <div style={{ display: 'grid', gap: '4px' }}>
                        {p.notes.map((n, i) => (
                          <span key={i} style={{ fontSize: '0.8rem', color: '#cbd5e1', overflowWrap: 'anywhere' }}>{TRUST_REASON_LABELS[n.reason] || n.reason}: {n.text}</span>
                        ))}
                      </div>
                    )}
                    {p.lines?.length > 0 ? (
                      <div style={{ display: 'grid', gap: '2px', fontSize: '0.8rem' }}>
                        {p.lines.map((l, i) => (
                          <div key={i} style={{ color: '#fca5a5', overflowWrap: 'anywhere' }}>
                            <span style={{ color: '#64748b' }}>{fmtIstClock(l.at)} </span>{l.name}: {l.text}
                          </div>
                        ))}
                      </div>
                    ) : <span style={{ color: '#64748b', fontSize: '0.8rem' }}>No chat lines kept.</span>}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                      {p.mutedUntil
                        ? <button type="button" className="admin-icon-btn admin-ops-btn" disabled={Boolean(busy)} onClick={() => act(p.key, 'unmute')}>Unmute chat</button>
                        : <>
                            <button type="button" className="admin-icon-btn admin-ops-btn" disabled={Boolean(busy)} onClick={() => act(p.key, 'mute', { hours: 24 })}>Mute chat 24 h</button>
                            <button type="button" className="admin-icon-btn admin-ops-btn" disabled={Boolean(busy)} onClick={() => act(p.key, 'mute', { hours: 168 })}>Mute chat 7 days</button>
                          </>}
                      <button
                        type="button"
                        className="admin-icon-btn admin-ops-btn"
                        disabled={Boolean(busy)}
                        onClick={() => {
                          const name = window.prompt('New name (leave empty for a random "Player 1234")', '');
                          if (name !== null) act(p.key, 'rename', { name });
                        }}
                      >Rename</button>
                      <button type="button" className="admin-icon-btn admin-ops-btn" disabled={Boolean(busy)} onClick={() => act(p.key, 'dismiss')}>Dismiss</button>
                    </div>
                    {result && result.key === p.key && (
                      <span role="status" style={{ fontSize: '0.8rem', color: result.type === 'success' ? '#4ade80' : '#f87171' }}>{result.text}</span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function AdminClientErrorsCard({ token, onUnauthorized }) {
  const [range, setRange] = useState('24h');
  const [expandedKey, setExpandedKey] = useState(null);
  const { data, status, isRefreshing, fetchedAt, refresh } = useAdminPoll(
    `/api/admin/client-errors?range=${range}`, token, { paused: expandedKey !== null, onUnauthorized }
  );
  const groups = Array.isArray(data?.groups) ? data.groups : [];
  const versions = Array.isArray(data?.versions) ? data.versions : [];
  const countList = (list) => list.map((v) => `${v.name} (${v.count})`).join(', ');

  return (
    <div className="admin-chart-card admin-ops-card" id="client-errors">
      <OpsCardHeader
        title="Client Errors"
        chip={data ? `${data.total || 0} in ${range === '7d' ? '7 days' : '24 hours'}` : null}
        subtitle="Errors from players' browsers, grouped by message and where they happened. Click a row for the stack. Refresh pauses while one is open."
        onRefresh={refresh}
        isRefreshing={isRefreshing}
        status={status}
        fetchedAt={fetchedAt}
        paused={expandedKey !== null}
      />
      <div className="admin-ops-toolbar">
        <div className="admin-range-pills" style={{ margin: 0 }}>
          {CLIENT_ERROR_RANGES.map((r) => (
            <button
              key={r.key}
              type="button"
              className={`admin-range-pill ${range === r.key ? 'active' : ''}`}
              onClick={() => { setRange(r.key); setExpandedKey(null); }}
            >
              {r.label}
            </button>
          ))}
        </div>
        {versions.length > 0 && (
          <span style={{ fontSize: '0.78rem', color: '#94a3b8' }}>Versions: {countList(versions)}</span>
        )}
      </div>
      {!data ? (
        <OpsEmpty status={status} />
      ) : groups.length === 0 ? (
        <OpsEmpty status={status}>No client errors in this period.</OpsEmpty>
      ) : (
        <div className="admin-ops-events" role="list">
          {groups.map((g) => {
            const isOpen = expandedKey === g.key;
            return (
              <div key={g.key} className={`admin-ops-event ${isOpen ? 'open' : ''}`} role="listitem">
                <button
                  type="button"
                  className="admin-ops-event-row"
                  onClick={() => setExpandedKey(isOpen ? null : g.key)}
                  aria-expanded={isOpen}
                  title={`Last seen ${fmtIstFull(g.lastSeen)}`}
                >
                  <span className="admin-metric-chip" style={{ minWidth: '3.2em', justifyContent: 'center', color: '#f87171', background: 'rgba(248, 113, 113, 0.12)', borderColor: 'rgba(248, 113, 113, 0.3)' }}>{g.count}</span>
                  <span className="admin-ops-event-message">
                    {g.message}
                    <span style={{ display: 'block', fontSize: '0.74rem', color: '#64748b' }}>
                      {g.source || 'no stack'}, last seen {fmtAgo(g.lastSeen)}
                    </span>
                  </span>
                  <span className="admin-metric-chip admin-ops-event-type">{g.kind || 'error'}</span>
                </button>
                {isOpen && (
                  <div className="admin-ops-event-meta">
                    <div style={{ fontSize: '0.78rem', color: '#94a3b8', display: 'grid', gap: '4px', marginBottom: '8px' }}>
                      <span>First seen in this period {fmtIstFull(g.firstSeen)}, last seen {fmtIstFull(g.lastSeen)}</span>
                      <span>Versions: {countList(g.versions || []) || 'unknown'}</span>
                      <span>Pages: {countList(g.paths || []) || 'unknown'}</span>
                    </div>
                    {g.stack ? <pre>{g.stack}</pre> : <span style={{ color: '#64748b', fontSize: '0.8rem' }}>No stack was sent.</span>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function sumDays(days, key) {
  return days.reduce((acc, d) => acc + (Number(d?.[key]) || 0), 0);
}

function RangePills({ value, onChange }) {
  return (
    <div className="admin-range-pills" style={{ margin: 0 }}>
      {[7, 30].map((d) => (
        <button
          key={d}
          type="button"
          className={`admin-range-pill ${value === d ? 'active' : ''}`}
          onClick={() => onChange(d)}
        >
          {d} days
        </button>
      ))}
    </div>
  );
}

function AdminFunnelCard({ token, onUnauthorized }) {
  const [days, setDays] = useState(7);
  const { data, status, isRefreshing, fetchedAt, refresh } = useAdminPoll(`/api/admin/funnel?days=${days}`, token, { onUnauthorized });
  const dayRows = Array.isArray(data?.days) ? data.days : [];
  const totals = data?.totals || {};
  // 'seats' is everyone who sat down: the creator of each room plus every join.
  const totalOf = (key) => (key === 'seats'
    ? totalOf('roomsCreated') + totalOf('roomsJoined')
    : (totals[key] !== undefined && totals[key] !== null ? Number(totals[key]) || 0 : sumDays(dayRows, key)));
  const counts = FUNNEL_STEPS.map((s) => totalOf(s.key));
  const maxCount = Math.max(1, ...counts);
  const retention = data?.retention || {};

  return (
    <div className="admin-chart-card admin-ops-card">
      <OpsCardHeader
        title="Funnel and Retention"
        subtitle={`Multiplayer journey over the last ${days} days`}
        onRefresh={refresh}
        isRefreshing={isRefreshing}
        status={status}
        fetchedAt={fetchedAt}
      />
      <div className="admin-ops-toolbar">
        <RangePills value={days} onChange={setDays} />
      </div>
      {!data ? (
        <OpsEmpty status={status} />
      ) : (
        <>
          <div className="admin-ops-funnel">
            {FUNNEL_STEPS.map((step, i) => {
              const count = counts[i];
              const prev = i > 0 ? counts[i - 1] : null;
              const conv = prev === null ? null : prev > 0 ? Math.round((count / prev) * 100) : null;
              const width = Math.max(2, Math.round((count / maxCount) * 100));
              return (
                <div key={step.key} className="admin-ops-funnel-row">
                  <span className="admin-ops-funnel-label">{step.label}</span>
                  <div className="admin-ops-funnel-track">
                    <div className="admin-ops-funnel-bar" style={{ width: `${width}%` }} />
                  </div>
                  <span className="admin-ops-funnel-count">{count}</span>
                  <span className="admin-ops-funnel-conv">{conv === null ? (i === 0 ? '' : 'n/a') : `${conv}%`}</span>
                </div>
              );
            })}
          </div>
          <div className="admin-ops-pair">
            <span className="admin-metric-chip success">Replays {totalOf('replays')}</span>
            <span className="admin-metric-chip active">Bot games {totalOf('botGamesStarted')}</span>
          </div>
          <div className="admin-ops-tiles admin-ops-tiles-5">
            <OpsTile label="D1 retention" value={fmtRatio(retention.d1)} sub="back next day" />
            <OpsTile label="D7 retention" value={fmtRatio(retention.d7)} sub="back within a week" />
            <OpsTile label="D30 retention" value={fmtRatio(retention.d30)} sub="back within a month" />
            <OpsTile label="Returning share" value={fmtRatio(data.returningShare7d)} sub="of players, last 7 days" />
            <OpsTile label="Rounds per room" value={fmtNum(data.avgRoundsPerRoom, 1)} sub="average" />
          </div>
        </>
      )}
    </div>
  );
}

// D2. Khelo games (server/gameRooms.js, /api/admin/games): an overview table of every game, and
// a per-game detail with the bot, quick match and error numbers.
const GAME_NAME = (id) => gameName(id, 'en', tI18n);

function AdminGamesCard({ token, onUnauthorized }) {
  const [days, setDays] = useState(7);
  const [selected, setSelected] = useState(null);
  const [sort, setSort] = useState({ key: 'started', dir: -1 });
  const { data, status, isRefreshing, fetchedAt, refresh } = useAdminPoll(`/api/admin/games?days=${days}`, token, { onUnauthorized });
  // Bingo keeps its own rooms (server/index.js): its row comes from the funnel and balance reports.
  const funnel = useAdminPoll(`/api/admin/funnel?days=${days}`, token, { onUnauthorized });
  const balance = useAdminPoll(`/api/admin/balance?days=${days}`, token, { onUnauthorized });
  const games = Array.isArray(data?.games) ? data.games : [];
  const live = data?.live || {};
  const ft = funnel.data?.totals || {};
  const bingoRow = funnel.data ? {
    id: 'bingo',
    available: true,
    isBingo: true,
    started: (Number(ft.roundsStarted) || 0) + (Number(ft.botGamesStarted) || 0),
    finished: Number(ft.roundsFinished) || 0,
    abandoned: null,
    split: { bot: Number(ft.botGamesStarted) || 0, friends: Number(ft.roundsStarted) || 0, quick: 0 },
    avgDurationSec: balance.data?.avgDurationSec ?? null,
    quick: { avgWaitSec: null, botFallbackRate: null },
    rematchRate: null
  } : null;
  const rows = bingoRow ? [bingoRow, ...games] : games;
  const value = (x, key) => {
    if (key === 'name') return GAME_NAME(x.id);
    if (key === 'abandonRate') return x.abandoned === null || !x.started ? -1 : x.abandoned / x.started;
    if (key === 'live') return (live[x.id]?.players || 0);
    if (key === 'avg') return x.avgDurationSec ?? -1;
    if (key === 'bot' || key === 'friends' || key === 'quick') return x.split?.[key] || 0;
    return Number(x[key]) || 0;
  };
  const sorted = [...rows].sort((a, b) => {
    const va = value(a, sort.key);
    const vb = value(b, sort.key);
    if (typeof va === 'string') return sort.dir * va.localeCompare(vb);
    return sort.dir * (va - vb) || GAME_NAME(a.id).localeCompare(GAME_NAME(b.id));
  });
  const totals = games.reduce((acc, g) => {
    acc.started += g.started || 0;
    acc.finished += g.finished || 0;
    acc.abandoned += g.abandoned || 0;
    return acc;
  }, { started: 0, finished: 0, abandoned: 0 });
  const liveTotals = Object.values(live).reduce((acc, l) => {
    acc.rooms += l.rooms || 0;
    acc.playing += l.playing || 0;
    acc.players += l.players || 0;
    acc.queued += l.queued || 0;
    return acc;
  }, { rooms: 0, playing: 0, players: 0, queued: 0 });
  const g = selected ? rows.find(x => x.id === selected) || null : null;
  const pct = (n, total) => (total ? `${Math.round((n / total) * 100)}%` : '--');
  const splitTotal = (x) => (x.split?.bot || 0) + (x.split?.friends || 0) + (x.split?.quick || 0);
  const minutes = (sec) => (sec === null || sec === undefined ? '--' : `${fmtNum(Math.round(sec / 6) / 10, 1)} min`);
  const sortBy = (key) => setSort(s => ({ key, dir: s.key === key ? -s.dir : (key === 'name' ? 1 : -1) }));
  const Th = ({ k, children, title }) => (
    <th aria-sort={sort.key === k ? (sort.dir > 0 ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className="admin-sort-btn" onClick={() => sortBy(k)} title={title || `Sort by ${String(children).toLowerCase()}`}>
        {children}{sort.key === k ? (sort.dir > 0 ? ' \u2191' : ' \u2193') : ''}
      </button>
    </th>
  );
  const close = useCallback(() => setSelected(null), []);
  useEffect(() => {
    if (!selected) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected, close]);

  return (
    <div className="admin-chart-card admin-ops-card">
      <OpsCardHeader
        title="All games"
        subtitle={`Every game over the last ${days} days. Tap a row for details; tap a column to sort.`}
        chip={`${fmtNum(liveTotals.players)} in game rooms now`}
        onRefresh={() => { refresh(); funnel.refresh(); balance.refresh(); }}
        isRefreshing={isRefreshing}
        status={status}
        fetchedAt={fetchedAt}
      />
      <div className="admin-ops-toolbar">
        <RangePills value={days} onChange={setDays} />
      </div>
      {!data ? (
        <OpsEmpty status={status} />
      ) : (
        <>
          <div className="admin-ops-tiles admin-ops-tiles-5">
            <OpsTile label="Games started" value={fmtNum(totals.started + (bingoRow?.started || 0))} sub={`${fmtNum(totals.finished + (bingoRow?.finished || 0))} finished, Bingo included`} />
            <OpsTile label="Abandoned" value={fmtNum(totals.abandoned)} sub={totals.started ? `${pct(totals.abandoned, totals.started)} of started, other games` : 'none started'} />
            <OpsTile label="Game rooms open" value={fmtNum(liveTotals.rooms)} sub={`${fmtNum(liveTotals.playing)} playing now`} />
            <OpsTile label="Players in rooms" value={fmtNum(liveTotals.players)} sub="connected now" />
            <OpsTile label="In quick match" value={fmtNum(liveTotals.queued)} sub="waiting now" />
          </div>
          <div className="admin-table-wrapper" style={{ marginTop: '12px' }}>
            <table className="admin-table admin-ops-small-table admin-games-table">
              <thead>
                <tr>
                  <Th k="name">Game</Th>
                  <Th k="started">Started</Th>
                  <Th k="finished">Finished</Th>
                  <Th k="abandonRate" title="Abandoned as a share of started">Abandon rate</Th>
                  <Th k="bot">Bot</Th>
                  <Th k="friends">Friends</Th>
                  <Th k="quick">Quick</Th>
                  <th>Solo</th>
                  <Th k="avg">Avg length</Th>
                  <Th k="live">Live players</Th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((x) => {
                  const l = live[x.id] || {};
                  const st = splitTotal(x);
                  return (
                    <tr
                      key={x.id}
                      className="admin-row-link"
                      tabIndex={0}
                      style={{ opacity: x.available ? 1 : 0.55 }}
                      onClick={() => setSelected(x.id)}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelected(x.id); } }}
                    >
                      <td>{GAME_NAME(x.id)}{x.available ? '' : ' (not loaded)'}</td>
                      <td>{fmtNum(x.started)}</td>
                      <td>{fmtNum(x.finished)}</td>
                      <td>{x.abandoned === null ? 'n/a' : pct(x.abandoned, x.started)}</td>
                      <td>{pct(x.split?.bot || 0, st)}</td>
                      <td>{pct(x.split?.friends || 0, st)}</td>
                      <td>{x.isBingo ? 'n/a' : pct(x.split?.quick || 0, st)}</td>
                      <td>{x.isBingo ? 'n/a' : pct(x.split?.solo || 0, st)}</td>
                      <td>{minutes(x.avgDurationSec)}</td>
                      <td>{x.isBingo ? '--' : fmtNum(l.players || 0)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="admin-mini-label">Where players quit</div>
          <div className="admin-table-wrapper">
            <table className="admin-table admin-ops-small-table">
              <thead><tr><th>Game</th><th>Lobby</th><th>Before first move</th><th>Mid-game</th></tr></thead>
              <tbody>
                {(() => {
                  const rows = [{ id: 'bingo', quits: data.bingoQuits }, ...games]
                    .map(x => ({ id: x.id, q: x.quits || { lobby: 0, setup: 0, mid: 0 } }))
                    .filter(x => x.q.lobby + x.q.setup + x.q.mid > 0)
                    .sort((x, y) => (y.q.lobby + y.q.setup + y.q.mid) - (x.q.lobby + x.q.setup + x.q.mid));
                  return rows.length === 0 ? <tr><td colSpan={4}>No one quit in this range.</td></tr> : rows.map(x => (
                    <tr key={x.id}><td>{GAME_NAME(x.id)}</td><td>{fmtNum(x.q.lobby)}</td><td>{fmtNum(x.q.setup)}</td><td>{fmtNum(x.q.mid)}</td></tr>
                  ));
                })()}
              </tbody>
            </table>
          </div>
          <p className="admin-card-note">Bingo: started counts multiplayer rounds and bot games, finished counts multiplayer rounds; its live rooms are under Moderation and Support.</p>
        </>
      )}

      {g && (
        <div className="admin-drawer-scrim" onClick={close}>
          <aside className="admin-drawer" role="dialog" aria-modal="true" aria-label={`${GAME_NAME(g.id)} details`} onClick={(e) => e.stopPropagation()}>
            <div className="admin-drawer-head">
              <h3>{GAME_NAME(g.id)}</h3>
              <button type="button" className="admin-icon-btn" onClick={close} aria-label="Close details"><CloseIcon size={16} /></button>
            </div>
            <p className="admin-card-note" style={{ marginTop: 0 }}>Last {days} days{g.players ? `, ${g.players} players` : ''}{g.hasBot === false ? ', no bot' : ''}</p>
            <div className="admin-ops-tiles">
              <OpsTile label="Started" value={fmtNum(g.started)} sub={g.abandoned === null ? `${fmtNum(g.finished)} finished` : `${fmtNum(g.finished)} finished, ${fmtNum(g.abandoned)} abandoned`} />
              <OpsTile label="Bot / friends / quick" value={`${fmtNum(g.split?.bot || 0)} / ${fmtNum(g.split?.friends || 0)} / ${g.isBingo ? 'n/a' : fmtNum(g.split?.quick || 0)}`} sub="games" />
              {!g.isBingo && <OpsTile label="Live now" value={`${fmtNum(live[g.id]?.rooms || 0)} rooms`} sub={`${fmtNum(live[g.id]?.playing || 0)} playing, ${fmtNum(live[g.id]?.players || 0)} players, ${fmtNum(live[g.id]?.queued || 0)} queued`} />}
              <OpsTile label="Average game" value={minutes(g.avgDurationSec)} sub={g.isBingo ? 'multiplayer rounds' : `rematch rate ${fmtRatio(g.rematchRate)}`} />
              {!g.isBingo && <OpsTile label="Quick match" value={g.quick?.avgWaitSec === null || g.quick?.avgWaitSec === undefined ? '--' : `${fmtNum(g.quick.avgWaitSec, 1)} s wait`} sub={`${fmtNum(g.quick?.matches || 0)} matches, bot fallback ${fmtRatio(g.quick?.botFallbackRate)}`} />}
            </div>
            {g.isBingo ? (
              <p className="admin-card-note">Bingo bot levels and round balance are in this section below.</p>
            ) : (
              <>
                <div className="admin-table-wrapper">
                  <table className="admin-table admin-ops-small-table">
                    <thead><tr><th>Bot level</th><th>Games</th><th>Bot won</th><th>Bot win rate</th></tr></thead>
                    <tbody>
                      {['easy', 'medium', 'hard'].map((d) => {
                        const b = g.bot?.[d] || {};
                        return (
                          <tr key={d}>
                            <td style={{ textTransform: 'capitalize' }}>{d}</td>
                            <td>{fmtNum(b.games || 0)}</td>
                            <td>{fmtNum(b.botWins || 0)}</td>
                            <td>{fmtRatio(b.rate)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="admin-table-wrapper">
                  <table className="admin-table admin-ops-small-table">
                    <thead><tr><th>Rejected move or error</th><th>Count</th></tr></thead>
                    <tbody>
                      {(g.errors || []).length === 0 ? (
                        <tr><td colSpan={2}>None in this range.</td></tr>
                      ) : g.errors.map(e => (
                        <tr key={e.code}><td><code>{e.code}</code></td><td>{fmtNum(e.n)}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {Array.isArray(g.daily) && g.daily.length > 1 && (
                  <>
                    <div className="admin-mini-label">Games started per day</div>
                    <div className="admin-spark" role="img" aria-label="Games started per day">
                      {g.daily.map((n, i) => {
                        const max = Math.max(1, ...g.daily);
                        return <span key={i} title={`${fmtIstDay(data.dates?.[i] || '')}: ${n}`} style={{ height: `${Math.max(4, Math.round((n / max) * 100))}%` }} />;
                      })}
                    </div>
                  </>
                )}
              </>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}

// E. Game balance
function AvgCallsChart({ daily }) {
  const rows = Array.isArray(daily) ? daily.filter((d) => d && d.date) : [];
  if (rows.length === 0) return <div className="admin-ops-empty" style={{ marginTop: '12px' }}>No rounds in this range.</div>;
  const w = 720;
  const hgt = 170;
  const left = 40;
  const right = 690;
  const topY = 24;
  const baseY = 130;
  const maxVal = Math.max(1, ...rows.map((d) => Number(d.avgCalls) || 0));
  const stepX = rows.length > 1 ? (right - left) / (rows.length - 1) : 0;
  const points = rows.map((d, i) => {
    const v = Number(d.avgCalls) || 0;
    return {
      x: rows.length > 1 ? left + i * stepX : (left + right) / 2,
      y: baseY - (v / maxVal) * (baseY - topY),
      v,
      rounds: Number(d.rounds) || 0,
      date: d.date
    };
  });
  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${baseY} L ${points[0].x.toFixed(1)} ${baseY} Z`;
  const labelEvery = rows.length > 16 ? 5 : rows.length > 8 ? 2 : 1;

  return (
    <div className="admin-hourly-chart-scroll">
    <div className="admin-ops-chart">
      <svg viewBox={`0 0 ${w} ${hgt}`} width="100%" height="100%" style={{ overflow: 'visible' }} role="img" aria-label="Average calls per round by day">
        <defs>
          <linearGradient id="opsCallsGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2dd4bf" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#2dd4bf" stopOpacity="0" />
          </linearGradient>
        </defs>
        <line x1={left - 10} y1={topY} x2={right + 15} y2={topY} stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
        <line x1={left - 10} y1={Math.round((topY + baseY) / 2)} x2={right + 15} y2={Math.round((topY + baseY) / 2)} stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
        <line x1={left - 10} y1={baseY} x2={right + 15} y2={baseY} stroke="rgba(255,255,255,0.12)" />
        <text x={left - 14} y={topY + 3} fontSize="9" fill="#64748b" textAnchor="end">{maxVal.toFixed(0)}</text>
        <text x={left - 14} y={Math.round((topY + baseY) / 2) + 3} fontSize="9" fill="#64748b" textAnchor="end">{(maxVal / 2).toFixed(0)}</text>
        <text x={left - 14} y={baseY + 3} fontSize="9" fill="#64748b" textAnchor="end">0</text>
        {points.length > 1 && <path d={areaPath} fill="url(#opsCallsGrad)" />}
        {points.length > 1 && (
          <path d={linePath} fill="none" stroke="#2dd4bf" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        )}
        {points.map((p, i) => (
          <g key={p.date}>
            <circle cx={p.x} cy={p.y} r={p.rounds > 0 ? 3.5 : 2} fill={p.rounds > 0 ? '#2dd4bf' : '#475569'} stroke="#0f172a" strokeWidth="1.5">
              <title>{`${fmtIstDay(p.date)}: ${p.v.toFixed(1)} calls on average, ${p.rounds} rounds`}</title>
            </circle>
            {(i % labelEvery === 0 || i === points.length - 1) && (
              <text x={p.x} y={baseY + 16} fontSize="8.5" fontFamily="monospace" fill="#94a3b8" textAnchor="middle">{fmtIstDay(p.date)}</text>
            )}
          </g>
        ))}
      </svg>
    </div>
    </div>
  );
}

function AdminBalanceCard({ token, onUnauthorized }) {
  const [days, setDays] = useState(7);
  const { data, status, isRefreshing, fetchedAt, refresh } = useAdminPoll(`/api/admin/balance?days=${days}`, token, { onUnauthorized });
  const byCount = data?.byPlayerCount || {};

  return (
    <div className="admin-chart-card admin-ops-card">
      <OpsCardHeader
        title="Game Balance"
        subtitle={`How multiplayer rounds play out over the last ${days} days`}
        onRefresh={refresh}
        isRefreshing={isRefreshing}
        status={status}
        fetchedAt={fetchedAt}
      />
      <div className="admin-ops-toolbar">
        <RangePills value={days} onChange={setDays} />
      </div>
      {!data ? (
        <OpsEmpty status={status} />
      ) : (
        <>
          <div className="admin-ops-tiles">
            <OpsTile label="Rounds" value={fmtNum(data.rounds)} sub="finished" />
            <OpsTile label="Calls per round" value={fmtNum(data.avgCalls, 1)} sub="average" />
            <OpsTile label="Round length" value={data.avgDurationSec !== null && data.avgDurationSec !== undefined ? fmtMinSec(data.avgDurationSec) : '--'} sub="average, m:ss" />
            <OpsTile label="Turn" value={data.avgTurnSec !== null && data.avgTurnSec !== undefined ? `${fmtNum(data.avgTurnSec, 1)} s` : '--'} sub="average" />
            <OpsTile label="Draw rate" value={fmtRatio(data.drawRate)} sub="rounds ending tied" />
            <OpsTile label="Loser lines" value={fmtNum(data.avgLoserLines, 1)} sub="average at the end" />
          </div>
          <div className="admin-ops-balance-grid">
            <div className="admin-table-wrapper" style={{ marginTop: 0 }}>
              <table className="admin-table admin-ops-small-table">
                <thead>
                  <tr>
                    <th>Players</th>
                    <th>Rounds</th>
                    <th>Avg calls</th>
                  </tr>
                </thead>
                <tbody>
                  {[2, 3, 4].map((n) => {
                    const row = byCount[n] || byCount[String(n)] || {};
                    return (
                      <tr key={n}>
                        <td style={{ fontWeight: 700, color: '#f8fafc' }}>{n} players</td>
                        <td>{fmtNum(row.rounds)}</td>
                        <td>{row.rounds ? fmtNum(row.avgCalls, 1) : '--'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div>
              <div style={{ fontSize: '0.78rem', color: '#94a3b8', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '6px' }}>
                Average calls per round, by day
              </div>
              <AvgCallsChart daily={data.daily} />
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Sections: the dashboard is split into these, with a sticky nav (a dropdown on phones). The
// section is kept in the address (#games) so a reload or a shared link opens the same one.
// ---------------------------------------------------------------------------------------------
const ADMIN_SECTIONS = [
  { id: 'overview', label: 'Overview' },
  { id: 'games', label: 'Games' },
  { id: 'players', label: 'Players & Friends' },
  { id: 'notifications', label: 'Notifications' },
  { id: 'events', label: 'Events' },
  { id: 'moderation', label: 'Moderation & Support' },
  { id: 'system', label: 'System' },
  { id: 'settings', label: 'Settings' }
];
const SECTION_IDS = ADMIN_SECTIONS.map(s => s.id);
// Old links: #support opened the support inbox.
function sectionFromHash() {
  const h = String(window.location.hash || '').replace(/^#/, '');
  if (h === 'support') return 'moderation';
  return SECTION_IDS.includes(h) ? h : 'overview';
}

function AdminSectionNav({ section, onChange, badges = {} }) {
  return (
    <nav className="admin-section-nav" aria-label="Dashboard sections">
      <div className="admin-section-tabs" role="tablist">
        {ADMIN_SECTIONS.map(s => (
          <button
            key={s.id}
            type="button"
            role="tab"
            aria-selected={section === s.id}
            className={`admin-section-tab ${section === s.id ? 'active' : ''}`}
            onClick={() => onChange(s.id)}
          >
            <span>{s.label}</span>
            {badges[s.id] > 0 && <span className="admin-section-badge" aria-label={`${badges[s.id]} new`}>{badges[s.id] > 99 ? '99+' : badges[s.id]}</span>}
          </button>
        ))}
      </div>
      <label className="admin-section-select">
        <span className="admin-visually-hidden">Section</span>
        <select value={section} onChange={(e) => onChange(e.target.value)}>
          {ADMIN_SECTIONS.map(s => (
            <option key={s.id} value={s.id}>{s.label}{badges[s.id] > 0 ? ` (${badges[s.id]})` : ''}</option>
          ))}
        </select>
      </label>
    </nav>
  );
}

function AdminSection({ id, active, title, description, children }) {
  return (
    <section id={`section-${id}`} className="admin-section" hidden={!active} aria-labelledby={`section-${id}-title`}>
      <div className="admin-section-head">
        <h2 id={`section-${id}-title`}>{title}</h2>
        {description && <p>{description}</p>}
      </div>
      {children}
    </section>
  );
}

// Overview: today's key numbers across Bingo and every other game.
function AdminOverviewToday({ token, onUnauthorized, overview }) {
  const games = useAdminPoll('/api/admin/games?days=1', token, { onUnauthorized });
  const funnel = useAdminPoll('/api/admin/funnel?days=1', token, { onUnauthorized });
  const health = useAdminPoll('/api/admin/health', token, { onUnauthorized });
  const errors = useAdminPoll('/api/admin/client-errors?range=24h&limit=1', token, { onUnauthorized });
  const list = Array.isArray(games.data?.games) ? games.data.games : [];
  const live = games.data?.live || {};
  const sum = (key) => list.reduce((n, g) => n + (Number(g[key]) || 0), 0);
  const ft = funnel.data?.totals || {};
  const bingoStarted = (Number(ft.roundsStarted) || 0) + (Number(ft.botGamesStarted) || 0);
  const bingoFinished = Number(ft.roundsFinished) || 0;
  const liveRooms = Object.values(live).reduce((n, l) => n + (l.rooms || 0), 0);
  const livePlayers = Object.values(live).reduce((n, l) => n + (l.players || 0), 0);
  const queued = Object.values(live).reduce((n, l) => n + (l.queued || 0), 0);
  const qm = list.reduce((acc, g) => {
    if (g.quick?.matches && g.quick.avgWaitSec !== null && g.quick.avgWaitSec !== undefined) {
      acc.n += g.quick.matches;
      acc.sec += g.quick.avgWaitSec * g.quick.matches;
    }
    return acc;
  }, { n: 0, sec: 0 });
  const gameErrors = list.reduce((n, g) => n + (g.errors || []).reduce((m, e) => m + (String(e.code).startsWith('bot:') || e.code === 'game-error' ? e.n : 0), 0), 0);
  const top = [...list].sort((a, b) => (b.started || 0) - (a.started || 0)).filter(g => g.started > 0).slice(0, 5);
  const anyData = games.data || funnel.data || health.data;
  const refreshAll = () => { games.refresh(); funnel.refresh(); health.refresh(); errors.refresh(); };
  const fetchedAt = Math.max(games.fetchedAt || 0, funnel.fetchedAt || 0, health.fetchedAt || 0);
  const status = anyData ? (games.status === 'stale' || funnel.status === 'stale' ? 'stale' : 'ok') : games.status;

  return (
    <div className="admin-chart-card admin-ops-card">
      <OpsCardHeader
        title="Today"
        subtitle="Since 00:00 IST, Bingo and every other game"
        onRefresh={refreshAll}
        isRefreshing={games.isRefreshing || funnel.isRefreshing}
        status={status}
        fetchedAt={fetchedAt}
      />
      {!anyData ? (
        <OpsEmpty status={status} />
      ) : (
        <>
          <div className="admin-ops-tiles">
            <OpsTile label="Active players" value={fmtNum(overview?.currentlyActiveUsers || 0)} sub="seen in the last 5 minutes" />
            <OpsTile label="Rooms live" value={fmtNum((health.data?.rooms || 0) + liveRooms)} sub={`${fmtNum(health.data?.rooms || 0)} Bingo, ${fmtNum(liveRooms)} other games`} />
            <OpsTile label="Players in game rooms" value={fmtNum(livePlayers)} sub={`${fmtNum(health.data?.sockets || 0)} connections in all`} />
            <OpsTile label="Games started" value={fmtNum(sum('started') + bingoStarted)} sub={`${fmtNum(bingoStarted)} Bingo, ${fmtNum(sum('started'))} other games`} />
            <OpsTile label="Games finished" value={fmtNum(sum('finished') + bingoFinished)} sub={`${fmtNum(sum('abandoned'))} abandoned, other games`} />
            <OpsTile label="Quick match wait" value={qm.n ? `${fmtNum(qm.sec / qm.n, 1)} s` : '--'} sub={`${fmtNum(qm.n)} matches, ${fmtNum(queued)} waiting now`} />
            <OpsTile
              label="Errors, 24 h"
              value={fmtNum((errors.data?.total || 0) + gameErrors)}
              tone={(errors.data?.total || 0) + gameErrors > 0 ? 'warn' : 'good'}
              sub={`${fmtNum(errors.data?.total || 0)} in browsers, ${fmtNum(gameErrors)} in game modules`}
            />
          </div>
          {top.length > 0 && (
            <div className="admin-ops-pair" style={{ flexWrap: 'wrap', marginTop: '12px' }}>
              <span className="admin-mini-label" style={{ margin: 0 }}>Most played today</span>
              {top.map(g => <span key={g.id} className="admin-metric-chip active">{GAME_NAME(g.id)} {fmtNum(g.started)}</span>)}
            </div>
          )}
        </>
      )}
    </div>
  );
}

// Players & Friends: friend profiles, friendships, turn alerts, background devices.
function AdminFriendsCard({ platform }) {
  const { data, status, isRefreshing, fetchedAt, refresh } = platform;
  const f = data?.friends || null;
  return (
    <div className="admin-chart-card admin-ops-card">
      <OpsCardHeader
        title="Friends and presence"
        subtitle="Installs that used friends, invites or turn alerts, and who is online now"
        onRefresh={refresh}
        isRefreshing={isRefreshing}
        status={status}
        fetchedAt={fetchedAt}
      />
      {!f ? (
        <OpsEmpty status={status}>No friends data yet.</OpsEmpty>
      ) : (
        <div className="admin-ops-tiles">
          <OpsTile label="Friend profiles" value={fmtNum(f.profiles)} sub={`${fmtNum(f.withFriends)} with at least one friend`} />
          <OpsTile label="Friendships" value={fmtNum(f.friendships)} sub={`${fmtNum(f.pendingRequests)} requests waiting`} />
          <OpsTile label="Turn alerts on" value={fmtNum(f.turnAlertsOn)} sub={`${fmtNum(f.linkedPush)} with a push subscription`} />
          <OpsTile label="Hindi" value={fmtNum(f.hindi)} sub="profiles using the app in Hindi" />
          <OpsTile label="Online now" value={fmtNum(f.devicesOnline)} sub={`${fmtNum(f.devicesInBackground)} with the app in the background`} />
        </div>
      )}
    </div>
  );
}

const ALERT_KINDS = [
  { key: 'turn', label: 'Turn' },
  { key: 'rematch', label: 'Rematch' },
  { key: 'match', label: 'Match found' },
  { key: 'waiting', label: 'Room waiting' },
  { key: 'invite', label: 'Invite' }
];

// Notifications: who gets pushes (by language) and the game alerts sent per game.
function AdminPushAudienceCard({ platform, onDays, days }) {
  const { data, status, isRefreshing, fetchedAt, refresh } = platform;
  const langs = data?.push?.languages || null;
  const alerts = data?.push?.alerts?.games || {};
  const rows = Object.entries(alerts)
    .map(([id, row]) => ({ id, row, total: ALERT_KINDS.reduce((n, k) => n + (row[k.key] || 0), 0) + (row.friend || 0) }))
    .sort((a, b) => b.total - a.total);
  return (
    <div className="admin-chart-card admin-ops-card">
      <OpsCardHeader
        title="Subscribers and game alerts"
        subtitle="Every push is written in the subscriber's app language. Game alerts go only to players who turned on Turn alerts and are away from the app."
        onRefresh={refresh}
        isRefreshing={isRefreshing}
        status={status}
        fetchedAt={fetchedAt}
      />
      {!langs ? (
        <OpsEmpty status={status} />
      ) : (
        <>
          <div className="admin-ops-tiles">
            <OpsTile label="Push subscribers" value={fmtNum(langs.total)} sub="all devices" />
            <OpsTile label="English" value={fmtNum(langs.en)} sub={langs.total ? `${Math.round((langs.en / langs.total) * 100)}%` : '--'} />
            <OpsTile label="Hindi" value={fmtNum(langs.hi)} sub={langs.total ? `${Math.round((langs.hi / langs.total) * 100)}%` : '--'} />
            <OpsTile label="Played other games" value={fmtNum(langs.playedOther)} sub="subscribers, beyond Bingo" />
          </div>
          <div className="admin-ops-toolbar" style={{ marginTop: '12px' }}>
            <RangePills value={days} onChange={onDays} />
          </div>
          <div className="admin-table-wrapper">
            <table className="admin-table admin-ops-small-table">
              <thead>
                <tr>
                  <th>Game</th>
                  {ALERT_KINDS.map(k => <th key={k.key}>{k.label}</th>)}
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr><td colSpan={ALERT_KINDS.length + 2}>No game alerts sent in this range.</td></tr>
                ) : rows.map(({ id, row, total }) => (
                  <tr key={id}>
                    <td>{id === 'other' ? 'Friend requests' : GAME_NAME(id)}</td>
                    {ALERT_KINDS.map(k => <td key={k.key}>{fmtNum(row[k.key] || 0)}</td>)}
                    <td>{fmtNum(total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

// Site settings: the contact email shown in the privacy policy and terms (server/siteSettings.js).
function AdminSiteSettingsCard({ token, onUnauthorized }) {
  const { data, status, isRefreshing, fetchedAt, refresh } = useAdminPoll('/api/admin/site-settings', token, { onUnauthorized });
  const [email, setEmail] = useState('');
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const saved = data?.contactEmail || '';
  useEffect(() => { if (!dirty) setEmail(saved); }, [saved, dirty]);
  const save = async (e) => {
    e.preventDefault();
    setBusy(true); setError(''); setNote('');
    try {
      const res = await fetch('/api/admin/site-settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-token': token },
        body: JSON.stringify({ contactEmail: email.trim() })
      });
      if (res.status === 401) { onUnauthorized?.(); return; }
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) { setError(json?.error || 'Could not save. Try again.'); return; }
      setDirty(false);
      setNote(json.contactEmail ? 'Saved. The privacy policy and terms now show this address.' : 'Cleared. The pages now point players to Support in the menu.');
      refresh();
    } catch {
      setError('Could not reach the server. Try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="admin-chart-card admin-ops-card">
      <OpsCardHeader
        title="Contact email"
        subtitle="Shown to players in the privacy policy and terms. Leave it empty to point them to Support in the menu instead."
        chip={data ? (saved ? 'Set' : 'Not set') : null}
        onRefresh={refresh}
        isRefreshing={isRefreshing}
        status={status}
        fetchedAt={fetchedAt}
      />
      {!data ? <OpsEmpty status={status} /> : (
        <form className="admin-softlaunch-controls" onSubmit={save}>
          <label className="admin-inline-field">
            <span>Email address</span>
            <input
              className="admin-input"
              type="email"
              inputMode="email"
              autoComplete="off"
              maxLength={120}
              placeholder="help@example.com"
              value={email}
              disabled={busy}
              onChange={(e) => { setEmail(e.target.value); setDirty(true); setNote(''); }}
            />
          </label>
          <button type="submit" className="admin-btn" disabled={busy || (!dirty && email === saved)}>{busy ? 'Saving' : 'Save'}</button>
          {note ? <p className="admin-site-note" role="status">{note}</p> : null}
          {error ? <p className="admin-push-hi-warn" role="alert">{error}</p> : null}
        </form>
      )}
    </div>
  );
}

// Notifications: the new games intro campaign for Bingo's subscribers (server/softLaunch.js).
function AdminSoftLaunchCard({ token, onUnauthorized }) {
  const { data, status, isRefreshing, fetchedAt, refresh } = useAdminPoll('/api/admin/soft-launch', token, { onUnauthorized });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async (patch, confirmText) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/admin/soft-launch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-token': token },
        body: JSON.stringify(patch)
      });
      if (res.status === 401) { onUnauthorized?.(); return; }
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) setError(json?.error || 'Could not save. Try again.');
      refresh();
    } catch {
      setError('Could not reach the server. Try again.');
    } finally {
      setBusy(false);
    }
  };
  const d = data || null;
  const t = d?.totals || {};
  const byGame = Object.entries(t.byGame || {}).sort((a, b) => b[1] - a[1]);
  const ctr = t.sent ? `${fmtNum((t.clicks / t.sent) * 100, 1)}%` : '--';
  const reasons = d?.now || {};
  const REASONS = [
    ['due', 'Due now (in sending hours)'], ['hours', 'Waiting for 10:00-21:00 IST'], ['not-yet', 'Not in the rollout yet'],
    ['gap', 'Inside the 48 h gap'], ['done', 'Had all 3 pushes'], ['played', 'Played another game (stopped)'], ['new-subscriber', 'Subscribed after the start']
  ];

  return (
    <div className="admin-chart-card admin-ops-card">
      <OpsCardHeader
        title="New games intro"
        subtitle="A few gentle pushes introducing the other games to Bingo's existing subscribers. Off until you turn it on."
        chip={d ? (d.enabled ? 'On' : 'Off') : null}
        onRefresh={refresh}
        isRefreshing={isRefreshing}
        status={status}
        fetchedAt={fetchedAt}
      />
      {!d ? (
        <OpsEmpty status={status} />
      ) : (
        <>
          <div className="admin-softlaunch-controls">
            <label className="admin-switch-row">
              <input
                type="checkbox"
                role="switch"
                checked={Boolean(d.enabled)}
                disabled={busy}
                onChange={(e) => save({ enabled: e.target.checked }, e.target.checked ? 'Start the new games intro pushes? They go out gradually to Bingo subscribers.' : null)}
              />
              <span>{d.enabled ? 'Sending' : 'Not sending'}</span>
            </label>
            <label className="admin-inline-field">
              <span>Rollout per day</span>
              <select className="admin-input" value={d.percentPerDay} disabled={busy} onChange={(e) => save({ percentPerDay: Number(e.target.value) })}>
                {(d.percentChoices || [5, 10, 20, 25, 50, 100]).map(p => <option key={p} value={p}>{p}% more each day</option>)}
              </select>
            </label>
          </div>
          {error && <p className="admin-push-hi-warn" role="alert">{error}</p>}
          <p className="admin-card-note">
            Rules: at most {d.rules?.maxPushes} pushes per subscriber, {d.rules?.minGapHours} h apart, only {String(d.rules?.hoursIST?.[0]).padStart(2, '0')}:00-{d.rules?.hoursIST?.[1]}:00 IST,
            a different game each time ({(d.games || []).map(id => GAME_NAME(id)).join(', ')}), in each subscriber's language, and never again once they play another game.
          </p>
          <div className="admin-ops-tiles">
            <OpsTile label="Rollout today" value={`${fmtNum(d.rolloutPercent)}%`} sub={d.startedAt ? `started ${fmtIstShort(d.startedAt)}` : 'not started'} />
            <OpsTile label="Pushes sent" value={fmtNum(t.sent || 0)} sub={`${fmtNum(t.failed || 0)} failed`} />
            <OpsTile label="Reached" value={fmtNum(d.reached)} sub={`of ${fmtNum(d.subscribers)} subscribers, ${fmtNum(d.finished)} had all 3`} />
            <OpsTile label="Clicks" value={fmtNum(t.clicks || 0)} sub={`${ctr} of pushes sent`} />
            <OpsTile label="Stopped" value={fmtNum(d.stopped)} sub="played another game" tone={d.stopped ? 'good' : ''} />
            <OpsTile label="By push" value={`${fmtNum(t.byStep?.[0] || 0)} / ${fmtNum(t.byStep?.[1] || 0)} / ${fmtNum(t.byStep?.[2] || 0)}`} sub="first / second / third" />
            <OpsTile label="Language" value={`${fmtNum(t.byLang?.en || 0)} / ${fmtNum(t.byLang?.hi || 0)}`} sub="English / Hindi" />
            <OpsTile label="Last run" value={d.lastRunAt ? fmtAgo(d.lastRunAt) : 'never'} sub="checks every 10 minutes" title={d.lastRunAt ? fmtIstFull(d.lastRunAt) : undefined} />
          </div>
          <div className="admin-ops-balance-grid" style={{ marginTop: '12px' }}>
            <div className="admin-table-wrapper" style={{ marginTop: 0 }}>
              <table className="admin-table admin-ops-small-table">
                <thead><tr><th>Game in the spotlight</th><th>Sent</th><th>Clicks</th></tr></thead>
                <tbody>
                  {byGame.length === 0 ? (
                    <tr><td colSpan={3}>Nothing sent yet.</td></tr>
                  ) : byGame.map(([id, n]) => (
                    <tr key={id}><td>{GAME_NAME(id)}</td><td>{fmtNum(n)}</td><td>{fmtNum(t.clicksByGame?.[id] || 0)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="admin-table-wrapper" style={{ marginTop: 0 }}>
              <table className="admin-table admin-ops-small-table">
                <thead><tr><th>Subscribers right now</th><th>Count</th></tr></thead>
                <tbody>
                  {REASONS.map(([k, label]) => (
                    <tr key={k}><td>{label}</td><td>{fmtNum(reasons[k] || 0)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// Events: what was played, game by game, while the current (or last) festival event ran.
function AdminEventGamesCard({ token, onUnauthorized }) {
  const ev = useAdminPoll('/api/admin/seasonal-events', token, { onUnauthorized });
  const current = ev.data?.current || (Array.isArray(ev.data?.plans) ? ev.data.plans.find(p => p.phase === 'past') : null) || null;
  const from = current?.startDate || null;
  const to = current?.endDate || null;
  const todayKey = ev.data?.today || null;
  const span = from && todayKey ? Math.min(90, Math.max(1, Math.round((Date.parse(`${todayKey}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000) + 1)) : 7;
  const games = useAdminPoll(`/api/admin/games?days=${span}`, token, { onUnauthorized });
  const funnel = useAdminPoll(`/api/admin/funnel?days=${span}`, token, { onUnauthorized });
  const inWindow = (date) => from && to && date >= from && date <= to;
  const dates = Array.isArray(games.data?.dates) ? games.data.dates : [];
  const rows = (Array.isArray(games.data?.games) ? games.data.games : []).map(g => ({
    id: g.id,
    n: (g.daily || []).reduce((acc, n, i) => acc + (inWindow(dates[i]) ? n : 0), 0)
  }));
  const bingo = (Array.isArray(funnel.data?.days) ? funnel.data.days : [])
    .filter(d => inWindow(d.date))
    .reduce((acc, d) => acc + (Number(d.roundsStarted) || 0) + (Number(d.botGamesStarted) || 0), 0);
  if (funnel.data) rows.push({ id: 'bingo', n: bingo });
  const shown = rows.filter(r => r.n > 0).sort((a, b) => b.n - a.n);
  const total = shown.reduce((acc, r) => acc + r.n, 0);
  const max = Math.max(1, ...shown.map(r => r.n));

  return (
    <div className="admin-chart-card admin-ops-card">
      <OpsCardHeader
        title="Games played during the event"
        subtitle={current ? `${current.name}, ${fmtIstDay(from)} to ${fmtIstDay(to)}. Wins in every game count toward the goal; each player's progress stays on their device.` : 'No event is running or has run yet.'}
        chip={current ? `${fmtNum(total)} games` : null}
        onRefresh={() => { ev.refresh(); games.refresh(); funnel.refresh(); }}
        isRefreshing={ev.isRefreshing || games.isRefreshing}
        status={games.data ? games.status : ev.status}
        fetchedAt={games.fetchedAt || ev.fetchedAt}
      />
      {!current ? (
        <OpsEmpty status={ev.status}>No event yet. Plans appear in the card above.</OpsEmpty>
      ) : !games.data ? (
        <OpsEmpty status={games.status} />
      ) : shown.length === 0 ? (
        <div className="admin-ops-empty">No games started in the event window yet.</div>
      ) : (
        <div className="admin-bars">
          {shown.map(r => (
            <div key={r.id} className="admin-bar-row">
              <span className="admin-bar-label">{GAME_NAME(r.id)}</span>
              <span className="admin-bar-track"><span className="admin-bar-fill" style={{ width: `${Math.max(2, Math.round((r.n / max) * 100))}%` }} /></span>
              <span className="admin-bar-value">{fmtNum(r.n)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const COUNTER_LABELS = {
  'abuse-masked': 'Abusive words masked (chat, names, game text)',
  'limit-request': 'Friend requests refused (too many)',
  'limit-invite': 'Invites refused (too many)',
  'limit-lookup': 'Friend code lookups refused, per install',
  'limit-lookup-ip': 'Friend code lookups refused, per network',
  'limit-newprofile': 'New friend profiles refused, per network',
  'limit-game-move': 'Game moves refused (too fast)',
  'limit-game-chat': 'Game chat refused (too fast)',
  'limit-bot-result': 'Offline bot results ignored (too many)'
};

// Moderation (abuse filter) and System (rate limits): counters kept in memory since the restart.
function AdminCountersCard({ platform, kind }) {
  const { data, status, isRefreshing, fetchedAt, refresh } = platform;
  const c = data?.counters || null;
  const keys = Object.keys(COUNTER_LABELS).filter(k => (kind === 'abuse' ? k === 'abuse-masked' : k !== 'abuse-masked'));
  return (
    <div className="admin-chart-card admin-ops-card">
      <OpsCardHeader
        title={kind === 'abuse' ? 'Chat filter' : 'Rate limits'}
        subtitle={kind === 'abuse' ? 'Words the abuse filter masked. Counted in memory since the last restart.' : 'Requests refused by the server limits. Counted in memory since the last restart.'}
        chip={c ? `since ${fmtIstShort(c.since)}` : null}
        onRefresh={refresh}
        isRefreshing={isRefreshing}
        status={status}
        fetchedAt={fetchedAt}
      />
      {!c ? (
        <OpsEmpty status={status} />
      ) : (
        <div className="admin-table-wrapper" style={{ marginTop: 0 }}>
          <table className="admin-table admin-ops-small-table">
            <thead><tr><th>What</th><th>Today</th><th>Since restart</th></tr></thead>
            <tbody>
              {keys.map(k => (
                <tr key={k}><td>{COUNTER_LABELS[k]}</td><td>{fmtNum(c.today?.[k] || 0)}</td><td>{fmtNum(c.total?.[k] || 0)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// System: the bot worker pool (server/botPool.js) and the game rooms, from /api/admin/health.
function AdminBotPoolCard({ token, onUnauthorized }) {
  const { data, status, isRefreshing, fetchedAt, refresh } = useAdminPoll('/api/admin/health', token, { onUnauthorized });
  const b = data?.bots || null;
  return (
    <div className="admin-chart-card admin-ops-card">
      <OpsCardHeader
        title="Bots and game rooms"
        subtitle="Bot moves run in worker threads so a slow bot never blocks the server"
        onRefresh={refresh}
        isRefreshing={isRefreshing}
        status={status}
        fetchedAt={fetchedAt}
      />
      {!data ? (
        <OpsEmpty status={status} />
      ) : (
        <div className="admin-ops-tiles">
          <OpsTile label="Game rooms" value={fmtNum(data.gameRooms || 0)} sub="open now, all games but Bingo" />
          <OpsTile label="Bot workers" value={b ? `${fmtNum(b.live)}/${fmtNum(b.size)}` : '--'} sub={b ? (b.mode === 'workers' ? 'running / pool size' : 'running on the main thread') : 'not reported'} tone={b && b.mode !== 'workers' ? 'warn' : ''} />
          <OpsTile label="Bot moves" value={fmtNum(b?.jobs || 0)} sub={`${fmtNum(b?.queued || 0)} queued now`} />
          <OpsTile label="Timeouts" value={fmtNum(b?.timeouts || 0)} tone={b?.timeouts ? 'warn' : ''} sub={`${fmtNum(b?.fallbacks || 0)} fallback moves`} />
          <OpsTile label="Worker crashes" value={fmtNum(b?.crashes || 0)} tone={b?.crashes ? 'bad' : 'good'} sub={`${fmtNum(b?.busy || 0)} times the queue was full`} />
        </div>
      )}
    </div>
  );
}

// Screens and games a broadcast can open (Admin > Notifications).
const PUSH_LINKS = [
  { url: '/', label: 'Home (all games)' },
  { url: '/lobby', label: 'Bingo lobby' },
  ...['ludo', 'carrom', 'chess', 'callbreak', 'snakes', 'tictactoe', 'rummy', 'connect4', 'quiz', 'drawguess']
    .map(id => ({ url: `/play/${id}`, label: `Game: ${gameName(id, 'en', tI18n)}` }))
];

export default function AdminDashboard() {
  // Mark session as admin so this device is never counted as an active player
  useEffect(() => {
    try {
      sessionStorage.setItem('bingo_is_admin', '1');
    } catch {}
  }, []);
  const [token, setToken] = useState(() => {
    try {
      const savedToken = sessionStorage.getItem('bingo_admin_token') || '';
      const savedExpiresAt = Number(sessionStorage.getItem('bingo_admin_expires_at') || 0);
      if (savedToken && savedExpiresAt && Date.now() > savedExpiresAt) {
        sessionStorage.removeItem('bingo_admin_token');
        sessionStorage.removeItem('bingo_admin_expires_at');
        return '';
      }
      return savedToken;
    } catch {
      return '';
    }
  });

  const [sessionExpiresAt, setSessionExpiresAt] = useState(() => {
    try {
      return Number(sessionStorage.getItem('bingo_admin_expires_at') || 0);
    } catch {
      return 0;
    }
  });

  const [sessionRemainingSecs, setSessionRemainingSecs] = useState(() => {
    try {
      const exp = Number(sessionStorage.getItem('bingo_admin_expires_at') || 0);
      return exp ? Math.max(0, Math.floor((exp - Date.now()) / 1000)) : 0;
    } catch {
      return 0;
    }
  });

  const [passwordInput, setPasswordInput] = useState('');
  const [authError, setAuthError] = useState(() => {
    try {
      const exp = Number(sessionStorage.getItem('bingo_admin_expires_at') || 0);
      if (exp && Date.now() > exp) {
        return 'Your admin session expired. Please sign in again.';
      }
    } catch {}
    return '';
  });
  const [lockoutRemaining, setLockoutRemaining] = useState(0);
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  // Dashboard Data State
  const [stats, setStats] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [historyList, setHistoryList] = useState([]);
  const [historyExpanded, setHistoryExpanded] = useState(false);
  const MAX_HISTORY_ROWS = 5;
  const [hoveredHour, setHoveredHour] = useState(null);

  // Strictly sort history descending by sentAt (latest/newest in upper)
  const sortedHistoryList = useMemo(() => {
    return [...historyList].sort((a, b) => {
      const timeA = a.sentAt ? new Date(a.sentAt).getTime() : 0;
      const timeB = b.sentAt ? new Date(b.sentAt).getTime() : 0;
      return timeB - timeA;
    });
  }, [historyList]);

  // Collapsed vs expanded view of history rows
  const visibleHistoryList = useMemo(() => {
    if (historyExpanded) return sortedHistoryList;
    return sortedHistoryList.slice(0, MAX_HISTORY_ROWS);
  }, [sortedHistoryList, historyExpanded]);

  // Time Filter State
  const [rangeMode, setRangeMode] = useState('7days'); // 'today', '7days', '30days', 'custom'
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  // Push Broadcast & Scheduling State
  const [pushTitle, setPushTitle] = useState('');
  const [pushMessage, setPushMessage] = useState('');
  const [pushUrl, setPushUrl] = useState('/lobby');
  // Hindi text for Hindi subscribers (optional; without it everyone gets the English).
  const [pushTitleHi, setPushTitleHi] = useState('');
  const [pushMessageHi, setPushMessageHi] = useState('');
  const [isSendingPush, setIsSendingPush] = useState(false);
  const [pushFeedback, setPushFeedback] = useState(null);

  // Delivery Mode: 'instant' vs 'scheduled'
  const [deliveryMode, setDeliveryMode] = useState('instant');
  const [scheduledDateTime, setScheduledDateTime] = useState(() => {
    const d = new Date(Date.now() + 60 * 60 * 1000);
    d.setMinutes(Math.ceil(d.getMinutes() / 5) * 5);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  });
  const [scheduledList, setScheduledList] = useState([]);

  // Snapshot Vault & Container Redeployment Detection
  const [redeployAlert, setRedeployAlert] = useState(null);
  const [isRestoring, setIsRestoring] = useState(false);
  const fileInputRef = useRef(null);

  // Password Modal
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [showDbModal, setShowDbModal] = useState(false);
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [pwdFeedback, setPwdFeedback] = useState(null);

  // Edit Scheduled Notification State
  const [editingScheduled, setEditingScheduled] = useState(null);
  const [editTitle, setEditTitle] = useState('');
  const [editMessage, setEditMessage] = useState('');
  const [editUrl, setEditUrl] = useState('');
  const [editDateTime, setEditDateTime] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [editFeedback, setEditFeedback] = useState(null);

  // AI Campaign Studio & Auto-Pilot State
  const [aiContext, setAiContext] = useState(null);
  const [aiEngineUsed, setAiEngineUsed] = useState(null);
  const [aiSuggestions, setAiSuggestions] = useState([]);
  const [aiPredictions, setAiPredictions] = useState(null);
  const [aiWebNotes, setAiWebNotes] = useState(null);
  const [aiHistoryContext, setAiHistoryContext] = useState(null);
  const [isLoadingAi, setIsLoadingAi] = useState(false);
  const [aiError, setAiError] = useState(null);
  const [aiAutoPilotConfig, setAiAutoPilotConfig] = useState({
    enabled: false,
    lastScheduledDate: null,
    lastRunAt: null,
    geminiApiKey: null
  });
  const [isSavingAutoPilot, setIsSavingAutoPilot] = useState(false);
  const [showAutoPilotModal, setShowAutoPilotModal] = useState(false);
  const [customApiKeyInput, setCustomApiKeyInput] = useState('');

  // Install app (PWA) button state
  const [isStandaloneApp, setIsStandaloneApp] = useState(() => isRunningStandalone());
  const [hasInstallPrompt, setHasInstallPrompt] = useState(() => Boolean(getDeferredInstallPrompt()));
  const [showInstallHint, setShowInstallHint] = useState(false);
  const installHintTimerRef = useRef(null);

  // Keep the install button in sync if beforeinstallprompt fires after mount / app gets installed
  useEffect(() => {
    const handleBeforeInstallPrompt = (e) => {
      e.preventDefault();
      setHasInstallPrompt(true);
      setShowInstallHint(false);
    };
    const handleAppInstalled = () => {
      setIsStandaloneApp(true);
      setHasInstallPrompt(false);
      setShowInstallHint(false);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      if (installHintTimerRef.current) clearTimeout(installHintTimerRef.current);
    };
  }, []);

  async function handleInstallApp() {
    const p = getDeferredInstallPrompt();
    if (p) {
      try {
        p.prompt();
        const choice = await p.userChoice;
        if (choice && choice.outcome === 'accepted') {
          setIsStandaloneApp(true);
        }
      } catch (err) {
        console.warn('[Admin] Install prompt failed:', err);
      }
      clearDeferredInstallPrompt();
      setHasInstallPrompt(false);
      return;
    }
    setShowInstallHint(true);
    if (installHintTimerRef.current) clearTimeout(installHintTimerRef.current);
    installHintTimerRef.current = setTimeout(() => setShowInstallHint(false), 8000);
  }

  // Compute query dates based on rangeMode
  const queryParams = useMemo(() => {
    const now = new Date();
    let start = '';
    let end = now.toISOString().split('T')[0];

    if (rangeMode === 'today') {
      start = end;
    } else if (rangeMode === '7days') {
      const d = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      start = d.toISOString().split('T')[0];
    } else if (rangeMode === '30days') {
      const d = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      start = d.toISOString().split('T')[0];
    } else if (rangeMode === 'custom') {
      start = customStart;
      end = customEnd;
    }

    return { startDate: start, endDate: end };
  }, [rangeMode, customStart, customEnd]);

  // Format seconds into readable countdown string (e.g., 29m 45s or 45s)
  function formatSessionCountdown(secs) {
    if (secs <= 0) return 'Expired';
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    if (m > 0) return `${m}m ${String(s).padStart(2, '0')}s`;
    return `${s}s`;
  }

  // Handle Admin Logout & Session Cleanup
  const handleLogout = useCallback((isExpired = false) => {
    if (token) {
      fetch('/api/admin/logout', {
        method: 'POST',
        headers: { 'x-admin-token': token }
      }).catch(() => {});
    }
    setToken('');
    setSessionExpiresAt(0);
    setSessionRemainingSecs(0);
    sessionStorage.removeItem('bingo_admin_token');
    sessionStorage.removeItem('bingo_admin_expires_at');
    setStats(null);
    if (isExpired) {
      setAuthError('Your admin session expired after 30 minutes of inactivity. Please sign in again.');
    }
  }, [token]);

  // Extend / Refresh Session
  // Ops sections call this when the server answers 401
  const handleAdminUnauthorized = useCallback(() => handleLogout(true), [handleLogout]);

  // Support inbox unread count, reported by AdminSupportCard; shown on the header button, the tab
  // title and the installed app's icon badge (where the platform supports it).
  const [supportUnread, setSupportUnread] = useState(0);
  const handleSupportUnread = useCallback((n) => setSupportUnread(Number(n) || 0), []);

  // Sections (Overview, Games, ...): kept in the address so a reload opens the same one.
  const [section, setSection] = useState(() => (typeof window === 'undefined' ? 'overview' : sectionFromHash()));
  const goToSection = useCallback((id) => {
    const next = SECTION_IDS.includes(id) ? id : 'overview';
    setSection(next);
    try { window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}#${next}`); } catch {}
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);
  useEffect(() => {
    const onHash = () => setSection(sectionFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  // One call for friends, push languages, game alerts and counters (several cards share it).
  const [alertDays, setAlertDays] = useState(7);
  const platform = useAdminPoll(`/api/admin/platform?days=${alertDays}`, token, { onUnauthorized: handleAdminUnauthorized });
  const baseTitleRef = useRef(typeof document !== 'undefined' ? document.title : '');
  useEffect(() => {
    const base = baseTitleRef.current || 'Bingo Control Center';
    document.title = supportUnread > 0 ? `(${supportUnread}) ${base}` : base;
    try {
      if (supportUnread > 0 && navigator.setAppBadge) navigator.setAppBadge(supportUnread).catch(() => {});
      else if (navigator.clearAppBadge) navigator.clearAppBadge().catch(() => {});
    } catch {}
  }, [supportUnread]);
  const scrollToSupport = useCallback(() => {
    goToSection('moderation');
    setTimeout(() => document.getElementById('support')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  }, [goToSection]);
  // Opened from a support notification (#support): bring the inbox into view once it renders.
  useEffect(() => {
    if (!token || window.location.hash !== '#support') return undefined;
    const timer = setTimeout(scrollToSupport, 600);
    return () => clearTimeout(timer);
  }, [token, scrollToSupport]);
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return undefined;
    const onMessage = (event) => {
      if (event.data?.type === 'SUPPORT_NOTIFICATION_CLICK') scrollToSupport();
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, [scrollToSupport]);

  const extendSession = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch('/api/admin/session', {
        headers: { 'x-admin-token': token }
      });
      if (res.status === 401) {
        handleLogout(true);
        return;
      }
      const data = await res.json();
      if (data.success && data.expiresAt) {
        setSessionExpiresAt(data.expiresAt);
        setSessionRemainingSecs(Math.max(0, Math.floor((data.expiresAt - Date.now()) / 1000)));
        sessionStorage.setItem('bingo_admin_expires_at', String(data.expiresAt));
      }
    } catch {}
  }, [token, handleLogout]);

  // Session Expiration Countdown Timer (1-second tick)
  useEffect(() => {
    if (!token || !sessionExpiresAt) return;

    const timer = setInterval(() => {
      const now = Date.now();
      const diffSecs = Math.max(0, Math.floor((sessionExpiresAt - now) / 1000));
      setSessionRemainingSecs(diffSecs);

      if (diffSecs <= 0) {
        clearInterval(timer);
        handleLogout(true);
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [token, sessionExpiresAt, handleLogout]);

  // User Inactivity Extension (Debounced: extends session on user interaction)
  useEffect(() => {
    if (!token) return;

    let lastInteraction = Date.now();
    const handleUserInteraction = () => {
      const now = Date.now();
      if (now - lastInteraction > 45000) {
        lastInteraction = now;
        extendSession();
      }
    };

    window.addEventListener('mousedown', handleUserInteraction, { passive: true });
    window.addEventListener('keydown', handleUserInteraction, { passive: true });
    window.addEventListener('touchstart', handleUserInteraction, { passive: true });

    return () => {
      window.removeEventListener('mousedown', handleUserInteraction);
      window.removeEventListener('keydown', handleUserInteraction);
      window.removeEventListener('touchstart', handleUserInteraction);
    };
  }, [token, extendSession]);

  // Fetch Dashboard Stats & Scheduled Queue
  const fetchDashboardData = useCallback(async (authToken = token) => {
    if (!authToken) return;
    setIsLoading(true);
    try {
      const query = new URLSearchParams();
      if (queryParams.startDate) query.append('startDate', queryParams.startDate);
      if (queryParams.endDate) query.append('endDate', queryParams.endDate);

      const [statsRes, historyRes, scheduledRes, autopilotRes] = await Promise.all([
        fetch(`/api/admin/stats?${query.toString()}`, {
          headers: { 'x-admin-token': authToken }
        }),
        fetch('/api/admin/push/history', {
          headers: { 'x-admin-token': authToken }
        }),
        fetch('/api/admin/push/scheduled', {
          headers: { 'x-admin-token': authToken }
        }),
        fetch('/api/admin/ai-push/autopilot', {
          headers: { 'x-admin-token': authToken }
        }).catch(() => null)
      ]);

      if (statsRes.status === 401 || historyRes.status === 401) {
        handleLogout(true);
        return;
      }

      // Check if server refreshed session expiration
      const remainingHeader = statsRes.headers.get('x-admin-session-remaining');
      if (remainingHeader) {
        const remainingMs = parseInt(remainingHeader, 10);
        if (!isNaN(remainingMs) && remainingMs > 0) {
          const newExp = Date.now() + remainingMs;
          setSessionExpiresAt(newExp);
          setSessionRemainingSecs(Math.floor(remainingMs / 1000));
          sessionStorage.setItem('bingo_admin_expires_at', String(newExp));
        }
      }

      const statsData = await statsRes.json();
      const historyData = await historyRes.json();
      const scheduledData = scheduledRes.ok ? await scheduledRes.json() : null;

      if (autopilotRes && autopilotRes.ok) {
        try {
          const apData = await autopilotRes.json();
          if (apData.success && apData.config) {
            setAiAutoPilotConfig(apData.config);
            setCustomApiKeyInput(apData.config.geminiApiKey || '');
          }
        } catch {}
      }

      if (statsData.success) {
        const currentStats = statsData.stats;
        setStats(currentStats);

        // Check local vault snapshot to see if Render container was redeployed and wiped
        try {
          const rawVault = localStorage.getItem('_b_admin_stats_vault');
          if (rawVault) {
            const savedSnapshot = JSON.parse(rawVault);
            const savedBotTotal = savedSnapshot?.stats?.botOverview?.totalMatches || savedSnapshot?.backupData?.botStats?.totalMatches || 0;
            const currentBotTotal = currentStats?.botOverview?.totalMatches || 0;

            if (currentBotTotal === 0 && savedBotTotal > 0) {
              setRedeployAlert({
                savedMatches: savedBotTotal,
                savedUsers: savedSnapshot?.stats?.overview?.totalUsers || Object.keys(savedSnapshot?.backupData?.users || {}).length || 0,
                timestamp: savedSnapshot?.timestamp || Date.now(),
                snapshotData: savedSnapshot?.backupData || savedSnapshot?.stats
              });
            } else {
              setRedeployAlert(null);
            }
          }

          // If currentStats has data, update the local vault snapshot silently
          if ((currentStats?.botOverview?.totalMatches || 0) > 0 || (currentStats?.overview?.totalUsers || 0) > 0) {
            // Also fetch raw backup silently for exact store restoration
            fetch('/api/admin/backup/export', { headers: { 'x-admin-token': authToken } })
              .then(r => r.json())
              .then(bData => {
                localStorage.setItem('_b_admin_stats_vault', JSON.stringify({
                  stats: currentStats,
                  backupData: bData.backup || null,
                  timestamp: Date.now()
                }));
              })
              .catch(() => {
                localStorage.setItem('_b_admin_stats_vault', JSON.stringify({
                  stats: currentStats,
                  timestamp: Date.now()
                }));
              });
          }
        } catch {}
      }
      if (historyData.success) {
        const rawHistory = historyData.history || [];
        const sorted = [...rawHistory].sort((a, b) => {
          const timeA = a.sentAt ? new Date(a.sentAt).getTime() : 0;
          const timeB = b.sentAt ? new Date(b.sentAt).getTime() : 0;
          return timeB - timeA;
        });
        setHistoryList(sorted);
      }
      if (scheduledData && scheduledData.success) {
        setScheduledList(scheduledData.scheduled || []);
      }
    } catch (err) {
      console.warn('[Admin] Failed to fetch dashboard data:', err);
    } finally {
      setIsLoading(false);
    }
  }, [token, queryParams]);

  // Fetch only the scheduled notifications list
  const fetchScheduledQueue = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch('/api/admin/push/scheduled', {
        headers: { 'x-admin-token': token }
      });
      const data = await res.json();
      if (data.success) {
        setScheduledList(data.scheduled || []);
      }
    } catch {}
  }, [token]);

  // Fetch AI Contextual Suggestions
  const fetchAiSuggestions = useCallback(async () => {
    if (!token) return;
    setIsLoadingAi(true);
    setAiError(null);
    try {
      const res = await fetch('/api/admin/ai-push/suggestions', {
        headers: { 'x-admin-token': token }
      });
      const data = await res.json();
      if (data.success) {
        setAiContext(data.context || null);
        setAiEngineUsed(data.engineUsed || null);
        setAiSuggestions(data.suggestions || []);
        setAiPredictions(data.predictions || null);
        setAiWebNotes(data.webAnalysisNotes || null);
        setAiHistoryContext(data.historyContext || null);
      } else {
        setAiError(data.error || 'Failed to generate AI suggestions');
      }
    } catch {
      setAiError('Network error while generating AI suggestions');
    } finally {
      setIsLoadingAi(false);
    }
  }, [token]);

  // Handle Instant AI Auto-Schedule & Advance Notice Broadcast
  async function handleInstantAiSchedule(sugg) {
    if (!token || !sugg) return;
    setIsSendingPush(true);
    setPushFeedback(null);
    try {
      const res = await fetch('/api/admin/ai-push/auto-schedule', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-token': token
        },
        body: JSON.stringify({
          title: sugg.title,
          message: sugg.message,
          url: sugg.url || '/lobby',
          scheduledAt: sugg.scheduledAt
        })
      });
      const data = await res.json();
      if (data.success) {
        setPushFeedback({
          type: 'success',
          text: `Campaign "${sugg.title}" scheduled for ${sugg.scheduledAtDesc || new Date(sugg.scheduledAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}. It will be sent directly at that time.`
        });
        fetchScheduledQueue();
      } else {
        setPushFeedback({ type: 'error', text: data.error || 'Failed to auto-schedule notification' });
      }
    } catch {
      setPushFeedback({ type: 'error', text: 'Network error scheduling AI campaign' });
    } finally {
      setIsSendingPush(false);
    }
  }

  // Use AI suggestion inside standard form
  function handleUseAiSuggestion(sugg) {
    if (!sugg) return;
    setPushTitle(sugg.title);
    setPushMessage(sugg.message);
    setPushUrl(sugg.url || '/lobby');
    setDeliveryMode('scheduled');
    if (sugg.scheduledAt) {
      const d = new Date(sugg.scheduledAt);
      const localIso = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
      setScheduledDateTime(localIso);
    }
    const formElem = document.getElementById('pushBroadcastForm');
    if (formElem) {
      formElem.scrollIntoView({ behavior: 'smooth' });
    }
  }

  // Toggle Auto-Pilot
  async function handleToggleAutoPilot(newVal) {
    if (!token) return;
    setIsSavingAutoPilot(true);
    try {
      const res = await fetch('/api/admin/ai-push/autopilot', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-token': token
        },
        body: JSON.stringify({ enabled: newVal })
      });
      const data = await res.json();
      if (data.success) {
        setAiAutoPilotConfig(data.config);
      }
    } catch (err) {
      console.warn('Failed to update autopilot:', err);
    } finally {
      setIsSavingAutoPilot(false);
    }
  }

  // Save Auto-Pilot & API Key Settings
  async function handleSaveAutoPilotSettings(e) {
    e.preventDefault();
    if (!token) return;
    setIsSavingAutoPilot(true);
    try {
      const res = await fetch('/api/admin/ai-push/autopilot', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-token': token
        },
        body: JSON.stringify({
          enabled: aiAutoPilotConfig.enabled,
          geminiApiKey: customApiKeyInput
        })
      });
      const data = await res.json();
      if (data.success) {
        setAiAutoPilotConfig(data.config);
        setShowAutoPilotModal(false);
        fetchAiSuggestions();
      }
    } catch (err) {
      alert('Error updating Auto-Pilot settings: ' + err.message);
    } finally {
      setIsSavingAutoPilot(false);
    }
  }

  // Calculate user-friendly relative countdown string
  function getRelativeTimeDesc(dateTimeStr) {
    if (!dateTimeStr) return '';
    const diffMs = new Date(dateTimeStr).getTime() - Date.now();
    if (diffMs <= 0) return 'momentarily';
    const mins = Math.round(diffMs / 60000);
    if (mins < 60) return `~${mins} minute(s)`;
    const hours = Math.floor(mins / 60);
    const remMins = mins % 60;
    if (hours < 24) return `~${hours}h ${remMins}m`;
    const days = Math.round(hours / 24);
    return `~${days} day(s)`;
  }

  // Restore saved snapshot to server
  async function handleRestoreSnapshot() {
    if (!redeployAlert?.snapshotData) return;
    setIsRestoring(true);
    try {
      const res = await fetch('/api/admin/backup/restore', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-token': token
        },
        body: JSON.stringify({ backupData: redeployAlert.snapshotData })
      });
      const data = await res.json();
      if (data.success) {
        setStats(data.stats);
        setRedeployAlert(null);
        alert('All bot matches and metrics successfully restored to server!');
        fetchDashboardData();
      } else {
        alert(data.error || 'Failed to restore snapshot');
      }
    } catch {
      alert('Error connecting to server to restore snapshot');
    } finally {
      setIsRestoring(false);
    }
  }

  // Export complete analytics backup file
  async function handleExportBackup() {
    try {
      const res = await fetch('/api/admin/backup/export', {
        headers: { 'x-admin-token': token }
      });
      const data = await res.json();
      if (data.success && data.backup) {
        const blob = new Blob([JSON.stringify(data.backup, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `bingo-analytics-backup-${new Date().toISOString().split('T')[0]}.json`;
        a.click();
        URL.revokeObjectURL(url);
      }
    } catch (err) {
      alert('Failed to export backup: ' + err.message);
    }
  }

  // Every server record as one gzip file, for tools/backup/restore.mjs
  async function handleFullBackup() {
    try {
      const res = await fetch('/api/admin/backup/full', { headers: { 'x-admin-token': token } });
      if (!res.ok) throw new Error(res.status === 429 ? 'Too many downloads. Try again in a minute.' : `Server answered ${res.status}`);
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = `khelo-backup-${new Date().toISOString().split('T')[0]}.json.gz`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      alert('Failed to download the backup: ' + err.message);
    }
  }

  // Delete one player's data: count first, then ask
  async function handleErasePlayer() {
    const id = window.prompt('Friend code, device id or usr_ id of the player:')?.trim();
    if (!id) return;
    const send = async (confirm) => {
      const res = await fetch('/api/admin/privacy/erase', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-token': token },
        body: JSON.stringify({ id, confirm })
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error || 'Request failed');
      return data;
    };
    try {
      const found = await send(false);
      if (found.notFound) { alert('Nothing found for that id.'); return; }
      const list = Object.entries(found.removed).map(([k, n]) => `${k}: ${n}`).join('\n');
      if (!window.confirm(`This permanently deletes:\n${list}`)) return;
      const done = await send(true);
      alert(done.pending ? 'Deleted. The database write will be retried shortly.' : 'Player data deleted.');
      fetchDashboardData();
    } catch (err) {
      alert('Failed to delete: ' + err.message);
    }
  }

  // Import analytics backup file
  async function handleImportBackup(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const backupData = JSON.parse(text);
      const res = await fetch('/api/admin/backup/restore', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-token': token
        },
        body: JSON.stringify({ backupData })
      });
      const data = await res.json();
      if (data.success) {
        setStats(data.stats);
        setRedeployAlert(null);
        alert('Backup successfully imported! All stats merged.');
        fetchDashboardData();
      } else {
        alert(data.error || 'Failed to import backup');
      }
    } catch (err) {
      alert('Invalid backup file format: ' + err.message);
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  // Initial fetch and periodic auto-refresh every 20 seconds
  useEffect(() => {
    if (token) {
      fetchDashboardData(token);
      fetchAiSuggestions();
      const interval = setInterval(() => {
        fetchDashboardData(token);
      }, 20000);
      return () => clearInterval(interval);
    }
  }, [token, fetchDashboardData, fetchAiSuggestions]);

  // Handle Login
  async function handleLoginSubmit(e) {
    e.preventDefault();
    if (!passwordInput.trim()) return;

    setIsLoggingIn(true);
    setAuthError('');

    try {
      const adminUserId = getOrCreateSecretUserId();
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: passwordInput, adminUserId })
      });

      const data = await res.json();

      if (res.status === 429) {
        setLockoutRemaining(data.remainingSeconds || 900);
        setAuthError(data.error || 'Too many attempts. Account locked.');
        return;
      }

      if (!res.ok || !data.success) {
        setAuthError(data.error || 'Invalid password.');
        return;
      }

      setToken(data.token);
      sessionStorage.setItem('bingo_admin_token', data.token);
      if (data.expiresAt) {
        setSessionExpiresAt(data.expiresAt);
        setSessionRemainingSecs(Math.max(0, Math.floor((data.expiresAt - Date.now()) / 1000)));
        sessionStorage.setItem('bingo_admin_expires_at', String(data.expiresAt));
      }
      setPasswordInput('');
      fetchDashboardData(data.token);
    } catch {
      setAuthError('Connection error. Server unreachable.');
    } finally {
      setIsLoggingIn(false);
    }
  }

  // Handle Push Send (Instant Broadcast or Scheduled for later)
  async function handleSendPush(e) {
    e.preventDefault();
    if (!pushTitle.trim() || !pushMessage.trim()) return;

    if (deliveryMode === 'scheduled') {
      const scheduledMs = new Date(scheduledDateTime).getTime();
      if (isNaN(scheduledMs) || scheduledMs <= Date.now()) {
        setPushFeedback({
          type: 'error',
          text: 'Please select a future date and time for scheduled notification.'
        });
        return;
      }
    }

    setIsSendingPush(true);
    setPushFeedback(null);

    try {
      const endpoint = deliveryMode === 'scheduled' ? '/api/admin/push/schedule' : '/api/admin/push/send';
      const payload = {
        title: pushTitle.trim(),
        message: pushMessage.trim(),
        url: pushUrl.trim() || '/lobby',
        ...(pushTitleHi.trim() && pushMessageHi.trim() ? { hi: { title: pushTitleHi.trim(), message: pushMessageHi.trim() } } : {}),
        ...(deliveryMode === 'scheduled' ? {
          scheduledAt: new Date(scheduledDateTime).toISOString()
        } : {})
      };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-token': token
        },
        body: JSON.stringify(payload)
      });

      const data = await res.json();
      if (data.success) {
        if (deliveryMode === 'scheduled') {
          setPushFeedback({
            type: 'success',
            text: `Notification scheduled successfully for ${new Date(scheduledDateTime).toLocaleString()}! It will broadcast directly to players at that time.`
          });
          setPushTitle('');
          setPushMessage('');
          setPushTitleHi('');
          setPushMessageHi('');
          fetchScheduledQueue();
          fetchDashboardData();
        } else {
          setPushFeedback({
            type: 'success',
            text: `Notification dispatched successfully! Delivered to ${data.deliveredCount} phone(s)/device(s). ${data.failedCount > 0 ? `(${data.failedCount} expired unsubscribed)` : ''}`
          });
          setPushTitle('');
          setPushMessage('');
          setPushTitleHi('');
          setPushMessageHi('');
          fetchDashboardData();
        }
      } else {
        setPushFeedback({ type: 'error', text: data.error || 'Failed to dispatch push notification.' });
      }
    } catch {
      setPushFeedback({ type: 'error', text: 'Network error sending notification.' });
    } finally {
      setIsSendingPush(false);
    }
  }

  // Handle Cancel Scheduled Notification
  async function handleCancelScheduled(id) {
    if (!window.confirm('Are you sure you want to cancel this scheduled notification?')) return;
    try {
      const res = await fetch(`/api/admin/push/scheduled/${id}`, {
        method: 'DELETE',
        headers: { 'x-admin-token': token }
      });
      const data = await res.json();
      if (data.success) {
        setScheduledList((prev) => prev.filter((item) => item.id !== id));
      } else {
        alert(data.error || 'Failed to cancel scheduled notification');
      }
    } catch {
      alert('Network error while canceling scheduled notification.');
    }
  }

  // Open Edit Scheduled Notification Modal
  function handleOpenEditScheduled(item) {
    setEditingScheduled(item);
    setEditTitle(item.title);
    setEditMessage(item.message);
    setEditUrl(item.url || '/lobby');
    setEditDateTime(new Date(item.scheduledAt - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16));
    setEditFeedback(null);
  }

  // Save Edited Scheduled Notification
  async function handleSaveEditScheduled(e) {
    e.preventDefault();
    if (!editingScheduled || !editTitle.trim() || !editMessage.trim()) return;

    const scheduledMs = new Date(editDateTime).getTime();
    if (isNaN(scheduledMs) || scheduledMs <= Date.now()) {
      setEditFeedback({ type: 'error', text: 'Please select a future date and time for the scheduled trigger.' });
      return;
    }

    setIsSavingEdit(true);
    setEditFeedback(null);

    try {
      const res = await fetch(`/api/admin/push/scheduled/${editingScheduled.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-token': token
        },
        body: JSON.stringify({
          title: editTitle.trim(),
          message: editMessage.trim(),
          url: editUrl.trim() || '/lobby',
          scheduledAt: new Date(editDateTime).toISOString()
        })
      });

      const data = await res.json();
      if (data.success && data.scheduledItem) {
        setScheduledList((prev) =>
          prev
            .map((item) => (item.id === editingScheduled.id ? data.scheduledItem : item))
            .sort((a, b) => a.scheduledAt - b.scheduledAt)
        );
        setEditingScheduled(null);
      } else {
        setEditFeedback({ type: 'error', text: data.error || 'Failed to update scheduled notification.' });
      }
    } catch {
      setEditFeedback({ type: 'error', text: 'Network error updating scheduled notification.' });
    } finally {
      setIsSavingEdit(false);
    }
  }


  // Handle Change Password
  async function handleChangePassword(e) {
    e.preventDefault();
    if (newPwd !== confirmPwd) {
      setPwdFeedback({ type: 'error', text: 'New passwords do not match' });
      return;
    }
    if (newPwd.length < 8) {
      setPwdFeedback({ type: 'error', text: 'Password must be at least 8 characters' });
      return;
    }

    try {
      const res = await fetch('/api/admin/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-token': token
        },
        body: JSON.stringify({
          currentPassword: currentPwd,
          newPassword: newPwd
        })
      });

      const data = await res.json();
      if (data.success) {
        setPwdFeedback({ type: 'success', text: 'Password changed successfully!' });
        setTimeout(() => {
          setShowPasswordModal(false);
          setCurrentPwd('');
          setNewPwd('');
          setConfirmPwd('');
          setPwdFeedback(null);
        }, 1500);
      } else {
        setPwdFeedback({ type: 'error', text: data.error || 'Failed to update password' });
      }
    } catch {
      setPwdFeedback({ type: 'error', text: 'Network error updating password' });
    }
  }

  // If Not Authenticated: Render Login Card
  if (!token) {
    return (
      <div className="admin-page">
        <div className="admin-login-wrapper">
          <div className="admin-login-card">
            <div className="admin-login-icon">
              <LockIcon size={28} />
            </div>
            <h2>Executive Console</h2>
            <p>Enter the secure password to access the Bingo administrative metrics and push broadcasting station.</p>

            {authError && (
              <div className="admin-error-box">
                {authError}
              </div>
            )}

            <form onSubmit={handleLoginSubmit}>
              <div className="admin-form-group">
                <label>Admin Access Key</label>
                <PasswordField
                  placeholder="Enter security password..."
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  disabled={lockoutRemaining > 0 || isLoggingIn}
                  autoComplete="current-password"
                  autoFocus
                />
              </div>

              <button
                type="submit"
                className="admin-btn admin-btn-primary"
                disabled={lockoutRemaining > 0 || isLoggingIn}
              >
                {isLoggingIn ? 'Authenticating...' : 'Unlock Console'}
              </button>

              <p style={{ marginTop: '14px', fontSize: '0.78rem', color: '#94a3b8', textAlign: 'center', lineHeight: 1.4 }}>
                <em>Notice:</em> Sign-in needs <code>ADMIN_PASSWORD</code> set on the server (Render environment). There is no default password.
              </p>
            </form>
          </div>
        </div>
      </div>
    );
  }

  const overview = stats?.overview || {};
  const botOverview = stats?.botOverview || {};
  const todayHourly = stats?.todayHourlyActivity || [];
  const pushFunnel = stats?.pushFunnel || overview.pushFunnel || {};

  return (
    <div className="admin-page">
      {/* Top Header */}
      <header className="admin-header">
        <div className="admin-header-left">
          <h1 className="admin-header-title">Bingo Control Center</h1>
          <div className="admin-live-badge">
            <span className="admin-live-dot" />
            <span>{overview.currentlyActiveUsers || 0} Online Right Now</span>
          </div>

          {stats?.persistenceStatus?.isConnected ? (
            <div className="admin-db-badge connected" title="PostgreSQL Cloud Database Connected - Permanent Storage active across all rebuilds and deploys">
              <span className="admin-db-dot green" />
              <span>PostgreSQL Active (Permanent)</span>
            </div>
          ) : (
            <div
              className="admin-db-badge ephemeral"
              onClick={() => setShowDbModal(true)}
              title="Running on Render Free Tier ephemeral storage. Click for instructions to connect a Free PostgreSQL Database."
            >
              <span className="admin-db-dot yellow" />
              <span>Ephemeral Storage</span>
              <span className="admin-db-action">Connect Free SQL</span>
            </div>
          )}

          {/* Real-time Session Expiration Badge */}
          {sessionRemainingSecs > 0 && (
            <div
              className={`admin-session-badge ${sessionRemainingSecs < 180 ? 'warning' : ''}`}
              onClick={extendSession}
              title={`Admin session expires in ${formatSessionCountdown(sessionRemainingSecs)} of inactivity. Click or interact to extend session.`}
            >
              <ClockIcon size={13} color={sessionRemainingSecs < 180 ? '#f87171' : '#a5b4fc'} />
              <span>Session: {formatSessionCountdown(sessionRemainingSecs)}</span>
            </div>
          )}
        </div>

        <div className="admin-header-actions">
          <button
            type="button"
            className="admin-icon-btn"
            onClick={scrollToSupport}
            title={supportUnread > 0 ? `${supportUnread} unread support message${supportUnread === 1 ? '' : 's'}` : 'Support inbox'}
            aria-label={supportUnread > 0 ? `Support inbox, ${supportUnread} unread` : 'Support inbox'}
            style={{ position: 'relative' }}
          >
            <BellIcon size={18} color={supportUnread > 0 ? '#f59e0b' : '#94a3b8'} />
            {supportUnread > 0 && (
              <span
                aria-hidden="true"
                style={{
                  position: 'absolute', top: '-6px', right: '-6px', minWidth: '18px', height: '18px', padding: '0 5px',
                  borderRadius: '9px', background: '#ef4444', color: '#fff', fontSize: '0.68rem', fontWeight: 700,
                  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', lineHeight: 1
                }}
              >
                {supportUnread > 99 ? '99+' : supportUnread}
              </span>
            )}
          </button>
          {!isStandaloneApp && (
            <button
              type="button"
              className="admin-icon-btn admin-install-btn"
              onClick={handleInstallApp}
              title={hasInstallPrompt ? 'Install app' : 'Install app (use your browser menu if no prompt appears)'}
              aria-label="Install app"
            >
              <InstallIcon size={18} color="#4ade80" />
            </button>
          )}
          <input
            type="file"
            ref={fileInputRef}
            accept=".json"
            style={{ display: 'none' }}
            onChange={handleImportBackup}
          />
          <button
            type="button"
            className="admin-icon-btn"
            onClick={() => fetchDashboardData()}
            disabled={isLoading}
            title={isLoading ? 'Syncing data...' : 'Refresh dashboard'}
            aria-label="Refresh dashboard"
          >
            <RefreshIcon size={18} className={isLoading ? 'admin-spin' : ''} />
          </button>
          <button
            type="button"
            className="admin-icon-btn"
            onClick={() => goToSection('settings')}
            title="Settings: password, backups, database"
            aria-label="Settings"
          >
            <SettingsIcon size={18} color="#facc15" />
          </button>
          <button
            type="button"
            className="admin-icon-btn admin-danger"
            onClick={() => handleLogout(false)}
            title="Logout"
            aria-label="Logout"
          >
            <LogoutIcon size={18} color="#f87171" />
          </button>
        </div>

        {showInstallHint && !isStandaloneApp && (
          <div className="admin-install-hint" role="status">
            Use your browser menu and choose Install app / Add to Home Screen.
          </div>
        )}
      </header>

      {/* Render Container Redeployment Recovery Banner */}
      {redeployAlert && (
        <div className="admin-redeploy-banner" style={{
          margin: '0 0 18px 0',
          padding: '14px 18px',
          borderRadius: '12px',
          background: 'rgba(234, 179, 8, 0.12)',
          border: '1px solid rgba(234, 179, 8, 0.45)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '16px',
          flexWrap: 'wrap',
          boxShadow: '0 8px 24px rgba(234, 179, 8, 0.15)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <RefreshIcon size={24} color="#fde047" />
            <div>
              <strong style={{ color: '#fde047', fontSize: '0.94rem' }}>Render Container Reset Detected</strong>
              <p style={{ margin: '3px 0 0', fontSize: '0.82rem', color: '#fef08a', lineHeight: 1.4 }}>
                The server container was rebuilt on update, but your browser vault holds a saved snapshot ({redeployAlert.savedMatches} bot matches, {redeployAlert.savedUsers} users from {new Date(redeployAlert.timestamp).toLocaleTimeString()}).
              </p>
            </div>
          </div>
          <button
            type="button"
            className="admin-btn admin-btn-primary admin-btn-auto"
            onClick={handleRestoreSnapshot}
            disabled={isRestoring}
            style={{ background: 'linear-gradient(135deg, #eab308, #ca8a04)', color: '#000', fontWeight: 'bold' }}
          >
            {isRestoring ? 'Restoring...' : 'Restore Snapshot to Server'}
          </button>
        </div>
      )}

      <AdminSectionNav section={section} onChange={goToSection} badges={{ moderation: supportUnread }} />

      {/* The range below drives the usage numbers, charts and Bingo bot table (GET /api/admin/stats). */}
      <AdminSection id="overview" active={section === 'overview'} title="Overview" description="Key numbers for today and the selected range.">
        <div className="admin-ops-stack">
          <AdminOverviewToday token={token} onUnauthorized={handleAdminUnauthorized} overview={overview} />
        </div>
        {/* Filter Bar */}
        <div className="admin-filter-bar">
          <div className="admin-range-pills">
            <button
              type="button"
              className={`admin-range-pill ${rangeMode === 'today' ? 'active' : ''}`}
              onClick={() => setRangeMode('today')}
            >
              Today
            </button>
            <button
              type="button"
              className={`admin-range-pill ${rangeMode === '7days' ? 'active' : ''}`}
              onClick={() => setRangeMode('7days')}
            >
              Last 7 Days
            </button>
            <button
              type="button"
              className={`admin-range-pill ${rangeMode === '30days' ? 'active' : ''}`}
              onClick={() => setRangeMode('30days')}
            >
              Last 30 Days
            </button>
            <button
              type="button"
              className={`admin-range-pill ${rangeMode === 'custom' ? 'active' : ''}`}
              onClick={() => setRangeMode('custom')}
            >
              Custom Range
            </button>
          </div>

          {rangeMode === 'custom' && (
            <div className="admin-date-inputs">
              <input
                type="date"
                className="admin-date-picker"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
              />
              <span style={{ color: '#94a3b8' }}>to</span>
              <input
                type="date"
                className="admin-date-picker"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
              />
            </div>
          )}

          {overview.percentageChange !== undefined && (
            <div className={`admin-percentage-pill ${overview.percentageChange >= 0 ? 'positive' : 'negative'}`}>
              <span>{overview.percentageChange >= 0 ? '▲ +' : '▼ '}{overview.percentageChange}%</span>
              <span style={{ fontSize: '0.75rem', opacity: 0.85 }}>vs previous period</span>
            </div>
          )}
        </div>
        {/* KPI Overview Grid */}
        <div className="admin-kpi-grid">
          {/* Total Downloads / PWA Installs */}
          <div className="admin-kpi-card">
            <div className="admin-kpi-top">
              <span className="admin-kpi-label">PWA Downloads & Installs</span>
              <div className="admin-kpi-icon" style={{ background: 'rgba(34, 197, 94, 0.15)' }}>
                <DownloadIcon size={20} color="#22c55e" />
              </div>
            </div>
            <div className="admin-kpi-value">{overview.pwaInstalledUsers || 0}</div>
            <div className="admin-kpi-subline">
              <span>Installed standalone application members</span>
            </div>
          </div>

          {/* Currently Active Users */}
          <div className="admin-kpi-card">
            <div className="admin-kpi-top">
              <span className="admin-kpi-label">Live Active Right Now</span>
              <div className="admin-kpi-icon" style={{ background: 'rgba(99, 102, 241, 0.15)' }}>
                <UsersIcon size={20} color="#6366f1" />
              </div>
            </div>
            <div className="admin-kpi-value" style={{ color: '#818cf8' }}>
              {overview.currentlyActiveUsers || 0}
            </div>
            <div className="admin-kpi-subline">
              <span>Pinged heartbeat in the last 5 minutes</span>
            </div>
          </div>

          {/* Total Unique Users in Range */}
          <div className="admin-kpi-card">
            <div className="admin-kpi-top">
              <span className="admin-kpi-label">Active Users In Period</span>
              <div className="admin-kpi-icon" style={{ background: 'rgba(236, 72, 153, 0.15)' }}>
                <UsersIcon size={20} color="#ec4899" />
              </div>
            </div>
            <div className="admin-kpi-value">{overview.activeInRangeUsers || overview.totalUsers || 0}</div>
            <div className="admin-kpi-subline">
              <span>Total distinct secret IDs tracked: {overview.totalUsers || 0}</span>
            </div>
          </div>

          {/* Website vs Application Breakdown */}
          <div className="admin-kpi-card">
            <div className="admin-kpi-top">
              <span className="admin-kpi-label">Browser vs App</span>
              <div className="admin-kpi-icon" style={{ background: 'rgba(245, 158, 11, 0.15)' }}>
                <DownloadIcon size={20} color="#f59e0b" />
              </div>
            </div>
            <div className="admin-kpi-value" style={{ fontSize: '1.4rem' }}>
              {overview.pwaInstalledUsers || 0} <span style={{ fontSize: '0.9rem', color: '#94a3b8' }}>App</span> / {overview.webBrowserUsers || 0} <span style={{ fontSize: '0.9rem', color: '#94a3b8' }}>Web</span>
            </div>
            <div className="admin-kpi-subline">
              <span>{overview.totalUsers > 0 ? Math.round(((overview.pwaInstalledUsers || 0) / overview.totalUsers) * 100) : 0}% installed application adoption</span>
            </div>
          </div>

          {/* Multiplayer Rooms & Matches */}
          <div className="admin-kpi-card">
            <div className="admin-kpi-top">
              <span className="admin-kpi-label">Multiplayer Matches</span>
              <div className="admin-kpi-icon" style={{ background: 'rgba(168, 85, 247, 0.15)' }}>
                <TrophyIcon size={20} color="#a855f7" />
              </div>
            </div>
            <div className="admin-kpi-value">{overview.totalRoomsCreated || 0}</div>
            <div className="admin-kpi-subline">
              <span>{overview.totalMatchesCompleted || 0} completed multiplayer rounds</span>
            </div>
          </div>

          {/* Push Notification Subscribers */}
          <div className="admin-kpi-card">
            <div className="admin-kpi-top">
              <span className="admin-kpi-label">Push Subscribers</span>
              <div className="admin-kpi-icon" style={{ background: 'rgba(234, 179, 8, 0.15)' }}>
                <BellIcon size={20} color="#eab308" />
              </div>
            </div>
            <div className="admin-kpi-value" style={{ color: '#facc15' }}>{overview.totalPushSubscribers || 0}</div>
            <div className="admin-kpi-subline">
              <span>Phones & devices receiving alerts</span>
            </div>
          </div>

          {/* Average Playing Time (Bot vs Multiplayer) */}
          <div className="admin-kpi-card">
            <div className="admin-kpi-top">
              <span className="admin-kpi-label">Average Match Time</span>
              <div className="admin-kpi-icon" style={{ background: 'rgba(20, 184, 166, 0.15)' }}>
                <ClockIcon size={20} color="#14b8a6" />
              </div>
            </div>
            <div className="admin-kpi-value" style={{ fontSize: '1.25rem', color: '#2dd4bf', display: 'flex', alignItems: 'baseline', gap: '8px', flexWrap: 'wrap' }}>
              <span>{formatDuration(overview.avgBotDurationSeconds)}</span>
              <span style={{ fontSize: '0.8rem', color: '#94a3b8' }}>Bot</span>
              <span style={{ color: '#475569' }}>/</span>
              <span>{formatDuration(overview.avgMultiplayerDurationSeconds)}</span>
              <span style={{ fontSize: '0.8rem', color: '#94a3b8' }}>Friends</span>
            </div>
            <div className="admin-kpi-subline">
              <span>Duration per completed match</span>
            </div>
          </div>

          {/* Average Multiplayer Room Size */}
          <div className="admin-kpi-card">
            <div className="admin-kpi-top">
              <span className="admin-kpi-label">Average Room Size</span>
              <div className="admin-kpi-icon" style={{ background: 'rgba(56, 189, 248, 0.15)' }}>
                <UsersIcon size={20} color="#38bdf8" />
              </div>
            </div>
            <div className="admin-kpi-value" style={{ color: '#38bdf8' }}>
              {overview.avgRoomSize || 2.0} <span style={{ fontSize: '0.85rem', color: '#94a3b8' }}>Players / Room</span>
            </div>
            <div className="admin-kpi-subline">
              <span>Multiplayer lobby participant density</span>
            </div>
          </div>

          {/* Push Click-Through & Play Conversion */}
          <div className="admin-kpi-card">
            <div className="admin-kpi-top">
              <span className="admin-kpi-label">Push CTR & Played %</span>
              <div className="admin-kpi-icon" style={{ background: 'rgba(168, 85, 247, 0.15)' }}>
                <BellIcon size={20} color="#c084fc" />
              </div>
            </div>
            <div className="admin-kpi-value" style={{ fontSize: '1.25rem', color: '#c084fc', display: 'flex', alignItems: 'baseline', gap: '8px', flexWrap: 'wrap' }}>
              <span>{pushFunnel.overallCtr || 0}%</span>
              <span style={{ fontSize: '0.8rem', color: '#94a3b8' }}>CTR</span>
              <span style={{ color: '#475569' }}>/</span>
              <span>{pushFunnel.overallConversionRate || 0}%</span>
              <span style={{ fontSize: '0.8rem', color: '#94a3b8' }}>Played</span>
            </div>
            <div className="admin-kpi-subline">
              <span>{pushFunnel.totalClicks || 0} clicked • {pushFunnel.totalConversions || 0} played game</span>
            </div>
          </div>
        </div>
      </AdminSection>

      <AdminSection id="games" active={section === 'games'} title="Games" description="Every game, Bingo included: plays, finishes, how people play and how long.">
        <div className="admin-ops-stack">
          <AdminGamesCard token={token} onUnauthorized={handleAdminUnauthorized} />
          <AdminFunnelCard token={token} onUnauthorized={handleAdminUnauthorized} />
          <AdminBalanceCard token={token} onUnauthorized={handleAdminUnauthorized} />
        </div>
        {/* Filter Bar */}
        <div className="admin-filter-bar admin-filter-bar-inline">
          <div className="admin-range-pills">
            <button
              type="button"
              className={`admin-range-pill ${rangeMode === 'today' ? 'active' : ''}`}
              onClick={() => setRangeMode('today')}
            >
              Today
            </button>
            <button
              type="button"
              className={`admin-range-pill ${rangeMode === '7days' ? 'active' : ''}`}
              onClick={() => setRangeMode('7days')}
            >
              Last 7 Days
            </button>
            <button
              type="button"
              className={`admin-range-pill ${rangeMode === '30days' ? 'active' : ''}`}
              onClick={() => setRangeMode('30days')}
            >
              Last 30 Days
            </button>
            <button
              type="button"
              className={`admin-range-pill ${rangeMode === 'custom' ? 'active' : ''}`}
              onClick={() => setRangeMode('custom')}
            >
              Custom Range
            </button>
          </div>

          {rangeMode === 'custom' && (
            <div className="admin-date-inputs">
              <input
                type="date"
                className="admin-date-picker"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
              />
              <span style={{ color: '#94a3b8' }}>to</span>
              <input
                type="date"
                className="admin-date-picker"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
              />
            </div>
          )}

          {overview.percentageChange !== undefined && (
            <div className={`admin-percentage-pill ${overview.percentageChange >= 0 ? 'positive' : 'negative'}`}>
              <span>{overview.percentageChange >= 0 ? '▲ +' : '▼ '}{overview.percentageChange}%</span>
              <span style={{ fontSize: '0.75rem', opacity: 0.85 }}>vs previous period</span>
            </div>
          )}
        </div>
        {/* Bot Mode Analytics & Win Ratio */}
        <div className="admin-bot-table-card">
          <div className="admin-chart-header">
            <div>
              <h3>Bot Mode Analytics & Win Ratios</h3>
              <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: '#94a3b8' }}>
                Tracks human vs artificial intelligence win rates across difficulty tiers (includes offline-synced matches)
              </p>
            </div>
            <div style={{ fontSize: '0.9rem', color: '#cbd5e1', fontWeight: 700 }}>
              Total Bot Matches: {botOverview.totalMatches || 0}
            </div>
          </div>

          <div className="admin-bot-diff-grid">
            {/* Beginner */}
            <div className="admin-diff-box">
              <div className="admin-diff-header">
                <span className="admin-diff-tag diff-beginner">Beginner Level</span>
                <span style={{ fontSize: '0.82rem', color: '#94a3b8' }}>
                  {botOverview.beginner?.total || 0} matches
                </span>
              </div>
              <div className="admin-ratio-bars">
                <div className="admin-ratio-bar-wrapper">
                  <div className="admin-user-bar" style={{ width: `${botOverview.beginner?.userWinRate || 0}%` }} title={`User Wins: ${botOverview.beginner?.userWinRate || 0}%`} />
                  <div className="admin-draw-bar" style={{ width: `${botOverview.beginner?.drawRate || 0}%` }} title={`Draws: ${botOverview.beginner?.drawRate || 0}%`} />
                  <div className="admin-bot-bar" style={{ width: `${botOverview.beginner?.botWinRate || 0}%` }} title={`Bot Wins: ${botOverview.beginner?.botWinRate || 0}%`} />
                </div>
              </div>
              <div className="admin-ratio-legend">
                <span style={{ color: '#4ade80' }}>
                  User Wins: {botOverview.beginner?.userWins || 0} ({botOverview.beginner?.userWinRate || 0}%)
                </span>
                <span style={{ color: '#facc15', fontWeight: 600 }}>
                  Draws: {botOverview.beginner?.draws || 0} ({botOverview.beginner?.drawRate || 0}%)
                </span>
                <span style={{ color: '#f87171' }}>
                  Bot Wins: {botOverview.beginner?.botWins || 0} ({botOverview.beginner?.botWinRate || 0}%)
                </span>
              </div>
            </div>

            {/* Intermediate */}
            <div className="admin-diff-box">
              <div className="admin-diff-header">
                <span className="admin-diff-tag diff-intermediate">Intermediate Level</span>
                <span style={{ fontSize: '0.82rem', color: '#94a3b8' }}>
                  {botOverview.intermediate?.total || 0} matches
                </span>
              </div>
              <div className="admin-ratio-bars">
                <div className="admin-ratio-bar-wrapper">
                  <div className="admin-user-bar" style={{ width: `${botOverview.intermediate?.userWinRate || 0}%` }} title={`User Wins: ${botOverview.intermediate?.userWinRate || 0}%`} />
                  <div className="admin-draw-bar" style={{ width: `${botOverview.intermediate?.drawRate || 0}%` }} title={`Draws: ${botOverview.intermediate?.drawRate || 0}%`} />
                  <div className="admin-bot-bar" style={{ width: `${botOverview.intermediate?.botWinRate || 0}%` }} title={`Bot Wins: ${botOverview.intermediate?.botWinRate || 0}%`} />
                </div>
              </div>
              <div className="admin-ratio-legend">
                <span style={{ color: '#4ade80' }}>
                  User Wins: {botOverview.intermediate?.userWins || 0} ({botOverview.intermediate?.userWinRate || 0}%)
                </span>
                <span style={{ color: '#facc15', fontWeight: 600 }}>
                  Draws: {botOverview.intermediate?.draws || 0} ({botOverview.intermediate?.drawRate || 0}%)
                </span>
                <span style={{ color: '#f87171' }}>
                  Bot Wins: {botOverview.intermediate?.botWins || 0} ({botOverview.intermediate?.botWinRate || 0}%)
                </span>
              </div>
            </div>

            {/* Pro */}
            <div className="admin-diff-box">
              <div className="admin-diff-header">
                <span className="admin-diff-tag diff-pro">Pro Level</span>
                <span style={{ fontSize: '0.82rem', color: '#94a3b8' }}>
                  {botOverview.pro?.total || 0} matches
                </span>
              </div>
              <div className="admin-ratio-bars">
                <div className="admin-ratio-bar-wrapper">
                  <div className="admin-user-bar" style={{ width: `${botOverview.pro?.userWinRate || 0}%` }} title={`User Wins: ${botOverview.pro?.userWinRate || 0}%`} />
                  <div className="admin-draw-bar" style={{ width: `${botOverview.pro?.drawRate || 0}%` }} title={`Draws: ${botOverview.pro?.drawRate || 0}%`} />
                  <div className="admin-bot-bar" style={{ width: `${botOverview.pro?.botWinRate || 0}%` }} title={`Bot Wins: ${botOverview.pro?.botWinRate || 0}%`} />
                </div>
              </div>
              <div className="admin-ratio-legend">
                <span style={{ color: '#4ade80' }}>
                  User Wins: {botOverview.pro?.userWins || 0} ({botOverview.pro?.userWinRate || 0}%)
                </span>
                <span style={{ color: '#facc15', fontWeight: 600 }}>
                  Draws: {botOverview.pro?.draws || 0} ({botOverview.pro?.drawRate || 0}%)
                </span>
                <span style={{ color: '#f87171' }}>
                  Bot Wins: {botOverview.pro?.botWins || 0} ({botOverview.pro?.botWinRate || 0}%)
                </span>
              </div>
            </div>
          </div>
        </div>
      </AdminSection>

      <AdminSection id="players" active={section === 'players'} title="Players & Friends" description="When people play, on which platform, and how they use friends.">
        <div className="admin-ops-stack">
          <AdminFriendsCard platform={platform} />
        </div>
        {/* Filter Bar */}
        <div className="admin-filter-bar admin-filter-bar-inline">
          <div className="admin-range-pills">
            <button
              type="button"
              className={`admin-range-pill ${rangeMode === 'today' ? 'active' : ''}`}
              onClick={() => setRangeMode('today')}
            >
              Today
            </button>
            <button
              type="button"
              className={`admin-range-pill ${rangeMode === '7days' ? 'active' : ''}`}
              onClick={() => setRangeMode('7days')}
            >
              Last 7 Days
            </button>
            <button
              type="button"
              className={`admin-range-pill ${rangeMode === '30days' ? 'active' : ''}`}
              onClick={() => setRangeMode('30days')}
            >
              Last 30 Days
            </button>
            <button
              type="button"
              className={`admin-range-pill ${rangeMode === 'custom' ? 'active' : ''}`}
              onClick={() => setRangeMode('custom')}
            >
              Custom Range
            </button>
          </div>

          {rangeMode === 'custom' && (
            <div className="admin-date-inputs">
              <input
                type="date"
                className="admin-date-picker"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
              />
              <span style={{ color: '#94a3b8' }}>to</span>
              <input
                type="date"
                className="admin-date-picker"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
              />
            </div>
          )}

          {overview.percentageChange !== undefined && (
            <div className={`admin-percentage-pill ${overview.percentageChange >= 0 ? 'positive' : 'negative'}`}>
              <span>{overview.percentageChange >= 0 ? '▲ +' : '▼ '}{overview.percentageChange}%</span>
              <span style={{ fontSize: '0.75rem', opacity: 0.85 }}>vs previous period</span>
            </div>
          )}
        </div>
        {/* Charts Grid */}
        <div className="admin-charts-grid">
          {/* Hourly Peak Time Chart */}
          {/* Hourly Peak Time Chart - Continuous Spline Area Chart */}
          <div className="admin-chart-card">
            <div className="admin-chart-header">
              <div>
                <h3>Today's Hourly Peak Time</h3>
                <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: '#94a3b8' }}>
                  Continuous traffic distribution by hour (00:00 to 23:00 IST)
                </p>
              </div>
              {hoveredHour !== null ? (
                <div
                  className="admin-peak-chip"
                  style={{
                    background: 'rgba(251, 191, 36, 0.2)',
                    borderColor: '#fbbf24',
                    color: '#fef08a'
                  }}
                >
                  Hour {String(hoveredHour).padStart(2, '0')}:00 - {String((hoveredHour + 1) % 24).padStart(2, '0')}:00 IST: {todayHourly[hoveredHour] || 0} visits {todayHourly[hoveredHour] > 0 && todayHourly[hoveredHour] === Math.max(...todayHourly, 0) ? '(Peak)' : ''}
                </div>
              ) : (
                overview.peakHour && (
                  <div className="admin-peak-chip">
                    Peak Time: {overview.peakHour} ({overview.peakHourPings || 0} visits)
                  </div>
                )
              )}
            </div>

            <div className="admin-hourly-chart-scroll">
            <div className="admin-hourly-chart" style={{ width: '100%', height: '220px', position: 'relative' }}>
              {(() => {
                const rawHourly = stats?.todayHourlyActivity;
                const hourly = Array.isArray(rawHourly) && rawHourly.length === 24
                  ? rawHourly
                  : (Array.isArray(rawHourly)
                      ? [...rawHourly, ...new Array(Math.max(0, 24 - rawHourly.length)).fill(0)].slice(0, 24)
                      : new Array(24).fill(0));

                const maxVal = Math.max(...hourly, 1);
                const baseY = 152;
                const topY = 30;
                const heightSpan = baseY - topY; // 122px
                const startX = 42;
                const endX = 688;
                const stepX = (endX - startX) / 23; // ~28.087px

                const points = hourly.map((count, hr) => ({
                  hr,
                  count,
                  x: startX + hr * stepX,
                  y: maxVal > 0 ? baseY - (count / maxVal) * heightSpan : baseY,
                  isPeak: count === maxVal && maxVal > 0
                }));

                // Smooth spline using cubic Bezier curve interpolation
                let linePath = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
                for (let i = 0; i < points.length - 1; i++) {
                  const p0 = points[i === 0 ? i : i - 1];
                  const p1 = points[i];
                  const p2 = points[i + 1];
                  const p3 = points[i + 2 < points.length ? i + 2 : i + 1];

                  const cp1x = p1.x + (p2.x - p0.x) / 6;
                  const cp1y = p1.y + (p2.y - p0.y) / 6;
                  const cp2x = p2.x - (p3.x - p1.x) / 6;
                  const cp2y = p2.y - (p3.y - p1.y) / 6;

                  linePath += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
                }

                const areaPath = `${linePath} L ${points[23].x.toFixed(1)} ${baseY} L ${points[0].x.toFixed(1)} ${baseY} Z`;
                const activePoint = hoveredHour !== null ? points[hoveredHour] : null;

                return (
                  <svg viewBox="0 0 720 200" width="100%" height="100%" style={{ overflow: 'visible' }}>
                    <defs>
                      <linearGradient id="hourSmoothGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#6366f1" stopOpacity="0.45" />
                        <stop offset="60%" stopColor="#6366f1" stopOpacity="0.12" />
                        <stop offset="100%" stopColor="#6366f1" stopOpacity="0.0" />
                      </linearGradient>
                      <linearGradient id="hourStrokeGrad" x1="0" y1="0" x2="1" y2="0">
                        <stop offset="0%" stopColor="#818cf8" />
                        <stop offset="50%" stopColor="#a855f7" />
                        <stop offset="100%" stopColor="#38bdf8" />
                      </linearGradient>
                      <filter id="peakGlow" x="-20%" y="-20%" width="140%" height="140%">
                        <feGaussianBlur stdDeviation="3" result="blur" />
                        <feMerge>
                          <feMergeNode in="blur" />
                          <feMergeNode in="SourceGraphic" />
                        </feMerge>
                      </filter>
                    </defs>

                    {/* Horizontal grid lines */}
                    <line x1={startX - 10} y1={topY} x2={endX + 15} y2={topY} stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
                    <line x1={startX - 10} y1={Math.round((topY + baseY) / 2)} x2={endX + 15} y2={Math.round((topY + baseY) / 2)} stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
                    <line x1={startX - 10} y1={baseY} x2={endX + 15} y2={baseY} stroke="rgba(255,255,255,0.12)" />

                    {/* Left Y-axis labels */}
                    <text x={startX - 14} y={topY + 3} fontSize="9" fill="#64748b" textAnchor="end">{maxVal}</text>
                    <text x={startX - 14} y={Math.round((topY + baseY) / 2) + 3} fontSize="9" fill="#64748b" textAnchor="end">{Math.round(maxVal / 2)}</text>
                    <text x={startX - 14} y={baseY + 3} fontSize="9" fill="#64748b" textAnchor="end">0</text>

                    {/* Continuous smooth area fill */}
                    <path d={areaPath} fill="url(#hourSmoothGrad)" />

                    {/* Continuous smooth stroke line */}
                    <path
                      d={linePath}
                      fill="none"
                      stroke="url(#hourStrokeGrad)"
                      strokeWidth="2.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />

                    {/* Hourly tick marks and labels for EVERY single hour (00h to 23h) */}
                    {points.map((p) => {
                      const isHovered = hoveredHour === p.hr;
                      return (
                        <g key={p.hr}>
                          {/* Vertical axis tick mark */}
                          <line
                            x1={p.x}
                            y1={baseY}
                            x2={p.x}
                            y2={baseY + 5}
                            stroke={isHovered ? '#fbbf24' : p.count > 0 ? '#818cf8' : 'rgba(255,255,255,0.15)'}
                            strokeWidth={isHovered ? 1.5 : 1}
                          />

                          {/* Each hour label (00, 01, 02 ... 23) */}
                          <text
                            x={p.x}
                            y={baseY + 18}
                            fontSize="8.5"
                            fontFamily="monospace"
                            fill={isHovered ? '#fbbf24' : p.count > 0 ? '#f8fafc' : '#64748b'}
                            fontWeight={isHovered || p.count > 0 ? '700' : '500'}
                            textAnchor="middle"
                            style={{ transition: 'fill 0.15s ease' }}
                          >
                            {String(p.hr).padStart(2, '0')}
                          </text>

                          {/* Continuous curve points for every hour */}
                          {p.isPeak ? (
                            <g>
                              <circle cx={p.x} cy={p.y} r="8.5" fill="none" stroke="#fbbf24" strokeWidth="1.2" opacity="0.6" />
                              <circle cx={p.x} cy={p.y} r="5" fill="#fbbf24" stroke="#0f172a" strokeWidth="2" filter="url(#peakGlow)" />
                            </g>
                          ) : p.count > 0 ? (
                            <circle cx={p.x} cy={p.y} r="4" fill="#818cf8" stroke="#0f172a" strokeWidth="1.8" />
                          ) : (
                            <circle cx={p.x} cy={p.y} r="2" fill="rgba(255,255,255,0.22)" />
                          )}

                          {/* Invisible interactive hover hit area for each hour */}
                          <rect
                            x={p.x - stepX / 2}
                            y={topY - 10}
                            width={stepX}
                            height={baseY - topY + 35}
                            fill="transparent"
                            cursor="pointer"
                            onMouseEnter={() => setHoveredHour(p.hr)}
                            onMouseLeave={() => setHoveredHour(null)}
                          >
                            <title>{`${String(p.hr).padStart(2, '0')}:00 - ${String((p.hr + 1) % 24).padStart(2, '0')}:00 IST: ${p.count} visits`}</title>
                          </rect>
                        </g>
                      );
                    })}

                    {/* Active hovered crosshair line & callout */}
                    {activePoint && (() => {
                      const tipWidth = 148;
                      const tipHeight = 44;
                      let tipX = activePoint.x - tipWidth / 2;
                      if (tipX < 40) tipX = 40;
                      if (tipX + tipWidth > 700) tipX = 700 - tipWidth;
                      const tipY = Math.max(12, activePoint.y - tipHeight - 12);

                      return (
                        <g style={{ pointerEvents: 'none' }}>
                          {/* Vertical dashed crosshair line */}
                          <line
                            x1={activePoint.x}
                            y1={topY}
                            x2={activePoint.x}
                            y2={baseY}
                            stroke="#fbbf24"
                            strokeWidth="1.5"
                            strokeDasharray="3 3"
                            opacity="0.85"
                          />

                          {/* Active glowing ring on curve */}
                          <circle
                            cx={activePoint.x}
                            cy={activePoint.y}
                            r="7"
                            fill="#fbbf24"
                            stroke="#ffffff"
                            strokeWidth="2.5"
                            filter="url(#peakGlow)"
                          />

                          {/* Floating tooltip callout box */}
                          <rect
                            x={tipX}
                            y={tipY}
                            width={tipWidth}
                            height={tipHeight}
                            rx="8"
                            fill="rgba(15, 20, 32, 0.95)"
                            stroke="#fbbf24"
                            strokeWidth="1.2"
                            filter="drop-shadow(0 6px 16px rgba(0,0,0,0.65))"
                          />
                          <text
                            x={tipX + tipWidth / 2}
                            y={tipY + 16}
                            fontSize="9.5"
                            fontWeight="700"
                            fill="#cbd5e1"
                            textAnchor="middle"
                          >
                            {String(activePoint.hr).padStart(2, '0')}:00 - {String((activePoint.hr + 1) % 24).padStart(2, '0')}:00 IST
                          </text>
                          <text
                            x={tipX + tipWidth / 2}
                            y={tipY + 33}
                            fontSize="11"
                            fontWeight="800"
                            fill={activePoint.isPeak ? '#fbbf24' : '#818cf8'}
                            textAnchor="middle"
                          >
                            {activePoint.count} Active Visits {activePoint.isPeak ? '(Peak)' : ''}
                          </text>
                        </g>
                      );
                    })()}
                  </svg>
                );
              })()}
            </div>
            </div>

            {/* Quick Metrics Bar below continuous chart */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '8px 16px',
                marginTop: '12px',
                paddingTop: '10px',
                borderTop: '1px solid rgba(255, 255, 255, 0.06)',
                fontSize: '0.8rem',
                color: '#94a3b8'
              }}
            >
              <div>
                Total Today: <strong style={{ color: '#818cf8' }}>{(stats?.todayHourlyActivity || []).reduce((a, b) => a + b, 0)}</strong> visits
              </div>
              <div>
                Peak Traffic: <strong style={{ color: '#fbbf24' }}>{overview.peakHour || '00:00 - 01:00'}</strong> ({overview.peakHourPings || 0} visits)
              </div>
              <div>
                Active Hours: <strong style={{ color: '#38bdf8' }}>{(stats?.todayHourlyActivity || []).filter(v => v > 0).length}</strong> / 24 hrs
              </div>
              <div>
                Current IST: <strong style={{ color: '#cbd5e1' }}>{getCurrentHourIST()}:00</strong>
              </div>
            </div>
          </div>

          {/* Platform Breakdown Donut Chart */}
          <div className="admin-chart-card">
            <div className="admin-chart-header">
              <h3>App vs Web Usage</h3>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '220px' }}>
              {(() => {
                const pwa = overview.pwaInstalledUsers || 0;
                const web = overview.webBrowserUsers || 0;
                const total = Math.max(pwa + web, 1);
                const pwaPct = Math.round((pwa / total) * 100);
                const webPct = 100 - pwaPct;
                const circumference = 2 * Math.PI * 40;
                const pwaStroke = (pwaPct / 100) * circumference;

                return (
                  <>
                    <svg width="130" height="130" viewBox="0 0 100 100">
                      <circle cx="50" cy="50" r="40" fill="transparent" stroke="rgba(255,255,255,0.08)" strokeWidth="14" />
                      <circle
                        cx="50" cy="50" r="40"
                        fill="transparent"
                        stroke="#22c55e"
                        strokeWidth="14"
                        strokeDasharray={`${pwaStroke} ${circumference}`}
                        strokeDashoffset={circumference / 4}
                        strokeLinecap="round"
                      />
                      <circle
                        cx="50" cy="50" r="40"
                        fill="transparent"
                        stroke="#6366f1"
                        strokeWidth="14"
                        strokeDasharray={`${circumference - pwaStroke} ${circumference}`}
                        strokeDashoffset={(circumference / 4) - pwaStroke}
                        strokeLinecap="round"
                      />
                      <text x="50" y="54" textAnchor="middle" fontSize="13" fontWeight="bold" fill="#fff">
                        {pwaPct}% App
                      </text>
                    </svg>

                    <div style={{ display: 'flex', gap: '16px', marginTop: '16px', fontSize: '0.84rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span style={{ width: '10px', height: '10px', borderRadius: '2px', background: '#22c55e' }} />
                        <span>App ({pwaPct}%)</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span style={{ width: '10px', height: '10px', borderRadius: '2px', background: '#6366f1' }} />
                        <span>Web ({webPct}%)</span>
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      </AdminSection>

      <AdminSection id="notifications" active={section === 'notifications'} title="Notifications" description="Push subscribers, game alerts, the new games intro, broadcasts and the in-app banner.">
        <div className="admin-ops-stack">
          <AdminPushAudienceCard platform={platform} days={alertDays} onDays={setAlertDays} />
          <AdminSoftLaunchCard token={token} onUnauthorized={handleAdminUnauthorized} />
          <AdminSiteSettingsCard token={token} onUnauthorized={handleAdminUnauthorized} />
        </div>
        {/* Push Notification Station */}
        <div className="admin-push-card">
          <div className="admin-chart-header">
            <div>
              <h3>Push Notification Broadcast Station</h3>
              <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: '#94a3b8' }}>
                Broadcast instant alerts or schedule automated notifications directly to players' phones & devices
              </p>
            </div>
            <span className="admin-peak-chip" style={{ background: 'rgba(234, 179, 8, 0.15)', color: '#facc15', borderColor: '#eab308' }}>
              {overview.totalPushSubscribers || 0} Active Subscribed Devices
            </span>
          </div>

          {overview.totalPushSubscribers === 0 && (
            <div style={{ margin: '12px 0', padding: '10px 14px', borderRadius: '8px', background: 'rgba(56, 189, 248, 0.1)', border: '1px solid rgba(56, 189, 248, 0.25)', fontSize: '0.82rem', color: '#93c5fd', lineHeight: 1.4 }}>
              <strong>Device Registration:</strong> Players visiting the app are politely asked to allow notifications on Home/Lobby. As soon as a player clicks <em>"Allow Alerts"</em> (or installs the PWA), their device token is securely registered here and will receive your broadcast alerts.
            </div>
          )}

          {pushFeedback && (
            <div className={`admin-push-status ${pushFeedback.type}`}>
              {pushFeedback.text}
            </div>
          )}

          {/* Push Funnel Metrics Grid */}
          <div className="admin-funnel-grid">
            <div className="admin-funnel-card">
              <span className="admin-funnel-label">1. Prompts Shown</span>
              <div className="admin-funnel-val">{pushFunnel.promptsShown || 0}</div>
              <span className="admin-funnel-sub">Times permission requested</span>
            </div>

            <div className="admin-funnel-card">
              <span className="admin-funnel-label">2. Permission Granted</span>
              <div className="admin-funnel-val" style={{ color: '#4ade80' }}>
                {pushFunnel.promptsGranted || 0}
              </div>
              <span className="admin-funnel-sub" style={{ color: '#86efac' }}>
                {pushFunnel.optInRate || 0}% Opt-In Consent Rate
              </span>
            </div>

            <div className="admin-funnel-card">
              <span className="admin-funnel-label">3. Total Clicks</span>
              <div className="admin-funnel-val" style={{ color: '#38bdf8' }}>
                {pushFunnel.totalClicks || 0}
              </div>
              <span className="admin-funnel-sub" style={{ color: '#7dd3fc' }}>
                {pushFunnel.overallCtr || 0}% Click-Through Rate (CTR)
              </span>
            </div>

            <div className="admin-funnel-card">
              <span className="admin-funnel-label">4. Played Game</span>
              <div className="admin-funnel-val" style={{ color: '#c084fc' }}>
                {pushFunnel.totalConversions || 0}
              </div>
              <span className="admin-funnel-sub" style={{ color: '#d8b4fe' }}>
                {pushFunnel.overallConversionRate || 0}% Downstream Conversion
              </span>
            </div>
          </div>

          {/* ========================================================================= */}
          {/* CAMPAIGN STUDIO & AUTO-PILOT                                              */}
          {/* ========================================================================= */}
          <div className="admin-ai-studio-card">
            <div className="admin-ai-header">
              <div className="admin-ai-title-group">
                <h4>
                  <SparklesIcon size={22} color="#c084fc" />
                  <span>Campaign Studio &amp; Scheduled Auto-Pilot</span>
                </h4>
                <p className="admin-ai-subtitle">
                  Context-aware system analyzes current situation, day, special festival/calendar events (e.g. <em>Chai Break</em>, <em>Work Break</em>, <em>Dinner Relaxation</em>), and peak player activity to draft highly engaging, friendly notifications with direct scheduled dispatch. <strong>100% Free of Cost!</strong>
                </p>

                <div className="admin-ai-status-row">
                  <div className="admin-ai-situation-pill">
                    <span>{aiContext?.timeSlot || 'Afternoon Chai Break Window'}</span>
                    <span>• Target: {aiContext?.targetDayName || aiContext?.dayName || 'Today'}</span>
                    <span>• Live: {aiContext?.currentTime || 'Live IST'}</span>
                  </div>

                  {aiContext?.specialOccasion && (
                    <div className="admin-ai-holiday-pill">
                      <span>{aiContext.specialOccasion.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{FE00}-\u{FE0F}]/gu, '').trim()}</span>
                    </div>
                  )}

                  <div className={`admin-ai-autopilot-badge ${aiAutoPilotConfig.enabled ? 'active' : 'idle'}`}>
                    <span>{aiAutoPilotConfig.enabled ? 'Auto-Pilot Active' : 'Auto-Pilot Idle'}</span>
                  </div>
                </div>
              </div>

              <div className="admin-ai-controls">
                <button
                  type="button"
                  className="admin-ai-gen-btn"
                  onClick={fetchAiSuggestions}
                  disabled={isLoadingAi}
                >
                  <SparklesIcon size={16} color="#ffffff" />
                  <span>{isLoadingAi ? 'Analyzing Context...' : 'Generate Suggestions'}</span>
                </button>

                <button
                  type="button"
                  className="admin-ai-autopilot-btn"
                  onClick={() => setShowAutoPilotModal(true)}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <SettingsIcon size={14} color="currentColor" />
                    <span>Auto-Pilot Settings</span>
                  </span>
                </button>
              </div>
            </div>

            {aiError && (
              <div style={{ padding: '8px 12px', borderRadius: '8px', background: 'rgba(239, 68, 68, 0.15)', color: '#fca5a5', fontSize: '0.82rem' }}>
                {aiError}
              </div>
            )}

            {/* Campaign Suggestions Cards */}
            {aiSuggestions && aiSuggestions.length > 0 && (
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', margin: '4px 0 10px' }}>
                  <span style={{ fontSize: '0.78rem', color: '#cbd5e1', fontWeight: 600 }}>
                    Automated Scheduling Studio
                  </span>
                  {aiContext?.recommendedTriggerDesc && (
                    <span style={{ fontSize: '0.78rem', color: '#fde047', fontWeight: 600 }}>
                      Recommended Trigger: {aiContext.recommendedTriggerDesc}
                    </span>
                  )}
                </div>

                {/* Predictive Audience Reaction & Daily Pacing Card */}
                {aiPredictions && (
                  <div className="admin-ai-predictions-card">
                    <div className="admin-ai-predictions-header">
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <span className={`admin-ai-pacing-pill ${aiPredictions.volumeStatus}`}>
                          <span style={{
                            width: '8px',
                            height: '8px',
                            borderRadius: '50%',
                            backgroundColor: aiPredictions.volumeStatus === 'optimal' ? '#4ade80' : aiPredictions.volumeStatus === 'moderate' ? '#fbbf24' : '#f87171',
                            display: 'inline-block',
                            marginRight: '6px'
                          }} />
                          <span>{aiPredictions.sentTodayCount} of {aiPredictions.maxOptimalDaily} Sent Today ({aiPredictions.fatigueIndex})</span>
                        </span>

                        <span className="admin-ai-buffer-badge">
                          <ClockIcon size={13} color="#38bdf8" />
                          <span>2-Hour Safety Buffer Active (Editable in Queue)</span>
                        </span>
                      </div>

                      {aiWebNotes && (
                        <span style={{ fontSize: '0.75rem', color: '#cbd5e1' }}>
                          {aiWebNotes}
                        </span>
                      )}
                    </div>

                    <div className="admin-ai-probability-grid">
                      <div className="admin-ai-prob-box">
                        <div className="admin-ai-prob-label">Open / Tap Rate</div>
                        <div className="admin-ai-prob-value green">
                          {aiPredictions.openProbability}%
                        </div>
                        <div className="admin-ai-prob-bar-bg">
                          <div className="admin-ai-prob-bar-fill green" style={{ width: `${Math.min(100, aiPredictions.openProbability * 2)}%` }} />
                        </div>
                        <div style={{ fontSize: '0.68rem', color: '#64748b', marginTop: '4px' }}>
                          ~{aiPredictions.projectedOpens} players engage
                        </div>
                      </div>

                      <div className="admin-ai-prob-box">
                        <div className="admin-ai-prob-label">Lockscreen View</div>
                        <div className="admin-ai-prob-value blue">
                          {aiPredictions.viewProbability}%
                        </div>
                        <div className="admin-ai-prob-bar-bg">
                          <div className="admin-ai-prob-bar-fill blue" style={{ width: `${aiPredictions.viewProbability}%` }} />
                        </div>
                        <div style={{ fontSize: '0.68rem', color: '#64748b', marginTop: '4px' }}>
                          Glance &amp; remember
                        </div>
                      </div>

                      <div className="admin-ai-prob-box">
                        <div className="admin-ai-prob-label">Swipe Away / Ignore</div>
                        <div className="admin-ai-prob-value gray">
                          {aiPredictions.ignoreProbability}%
                        </div>
                        <div className="admin-ai-prob-bar-bg">
                          <div className="admin-ai-prob-bar-fill gray" style={{ width: `${aiPredictions.ignoreProbability}%` }} />
                        </div>
                        <div style={{ fontSize: '0.68rem', color: '#64748b', marginTop: '4px' }}>
                          Passive dismiss
                        </div>
                      </div>

                      <div className="admin-ai-prob-box">
                        <div className="admin-ai-prob-label">App Delete / Mute Risk</div>
                        <div className={`admin-ai-prob-value ${aiPredictions.churnRiskProbability < 1.5 ? 'green' : aiPredictions.churnRiskProbability < 4 ? 'gray' : 'red'}`}>
                          {aiPredictions.churnRiskProbability}%
                        </div>
                        <div className="admin-ai-prob-bar-bg">
                          <div className={`admin-ai-prob-bar-fill ${aiPredictions.churnRiskProbability < 1.5 ? 'green' : aiPredictions.churnRiskProbability < 4 ? 'gray' : 'red'}`} style={{ width: `${Math.min(100, aiPredictions.churnRiskProbability * 10)}%` }} />
                        </div>
                        <div style={{ fontSize: '0.68rem', color: aiPredictions.churnRiskProbability < 1.5 ? '#4ade80' : '#f87171', marginTop: '4px' }}>
                          {aiPredictions.churnRiskProbability < 1.5 ? 'Very Low / Safe' : 'Caution'}
                        </div>
                      </div>
                    </div>

                    <div className="admin-ai-advice-banner">
                      <strong>Pacing Strategy:</strong> {aiPredictions.advice}
                    </div>

                    {aiHistoryContext?.sentTodayTitles?.length > 0 && (
                      <div className="admin-ai-memory-pill">
                        <span>
                          Sent earlier today: <em>"{aiHistoryContext.sentTodayTitles[0]}"</em> — Non-repeating unique copy ensured.
                        </span>
                      </div>
                    )}
                  </div>
                )}

                <div className="admin-ai-suggestions-grid">
                  {aiSuggestions.map((sugg) => (
                    <div key={sugg.id} className="admin-ai-card">
                      <div>
                        <div className="admin-ai-card-badge">
                          {sugg.badge ? sugg.badge.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{FE00}-\u{FE0F}]/gu, '').trim() : ''}
                        </div>
                        <h5 className="admin-ai-card-title" style={{ marginTop: '8px' }}>{sugg.title}</h5>
                        <p className="admin-ai-card-body" style={{ marginTop: '6px' }}>{sugg.message}</p>
                      </div>

                      <div>
                        <div className="admin-ai-card-meta">
                          <span className="admin-ai-card-trigger">
                            <ClockIcon size={13} color="#facc15" />
                            <span>{sugg.scheduledAtDesc || 'Upcoming Peak'}</span>
                          </span>
                          <span style={{ fontStyle: 'italic', maxWidth: '170px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={sugg.reasoning}>
                            {sugg.reasoning}
                          </span>
                        </div>

                        <div className="admin-ai-card-actions">
                          <button
                            type="button"
                            className="admin-ai-card-btn use"
                            onClick={() => handleUseAiSuggestion(sugg)}
                          >
                            <span>Use in Form</span>
                          </button>
                          <button
                            type="button"
                            className="admin-ai-card-btn schedule"
                            onClick={() => handleInstantAiSchedule(sugg)}
                            disabled={isSendingPush}
                          >
                            <span>Auto-Schedule</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

          </div>

          {/* Delivery Mode Selector */}
          <div style={{ marginTop: '16px' }}>
            <div className="admin-delivery-pills">
              <button
                type="button"
                className={`admin-delivery-pill ${deliveryMode === 'instant' ? 'active' : ''}`}
                onClick={() => setDeliveryMode('instant')}
              >
                Send Immediately
              </button>
              <button
                type="button"
                className={`admin-delivery-pill ${deliveryMode === 'scheduled' ? 'active' : ''}`}
                onClick={() => setDeliveryMode('scheduled')}
              >
                Schedule for Later
              </button>
            </div>
          </div>

          <form id="pushBroadcastForm" onSubmit={handleSendPush}>
            {deliveryMode === 'scheduled' && (
              <div className="admin-scheduled-box">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                  <label style={{ fontSize: '0.85rem', fontWeight: 600, color: '#e2e8f0', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <ClockIcon size={16} color="#818cf8" />
                    <span>Select Scheduled Date & Time (Your Local Timezone)</span>
                  </label>
                  {scheduledDateTime && (
                    <span style={{ fontSize: '0.8rem', color: '#a5b4fc', fontWeight: 600 }}>
                      Trigger countdown: {getRelativeTimeDesc(scheduledDateTime)}
                    </span>
                  )}
                </div>
                <input
                  type="datetime-local"
                  className="admin-input"
                  style={{ maxWidth: '320px' }}
                  value={scheduledDateTime}
                  min={new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)}
                  onChange={(e) => setScheduledDateTime(e.target.value)}
                  required={deliveryMode === 'scheduled'}
                />
                <div style={{ fontSize: '0.8rem', color: '#94a3b8', marginTop: '10px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <ClockIcon size={14} color="#facc15" />
                  <span>
                    The notification will be dispatched to all registered players automatically at the scheduled time.
                  </span>
                </div>
              </div>
            )}

            <div className="admin-push-form-grid">
              <div className="admin-form-group" style={{ marginBottom: 0 }}>
                <label>Notification Title</label>
                <input
                  type="text"
                  className="admin-input"
                  placeholder="e.g., Weekend Tournament is Live!"
                  value={pushTitle}
                  onChange={(e) => setPushTitle(e.target.value)}
                  required
                />
              </div>
              <div className="admin-form-group" style={{ marginBottom: 0 }}>
                <label htmlFor="admin-push-url">Opens</label>
                <div className="admin-push-link-row">
                  <select
                    className="admin-input"
                    aria-label="Pick a screen or game to open"
                    value={PUSH_LINKS.some(l => l.url === pushUrl) ? pushUrl : 'custom'}
                    onChange={(e) => { if (e.target.value !== 'custom') setPushUrl(e.target.value); }}
                  >
                    {PUSH_LINKS.map(l => <option key={l.url} value={l.url}>{l.label}</option>)}
                    <option value="custom">Other address</option>
                  </select>
                  <input
                    id="admin-push-url"
                    type="text"
                    className="admin-input"
                    placeholder="e.g., /lobby"
                    value={pushUrl}
                    onChange={(e) => setPushUrl(e.target.value)}
                  />
                </div>
              </div>
            </div>

            <div className="admin-form-group">
              <label>Notification Body Message</label>
              <textarea
                className="admin-push-textarea"
                placeholder="Write the notification message to broadcast to all players..."
                value={pushMessage}
                onChange={(e) => setPushMessage(e.target.value)}
                required
              />
            </div>

            <fieldset className="admin-push-hi">
              <legend>Hindi (optional)</legend>
              <p className="admin-push-hi-note">Players using the app in Hindi get this text. Leave both empty to send the English to everyone.</p>
              <div className="admin-form-group">
                <label htmlFor="admin-push-title-hi">Title in Hindi</label>
                <input id="admin-push-title-hi" type="text" lang="hi" className="admin-input" value={pushTitleHi} onChange={(e) => setPushTitleHi(e.target.value)} maxLength={120} />
              </div>
              <div className="admin-form-group" style={{ marginBottom: 0 }}>
                <label htmlFor="admin-push-message-hi">Message in Hindi</label>
                <textarea id="admin-push-message-hi" lang="hi" className="admin-push-textarea" value={pushMessageHi} onChange={(e) => setPushMessageHi(e.target.value)} maxLength={300} />
              </div>
              {(pushTitleHi.trim() ? 1 : 0) + (pushMessageHi.trim() ? 1 : 0) === 1 && (
                <p className="admin-push-hi-warn">Fill in both Hindi fields, or Hindi players will get the English.</p>
              )}
            </fieldset>

            <button
              type="submit"
              className="admin-btn admin-btn-primary admin-btn-auto"
              disabled={isSendingPush || !pushTitle.trim() || !pushMessage.trim()}
              style={{ padding: '12px 28px' }}
            >
              {deliveryMode === 'scheduled' ? (
                <>
                  <ClockIcon size={16} color="#fff" />
                  <span>{isSendingPush ? 'Scheduling Notification...' : 'Schedule Automated Notification'}</span>
                </>
              ) : (
                <>
                  <BellIcon size={16} color="#fff" />
                  <span>{isSendingPush ? 'Broadcasting via Web Push...' : 'Send Broadcast to All Devices'}</span>
                </>
              )}
            </button>
          </form>

          {/* Upcoming Scheduled Notifications Queue */}
          <div className="admin-section-row" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '32px 0 12px' }}>
            <h4 style={{ margin: 0, fontSize: '1rem', color: '#f1f5f9', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <ClockIcon size={18} color="#facc15" />
              <span>Upcoming Scheduled Notifications Queue ({scheduledList.length})</span>
            </h4>
            <button
              type="button"
              onClick={fetchScheduledQueue}
              className="admin-icon-btn admin-refresh-btn"
              title="Refresh scheduled queue"
              aria-label="Refresh scheduled queue"
            >
              <RefreshIcon size={16} />
            </button>
          </div>

          <div className="admin-table-wrapper" style={{ marginBottom: '24px' }}>
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Scheduled Trigger Time</th>
                  <th>Title</th>
                  <th>Message</th>
                  <th>Target URL</th>
                  <th>Countdown</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {scheduledList.length === 0 ? (
                  <tr>
                    <td colSpan="6" style={{ textAlign: 'center', color: '#64748b', padding: '20px' }}>
                      No scheduled notifications pending in queue. Schedule one above to fire automatically at any future date and time!
                    </td>
                  </tr>
                ) : (
                  scheduledList.map((item) => (
                    <tr key={item.id}>
                      <td style={{ whiteSpace: 'nowrap', fontSize: '0.84rem', fontWeight: 600, color: '#f8fafc' }}>
                        {new Date(item.scheduledAt).toLocaleString()}
                      </td>
                      <td style={{ fontWeight: 600, color: '#fff' }}>{item.title}</td>
                      <td style={{ maxWidth: '260px', whiteSpace: 'pre-wrap' }}>
                        <CollapsibleMessage text={item.message} limit={60} />
                      </td>
                      <td><code>{item.url || '/'}</code></td>
                      <td>
                        <span className="admin-scheduled-badge">
                          in {getRelativeTimeDesc(item.scheduledAt)}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                          <button
                            type="button"
                            className="admin-icon-btn admin-edit-btn"
                            onClick={() => handleOpenEditScheduled(item)}
                            title="Edit scheduled notification"
                            aria-label="Edit scheduled notification"
                            style={{ width: '32px', height: '32px' }}
                          >
                            <EditIcon size={14} color="#38bdf8" />
                          </button>
                          <button
                            type="button"
                            className="admin-icon-btn admin-danger"
                            onClick={() => handleCancelScheduled(item.id)}
                            title="Cancel scheduled notification"
                            aria-label="Cancel scheduled notification"
                            style={{ width: '32px', height: '32px' }}
                          >
                            <TrashIcon size={14} color="#f87171" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Notification History Log Table */}
          <div className="admin-section-row" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '28px 0 12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <h4 style={{ margin: 0, fontSize: '1rem', color: '#f1f5f9' }}>
                Dispatched Notification History ({sortedHistoryList.length})
              </h4>
              <span style={{ fontSize: '0.74rem', color: '#94a3b8' }}>
                (Latest on top)
              </span>
            </div>
            <button
              type="button"
              onClick={fetchDashboardData}
              className="admin-icon-btn admin-refresh-btn"
              title="Refresh notification history"
              aria-label="Refresh notification history"
            >
              <RefreshIcon size={16} />
            </button>
          </div>

          <div className="admin-table-wrapper">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Date & Time</th>
                  <th>Title</th>
                  <th>Message</th>
                  <th>Target URL</th>
                  <th>Delivered</th>
                  <th>Clicks (CTR)</th>
                  <th>Played (Conv %)</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {sortedHistoryList.length === 0 ? (
                  <tr>
                    <td colSpan="8" style={{ textAlign: 'center', color: '#64748b', padding: '24px' }}>
                      No broadcast notifications dispatched yet.
                    </td>
                  </tr>
                ) : (
                  visibleHistoryList.map((item) => (
                    <tr key={item.id}>
                      <td style={{ whiteSpace: 'nowrap', fontSize: '0.82rem' }}>
                        {new Date(item.sentAt).toLocaleString()}
                      </td>
                      <td style={{ fontWeight: 600, color: '#fff' }}>{item.title}</td>
                      <td style={{ maxWidth: '300px', whiteSpace: 'pre-wrap' }}>
                        <CollapsibleMessage text={item.message} limit={65} />
                      </td>
                      <td><code>{item.url}</code></td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <span className="admin-delivered-badge">
                          {item.deliveredCount || 0} devices
                        </span>
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        {(() => {
                          const clicks = item.clicksCount || 0;
                          const delivered = item.deliveredCount || 0;
                          const ctr = delivered > 0 ? Math.round((clicks / delivered) * 1000) / 10 : 0;
                          return (
                            <span className={`admin-metric-chip ${clicks > 0 ? 'active' : ''}`}>
                              {clicks} clicks ({ctr}%)
                            </span>
                          );
                        })()}
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        {(() => {
                          const played = item.conversionsCount || 0;
                          const clicks = item.clicksCount || 0;
                          const convRate = clicks > 0 ? Math.round((played / clicks) * 1000) / 10 : 0;
                          return (
                            <span className={`admin-metric-chip ${played > 0 ? 'success' : ''}`}>
                              {played} played ({convRate}%)
                            </span>
                          );
                        })()}
                      </td>
                      <td>
                        {item.status === 'skipped' ? (
                          <span style={{ color: '#fbbf24', fontSize: '0.8rem', fontWeight: 700 }} title={item.skipReason || ''}>Skipped</span>
                        ) : (
                          <span style={{ color: '#4ade80', fontSize: '0.8rem', fontWeight: 700 }}>Delivered</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {sortedHistoryList.length > MAX_HISTORY_ROWS && (
            <div style={{ display: 'flex', justifyContent: 'center', margin: '14px 0 24px' }}>
              <button
                type="button"
                className="admin-btn admin-btn-secondary admin-btn-auto"
                onClick={() => setHistoryExpanded(!historyExpanded)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '8px 18px',
                  fontSize: '0.82rem',
                  borderRadius: '8px',
                  background: 'rgba(99, 102, 241, 0.12)',
                  border: '1px solid rgba(129, 140, 248, 0.3)',
                  color: '#e0e7ff',
                  cursor: 'pointer',
                  transition: 'all 0.2s ease'
                }}
              >
                {historyExpanded ? (
                  <span>▲ Collapse History (Showing all {sortedHistoryList.length})</span>
                ) : (
                  <span>▼ Show All History ({sortedHistoryList.length} total &bull; {sortedHistoryList.length - MAX_HISTORY_ROWS} more)</span>
                )}
              </button>
            </div>
          )}
        </div>
        <div className="admin-ops-stack" style={{ marginTop: '16px' }}>
          <AdminAnnouncementCard token={token} onUnauthorized={handleAdminUnauthorized} />
        </div>
      </AdminSection>

      <AdminSection id="events" active={section === 'events'} title="Events" description="Seasonal festival events: the plans, and what was played while they ran.">
        <div className="admin-ops-stack">
          <AdminSeasonalEventsCard token={token} onUnauthorized={handleAdminUnauthorized} />
          <AdminEventGamesCard token={token} onUnauthorized={handleAdminUnauthorized} />
        </div>
      </AdminSection>

      <AdminSection id="moderation" active={section === 'moderation'} title="Moderation & Support" description="Support messages and reports, live Bingo rooms with mute and remove, and the chat filter.">
        <div className="admin-ops-stack">
          <AdminSupportCard token={token} onUnauthorized={handleAdminUnauthorized} onUnreadChange={handleSupportUnread} />
          <AdminTrustReportsCard token={token} onUnauthorized={handleAdminUnauthorized} />
          <AdminLiveRooms token={token} onUnauthorized={handleAdminUnauthorized} />
          <AdminCountersCard platform={platform} kind="abuse" />
        </div>
      </AdminSection>

      <AdminSection id="system" active={section === 'system'} title="System" description="Server health, bots, errors from players' browsers, limits and the event log.">
        <div className="admin-ops-stack">
          <AdminHealthStrip token={token} onUnauthorized={handleAdminUnauthorized} />
          <AdminBotPoolCard token={token} onUnauthorized={handleAdminUnauthorized} />
          <AdminClientErrorsCard token={token} onUnauthorized={handleAdminUnauthorized} />
          <AdminCountersCard platform={platform} kind="limits" />
          <AdminEventLog token={token} onUnauthorized={handleAdminUnauthorized} />
        </div>
      </AdminSection>

      <AdminSection id="settings" active={section === 'settings'} title="Settings" description="Admin password, backups and the database.">
        <div className="admin-chart-card admin-ops-card admin-settings-card">
          <div className="admin-settings-row">
            <div>
              <strong>Admin password</strong>
              <p>Change the password used to sign in here.</p>
            </div>
            <button type="button" className="admin-btn admin-btn-secondary admin-btn-auto" onClick={() => setShowPasswordModal(true)}>
              <LockIcon size={16} color="#facc15" /><span>Change password</span>
            </button>
          </div>
          <div className="admin-settings-row">
            <div>
              <strong>Backup</strong>
              <p>Download everything as one JSON file, or restore from one.</p>
            </div>
            <div className="admin-settings-actions">
              <button type="button" className="admin-btn admin-btn-secondary admin-btn-auto" onClick={handleExportBackup}>
                <DownloadIcon size={16} color="#38bdf8" /><span>Export backup</span>
              </button>
              <button type="button" className="admin-btn admin-btn-secondary admin-btn-auto" onClick={() => fileInputRef.current?.click()}>
                <UploadIcon size={16} color="#818cf8" /><span>Restore backup</span>
              </button>
              <button type="button" className="admin-btn admin-btn-secondary admin-btn-auto" onClick={handleFullBackup}>
                <DownloadIcon size={16} color="#22c55e" /><span>Full server backup</span>
              </button>
            </div>
          </div>
          <div className="admin-settings-row">
            <div>
              <strong>Player data</strong>
              <p>Delete everything stored about one player, on their request.</p>
            </div>
            <button type="button" className="admin-btn admin-btn-secondary admin-btn-auto" onClick={handleErasePlayer}>
              <LockIcon size={16} color="#f87171" /><span>Delete player data</span>
            </button>
          </div>
          <div className="admin-settings-row">
            <div>
              <strong>Database</strong>
              <p>{stats?.persistenceStatus?.isConnected ? 'Connected to PostgreSQL.' : 'Data is kept on the server disk only. Connect a free PostgreSQL database so it survives redeploys.'}</p>
            </div>
            <button type="button" className="admin-btn admin-btn-secondary admin-btn-auto" onClick={() => setShowDbModal(true)}>
              <SettingsIcon size={16} /><span>Database setup</span>
            </button>
          </div>
          <div className="admin-settings-row">
            <div>
              <strong>Push auto-pilot</strong>
              <p>Daily scheduled pushes written by the campaign engine.</p>
            </div>
            <button type="button" className="admin-btn admin-btn-secondary admin-btn-auto" onClick={() => setShowAutoPilotModal(true)}>
              <SparklesIcon size={16} /><span>Auto-pilot settings</span>
            </button>
          </div>
          <p className="admin-card-note">Dashboard build {DASHBOARD_BUILD_VERSION}. Times are shown in IST.</p>
        </div>
      </AdminSection>

      {/* Change Password Modal */}
      {showPasswordModal && (
        <div className="admin-modal-overlay" onClick={() => setShowPasswordModal(false)}>
          <div className="admin-modal" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 16px', color: '#fff' }}>Update Admin Password</h3>

            {pwdFeedback && (
              <div className={`admin-push-status ${pwdFeedback.type}`} style={{ marginBottom: '16px' }}>
                {pwdFeedback.text}
              </div>
            )}

            <form onSubmit={handleChangePassword}>
              <div className="admin-form-group">
                <label>Current Password</label>
                <PasswordField
                  value={currentPwd}
                  onChange={(e) => setCurrentPwd(e.target.value)}
                  autoComplete="current-password"
                  required
                />
              </div>
              <div className="admin-form-group">
                <label>New Password (min 8 chars)</label>
                <PasswordField
                  value={newPwd}
                  onChange={(e) => setNewPwd(e.target.value)}
                  autoComplete="new-password"
                  required
                />
              </div>
              <div className="admin-form-group">
                <label>Confirm New Password</label>
                <PasswordField
                  value={confirmPwd}
                  onChange={(e) => setConfirmPwd(e.target.value)}
                  autoComplete="new-password"
                  required
                />
              </div>

              <div style={{ marginTop: '14px', padding: '10px 14px', borderRadius: '8px', background: 'rgba(56, 189, 248, 0.1)', border: '1px solid rgba(56, 189, 248, 0.25)', fontSize: '0.8rem', color: '#93c5fd', lineHeight: 1.45 }}>
                <strong>Permanent Render Persistence:</strong><br />
                Render Free Tier rebuilds containers on git updates. To make your password permanent across all future deployments, set <code>ADMIN_PASSWORD</code> in your <strong>Render Dashboard &rarr; Environment Variables</strong>.
              </div>

              <div className="admin-modal-actions" style={{ display: 'flex', gap: '12px', marginTop: '20px' }}>
                <button type="submit" className="admin-btn admin-btn-primary">
                  Save New Password
                </button>
                <button
                  type="button"
                  className="admin-btn admin-btn-secondary"
                  onClick={() => setShowPasswordModal(false)}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Free Cloud PostgreSQL Connection Modal */}
      {showDbModal && (
        <div className="admin-modal-overlay" onClick={() => setShowDbModal(false)}>
          <div className="admin-modal" style={{ maxWidth: '540px' }} onClick={(e) => e.stopPropagation()}>
            <div className="admin-modal-head" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
              <h3 style={{ margin: 0, color: '#fff', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span>Connect Free PostgreSQL Database</span>
              </h3>
              <button
                type="button"
                className="admin-btn admin-btn-secondary admin-btn-auto"
                style={{ padding: '4px 10px', fontSize: '0.8rem' }}
                onClick={() => setShowDbModal(false)}
              >
                Close
              </button>
            </div>

            <p style={{ fontSize: '0.86rem', color: '#cbd5e1', lineHeight: 1.5, marginTop: 0 }}>
              Render's Free Tier uses ephemeral containers that clear local files whenever you rebuild or clear cache.
              Connecting a <strong>100% Free PostgreSQL Database</strong> makes all player downloads, active user history, bot win rates, push subscriptions, and admin passwords <strong>persist permanently forever</strong>!
            </p>

            <div style={{ background: 'rgba(10, 11, 16, 0.7)', border: '1px solid rgba(255, 255, 255, 0.1)', borderRadius: '10px', padding: '16px', margin: '16px 0', fontSize: '0.84rem', color: '#e2e8f0', lineHeight: 1.6 }}>
              <div style={{ fontWeight: 700, color: '#4ade80', marginBottom: '8px' }}>
                Quick 2-Minute Setup with Neon.tech (Recommended &amp; 100% Free Forever):
              </div>
              <ol style={{ margin: '0 0 0 18px', padding: 0 }}>
                <li style={{ marginBottom: '8px' }}>
                  Open <a href="https://neon.tech" target="_blank" rel="noreferrer" style={{ color: '#818cf8', fontWeight: 600 }}>neon.tech</a> and sign up for free (takes 30 seconds with Google/GitHub).
                </li>
                <li style={{ marginBottom: '8px' }}>
                  Click <strong>"Create Project"</strong> (e.g. name it <code>bingo-db</code>).
                </li>
                <li style={{ marginBottom: '8px' }}>
                  Copy your <strong>Connection String</strong> (e.g. <code>postgresql://alex:xxxx@ep-cool-frog-123.neon.tech/neondb?sslmode=require</code>).
                </li>
                <li style={{ marginBottom: '8px' }}>
                  Go to your <a href="https://dashboard.render.com" target="_blank" rel="noreferrer" style={{ color: '#818cf8', fontWeight: 600 }}>Render Dashboard</a> &rarr; Click your <code>bingo-online-game</code> Web Service &rarr; <strong>Environment</strong> tab.
                </li>
                <li>
                  Add an environment variable:<br />
                  Key: <code style={{ color: '#facc15' }}>DATABASE_URL</code><br />
                  Value: <em>paste your copied connection string</em>
                </li>
              </ol>
            </div>

            <div style={{ padding: '10px 14px', borderRadius: '8px', background: 'rgba(34, 197, 94, 0.1)', border: '1px solid rgba(34, 197, 94, 0.25)', fontSize: '0.82rem', color: '#86efac', lineHeight: 1.45 }}>
              That's it! As soon as you click "Save Changes" on Render, this Bingo server will automatically connect, create the database tables, and securely preserve all history and passwords permanently!
            </div>

            <div className="admin-modal-actions" style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '20px' }}>
              <button
                type="button"
                className="admin-btn admin-btn-primary admin-btn-auto"
                style={{ padding: '10px 24px' }}
                onClick={() => setShowDbModal(false)}
              >
                Got It!
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Scheduled Notification Modal */}
      {editingScheduled && (
        <div className="admin-modal-overlay" onClick={() => setEditingScheduled(null)}>
          <div className="admin-modal" style={{ maxWidth: '540px' }} onClick={(e) => e.stopPropagation()}>
            <div className="admin-modal-head" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
              <h3 style={{ margin: 0, color: '#fff', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <EditIcon size={18} color="#38bdf8" />
                <span>Edit Scheduled Notification</span>
              </h3>
              <button
                type="button"
                className="admin-icon-btn"
                onClick={() => setEditingScheduled(null)}
                title="Close"
                aria-label="Close"
                style={{ width: '32px', height: '32px' }}
              >
                <CloseIcon size={16} />
              </button>
            </div>

            {editFeedback && (
              <div className={`admin-push-status ${editFeedback.type}`} style={{ marginBottom: '14px' }}>
                {editFeedback.text}
              </div>
            )}

            <form onSubmit={handleSaveEditScheduled}>
              <div className="admin-form-group">
                <label>Scheduled Trigger Time (Your Local Timezone)</label>
                <input
                  type="datetime-local"
                  className="admin-input"
                  value={editDateTime}
                  min={new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)}
                  onChange={(e) => setEditDateTime(e.target.value)}
                  required
                />
              </div>

              <div className="admin-form-group">
                <label>Notification Title</label>
                <input
                  type="text"
                  className="admin-input"
                  placeholder="e.g. Friendly Afternoon Break!"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  required
                />
              </div>

              <div className="admin-form-group">
                <label>Target URL Action</label>
                <input
                  type="text"
                  className="admin-input"
                  placeholder="/lobby"
                  value={editUrl}
                  onChange={(e) => setEditUrl(e.target.value)}
                />
              </div>

              <div className="admin-form-group">
                <label>Notification Body Message</label>
                <textarea
                  className="admin-push-textarea"
                  rows="3"
                  placeholder="Message to display on player devices..."
                  value={editMessage}
                  onChange={(e) => setEditMessage(e.target.value)}
                  required
                />
              </div>

              <div className="admin-modal-actions" style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '20px' }}>
                <button
                  type="button"
                  className="admin-btn admin-btn-secondary admin-btn-auto"
                  onClick={() => setEditingScheduled(null)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="admin-btn admin-btn-primary admin-btn-auto"
                  disabled={isSavingEdit || !editTitle.trim() || !editMessage.trim()}
                >
                  {isSavingEdit ? 'Saving Changes...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Auto-Pilot Settings Modal */}
      {showAutoPilotModal && (
        <div className="admin-modal-overlay" onClick={() => setShowAutoPilotModal(false)}>
          <div className="admin-modal" style={{ maxWidth: '540px' }} onClick={(e) => e.stopPropagation()}>
            <div className="admin-modal-head" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
              <h3 style={{ margin: 0, color: '#fff', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <SparklesIcon size={20} color="#c084fc" />
                <span>Auto-Pilot &amp; Scheduler Settings</span>
              </h3>
              <button
                type="button"
                className="admin-icon-btn"
                onClick={() => setShowAutoPilotModal(false)}
                title="Close"
                aria-label="Close"
                style={{ width: '32px', height: '32px' }}
              >
                <CloseIcon size={16} />
              </button>
            </div>

            <form onSubmit={handleSaveAutoPilotSettings}>
              {/* Daily Auto-Pilot Toggle Switch */}
              <div style={{ padding: '14px 16px', borderRadius: '12px', background: 'rgba(255, 255, 255, 0.04)', border: '1px solid rgba(255, 255, 255, 0.1)', marginBottom: '16px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '14px' }}>
                  <div>
                    <strong style={{ color: '#f8fafc', fontSize: '0.94rem' }}>Automated Daily Peak Scheduling</strong>
                    <p style={{ margin: '4px 0 0', fontSize: '0.78rem', color: '#94a3b8', lineHeight: 1.4 }}>
                      When enabled, the server automatically crafts & schedules 1 optimal situation-aware campaign every day during peak player activity windows, dispatched directly at the target time.
                    </p>
                  </div>
                  <label style={{ position: 'relative', display: 'inline-block', width: '50px', height: '28px', flexShrink: 0, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={aiAutoPilotConfig.enabled}
                      onChange={(e) => handleToggleAutoPilot(e.target.checked)}
                      style={{ opacity: 0, width: 0, height: 0 }}
                    />
                    <span style={{
                      position: 'absolute', cursor: 'pointer', top: 0, left: 0, right: 0, bottom: 0,
                      backgroundColor: aiAutoPilotConfig.enabled ? '#7c3aed' : 'rgba(255,255,255,0.2)',
                      borderRadius: '34px', transition: '0.3s'
                    }}>
                      <span style={{
                        position: 'absolute', height: '22px', width: '22px', left: aiAutoPilotConfig.enabled ? '25px' : '3px', bottom: '3px',
                        backgroundColor: '#ffffff', borderRadius: '50%', transition: '0.3s'
                      }} />
                    </span>
                  </label>
                </div>
              </div>

              {/* 100% Free Guarantee Info */}
              <div style={{ padding: '14px 16px', borderRadius: '12px', background: 'rgba(56, 189, 248, 0.08)', border: '1px solid rgba(56, 189, 248, 0.25)', marginBottom: '16px', fontSize: '0.82rem', color: '#cbd5e1', lineHeight: 1.45 }}>
                <div style={{ fontWeight: 700, color: '#38bdf8', marginBottom: '4px' }}>
                  100% Free of Cost Guaranteed:
                </div>
                By default, Bingo runs the <strong>built-in campaign generator</strong> directly on the server with 0ms latency, zero credit cards, and zero external costs.
                <div style={{ marginTop: '6px' }}>
                  You can optionally enter a <strong>Google Gemini API Key</strong> below or add <code>GEMINI_API_KEY</code> to your environment variables (e.g. in <code>server/.env</code> or your Render dashboard). Google AI Studio provides 15 free requests/min with zero billing required!
                </div>
              </div>

              {/* Gemini API Key input */}
              <div className="admin-form-group">
                <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>Gemini API Key (Optional)</span>
                  <span style={{ fontSize: '0.74rem', color: aiAutoPilotConfig.hasEnvKey ? '#4ade80' : '#a5b4fc', fontWeight: aiAutoPilotConfig.hasEnvKey ? 600 : 400 }}>
                    {aiAutoPilotConfig.hasEnvKey
                      ? 'Active via Environment Variable (GEMINI_API_KEY)'
                      : 'Leave blank to use built-in generator'}
                  </span>
                </label>
                <input
                  type="password"
                  className="admin-input"
                  placeholder={aiAutoPilotConfig.hasEnvKey ? "Configured via GEMINI_API_KEY environment variable" : "AIzaSy... (optional for Gemini 2.5 Flash free tier)"}
                  value={customApiKeyInput}
                  onChange={(e) => setCustomApiKeyInput(e.target.value)}
                />
              </div>

              <div className="admin-modal-actions" style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '20px' }}>
                <button
                  type="button"
                  className="admin-btn admin-btn-secondary admin-btn-auto"
                  onClick={() => setShowAutoPilotModal(false)}
                >
                  Close
                </button>
                <button
                  type="submit"
                  className="admin-btn admin-btn-primary admin-btn-auto"
                  disabled={isSavingAutoPilot}
                >
                  {isSavingAutoPilot ? 'Saving...' : 'Save Configuration'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
