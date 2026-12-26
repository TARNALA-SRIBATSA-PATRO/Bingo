import { useMemo } from 'react';
import { isPlayable, gameName } from '../play/catalog';
import { ChevronRightIcon } from './Icons';
import { useT, useLang } from '../i18n';
import './TryGamesStrip.css';

// "Try another game" under a Bingo result: three of the other games, a different three each time
// (the soft launch of the new games to Bingo players). onPick(id) leaves the Bingo room and opens
// /play/<id>.
const SUGGESTED = ['ludo', 'carrom', 'chess', 'callbreak', 'snakes', 'tictactoe', 'connect4', 'rummy'];
const ROTATE_KEY = 'khelo_try_games_v1';
const SHOW = 3;

function nextOffset() {
  let n = 0;
  try {
    n = Number(localStorage.getItem(ROTATE_KEY)) || 0;
    localStorage.setItem(ROTATE_KEY, String((n + SHOW) % 997));
  } catch {}
  return n;
}

export function pickSuggestions(offset, playable = isPlayable) {
  const list = SUGGESTED.filter(id => playable(id));
  if (list.length === 0) return [];
  const out = [];
  for (let i = 0; i < Math.min(SHOW, list.length); i++) out.push(list[(offset + i) % list.length]);
  return out;
}

export default function TryGamesStrip({ onPick }) {
  const t = useT();
  const lang = useLang();
  // Picked once per result: a re-render keeps the same three.
  const ids = useMemo(() => pickSuggestions(nextOffset()), []);
  if (ids.length === 0) return null;
  return (
    <section className="try-games" aria-labelledby="try-games-title">
      <h3 id="try-games-title" className="try-games-title">{t('tryGames.title')}</h3>
      <div className="try-games-list">
        {ids.map(id => (
          <button key={id} type="button" className="try-games-item" onClick={() => onPick?.(id)}>
            <span>{gameName(id, lang, t)}</span>
            <ChevronRightIcon size={14} />
          </button>
        ))}
      </div>
    </section>
  );
}
