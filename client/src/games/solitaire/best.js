// Best solo results, kept on this device only: { [game and option]: { score, ms } }.
import { useEffect, useState } from 'react';
import { say, clock } from './text.js';

const KEY = 'khelo_solitaire_best_v1';

function load() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

// Records a finished solo game and returns the line to show under the table ('' until there is one).
export function useBest(view, key, text, lang) {
  const [best, setBest] = useState(() => load()[key] || null);
  const mine = view?.mine;
  const done = view?.solo ? mine?.done : null;
  useEffect(() => {
    const all = load();
    const prev = all[key] || null;
    if (done !== 'clear' && done !== 'resign') { setBest(prev); return; }
    const next = {
      score: Math.max(Number(prev?.score) || 0, mine.score),
      ms: done === 'clear' ? Math.min(Number(prev?.ms) || Infinity, mine.at) : Number(prev?.ms) || null,
    };
    all[key] = next;
    try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* private mode */ }
    setBest(next);
  }, [done, key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!view?.solo || !best) return '';
  return say(best.ms ? text.bestBoth : text.bestScore, lang, { n: best.score, time: best.ms ? clock(best.ms) : '' });
}
