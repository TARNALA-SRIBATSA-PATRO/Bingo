import { useRef } from 'react';
import './feel.css';

const R = 16; // ring radius in the 36x36 viewBox
const C = 2 * Math.PI * R;

export function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = Array.from(parts[0])[0] || '';
  const second = parts.length > 1 ? Array.from(parts[parts.length - 1])[0] || '' : Array.from(parts[0])[1] || '';
  return (first + second).toUpperCase();
}

// A player's round badge: initials in the seat colour, a ring that drains with the turn clock while
// it is their turn, "thinking" dots for other players, a crown for the leader, and a presence dot.
// Always the same box size, so nothing around it moves when the state changes.
export default function PlayerAvatar({
  name, color, size = 30, active = false, deadline = null, low = false, thinking = false,
  presence = null, away = false, leader = false, isBot = false, children = null, title
}) {
  // The ring runs from full when this player's turn (deadline) begins to empty at the deadline.
  // A CSS animation does the work; the render only picks the duration and starting point.
  // The clock circle is keyed by the deadline, so it mounts fresh for each turn and runs once.
  const turn = useRef({ deadline: null, total: 0 });
  let ring = null;
  if (active && deadline) {
    if (turn.current.deadline !== deadline) {
      turn.current = { deadline, total: Math.max(1, deadline - Date.now()) };
    }
    const dur = `${turn.current.total}ms`;
    ring = { key: deadline, style: { animationDuration: dur, '--pa-dur': dur } };
  } else if (turn.current.deadline) {
    turn.current = { deadline: null, total: 0 };
  }

  const cls = [
    'pa',
    active && 'is-active',
    ring && 'has-clock',
    low && 'is-low',
    away && 'is-away',
    isBot && 'is-bot'
  ].filter(Boolean).join(' ');

  return (
    <span className={cls} style={{ '--pa-size': `${size}px`, '--seat': color }} title={title} aria-hidden="true">
      <svg className="pa-ring" viewBox="0 0 36 36" width={size + 8} height={size + 8} focusable="false">
        <circle className="pa-ring-track" cx="18" cy="18" r={R} />
        {active && (ring ? (
          <circle
            key={ring.key}
            className="pa-ring-clock"
            cx="18" cy="18" r={R}
            strokeDasharray={C}
            style={{ ...ring.style, '--pa-c': C }}
          />
        ) : (
          <circle className="pa-ring-on" cx="18" cy="18" r={R} />
        ))}
      </svg>
      <span className="pa-face">{initials(name)}</span>
      {leader && (
        <svg className="pa-crown" viewBox="0 0 20 14" width="16" height="11" focusable="false">
          <path d="M1.5 12.5h17l1-9-5 3.6L10 1 5.5 7.1l-5-3.6z" />
        </svg>
      )}
      {thinking && active && (
        <span className="pa-think"><i /><i /><i /></span>
      )}
      {presence && !(thinking && active) && <span className={`pa-presence is-${presence}`} />}
      {children}
    </span>
  );
}
