import { useLayoutEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useGame } from '../context/GameContext';
import { CheckIcon, InfoIcon, AlertIcon } from './Icons';
import { watchHeaderBottom } from '../utils/headerInset';
import './Notification.css';

const ICONS = {
  success: CheckIcon,
  error: AlertIcon,
  warning: AlertIcon,
  info: InfoIcon
};

export default function Notification() {
  const { notification } = useGame();
  // Just under the screen's header, so a notice never covers the room code or the header buttons.
  const { pathname } = useLocation();
  const [top, setTop] = useState(null);
  useLayoutEffect(() => {
    if (!notification) return undefined;
    // The header can change under a visible notice (the round-over bar appears): follow it with
    // observers, no polling.
    return watchHeaderBottom((b) => {
      const next = b > 0 ? b + 8 : null;
      setTop(prev => (prev === next ? prev : next));
    });
  }, [notification, pathname]);
  if (!notification) return null;
  const type = notification.type || 'info';
  const Icon = ICONS[type] || InfoIcon;
  return (
    <div className={`notification notif-${type}`} role="status" aria-live="polite" style={top != null ? { top: `${top}px` } : undefined}>
      <Icon size={16} />
      <span className="notif-message">{notification.msg}</span>
    </div>
  );
}
