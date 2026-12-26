import { useRef } from 'react';
import { useMore } from './useMore';
import { useT } from '../i18n';

// Search box and category chips of the hub. Escape clears; Enter opens the first match.
export default function GameSearch({ query, onQuery, chips, chip, onChip, onEnter }) {
  const t = useT();
  const input = useRef(null);
  const row = useRef(null);
  const more = useMore(row, chips.length);
  return (
    <div className="hub-find" role="search">
      <div className="hub-search">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="m21 21-4.3-4.3" />
        </svg>
        <input
          ref={input}
          type="search"
          value={query}
          maxLength={40}
          enterKeyHint="search"
          autoComplete="off"
          aria-label={t('find.label')}
          placeholder={t('find.placeholder')}
          onChange={e => onQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onQuery('');
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) onEnter();
          }}
        />
        {query && (
          <button type="button" className="hub-search-clear" aria-label={t('find.clear')} onClick={() => { onQuery(''); input.current?.focus(); }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        )}
      </div>
      <div className="hub-chips" ref={row} data-more={more} role="group" aria-label={t('find.categories')}>
        {['all', ...chips].map(c => (
          <button key={c} type="button" className="hub-chip" aria-pressed={chip === c} onClick={() => onChip(chip === c ? 'all' : c)}>
            {t(`cat.${c}`)}
          </button>
        ))}
      </div>
    </div>
  );
}
