import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useGame } from '../context/GameContext';
import { useSocket } from '../context/SocketContext';
import useFixedScreen from '../hooks/useFixedScreen';
import useModalA11y from '../hooks/useModalA11y';
import useBackClosable from '../hooks/useBackClosable';
import { setPersistentPlayerName } from '../utils/storageUtils';
import { getDeviceId } from '../utils/identity';
import { ArrowLeftIcon, BookIcon, BotIcon, PlusIcon, CrosshairIcon, CloseIcon } from '../play/icons';
import {
  catalogEntry, isPlayable, loadMeta, prefetchGame, pick, optionLabel, optionValueLabel, errText, gameName, gameTagline, gameInfo
} from '../play/catalog';
import GameArt from '../play/GameArt';
import FavoriteButton from '../components/FavoriteButton';
import { markPlayed } from '../play/recent';
import { useGameStats, saveSeat } from '../play/gameStats';
import { socketCall } from '../play/socketCall';
import usePageBack from '../play/usePageBack';
import { useT, useLang } from '../i18n';
import { TutorialButton } from '../play/tutorial';
import './GamePlay.css';
import RankedQuick from '../components/RankedQuick';
import { isImmersive, enterFullscreen } from '../play/immersive';

const LANG_KEYS = ['lang', 'language'];

const DIFFS = ['easy', 'medium', 'hard'];
const CODE_RE = /^[A-Z0-9]{4,8}$/;
const NAME_MAX = 20;

// Room options for the bot route (?o=key.value,key.value); read back by GameRoom.
function encodeOptions(opts) {
  return Object.entries(opts || {}).map(([k, v]) => `${encodeURIComponent(k)}.${encodeURIComponent(String(v))}`).join(',');
}

// /play/:gameId: play the bot, play friends (create or join a room), or quick match.
export default function GamePlay() {
  const { gameId } = useParams();
  const navigate = useNavigate();
  const t = useT();
  const lang = useLang();
  const { playerName, setPlayerName, showNotif } = useGame();
  const { socket, connected } = useSocket() || {};
  useFixedScreen();

  const entry = catalogEntry(gameId);
  const playable = isPlayable(gameId);
  const [info, setInfo] = useState(null); // { meta, rules }
  const [loadFailed, setLoadFailed] = useState(false);
  // ?tab=ranked (from the Ranked page) opens quick match with Ranked on.
  const askedTab = (() => { try { return new URLSearchParams(window.location.search).get('tab'); } catch { return null; } })();
  const [tab, setTab] = useState(askedTab === 'ranked' || askedTab === 'quick' ? 'quick' : 'bot');
  const [ranked, setRanked] = useState(askedTab === 'ranked');
  const [difficulty, setDifficulty] = useState('medium');
  const [opponents, setOpponents] = useState(1);
  const [opts, setOpts] = useState({});
  const [name, setName] = useState(playerName || '');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState('');
  const [rulesOpen, setRulesOpen] = useState(false);
  const [search, setSearch] = useState(null); // { since, waiting }
  const stats = useGameStats(gameId);

  useEffect(() => { if (playerName && !name) setName(playerName); }, [playerName]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!playable) return undefined;
    let alive = true;
    setLoadFailed(false);
    setInfo(null);
    loadMeta(gameId).then((r) => {
      if (!alive) return;
      if (!r?.rules) { setLoadFailed(true); return; }
      setInfo(r);
      const o = {};
      for (const [k, spec] of Object.entries(r.rules.options || {})) {
        if (spec && Array.isArray(spec.values)) o[k] = spec.default !== undefined ? spec.default : spec.values[0];
      }
      // Word and question games start in the app's language (quiz, hangman, word chain, draw and guess).
      for (const k of LANG_KEYS) {
        if (r.rules.options?.[k]?.values?.includes(lang)) o[k] = lang;
      }
      setOpts(o);
      const min = Number(r.rules.defaultPlayers || r.rules.minPlayers) || 2;
      // A game you can play alone (solitaire) starts as "Play alone".
      setOpponents(min === 1 ? 0 : Math.max(1, min - 1));
    }).catch(() => alive && setLoadFailed(true));
    prefetchGame(gameId);
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- language is applied by the effect below
  }, [gameId, playable]);

  // Switching the app language also switches a word game's language, until the player picks one.
  useEffect(() => {
    setOpts((o) => {
      if (!o || !info?.rules) return o;
      let changed = false;
      const n = { ...o };
      for (const k of LANG_KEYS) {
        if (k in n && info.rules.options?.[k]?.values?.includes(lang) && n[k] !== lang) { n[k] = lang; changed = true; }
      }
      return changed ? n : o;
    });
  }, [lang, info]);

  const rules = info?.rules;
  const meta = info?.meta || {};
  const minP = Number(rules?.minPlayers) || 2;
  const maxP = Number(rules?.maxPlayers) || 2;
  const oppChoices = useMemo(() => {
    const out = [];
    for (let n = Math.max(minP === 1 ? 0 : 1, minP - 1); n <= Math.min(maxP - 1, 7); n++) out.push(n);
    return out;
  }, [minP, maxP]);
  const optionKeys = Object.keys(rules?.options || {}).filter(k => Array.isArray(rules.options[k]?.values));

  const cleanName = name.replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
  // A name needs at least one letter or digit (the server refuses names of only punctuation).
  const nameOk = /[\p{L}\p{N}]/u.test(cleanName);
  const keepName = useCallback(() => {
    if (!cleanName || !nameOk) return false;
    if (cleanName !== playerName) {
      setPlayerName?.(cleanName);
      setPersistentPlayerName(cleanName).catch(() => {});
    }
    return true;
  }, [cleanName, nameOk, playerName, setPlayerName]);

  const needName = () => {
    if (keepName()) return false;
    showNotif?.(t(cleanName ? 'play.nameNeedsLetter' : 'play.nameNeeded'), 'warning', 3000);
    return true;
  };

  // ---- quick match ----
  const searchRef = useRef(null);
  searchRef.current = search;
  useEffect(() => {
    if (!socket) return undefined;
    const onMatched = (m) => {
      if (!searchRef.current || m?.gameId !== gameId || !CODE_RE.test(String(m.code || ''))) return;
      saveSeat(m.code, m);
      markPlayed(gameId);
      if (m.casualFallback) showNotif?.(t('rank.fallback'), 'info', 5000);
      searchRef.current = null;
      setSearch(null);
      navigate(`/play/${gameId}/room/${m.code}`);
    };
    const onQueue = (m) => {
      if (m?.gameId !== gameId) return;
      if (m.cancelled) { setSearch(null); return; }
      setSearch(s => (s ? { ...s, waiting: m.waiting } : s));
    };
    socket.on('g:matched', onMatched);
    socket.on('g:queue', onQueue);
    return () => {
      socket.off('g:matched', onMatched);
      socket.off('g:queue', onQueue);
    };
  }, [socket, gameId, navigate]); // eslint-disable-line react-hooks/exhaustive-deps -- t and showNotif are stable enough for a notice

  // Leaving the page while searching cancels.
  useEffect(() => () => {
    if (searchRef.current && socket?.connected) socket.emit('g:quickCancel', {}, () => {});
  }, [socket]);

  const [, setTick] = useState(0);
  useEffect(() => {
    if (!search) return undefined;
    const i = setInterval(() => setTick(x => x + 1), 1000);
    return () => clearInterval(i);
  }, [search]);

  const findMatch = async () => {
    if (needName() || busy) return;
    setBusy('quick');
    const res = await socketCall(socket, 'g:quick', { gameId, name: cleanName, deviceId: getDeviceId(), lang, ranked });
    setBusy('');
    if (!res.success) { showNotif?.(String(res.code || '').startsWith('ranked-') || res.code === 'not-ranked' ? t(`rank.err.${res.code}`) : errText(t, res.code), 'error', 4000); return; }
    setSearch({ since: Date.now(), waiting: res.waiting || 1, ranked: Boolean(res.ranked) });
  };

  const cancelSearch = useCallback(() => {
    setSearch(null);
    if (socket?.connected) socket.emit('g:quickCancel', {}, () => {});
  }, [socket]);
  useBackClosable(Boolean(search), cancelSearch);
  useBackClosable(rulesOpen, () => setRulesOpen(false));
  const searchPanelRef = useRef(null);
  const rulesPanelRef = useRef(null);
  useModalA11y(searchPanelRef, cancelSearch, Boolean(search));
  useModalA11y(rulesPanelRef, () => setRulesOpen(false), rulesOpen);

  // ---- friends ----
  const createRoom = async () => {
    if (needName() || busy) return;
    setBusy('create');
    const onlineOpts = { ...opts };
    for (const k of optionKeys) onlineOpts[k] = pickerValue(k, true);
    const res = await socketCall(socket, 'g:create', { gameId, options: onlineOpts, name: cleanName, deviceId: getDeviceId() });
    setBusy('');
    if (!res.success) { showNotif?.(errText(t, res.code), 'error', 4000); return; }
    saveSeat(res.code, res);
    markPlayed(gameId);
    navigate(`/play/${gameId}/room/${res.code}`);
  };

  const joinRoom = (e) => {
    e?.preventDefault();
    const c = code.trim().toUpperCase();
    if (!CODE_RE.test(c)) { showNotif?.(errText(t, 'bad-code'), 'warning', 3000); return; }
    if (needName()) return;
    markPlayed(gameId);
    navigate(`/play/${gameId}/room/${c}`);
  };

  const startBot = () => {
    if (isImmersive(gameId, gameInfo(gameId)?.shell)) enterFullscreen();
    keepName();
    markPlayed(gameId);
    const q = new URLSearchParams({ d: difficulty, n: String(opponents) });
    const o = encodeOptions(opts);
    if (o) q.set('o', o);
    navigate(`/play/${gameId}/bot?${q.toString()}`);
  };

  usePageBack(() => navigate('/'));

  const title = gameName(gameId, lang, t);

  if (!entry || entry.path || !playable) {
    return (
      <div className="play-page play-missing">
        <p>{t('play.notAvailable')}</p>
        <button type="button" className="btn btn-primary" onClick={() => navigate('/')}>{t('play.home')}</button>
      </div>
    );
  }

  // meta.options.<key>.offlineOnly hides a whole picker in online rooms, and
  // meta.options.<key>.offlineValues hides single values (Air Hockey's one-device live play).
  const pickerKeys = (online) => optionKeys.filter(k => !(online && meta?.options?.[k]?.offlineOnly));
  const valuesFor = (k, online) => rules.options[k].values.filter(v => !(online && (meta?.options?.[k]?.offlineValues || []).map(String).includes(String(v))));
  const pickerValue = (k, online) => {
    const list = valuesFor(k, online);
    return list.some(v => String(v) === String(opts[k])) ? opts[k] : list[0];
  };
  const renderPickers = (online) => pickerKeys(online).length > 0 && (
    <div className="play-options">
      {pickerKeys(online).map(k => (
        <label key={k} className="play-option">
          <span>{optionLabel(meta, k, lang, t)}</span>
          <select
            value={String(pickerValue(k, online))}
            onChange={(e) => {
              const v = rules.options[k].values.find(x => String(x) === e.target.value);
              setOpts(o => ({ ...o, [k]: v }));
            }}
          >
            {valuesFor(k, online).map(v => (
              <option key={String(v)} value={String(v)}>{optionValueLabel(meta, k, v, lang, t)}</option>
            ))}
          </select>
        </label>
      ))}
    </div>
  );

  const rulesList = pick(meta.rules, lang);
  const rulesItems = (Array.isArray(rulesList) ? rulesList : [rulesList]).filter(Boolean);

  return (
    <div className="play-page" style={{ '--accent': entry.accent }}>
      <header className="play-head">
        <button type="button" className="icon-btn" onClick={() => navigate('/')} aria-label={t('play.home')} title={t('play.home')}>
          <ArrowLeftIcon size={18} />
        </button>
        <span className="play-head-art"><GameArt id={gameId} size={44} /></span>
        <div className="play-head-text">
          <h1>{title}</h1>
          <p>{pick(meta.tagline, lang) || gameTagline(gameId, lang, t)}</p>
        </div>
        <button type="button" className="icon-btn" onClick={() => setRulesOpen(true)} aria-label={t('play.rules')} title={t('play.rules')} disabled={rulesItems.length === 0}>
          <BookIcon size={18} />
        </button>
        <TutorialButton gameId={gameId} />
        <FavoriteButton id={gameId} name={title} className="play-fav" />
      </header>

      <div className="play-stats">
        {[['played', stats.played], ['won', stats.won], ['lost', stats.lost], ['draws', stats.draw], ['streak', stats.streak]].map(([k, v]) => (
          <div key={k} className="play-stat"><strong>{v}</strong><span>{t(`play.${k}`)}</span></div>
        ))}
      </div>

      <label className="play-name">
        <span>{t('play.yourName')}</span>
        <input type="text" value={name} maxLength={NAME_MAX} onChange={e => setName(e.target.value)} onBlur={keepName} placeholder={t('play.namePlaceholder')} autoComplete="nickname" />
      </label>

      <div className="play-tabs" role="tablist">
        {[['bot', t('play.vsBot'), <BotIcon key="i" size={18} />], ['friends', t('play.friends'), <PlusIcon key="i" size={18} />], ['quick', t('play.quick'), <CrosshairIcon key="i" size={18} />]].map(([id, label, icon]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={`play-tab${tab === id ? ' is-on' : ''}`} onClick={() => setTab(id)}>
            {icon}<span>{label}</span>
          </button>
        ))}
      </div>

      <section className="play-panel" role="tabpanel">
        {loadFailed ? (
          <div className="play-panel-body"><p className="play-note">{t('play.loadFail')}</p></div>
        ) : !info ? (
          <div className="play-panel-body"><p className="play-note">{t('common.loading')}</p></div>
        ) : tab === 'bot' ? (
          <>
            <div className="play-panel-body">
              <h2>{t('play.vsBotTitle')}</h2>
              <p className="play-note">{t('play.vsBotText')}</p>
              {opponents > 0 && <div className="play-field">
                <span className="play-label">{t('play.difficulty')}</span>
                <div className="play-seg" role="radiogroup" aria-label={t('play.difficulty')}>
                  {DIFFS.map(d => (
                    <button key={d} type="button" role="radio" aria-checked={difficulty === d} className={difficulty === d ? 'is-on' : ''} onClick={() => setDifficulty(d)}>{t(`play.${d}`)}</button>
                  ))}
                </div>
              </div>}
              {oppChoices.length > 1 && (
                <div className="play-field">
                  <span className="play-label">{t('play.opponents')}</span>
                  <div className="play-seg" role="radiogroup" aria-label={t('play.opponents')}>
                    {oppChoices.map(n => (
                      <button key={n} type="button" role="radio" aria-checked={opponents === n} className={opponents === n ? 'is-on' : ''} onClick={() => setOpponents(n)}>{n === 0 ? t('play.alone') : n}</button>
                    ))}
                  </div>
                </div>
              )}
              {renderPickers(false)}
            </div>
            <button type="button" className="btn btn-primary btn-large play-cta" onClick={startBot}>{opponents === 0 ? t('play.startAlone') : t('play.startBot')}</button>
          </>
        ) : tab === 'friends' ? (
          <>
            <div className="play-panel-body">
              <h2>{t('play.friendsTitle')}</h2>
              <p className="play-note">{t('play.friendsText')}</p>
              {renderPickers(true)}
              <form className="play-join" onSubmit={joinRoom}>
                <label className="play-label" htmlFor="play-code">{t('play.orJoin')}</label>
                <div className="play-join-row">
                  <input id="play-code" type="text" autoCapitalize="characters" value={code} maxLength={8} onChange={e => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} placeholder={t('play.joinPlaceholder')} aria-label={t('play.joinCode')} />
                  <button type="submit" className="btn btn-secondary" disabled={!code}>{t('play.join')}</button>
                </div>
              </form>
            </div>
            <button type="button" className="btn btn-primary btn-large play-cta" onClick={createRoom} disabled={busy === 'create' || !connected}>{t('play.createRoom')}</button>
          </>
        ) : (
          <>
            <div className="play-panel-body">
              <h2>{t('play.quickTitle')}</h2>
              <p className="play-note">{t('play.quickText')}</p>
              <RankedQuick gameId={gameId} ranked={ranked} setRanked={setRanked} />
              {!connected && <p className="play-note is-warn">{t('play.offline')}</p>}
            </div>
            <button type="button" className="btn btn-primary btn-large play-cta" onClick={findMatch} disabled={busy === 'quick' || !connected}>{t('play.findMatch')}</button>
          </>
        )}
      </section>

      {search && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="play-search-title">
          <div className="modal-content play-search" ref={searchPanelRef}>
            <span className="play-search-ring" aria-hidden="true"><GameArt id={gameId} size={40} /></span>
            <h2 id="play-search-title">{t('play.searching')}</h2>
            <p>{t(search.ranked ? 'rank.searchingText' : 'play.searchingText', { n: Math.floor((Date.now() - search.since) / 1000) })}</p>
            <button type="button" className="btn btn-secondary" onClick={cancelSearch}>{t('play.cancel')}</button>
          </div>
        </div>
      )}

      {rulesOpen && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="play-rules-title" onClick={() => setRulesOpen(false)}>
          <div className="modal-content play-rules" ref={rulesPanelRef} onClick={e => e.stopPropagation()}>
            <div className="play-rules-head">
              <h2 id="play-rules-title">{t('play.rules')}</h2>
              <button type="button" className="icon-btn" onClick={() => setRulesOpen(false)} aria-label={t('common.close')}><CloseIcon size={18} /></button>
            </div>
            <ol className="play-rules-list">
              {rulesItems.map((r, i) => <li key={i}>{r}</li>)}
            </ol>
          </div>
        </div>
      )}
    </div>
  );
}
