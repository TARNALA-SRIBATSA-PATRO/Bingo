// Small line icons for achievements and the streak chip. Same drawing style as Icons.jsx.
import { TrophyIcon, CrownIcon, BotIcon, GridIcon } from './Icons';

function Svg({ size, className, children }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      {children}
    </svg>
  );
}

export function FlameIcon({ size = 16, className = '' }) {
  return (
    <Svg size={size} className={className}>
      <path d="M12 2c1 3.5 5 6 5 11a5 5 0 0 1-10 0c0-2.5 1.2-4 2.5-5.5C9.8 9.5 11 10.5 12 12c.8-3 0-6.5 0-10z" />
    </Svg>
  );
}

export function BoltIcon({ size = 16, className = '' }) {
  return (
    <Svg size={size} className={className}>
      <polygon points="13 2 4 14 11 14 10 22 20 9 13 9 13 2" />
    </Svg>
  );
}

export function PeopleIcon({ size = 16, className = '' }) {
  return (
    <Svg size={size} className={className}>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6" />
      <path d="M16 4.6a3.5 3.5 0 0 1 0 6.8" />
      <path d="M18 14.3c2.1.7 3.5 2.8 3.5 5.7" />
    </Svg>
  );
}

export function CalendarIcon({ size = 16, className = '' }) {
  return (
    <Svg size={size} className={className}>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <line x1="3" y1="10" x2="21" y2="10" />
      <line x1="8" y1="3" x2="8" y2="7" />
      <line x1="16" y1="3" x2="16" y2="7" />
    </Svg>
  );
}

const MAP = {
  trophy: TrophyIcon,
  crown: CrownIcon,
  bot: BotIcon,
  grid: GridIcon,
  bolt: BoltIcon,
  flame: FlameIcon,
  people: PeopleIcon,
  calendar: CalendarIcon
};

export default function AchievementIcon({ name, size = 18, className = '' }) {
  const Icon = MAP[name] || TrophyIcon;
  return <Icon size={size} className={className} />;
}
