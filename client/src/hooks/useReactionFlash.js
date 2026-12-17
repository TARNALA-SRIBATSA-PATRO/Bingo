import { useEffect, useRef, useState } from 'react';
import { hapticReaction } from '../utils/haptics';

// How long one reaction stays on screen; matches the longest keyframe in ReactionBurst.css.
const BURST_MS = 1900;
// At most this many reactions from one player on screen at once; older ones give way.
const MAX_PER_PLAYER = 3;

// Reactions that just arrived, grouped by sender: { [playerId]: [{ key, emoji }] }. Each one is
// removed after it has played once. Reactions already in the log when the screen opens are not
// replayed.
export default function useReactionFlash(chatMessages) {
  const [bursts, setBursts] = useState({});
  const timers = useRef(new Set());
  const seen = useRef(undefined);

  useEffect(() => {
    const list = chatMessages || [];
    const last = list[list.length - 1];
    if (seen.current === undefined) { seen.current = last ? last.id : null; return; }
    if (!last || last.id === seen.current) return;

    // Every message after the last one seen (several can land in one render).
    const from = list.findIndex(m => m.id === seen.current);
    const fresh = (from >= 0 ? list.slice(from + 1) : [last]).filter(m => m.kind === 'reaction');
    seen.current = last.id;
    if (fresh.length === 0) return;
    hapticReaction(fresh[fresh.length - 1].fromId);

    setBursts(prev => {
      const next = { ...prev };
      for (const m of fresh) {
        next[m.fromId] = [...(next[m.fromId] || []), { key: m.id, emoji: m.text }].slice(-MAX_PER_PLAYER);
      }
      return next;
    });
    for (const m of fresh) {
      const t = setTimeout(() => {
        timers.current.delete(t);
        setBursts(prev => {
          const left = (prev[m.fromId] || []).filter(b => b.key !== m.id);
          const next = { ...prev };
          if (left.length) next[m.fromId] = left;
          else delete next[m.fromId];
          return next;
        });
      }, BURST_MS);
      timers.current.add(t);
    }
  }, [chatMessages]);

  useEffect(() => {
    const set = timers.current;
    return () => set.forEach(clearTimeout);
  }, []);
  return bursts;
}
