import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import './TurnTimer.css';

const WARN_MS = 3000;

// A thin countdown bar along the bottom edge of the current player's chip. It runs once, from the
// time left to zero, with one CSS transition (no repeating animation), and turns the warning colour
// for the last 3 s. deadline is server time; skew (serverNow - receivedAt) maps it to this device.
export default function TurnTimer({ deadline, totalMs, skew = 0 }) {
  const barRef = useRef(null);
  const [warn, setWarn] = useState(false);

  useLayoutEffect(() => {
    const el = barRef.current;
    if (!el || !deadline || !totalMs) return undefined;
    const left = Math.max(0, deadline - (Date.now() + skew));
    const frac = Math.min(1, left / totalMs);
    el.style.transition = 'none';
    el.style.transform = `scaleX(${frac})`;
    // Force the start position, then run to zero over the time left.
    void el.getBoundingClientRect();
    el.style.transition = `transform ${left}ms linear`;
    el.style.transform = 'scaleX(0)';
    return undefined;
  }, [deadline, totalMs, skew]);

  useEffect(() => {
    if (!deadline) return undefined;
    const left = deadline - (Date.now() + skew);
    setWarn(left <= WARN_MS);
    if (left <= WARN_MS) return undefined;
    const t = setTimeout(() => setWarn(true), left - WARN_MS);
    return () => clearTimeout(t);
  }, [deadline, skew]);

  if (!deadline || !totalMs) return null;
  return (
    <span className={`turn-timer ${warn ? 'is-warn' : ''}`} aria-hidden="true">
      <span ref={barRef} className="turn-timer-bar" />
    </span>
  );
}

// Seconds left, for text labels ("8 s"). Ticks once a second only while a deadline is set.
export function useSecondsLeft(deadline, skew = 0) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!deadline) return undefined;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [deadline]);
  return deadline ? Math.max(0, Math.ceil((deadline - (now + skew)) / 1000)) : null;
}
