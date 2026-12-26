import { toggleFavorite, useFavorites } from '../play/favorites';
import { useT } from '../i18n';
import './FavoriteButton.css';

export function HeartGlyph({ filled, size = 20 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M12 20.5 4.6 13.3a4.9 4.9 0 0 1 0-7 5 5 0 0 1 7 0l.4.4.4-.4a5 5 0 0 1 7 0 4.9 4.9 0 0 1 0 7z" />
    </svg>
  );
}

// Heart toggle for one game. `name` is the game's name in the current language.
export default function FavoriteButton({ id, name, className = '' }) {
  const t = useT();
  const on = useFavorites().includes(id);
  return (
    <button
      type="button"
      className={`fav-btn ${className}`}
      aria-pressed={on}
      aria-label={t('fav.toggle', { name })}
      title={t(on ? 'fav.remove' : 'fav.add')}
      onClick={() => toggleFavorite(id)}
    >
      <HeartGlyph filled={on} />
    </button>
  );
}
