// Time left without trusting the local clock to match the server's (used by Word Search and Mine
// Sweep): the match length is clock-free; the local clock is only used when it roughly agrees.
import { useEffect, useRef, useState } from 'react';

export function useCountdown(key, startedAt, deadline, active) {
  const ref = useRef({ key: null, end: 0 });
  const total = Math.max(0, (deadline || 0) - (startedAt || 0));
  if (ref.current.key !== key && total > 0) {
    const now = Date.now();
    const naive = (deadline || 0) - now;
    const left = naive < -1000 || naive > total + 1000 ? total : Math.min(total, Math.max(0, naive));
    ref.current = { key, end: now + left };
  }
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return undefined;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [active, key]);
  return Math.max(0, ref.current.end - now);
}

export const clockText = (ms) => {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export const fill = (str, vars) => String(str).replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k])));
