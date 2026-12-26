// The hub below its header: search and category chips, then Favourites, Continue playing, Popular
// in India, one shelf per category and every game A to Z. Shelves are built as they come near
// the screen, so a hub with 90+ games opens as fast as a small one.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CATALOG, isPlayable, prefetchGame, gameName, gameTagline, gameInfo } from '../play/catalog';
import { CATEGORIES, MORE, POPULAR_INDIA, categoriesOf, searchWords } from '../play/categories';
import { buildIndex, searchGames } from '../play/search';
import { useFavorites, moveFavorite, toggleFavorite } from '../play/favorites';
import { getRecent, markPlayed } from '../play/recent';
import GameArt from '../play/GameArt';
import FavoriteButton, { HeartGlyph } from './FavoriteButton';
import GameSearch from './GameSearch';
import { useMore } from './useMore';
import en from '../i18n/en';
import { useT, useLang } from '../i18n';
import './HubShelves.css';

// Both languages are searchable whatever the app language is.
const HINDI_CATS = {
  cards: 'ताश पत्ते', board: 'बोर्ड', indian: 'भारतीय देसी desi', puzzle: 'पहेली', word: 'शब्द', sports: 'खेल', arcade: 'आर्केड',
  party: 'पार्टी', solitaire: 'सॉलिटेयर', strategy: 'रणनीति', more: 'और'
};

function GameCard({ g, onOpen, lang, t }) {
  const name = gameName(g.id, lang, t);
  const warm = () => !g.path && prefetchGame(g.id);
  return (
    <li>
      <button type="button" className="hub-card rl-mat" data-game={g.id} style={{ '--accent': g.accent }} onClick={() => onOpen(g)} onPointerEnter={warm} onFocus={warm}>
        <span className="hub-spine" aria-hidden="true" />
        <span className="hub-art rl-mat rl-felt"><GameArt id={g.id} size={44} /></span>
        <span className="hub-card-text">
          <span className="hub-card-name">{name}</span>
          <span className="hub-card-tag">{gameTagline(g.id, lang, t)}</span>
        </span>
        <span className="hub-card-players">{t('hub.players', { n: g.players })}</span>
      </button>
      <FavoriteButton id={g.id} name={name} className="hub-fav" />
    </li>
  );
}

// Renders its children once it is near the screen.
function Lazy({ height, children }) {
  const ref = useRef(null);
  const [seen, setSeen] = useState(() => typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    if (seen || !ref.current) return undefined;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) setSeen(true); }, { rootMargin: '500px' });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [seen]);
  return <div ref={ref} style={seen ? undefined : { minHeight: height }}>{seen ? children : null}</div>;
}

// A shelf of cards that scrolls sideways, with arrow buttons while there is more than fits.
function Shelf({ children, count }) {
  const t = useT();
  const ref = useRef(null);
  const more = useMore(ref, count);
  const go = (dir) => ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.8, behavior: 'smooth' });
  return (
    <div className="hub-shelf">
      <ul className="hub-grid hub-row" ref={ref}>{children}</ul>
      {[-1, 1].map(dir => {
        const can = more === 'both' || more === (dir < 0 ? 'left' : 'right');
        return can && (
          <button key={dir} type="button" className={`hub-arrow is-${dir < 0 ? 'left' : 'right'}`} aria-label={t(dir < 0 ? 'find.prev' : 'find.next')} onClick={() => go(dir)}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={dir < 0 ? 'm15 6-6 6 6 6' : 'm9 6 6 6-6 6'} />
            </svg>
          </button>
        );
      })}
    </div>
  );
}

function Section({ id, title, action, children }) {
  return (
    <section className="hub-section" aria-labelledby={`hub-sec-${id}`}>
      <div className="hub-sec-head">
        <h2 id={`hub-sec-${id}`} className="eyebrow hub-sec-title">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

// Edit mode of the favourites: one row per game with move up, move down and remove.
function FavoriteEditor({ games, lang, t }) {
  const list = useRef(null);
  const focus = useRef(null);
  const ids = games.map(g => g.id);
  // The moved row keeps the keyboard focus; at either end it goes to the button that still works.
  useEffect(() => {
    const f = focus.current;
    if (!f) return;
    focus.current = null;
    const row = list.current?.querySelector(`[data-row="${f.id}"]`);
    const btn = row?.querySelector(`[data-step="${f.step}"]`);
    (btn && !btn.disabled ? btn : row?.querySelector('button:not(:disabled)'))?.focus();
  });
  const move = (id, step) => { focus.current = { id, step }; moveFavorite(id, step, ids); };
  return (
    <ol className="hub-edit" ref={list}>
      {games.map((g, i) => {
        const name = gameName(g.id, lang, t);
        return (
          <li key={g.id} data-row={g.id}>
            <span className="hub-edit-art"><GameArt id={g.id} size={32} /></span>
            <span className="hub-edit-name">{name}</span>
            {[-1, 1].map(step => (
              <button key={step} type="button" className="hub-edit-btn" data-step={step} disabled={step < 0 ? i === 0 : i === games.length - 1}
                aria-label={t(step < 0 ? 'fav.up' : 'fav.down', { name })} onClick={() => move(g.id, step)}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d={step < 0 ? 'm6 15 6-6 6 6' : 'm6 9 6 6 6-6'} />
                </svg>
              </button>
            ))}
            <button type="button" className="fav-btn" aria-pressed="true" aria-label={t('fav.toggle', { name })} onClick={() => toggleFavorite(g.id)}>
              <HeartGlyph filled />
            </button>
          </li>
        );
      })}
    </ol>
  );
}

export default function HubShelves() {
  const t = useT();
  const lang = useLang();
  const navigate = useNavigate();
  const favIds = useFavorites();
  const [query, setQuery] = useState('');
  const [chip, setChip] = useState('all');
  const [editing, setEditing] = useState(false);

  const { games, byId, cats, shelves, index } = useMemo(() => {
    const list = CATALOG.filter(g => g.path || isPlayable(g.id));
    const of = new Map(list.map(g => [g.id, categoriesOf(g.id, gameInfo(g.id))]));
    return {
      games: list,
      byId: new Map(list.map(g => [g.id, g])),
      cats: of,
      shelves: [...CATEGORIES, MORE].map(c => ({ id: c, games: list.filter(g => of.get(g.id).includes(c)) })).filter(s => s.games.length),
      index: buildIndex(list.map(g => {
        const info = gameInfo(g.id);
        const names = info?.name ? [info.name.en, info.name.hi] : [en[`games.${g.id}.name`] || g.id];
        const tags = info?.tagline ? [info.tagline.en, info.tagline.hi] : [en[`games.${g.id}.tag`]];
        const words = [...tags, searchWords(g.id), ...of.get(g.id).flatMap(c => [c, HINDI_CATS[c]])];
        return { id: g.id, names: names.filter(Boolean), words: words.filter(Boolean) };
      }))
    };
  }, []);

  const pickGames = (ids) => ids.map(id => byId.get(id)).filter(Boolean);
  const favorites = pickGames(favIds);
  const [recentIds] = useState(() => getRecent());
  const recent = pickGames(recentIds);
  const popular = pickGames(POPULAR_INDIA);
  const sorted = useMemo(() => {
    const collator = new Intl.Collator(lang);
    return games.map(g => ({ g, name: gameName(g.id, lang, t) })).sort((a, b) => collator.compare(a.name, b.name));
  }, [games, lang, t]);

  const filtering = Boolean(query.trim()) || chip !== 'all';
  const results = filtering
    ? pickGames(searchGames(index, query)).filter(g => chip === 'all' || cats.get(g.id).includes(chip))
    : [];

  const open = (g) => {
    if (g.path) markPlayed(g.id);
    navigate(g.path || `/play/${g.id}`);
  };
  const card = (g) => <GameCard key={g.id} g={g} onOpen={open} lang={lang} t={t} />;
  const row = (list) => <Shelf count={list.length}>{list.map(card)}</Shelf>;

  return (
    <>
      <GameSearch query={query} onQuery={setQuery} chips={shelves.map(s => s.id)} chip={chip} onChip={setChip}
        onEnter={() => { if (query.trim() && results[0]) open(results[0]); }} />
      <p className="hub-sr" role="status">{filtering ? t('find.count', { count: results.length }) : ''}</p>

      {filtering ? (
        <Section id="results" title={chip === 'all' ? t('find.results') : t(`cat.${chip}`)}>
          {results.length ? <ul className="hub-grid">{results.map(card)}</ul> : (
            <div className="hub-empty">
              <p>{t('find.none')}</p>
              <button type="button" className="btn btn-sm btn-secondary" onClick={() => { setQuery(''); setChip('all'); }}>{t('find.showAll')}</button>
            </div>
          )}
        </Section>
      ) : (
        <>
          <Section id="fav" title={t('fav.title')} action={favorites.length > 1 && (
            <button type="button" className="hub-sec-btn" aria-pressed={editing} onClick={() => setEditing(v => !v)}>
              {t(editing ? 'fav.done' : 'fav.edit')}
            </button>
          )}>
            {!favorites.length ? <p className="hub-empty">{t('fav.empty')}</p>
              : editing && favorites.length > 1 ? <FavoriteEditor games={favorites} lang={lang} t={t} />
                : row(favorites)}
          </Section>
          {recent.length > 0 && <Section id="recent" title={t('hub.recent')}>{row(recent)}</Section>}
          {popular.length > 0 && <Section id="popular" title={t('hub.popular')}>{row(popular)}</Section>}
          {shelves.map(s => (
            <Section key={s.id} id={s.id} title={t(`cat.${s.id}`)}>
              <Lazy height={150}>{row(s.games)}</Lazy>
            </Section>
          ))}
          <Section id="az" title={t('hub.az')}>
            <Lazy height={Math.min(sorted.length, 24) * 48}>
              <ul className="hub-az">
                {sorted.map(({ g, name }) => (
                  <li key={g.id}>
                    <button type="button" className="hub-az-open" style={{ '--accent': g.accent }} onClick={() => open(g)}>
                      <span className="hub-az-art"><GameArt id={g.id} size={28} /></span>
                      <span>{name}</span>
                    </button>
                    <FavoriteButton id={g.id} name={name} />
                  </li>
                ))}
              </ul>
            </Lazy>
          </Section>
        </>
      )}
    </>
  );
}
