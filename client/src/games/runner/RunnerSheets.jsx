// Rewards sheet for the runner games: daily tasks and Akshar Hunt, the shop (upgrades, runners,
// outfits), potlis and the coin wallet. Also RunEndRewards for the end-of-run card.
// Everything is earned by playing; there is no real money anywhere.
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import RunnerIcon from './RunnerIcon.jsx';
import { paintCharacterCard, CHARACTERS as ART_CHARS, OUTFITS as ART_FITS } from './characters.js';
import { readPalette } from './palette.js';
import { load, update, subscribe } from './wallet.js';
import { fetchBoard } from './leaderboardApi.js';
import { useSocket } from '../../context/SocketContext';
import { econText, fillText, pick } from './econText.js';
import {
  refresh, buyUpgrade, upgradeCost, buyItem, selectItem, openPotli, buyRevive, splitGraphemes, buyDiamond, diamondsLeftToday,
  CHARS, OUTFITS, POTLI_TABLE, POTLI_TOTAL, MULT_CAP, WORD_REWARD, REVIVE_COST, DIAMOND_PRICE,
} from '../../../../games/runner/economy.js';
import { UPGRADE_KINDS, MAX_LEVEL } from '../../../../games/runner/engine.js';
import './RunnerSheets.css';

const TABS = ['tasks', 'shop', 'potli', 'coins', 'board'];
const TAB_ICON = { tasks: 'tasks', shop: 'shop', potli: 'potli', coins: 'coins', board: 'leaderboard' };
const TASK_ICON = {
  coinsRun: 'coins', metresRun: 'multiplier', coinsDay: 'coins', metresDay: 'multiplier', jumps: 'chappal',
  slides: 'tasks', lanes: 'tasks', runs: 'tasks', letters: 'letter', rides: null, kites: null, magnets: 'magnet', chappals: 'chappal',
};
const rideIcon = (g) => (g === 'pahadidash' ? 'pony' : 'cycle');
const kiteIcon = (g) => (g === 'pahadidash' ? 'wing' : 'kite');
const upIcon = (k, g) => (k === 'ride' ? rideIcon(g) : k === 'kite' ? kiteIcon(g) : k);
// Names and game lists come from the art (characters.js) when it has them.
function artName(type, id, lang) {
  try {
    const list = type === 'chars' ? ART_CHARS : ART_FITS;
    const it = Array.isArray(list) && list.find((x) => x.id === id);
    return it && it.name ? it.name[lang === 'hi' ? 'hi' : 'en'] || it.name.en : '';
  } catch { return ''; }
}
function forGame(id, gameId) {
  try {
    const it = Array.isArray(ART_CHARS) && ART_CHARS.find((x) => x.id === id);
    return !it || !Array.isArray(it.games) || it.games.includes(gameId);
  } catch { return true; }
}
const nf = (lang) => { try { return new Intl.NumberFormat(lang === 'hi' ? 'hi-IN' : 'en-IN'); } catch { return { format: String }; } };

function calm() {
  try {
    if (document.documentElement.classList.contains('lite')) return true;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch { return true; }
}
function rng() {
  try {
    const a = new Uint32Array(1);
    crypto.getRandomValues(a);
    return a[0] / 4294967296;
  } catch { return Math.random(); }
}

// Re-renders on wallet changes.
function useWallet() {
  const [s, setS] = useState(load);
  useEffect(() => subscribe(() => setS(load())), []);
  return s;
}

function Icon({ name, size = 20 }) {
  return <span className="rs-ic" aria-hidden="true"><RunnerIcon name={name} size={size} /></span>;
}

function Preview({ char, outfit, label }) {
  const ref = useRef(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(72 * dpr);
    const h = Math.round(96 * dpr);
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    try {
      paintCharacterCard(ctx, w, h, readPalette(cv), { char, outfit });
    } catch { /* art not ready */ }
  }, [char, outfit]);
  return <canvas ref={ref} className="rs-prev" role="img" aria-label={label} />;
}

function Bar({ p, n }) {
  const f = n > 0 ? Math.min(1, p / n) : 0;
  return <span className="rs-bar" aria-hidden="true"><i style={{ transform: `scaleX(${f})` }} /></span>;
}

function TasksTab({ s, T, gameId, num }) {
  const word = s.akshar.word;
  const tiles = splitGraphemes(word);
  return (
    <div className="rs-stack">
      <section className="rs-card rs-mult">
        <Icon name="multiplier" size={28} />
        <div className="rs-grow">
          <h3>{T.multiplier}</h3>
          <p className="rs-help">{T.multHelp}</p>
        </div>
        <b className="rs-big">{fillText(T.multValue, { x: s.mult })}<small>/{MULT_CAP}</small></b>
      </section>
      <ul className="rs-list" aria-label={T.tabs.tasks}>
        {s.tasks.set.map((t) => {
          const done = t.p >= t.n;
          const icon = TASK_ICON[t.id] || (t.id === 'rides' ? rideIcon(gameId) : kiteIcon(gameId));
          return (
            <li key={t.id} className={`rs-card rs-task${done ? ' is-done' : ''}`}>
              <Icon name={icon} size={24} />
              <div className="rs-grow">
                <span className="rs-task-name">{fillText(pick((t.n === 1 && T.tasksOne?.[t.id]) || T.tasks[t.id], gameId), { n: num.format(t.n) })}</span>
                {!done && T.taskHow?.[t.id] ? <small className="rs-how">{pick(T.taskHow[t.id], gameId)}</small> : null}
                <Bar p={t.p} n={t.n} />
                <small className="rs-sub">{done ? T.taskDone : fillText(T.progress, { p: num.format(t.p), n: num.format(t.n) })}</small>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="rs-sub">{fillText(T.setsToday, { n: s.tasks.done })}</p>
      <section className="rs-card rs-col">
        <h3 className="rs-h"><Icon name="letter" /> {T.akshar}</h3>
        <ol className="rs-tiles" aria-label={T.akshar}>
          {tiles.map((l, i) => {
            const found = s.akshar.found.includes(i);
            return (
              <li key={i} className={`rs-tile${found ? ' is-found' : ''}`} aria-label={found ? fillText(T.letterFound, { n: i + 1, l }) : fillText(T.letterHidden, { n: i + 1 })}>
                <span aria-hidden="true">{found ? l : ''}</span>
              </li>
            );
          })}
        </ol>
        <p className="rs-help">{s.akshar.done ? T.aksharDone : fillText(T.aksharHelp, { n: num.format(WORD_REWARD.coins) })}</p>
      </section>
    </div>
  );
}

function ShopTab({ s, T, gameId, num, say, lang }) {
  const doUp = (k) => {
    const { result } = update((st) => buyUpgrade(st, k));
    say(result && result.ok ? T.bought : T.needCoins);
  };
  const doItem = (type, id, owned) => {
    const { result } = update((st) => (owned ? selectItem(st, type, id) : buyItem(st, type, id)));
    if (!owned) say(result && result.ok ? T.bought : T.needCoins);
  };
  const items = (type, list, names, lookKey) => list.map((it) => {
    const label = artName(type, it.id, lang) || names[it.id];
    const owned = s.owned[type].includes(it.id);
    const on = s.look[lookKey] === it.id;
    const char = type === 'chars' ? it.id : s.look.char;
    const outfit = type === 'outfits' ? it.id : s.look.outfit;
    return (
      <li key={it.id} className={`rs-card rs-item${on ? ' is-on' : ''}`}>
        <Preview char={char} outfit={outfit} label={label} />
        <span className="rs-item-name">{label}</span>
        {on ? (
          <span className="rs-state"><Icon name="characters" size={18} /> {T.selected}</span>
        ) : owned ? (
          <button type="button" className="btn btn-secondary rs-btn" onClick={() => doItem(type, it.id, true)}>
            <Icon name="characters" size={18} /> {T.select}
          </button>
        ) : (
          <button type="button" className="btn btn-primary rs-btn" disabled={s.coins < it.price} onClick={() => doItem(type, it.id, false)}>
            <Icon name="coins" size={18} /> {T.buy} {num.format(it.price)}
          </button>
        )}
      </li>
    );
  });
  return (
    <div className="rs-stack">
      <p className="rs-wallet"><Icon name="coins" size={22} /> <b>{num.format(s.coins)}</b> <span>{T.wallet}</span></p>
      <section className="rs-col">
        <h3 className="rs-h">{T.upgrades}</h3>
        <p className="rs-help">{T.upgradesHelp}</p>
        <ul className="rs-list">
          {UPGRADE_KINDS.map((k) => {
            const lv = s.levels[k];
            const cost = upgradeCost(k, lv);
            const name = pick(T.up[k], gameId);
            return (
              <li key={k} className="rs-card rs-up">
                <Icon name={upIcon(k, gameId)} size={26} />
                <div className="rs-grow">
                  <span className="rs-task-name">{name}</span>
                  <span className="rs-pips" role="img" aria-label={fillText(T.level, { n: lv, m: MAX_LEVEL })}>
                    {Array.from({ length: MAX_LEVEL }, (_, i) => <i key={i} className={i < lv ? 'is-on' : ''} />)}
                  </span>
                </div>
                {cost === null ? (
                  <span className="rs-state">{T.maxed}</span>
                ) : (
                  <button type="button" className="btn btn-primary rs-btn" disabled={s.coins < cost} onClick={() => doUp(k)} aria-label={`${T.upgrade} ${name}, ${num.format(cost)} ${T.wallet}`}>
                    <Icon name="coins" size={18} /> {T.upgrade} {num.format(cost)}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </section>
      <section className="rs-col">
        <h3 className="rs-h"><Icon name="characters" /> {T.characters}</h3>
        <ul className="rs-grid">{items('chars', CHARS.filter((c) => forGame(c.id, gameId) || s.owned.chars.includes(c.id)), T.chars, 'char')}</ul>
      </section>
      <section className="rs-col">
        <h3 className="rs-h"><Icon name="festival" /> {T.outfits}</h3>
        <ul className="rs-grid">{items('outfits', OUTFITS, T.fits, 'outfit')}</ul>
        <p className="rs-help">{T.cosmetic}</p>
      </section>
    </div>
  );
}

function PotliTab({ s, T, num, say, lang }) {
  const [phase, setPhase] = useState('idle'); // idle | opening | shown
  const [reward, setReward] = useState(null);
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const open = () => {
    if (s.potli < 1 || phase === 'opening') return;
    const { result } = update((st) => openPotli(st, rng));
    const r = result && result.reward;
    if (!r) return;
    setReward(r);
    const show = () => { setPhase('shown'); say(rewardText(r, T, num, lang)); };
    if (calm()) { show(); return; }
    setPhase('opening');
    timer.current = setTimeout(show, 900);
  };
  return (
    <div className="rs-stack">
      <section className="rs-card rs-col rs-potli-box">
        <div className={`rs-bag${phase === 'opening' ? ' is-opening' : ''}${phase === 'shown' ? ' is-open' : ''}`} aria-hidden="true">
          <RunnerIcon name="potli" size={72} />
        </div>
        <p className="rs-count">{fillText(T.potliCount, { n: s.potli })}</p>
        {phase === 'shown' && reward && (
          <p className="rs-got"><span>{T.got}</span> <b>{rewardText(reward, T, num, lang)}</b></p>
        )}
        {phase === 'opening' && <p className="rs-sub">{T.opening}</p>}
        {s.potli > 0 ? (
          <button type="button" className="btn btn-primary rs-btn rs-wide" onClick={open} disabled={phase === 'opening'}>
            <Icon name="potli" size={20} /> {T.open}
          </button>
        ) : (
          <p className="rs-help">{T.potliNone}</p>
        )}
      </section>
      <section className="rs-col">
        <h3 className="rs-h">{T.odds}</h3>
        <table className="rs-odds">
          <thead><tr><th scope="col">{T.reward}</th><th scope="col">{T.chance}</th></tr></thead>
          <tbody>
            {POTLI_TABLE.map((r) => (
              <tr key={r.id}><td>{T.rw[r.id]}</td><td>{Math.round((r.weight / POTLI_TOTAL) * 100)}%</td></tr>
            ))}
          </tbody>
        </table>
        <p className="rs-help">{T.oddsHelp}</p>
      </section>
    </div>
  );
}

function rewardText(r, T, num, lang) {
  if (r.kind === 'coins') return fillText(T.gotCoins, { n: num.format(r.coins) });
  if (r.kind === 'revive') return T.gotRevive;
  if (r.kind === 'diamond') return T.gotDiamond;
  return fillText(T.gotOutfit, { name: artName('outfits', r.outfit, lang) || T.fits[r.outfit] || r.outfit });
}

function CoinsTab({ s, T, num, say, multiplayer }) {
  const buy = () => {
    const { result } = update((st) => buyRevive(st));
    say(result && result.ok ? T.bought : T.needCoins);
  };
  const dLeft = diamondsLeftToday(s, Date.now());
  const buyD = () => {
    const { result } = update((st) => buyDiamond(st, { now: Date.now() }));
    say(result && result.ok ? T.bought : result && result.reason === 'cap' ? T.diamondsNone : T.needCoins);
  };
  return (
    <div className="rs-stack">
      <section className="rs-card rs-col rs-center">
        <Icon name="coins" size={40} />
        <b className="rs-huge">{num.format(s.coins)}</b>
        <span className="rs-sub">{T.wallet}</span>
        <p className="rs-help">{T.walletHelp}</p>
      </section>
      <ul className="rs-list">
        <li className="rs-card rs-up">
          <Icon name="revive" size={26} />
          <div className="rs-grow">
            <span className="rs-task-name">{T.revives}: {s.tokens}</span>
            <small className="rs-help">{T.revivesHelp}</small>
          </div>
          {!multiplayer && (
            <button type="button" className="btn btn-secondary rs-btn" disabled={s.coins < REVIVE_COST} onClick={buy}>
              <Icon name="coins" size={18} /> {T.buyRevive} {num.format(REVIVE_COST)}
            </button>
          )}
        </li>
        <li className="rs-card rs-up">
          <Icon name="diamond" size={26} />
          <div className="rs-grow">
            <span className="rs-task-name">{T.diamonds}: {num.format(s.diamonds || 0)}</span>
            <small className="rs-help">{T.diamondsHelp}</small>
            <small className="rs-sub">{dLeft > 0 ? fillText(T.diamondsLeft, { n: dLeft }) : T.diamondsNone}</small>
          </div>
          <button type="button" className="btn btn-secondary rs-btn" disabled={s.coins < DIAMOND_PRICE || dLeft < 1} onClick={buyD}>
            <Icon name="coins" size={18} /> {T.buyDiamond} {num.format(DIAMOND_PRICE)}
          </button>
        </li>
        <li className="rs-card rs-up">
          <Icon name="festival" size={26} />
          <div className="rs-grow"><span className="rs-task-name">{T.streak}</span><small className="rs-sub">{fillText(T.streakDays, { n: s.streak.n })}</small></div>
        </li>
        <li className="rs-card rs-up">
          <Icon name="potli" size={26} />
          <div className="rs-grow"><span className="rs-task-name">{T.potlis}: {s.potli}</span></div>
        </li>
        <li className="rs-card rs-up">
          <Icon name="multiplier" size={26} />
          <div className="rs-grow"><span className="rs-task-name">{T.multiplier}: {fillText(T.multValue, { x: s.mult })}</span></div>
        </li>
      </ul>
    </div>
  );
}

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

// Weekly leaderboard: server-verified race distances only (games/runner/leaderboard.js).
function BoardTab({ T, gameId, num }) {
  const B = T.board;
  const sc = useSocket();
  const sock = sc && sc.socket ? sc.socket : null;
  const [scope, setScope] = useState('all');
  const [res, setRes] = useState(null);
  useEffect(() => {
    let live = true;
    setRes(null);
    if (!sock) { setRes({ ok: false }); return undefined; }
    fetchBoard({ socket: sock, game: gameId, scope }).then((r) => { if (live) setRes(r); });
    return () => { live = false; };
  }, [sock, gameId, scope]);
  return (
    <div className="rs-board">
      <div className="rs-seg" role="group" aria-label={T.tabs.board}>
        {['all', 'friends'].map((k) => (
          <button key={k} type="button" className={`btn rs-btn${scope === k ? ' btn-accent' : ' btn-ghost'}`} aria-pressed={scope === k} onClick={() => setScope(k)}>{B[k]}</button>
        ))}
      </div>
      <p className="rs-note">{B.week}</p>
      {!res ? <p className="rs-note" aria-busy="true">…</p> : !res.ok ? <p className="rs-note">{B.off}</p> : !res.rows.length ? <p className="rs-note">{B.none}</p> : (
        <ol className="rs-lb">
          {res.rows.map((r) => (
            <li key={r.rank + ':' + r.name} className={r.me ? 'is-me' : ''}>
              <span className="rs-lb-r">{num.format(r.rank)}</span>
              <span className="rs-lb-n">{r.me ? `${r.name} (${B.you})` : r.name}</span>
              <span className="rs-lb-m">{fillText(B.m, { m: num.format(r.m) })}</span>
            </li>
          ))}
        </ol>
      )}
      {res && res.ok && res.mine ? <p className="rs-note">{fillText(B.rank, { r: num.format(res.mine.rank) })}</p> : null}
    </div>
  );
}

export default function RunnerSheets({ open, tab = 'tasks', onClose, gameId = 'galirunner', lang = 'en', multiplayer = false }) {
  const T = econText(lang);
  const num = nf(lang);
  const s = useWallet();
  const [cur, setCur] = useState(TABS.includes(tab) ? tab : 'tasks');
  const [msg, setMsg] = useState('');
  const box = useRef(null);
  const back = useRef(null);
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; }, [onClose]);
  const uid = useId();

  // Opening (or a new `tab` prop) selects that tab.
  const [seen, setSeen] = useState({ open, tab });
  if (seen.open !== open || seen.tab !== tab) {
    setSeen({ open, tab });
    if (open) setCur(TABS.includes(tab) ? tab : 'tasks');
  }
  // Roll tasks and the word over to today when the sheet opens.
  useEffect(() => {
    if (open) update((st) => refresh(st, { now: Date.now(), lang }));
  }, [open, lang]);

  useEffect(() => {
    if (!open) return undefined;
    back.current = document.activeElement;
    const t = setTimeout(() => {
      const el = box.current && box.current.querySelector('[role="tab"][aria-selected="true"]');
      if (el) el.focus();
    }, 0);
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); closeRef.current?.(); return; }
      if (e.key !== 'Tab' || !box.current) return;
      const els = [...box.current.querySelectorAll(FOCUSABLE)].filter((x) => x.offsetParent !== null || x === document.activeElement);
      if (!els.length) return;
      const first = els[0];
      const last = els[els.length - 1];
      if (e.shiftKey && (document.activeElement === first || !box.current.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (document.activeElement === last || !box.current.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      clearTimeout(t);
      document.removeEventListener('keydown', onKey, true);
      const el = back.current;
      if (el && typeof el.focus === 'function') { try { el.focus(); } catch { /* gone */ } }
    };
  }, [open]);

  const say = useCallback((m) => { setMsg(''); setTimeout(() => setMsg(m), 30); }, []);
  const onTabKey = (e) => {
    const i = TABS.indexOf(cur);
    let n = -1;
    if (e.key === 'ArrowRight') n = (i + 1) % TABS.length;
    else if (e.key === 'ArrowLeft') n = (i + TABS.length - 1) % TABS.length;
    else if (e.key === 'Home') n = 0;
    else if (e.key === 'End') n = TABS.length - 1;
    if (n < 0) return;
    e.preventDefault();
    setCur(TABS[n]);
    const el = box.current && box.current.querySelector(`#${CSS.escape(`${uid}-tab-${TABS[n]}`)}`);
    if (el) el.focus();
  };

  if (!open) return null;
  let host = null;
  try { host = document.fullscreenElement || document.body; } catch { host = null; }
  if (!host) return null;

  const body = (
    <div className="rs-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div ref={box} className="rs-sheet" role="dialog" aria-modal="true" aria-labelledby={`${uid}-title`}>
        <header className="rs-head">
          <h2 id={`${uid}-title`}>{T.title}</h2>
          <span className="rs-head-coins"><Icon name="coins" size={18} /> <b>{num.format(s.coins)}</b><span className="rs-vh"> {T.wallet}</span></span>
          <button type="button" className="btn btn-ghost rs-btn rs-close" onClick={() => onClose?.()}>
            <span aria-hidden="true" className="rs-x" /> {T.close}
          </button>
        </header>
        <div className="rs-tabs" role="tablist" aria-label={T.title}>
          {TABS.map((k) => (
            <button
              key={k} type="button" role="tab" id={`${uid}-tab-${k}`} aria-selected={cur === k} aria-controls={`${uid}-panel`}
              tabIndex={cur === k ? 0 : -1} className={`rs-tab${cur === k ? ' is-on' : ''}`} onClick={() => setCur(k)} onKeyDown={onTabKey}
            >
              <Icon name={TAB_ICON[k]} size={22} />
              <span>{T.tabs[k]}</span>
              {k === 'potli' && s.potli > 0 && <em className="rs-badge">{s.potli}</em>}
            </button>
          ))}
        </div>
        <div className="rs-body" id={`${uid}-panel`} role="tabpanel" aria-labelledby={`${uid}-tab-${cur}`} tabIndex={-1}>
          {cur === 'tasks' && <TasksTab s={s} T={T} gameId={gameId} num={num} />}
          {cur === 'shop' && <ShopTab s={s} T={T} gameId={gameId} num={num} say={say} lang={lang} />}
          {cur === 'potli' && <PotliTab s={s} T={T} num={num} say={say} lang={lang} />}
          {cur === 'coins' && <CoinsTab s={s} T={T} num={num} say={say} multiplayer={multiplayer} />}
          {cur === 'board' && <BoardTab T={T} gameId={gameId} num={num} />}
        </div>
        <p className="rs-vh" role="status" aria-live="polite">{msg}</p>
      </div>
    </div>
  );
  return createPortal(body, host);
}

// Compact summary of what a run earned, for the board's end-of-run card.
export function RunEndRewards({ rewards, lang = 'en' }) {
  if (!rewards) return null;
  const T = econText(lang);
  const E = T.end;
  const num = nf(lang);
  const rows = [];
  if (rewards.coins > 0) rows.push(['coins', fillText(E.coins, { n: num.format(rewards.coins) })]);
  if (rewards.diamonds > 0) rows.push(['diamond', fillText(E.diamonds, { n: num.format(rewards.diamonds) })]);
  if (rewards.taskDone && rewards.taskDone.length) rows.push(['tasks', fillText(E.tasks, { n: rewards.taskDone.length })]);
  if (rewards.setDone) rows.push(['tasks', E.set]);
  if (rewards.multUp) rows.push(['multiplier', fillText(E.mult, { x: rewards.mult })]);
  if (rewards.letters && rewards.letters.length) rows.push(['letter', fillText(E.letters, { n: rewards.letters.length })]);
  if (rewards.wordDone) rows.push(['letter', E.word]);
  if (rewards.potli > 0) rows.push(['potli', fillText(E.potli, { n: rewards.potli })]);
  if (rewards.streak) rows.push(['festival', fillText(E.streak, { n: rewards.streak.streak })]);
  if (!rows.length) return null;
  return (
    <ul className="rs-end" aria-label={T.title}>
      {rows.map(([icon, text], i) => (
        <li key={i}><Icon name={icon} size={16} /> <span>{text}</span></li>
      ))}
    </ul>
  );
}
