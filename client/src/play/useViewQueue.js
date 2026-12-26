// Shows a board's views one after another, so a quick reply from a bot never cuts the last move's
// animation short (a new move's effect cleanup cancels the running one, and the token jumps).
//
//   const rootRef = useRef(null);
//   const busyRef = useRef(false);   // optional: set while a rAF-driven replay runs
//   const [view, lagging] = useViewQueue(liveView, rootRef, busyRef);
//
// A view that arrives while the board is busy waits: busy means busyRef.current is true, or a
// finite Web Animation (or CSS animation or transition) of up to MAX_ANIM ms is running inside
// rootRef. Long or endless ones (turn timers, glows) never hold the queue. No view waits more than
// MAX_WAIT ms, and a backlog (the tab was hidden) is dropped to the newest view.
// `lagging` is true while views are waiting; boards take no input then.
// Snakes and Ladders has its own copy of this queue (games/snakes/Board.jsx).
import { useEffect, useRef, useState } from 'react';

const MAX_ANIM = 4000;
const MAX_WAIT = 4500;
const MAX_QUEUE = 4;
const POLL = 60;

export function boardAnimating(root) {
  if (!root || typeof root.getAnimations !== 'function') return false;
  return root.getAnimations({ subtree: true }).some((a) => {
    if (a.playState !== 'running') return false;
    const t = a.effect?.getComputedTiming?.();
    if (!t || !Number.isFinite(t.endTime) || t.endTime > MAX_ANIM) return false;
    return true;
  });
}

export default function useViewQueue(live, rootRef, busyRef) {
  const [shown, setShown] = useState(live);
  const queue = useRef([]);
  const last = useRef(live);
  if (live !== last.current) {
    last.current = live;
    queue.current.push(live);
    if (queue.current.length > MAX_QUEUE) queue.current = [live];
  }
  const waiting = queue.current.length > 0;
  useEffect(() => {
    if (!queue.current.length) return undefined;
    let alive = true;
    let id = 0;
    const t0 = performance.now();
    // Checked after this commit's effects, so an animation the board has just started counts.
    const check = () => {
      if (!alive || !queue.current.length) return;
      const busy = !!busyRef?.current || boardAnimating(rootRef?.current);
      if (busy && performance.now() - t0 < MAX_WAIT) { id = setTimeout(check, POLL); return; }
      setShown(queue.current.shift());
    };
    id = setTimeout(check, 0);
    return () => { alive = false; clearTimeout(id); };
  }, [shown, live, waiting, rootRef, busyRef]);
  return [shown, waiting];
}
