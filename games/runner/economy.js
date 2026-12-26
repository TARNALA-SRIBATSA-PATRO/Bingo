// Shared economy for the runner games (Gali Runner, Pahadi Dash): one coin wallet, power-up upgrades,
// daily tasks with a score multiplier, the Akshar Hunt word, a login streak, potlis (reward bags) and
// cosmetic characters and outfits.
//
// Pure and deterministic: no DOM, no clock, no Math.random. Callers pass `now` (ms) and `rng`
// (a () => [0, 1) function). Everything is earned by playing; there is no real money anywhere.
// Run counters come from the simulation (in online play from the replay-verified sim), so tasks can
// only be finished by actually running.
import { UPGRADE_KINDS, MAX_LEVEL, dayIndex, hash32, strHash } from './engine.js';

export const VERSION = 1;
export const MULT_CAP = 30;
export const MAX_COINS = 1e9;
export const MAX_TOKENS = 99;
export const MAX_POTLI = 999;
export const RUN_COIN_CAP = 100000;     // sanity cap for one run's coins
export const WORD_REWARD = { coins: 500, potli: 1 };
export const REVIVE_COST = 1000;        // coins for one revive token (also found in potlis)
// Diamonds: rare pickups (Gali Runner), task sets, the Akshar word and potlis; or bought with coins
// (no real money) at DIAMOND_PRICE, at most DIAMOND_DAILY_CAP a day. Spent on Save me continues.
export const MAX_DIAMONDS = 9999;
export const DIAMOND_PRICE = 300;
export const DIAMOND_DAILY_CAP = 5;
export const SET_DIAMONDS = 1;          // for finishing a set of daily tasks
export const WORD_DIAMONDS = 2;         // for finishing the Akshar word
export const RUN_DIAMOND_CAP = 50;      // sanity cap for one run's pickups

// ---- small helpers ---------------------------------------------------------------------------
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const own = (o, k) => isObj(o) && Object.prototype.hasOwnProperty.call(o, k);
const get = (o, k) => (own(o, k) ? o[k] : undefined);
function int(v, lo, hi, def) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return def;
  const n = Math.floor(v);
  return n < lo ? lo : n > hi ? hi : n;
}
const clone = (s) => JSON.parse(JSON.stringify(s));

// ---- catalogue -----------------------------------------------------------------------------------
// Upgrade cost to go from `level` to `level + 1` (index = level - 1).
export const UPGRADE_COSTS = [200, 500, 1200, 2500, 5000];
export const CHARS = [
  { id: 'runner', price: 0 },
  { id: 'schoolgirl', price: 1500 },
  { id: 'farmerboy', price: 1500 },
  { id: 'milkman', price: 3000 },
  { id: 'kitekid', price: 3000 },
  { id: 'porter', price: 4500 },
  { id: 'dadi', price: 6000 },
];
export const OUTFITS = [
  { id: 'everyday', price: 0 },
  { id: 'kurta', price: 800 },
  { id: 'turban', price: 1200 },
  { id: 'uniform', price: 1200 },
  { id: 'festive', price: 2500 },
];
const CATALOG = { chars: CHARS, outfits: OUTFITS };
const FREE = { chars: 'runner', outfits: 'everyday' };
const LOOK_KEY = { chars: 'char', outfits: 'outfit' };
export function priceOf(type, id) {
  const list = CATALOG[type];
  const it = list && list.find((x) => x.id === id);
  return it ? it.price : null;
}

// Potli (reward bag): fixed, published odds. Weights sum to 100, so a weight is a percentage.
export const POTLI_TABLE = [
  { id: 'coins100', kind: 'coins', coins: 100, weight: 35 },
  { id: 'diamond', kind: 'diamond', diamonds: 1, weight: 5 },
  { id: 'coins250', kind: 'coins', coins: 250, weight: 25 },
  { id: 'coins500', kind: 'coins', coins: 500, weight: 10 },
  { id: 'revive', kind: 'revive', tokens: 1, weight: 15 },
  { id: 'outfit', kind: 'outfit', coins: 300, weight: 10 }, // an outfit you do not own yet, else 300 coins
];
export const POTLI_TOTAL = POTLI_TABLE.reduce((a, r) => a + r.weight, 0);

// Login (play) streak: rewards by day of a 7-day cycle. Days 3 and 7 give a potli.
export const STREAK_REWARDS = [
  { coins: 50, potli: 0 },
  { coins: 75, potli: 0 },
  { coins: 100, potli: 1 },
  { coins: 125, potli: 0 },
  { coins: 150, potli: 0 },
  { coins: 200, potli: 0 },
  { coins: 300, potli: 1 },
];

// ---- daily tasks -----------------------------------------------------------------------------------
// mode 'best': the best single run today counts; mode 'sum': adds up over today's runs.
// rare: power-up tasks (at most one per set, since those pickups are uncommon).
export const TASK_POOL = [
  { id: 'coinsRun', stat: 'c', mode: 'best', tiers: [50, 100, 175] },
  { id: 'metresRun', stat: 'm', mode: 'best', tiers: [300, 600, 1000] },
  { id: 'coinsDay', stat: 'c', mode: 'sum', tiers: [200, 400, 700] },
  { id: 'metresDay', stat: 'm', mode: 'sum', tiers: [1000, 2000, 3500] },
  { id: 'jumps', stat: 'jumps', mode: 'sum', tiers: [15, 30, 50] },
  { id: 'slides', stat: 'slides', mode: 'sum', tiers: [15, 30, 50] },
  { id: 'lanes', stat: 'lanes', mode: 'sum', tiers: [30, 60, 100] },
  { id: 'runs', stat: 'runs', mode: 'sum', tiers: [2, 3, 5] },
  { id: 'letters', stat: 'letters', mode: 'sum', tiers: [1, 2, 4] },
  { id: 'rides', stat: 'rides', mode: 'sum', tiers: [1, 2, 3], rare: true },
  { id: 'kites', stat: 'kites', mode: 'sum', tiers: [1, 2, 3], rare: true },
  { id: 'magnets', stat: 'magnets', mode: 'sum', tiers: [1, 2, 3], rare: true },
  { id: 'chappals', stat: 'chappals', mode: 'sum', tiers: [1, 2, 3], rare: true },
];
const POOL_BY_ID = Object.fromEntries(TASK_POOL.map((t) => [t.id, t]));

// The 3 tasks of set number `set` (0 = first) on IST day `day`. Later sets lean harder.
export function drawTasks(day, set) {
  const seed = hash32(day | 0, (set | 0) * 977 + 31);
  const ids = TASK_POOL.map((t, i) => ({ t, r: hash32(seed, i + 1) })).sort((a, b) => a.r - b.r || a.t.id.localeCompare(b.t.id));
  const out = [];
  let rare = false;
  for (const { t, r } of ids) {
    if (out.length === 3) break;
    if (t.rare && rare) continue;
    if (t.rare) rare = true;
    const tier = Math.min(t.tiers.length - 1, Math.floor((set | 0) / 2) + (r % 3 === 0 ? 1 : 0));
    out.push({ id: t.id, n: t.tiers[tier], p: 0 });
  }
  return out;
}

// ---- Akshar Hunt -----------------------------------------------------------------------------------
export const WORDS = {
  en: [
    'MANGO', 'KITE', 'DIYA', 'MELA', 'HOLI', 'RAKHI', 'DIWALI', 'RANGOLI', 'LADDOO', 'JALEBI',
    'PEACOCK', 'PARROT', 'RIVER', 'SWING', 'DHOLAK', 'KULFI', 'LOTUS', 'FARM', 'CHAI', 'MOON',
    'RAIN', 'BANYAN', 'LANTERN', 'TRACTOR', 'BULLOCK',
  ],
  hi: [
    'आम', 'पतंग', 'दीया', 'मेला', 'गाँव', 'नदी', 'मोर', 'आँगन', 'चूड़ी', 'रंगोली',
    'झूला', 'गुड़िया', 'खेत', 'बैल', 'तोता', 'कमल', 'मटका', 'ढोलक', 'लालटेन', 'कुल्फी',
    'जलेबी', 'होली', 'दिवाली', 'राखी', 'चाँद', 'सूरज', 'बरगद',
  ],
};

// Splits a word into letter tiles. Devanagari: a consonant keeps its matras, nukta, anusvara,
// chandrabindu, visarga, and a virama joins it with the next consonant (conjunct). Other scripts:
// one tile per code point (combining marks stay with their base).
const isDevMark = (c) => (c >= 0x0900 && c <= 0x0903) || c === 0x093a || c === 0x093b || c === 0x093c
  || (c >= 0x093e && c <= 0x094f) || (c >= 0x0951 && c <= 0x0957) || c === 0x0962 || c === 0x0963
  || c === 0x200c || c === 0x200d;
const isCombining = (c) => (c >= 0x0300 && c <= 0x036f) || isDevMark(c);
export function splitGraphemes(word) {
  const out = [];
  const cps = Array.from(String(word || ''));
  let joinNext = false;
  for (const ch of cps) {
    const c = ch.codePointAt(0);
    if (out.length && (isCombining(c) || joinNext)) {
      out[out.length - 1] += ch;
      joinNext = c === 0x094d; // virama: the next consonant joins this tile
    } else {
      out.push(ch);
      joinNext = false;
    }
  }
  return out;
}

const langOf = (lang) => (lang === 'hi' ? 'hi' : 'en');
export function wordFor(day, lang) {
  const L = langOf(lang);
  const list = WORDS[L];
  return list[hash32(day | 0, strHash('akshar-' + L)) % list.length];
}

// ---- state -------------------------------------------------------------------------------------
export function defaultState() {
  return {
    v: VERSION,
    coins: 0,
    best: {},
    levels: Object.fromEntries(UPGRADE_KINDS.map((k) => [k, 1])),
    owned: { chars: ['runner'], outfits: ['everyday'] },
    look: { char: 'runner', outfit: 'everyday' },
    tokens: 0,
    mult: 1,
    tasks: { day: -1, done: 0, set: [] },
    akshar: { day: -1, lang: 'en', word: '', found: [], done: false },
    streak: { day: -1, n: 0 },
    potli: 0,
    diamonds: 0,
    dbuy: { day: -1, n: 0 },
    last: null,
  };
}

const LAST_KINDS = ['coins', 'revive', 'outfit', 'diamond'];
const BEST_KEY = /^[a-z][a-z0-9]{1,23}$/;
const DAY_MAX = 10000000;

// Rebuilds a state from untrusted input (storage). Keeps only known fields, clamps every number,
// re-derives tasks and the word from their day. Never throws.
export function sanitize(input) {
  const s = defaultState();
  try {
    if (!isObj(input)) return s;
    s.coins = int(get(input, 'coins'), 0, MAX_COINS, 0);
    const best = get(input, 'best');
    if (isObj(best)) {
      let n = 0;
      for (const k of Object.keys(best)) {
        if (n >= 16) break;
        if (!BEST_KEY.test(k) || k === 'constructor' || k === 'prototype') continue;
        const m = int(best[k], 0, 1e7, -1);
        if (m > 0) { s.best[k] = m; n += 1; }
      }
    }
    const levels = get(input, 'levels');
    for (const k of UPGRADE_KINDS) s.levels[k] = int(get(levels, k), 1, MAX_LEVEL, 1);
    const owned = get(input, 'owned');
    for (const type of ['chars', 'outfits']) {
      const list = get(owned, type);
      const set = new Set([FREE[type]]);
      if (Array.isArray(list)) for (const id of list.slice(0, 50)) if (typeof id === 'string' && priceOf(type, id) !== null) set.add(id);
      s.owned[type] = CATALOG[type].map((x) => x.id).filter((id) => set.has(id));
    }
    const look = get(input, 'look');
    const ch = get(look, 'char');
    const of = get(look, 'outfit');
    s.look.char = s.owned.chars.includes(ch) ? ch : 'runner';
    s.look.outfit = s.owned.outfits.includes(of) ? of : 'everyday';
    s.tokens = int(get(input, 'tokens'), 0, MAX_TOKENS, 0);
    s.mult = int(get(input, 'mult'), 1, MULT_CAP, 1);
    s.potli = int(get(input, 'potli'), 0, MAX_POTLI, 0);
    s.diamonds = int(get(input, 'diamonds'), 0, MAX_DIAMONDS, 0);
    const db = get(input, 'dbuy');
    s.dbuy = { day: int(get(db, 'day'), -1, DAY_MAX, -1), n: int(get(db, 'n'), 0, DIAMOND_DAILY_CAP, 0) };

    const tasks = get(input, 'tasks');
    const tday = int(get(tasks, 'day'), -1, DAY_MAX, -1);
    if (tday >= 0) {
      const done = int(get(tasks, 'done'), 0, 1000, 0);
      const set = drawTasks(tday, done);
      const old = get(tasks, 'set');
      set.forEach((t, i) => {
        const o = Array.isArray(old) ? old[i] : undefined;
        if (get(o, 'id') === t.id) t.p = int(get(o, 'p'), 0, t.n, 0);
      });
      s.tasks = { day: tday, done, set };
    }

    const ak = get(input, 'akshar');
    const aday = int(get(ak, 'day'), -1, DAY_MAX, -1);
    if (aday >= 0) {
      const lang = langOf(get(ak, 'lang'));
      const word = wordFor(aday, lang);
      const len = splitGraphemes(word).length;
      const fl = get(ak, 'found');
      const found = Array.isArray(fl)
        ? [...new Set(fl.slice(0, 64).filter((i) => Number.isInteger(i) && i >= 0 && i < len))].sort((a, b) => a - b)
        : [];
      s.akshar = { day: aday, lang, word, found, done: found.length === len };
    }

    const st = get(input, 'streak');
    const sday = int(get(st, 'day'), -1, DAY_MAX, -1);
    if (sday >= 0) s.streak = { day: sday, n: int(get(st, 'n'), 0, 100000, 0) };

    const last = get(input, 'last');
    if (isObj(last) && LAST_KINDS.includes(get(last, 'kind'))) {
      const l = { kind: last.kind };
      const id = get(last, 'id');
      if (typeof id === 'string' && (POTLI_TABLE.some((r) => r.id === id))) l.id = id;
      const c = int(get(last, 'coins'), 0, 100000, 0);
      if (c) l.coins = c;
      const o = get(last, 'outfit');
      if (typeof o === 'string' && priceOf('outfits', o) !== null) l.outfit = o;
      s.last = l;
    }
  } catch {
    return defaultState();
  }
  return s;
}

// Rolls tasks and the Akshar word over to the current IST day (and the word to `lang`).
export function refresh(state, { now, lang } = {}) {
  const s = clone(sanitize(state));
  const day = dayIndex(now);
  if (!Number.isFinite(day) || day < 0) return s;
  if (s.tasks.day !== day) s.tasks = { day, done: 0, set: drawTasks(day, 0) };
  const L = langOf(lang || s.akshar.lang);
  if (s.akshar.day !== day || s.akshar.lang !== L) {
    s.akshar = { day, lang: L, word: wordFor(day, L), found: [], done: false };
  }
  return s;
}

// ---- runs --------------------------------------------------------------------------------------
const cnt = (v) => int(v, 0, 1e6, 0);
export function runSummary(sim, { game = '', multiplayer = false, daily = false, verified = false } = {}) {
  const s = isObj(sim) ? sim : {};
  return {
    game: typeof game === 'string' && BEST_KEY.test(game) ? game : '',
    m: int(get(s, 'z'), 0, 1e10, 0) / 1000 | 0,
    c: int(get(s, 'c'), 0, RUN_COIN_CAP, 0),
    jumps: cnt(get(s, 'nj')),
    slides: cnt(get(s, 'ns')),
    lanes: cnt(get(s, 'nl')),
    rides: cnt(get(s, 'nr')),
    kites: cnt(get(s, 'nk')),
    chappals: cnt(get(s, 'nch')),
    magnets: cnt(get(s, 'nm')),
    letters: cnt(get(s, 'lt')),
    diamonds: int(get(s, 'dm'), 0, RUN_DIAMOND_CAP, 0),
    multiplayer: Boolean(multiplayer),
    daily: Boolean(daily),
    verified: Boolean(verified),
  };
}

// Solo score: metres times the multiplier, plus coins. Races and leaderboards use raw metres.
export function score(m, c, mult) {
  return int(m, 0, 1e9, 0) * int(mult, 1, MULT_CAP, 1) + int(c, 0, MAX_COINS, 0);
}

// Login (play) streak. Same day: nothing. Next day: +1. Gap: back to day 1.
export function touchDay(state, now) {
  const s = clone(sanitize(state));
  const day = dayIndex(now);
  if (!Number.isFinite(day) || day < 0 || s.streak.day === day) return { state: s, reward: null };
  s.streak = { day, n: s.streak.day === day - 1 ? s.streak.n + 1 : 1 };
  const k = (s.streak.n - 1) % STREAK_REWARDS.length;
  const r = STREAK_REWARDS[k];
  s.coins = Math.min(MAX_COINS, s.coins + r.coins);
  s.potli = Math.min(MAX_POTLI, s.potli + r.potli);
  return { state: s, reward: { day: k + 1, streak: s.streak.n, coins: r.coins, potli: r.potli } };
}

// Adds a finished run to the wallet. Returns { state, rewards }.
export function applyRun(state, summary, { now, lang } = {}) {
  const sum = isObj(summary) ? summary : {};
  const t = touchDay(refresh(state, { now, lang }), now);
  const s = t.state;
  const rewards = {
    coins: 0, diamonds: 0, taskDone: [], setDone: false, multUp: false, mult: s.mult, potli: 0,
    letters: [], wordDone: false, streak: t.reward,
  };
  if (t.reward) { rewards.coins += t.reward.coins; rewards.potli += t.reward.potli; }

  const c = int(get(sum, 'c'), 0, RUN_COIN_CAP, 0);
  const m = int(get(sum, 'm'), 0, 1e7, 0);
  s.coins = Math.min(MAX_COINS, s.coins + c);
  rewards.coins += c;
  const dm = int(get(sum, 'diamonds'), 0, RUN_DIAMOND_CAP, 0);
  const addD = (n) => { const before = s.diamonds; s.diamonds = Math.min(MAX_DIAMONDS, s.diamonds + n); rewards.diamonds += s.diamonds - before; };
  addD(dm);
  const game = get(sum, 'game');
  if (!get(sum, 'multiplayer') && typeof game === 'string' && BEST_KEY.test(game) && m > (s.best[game] || 0)) s.best[game] = m;

  // Tasks.
  const stats = { c, m, runs: 1 };
  for (const k of ['jumps', 'slides', 'lanes', 'rides', 'kites', 'chappals', 'magnets', 'letters']) stats[k] = cnt(get(sum, k));
  for (const task of s.tasks.set) {
    const def = POOL_BY_ID[task.id];
    if (!def || task.p >= task.n) continue;
    const v = stats[def.stat] || 0;
    task.p = Math.min(task.n, def.mode === 'best' ? Math.max(task.p, v) : task.p + v);
    if (task.p >= task.n) rewards.taskDone.push(task.id);
  }
  if (s.tasks.set.length && s.tasks.set.every((x) => x.p >= x.n)) {
    rewards.setDone = true;
    if (s.mult < MULT_CAP) { s.mult += 1; rewards.multUp = true; }
    s.potli = Math.min(MAX_POTLI, s.potli + 1);
    rewards.potli += 1;
    addD(SET_DIAMONDS);
    s.tasks.done = Math.min(1000, s.tasks.done + 1);
    s.tasks.set = drawTasks(s.tasks.day, s.tasks.done);
  }
  rewards.mult = s.mult;

  // Akshar Hunt: each letter picked up reveals the next missing tile of today's word.
  const ak = s.akshar;
  if (ak.word && !ak.done) {
    const len = splitGraphemes(ak.word).length;
    let n = stats.letters;
    for (let i = 0; i < len && n > 0; i++) {
      if (!ak.found.includes(i)) { ak.found.push(i); rewards.letters.push(i); n -= 1; }
    }
    ak.found.sort((a, b) => a - b);
    if (ak.found.length === len) {
      ak.done = true;
      rewards.wordDone = true;
      s.coins = Math.min(MAX_COINS, s.coins + WORD_REWARD.coins);
      s.potli = Math.min(MAX_POTLI, s.potli + WORD_REWARD.potli);
      rewards.coins += WORD_REWARD.coins;
      rewards.potli += WORD_REWARD.potli;
      addD(WORD_DIAMONDS);
    }
  }
  return { state: s, rewards };
}

// ---- upgrades ------------------------------------------------------------------------------------
export function upgradeCost(kind, level) {
  if (!UPGRADE_KINDS.includes(kind)) return null;
  const lv = int(level, 1, MAX_LEVEL, 1);
  return lv >= MAX_LEVEL ? null : UPGRADE_COSTS[lv - 1];
}
export function buyUpgrade(state, kind) {
  const s = clone(sanitize(state));
  if (!UPGRADE_KINDS.includes(kind)) return { state: s, ok: false, reason: 'unknown' };
  const cost = upgradeCost(kind, s.levels[kind]);
  if (cost === null) return { state: s, ok: false, reason: 'max' };
  if (s.coins < cost) return { state: s, ok: false, reason: 'coins' };
  s.coins -= cost;
  s.levels[kind] += 1;
  return { state: s, ok: true, reason: '' };
}
// Levels in UPGRADE_KINDS order for initSim/kitDurations. Races are equal: all base level.
export function levelsFor(state, { multiplayer = false } = {}) {
  if (multiplayer) return UPGRADE_KINDS.map(() => 1);
  const s = sanitize(state);
  return UPGRADE_KINDS.map((k) => s.levels[k]);
}

// ---- characters and outfits (cosmetic only) --------------------------------------------------------
export function buyItem(state, type, id) {
  const s = clone(sanitize(state));
  const price = priceOf(type, id);
  if (price === null) return { state: s, ok: false, reason: 'unknown' };
  if (s.owned[type].includes(id)) return { state: s, ok: false, reason: 'owned' };
  if (s.coins < price) return { state: s, ok: false, reason: 'coins' };
  s.coins -= price;
  s.owned[type] = CATALOG[type].map((x) => x.id).filter((x) => x === id || s.owned[type].includes(x));
  s.look[LOOK_KEY[type]] = id;
  return { state: s, ok: true, reason: '' };
}
export function selectItem(state, type, id) {
  const s = clone(sanitize(state));
  if (priceOf(type, id) === null) return { state: s, ok: false, reason: 'unknown' };
  if (!s.owned[type].includes(id)) return { state: s, ok: false, reason: 'locked' };
  s.look[LOOK_KEY[type]] = id;
  return { state: s, ok: true, reason: '' };
}

// ---- revive -------------------------------------------------------------------------------------
export function canRevive(state, { multiplayer = false } = {}) {
  return !multiplayer && sanitize(state).tokens > 0;
}
export function useRevive(state) {
  const s = clone(sanitize(state));
  if (s.tokens < 1) return { state: s, ok: false };
  s.tokens -= 1;
  return { state: s, ok: true };
}
export function buyRevive(state) {
  const s = clone(sanitize(state));
  if (s.tokens >= MAX_TOKENS) return { state: s, ok: false, reason: 'max' };
  if (s.coins < REVIVE_COST) return { state: s, ok: false, reason: 'coins' };
  s.coins -= REVIVE_COST;
  s.tokens += 1;
  return { state: s, ok: true, reason: '' };
}

// ---- diamonds ------------------------------------------------------------------------------------
// Buys one diamond for DIAMOND_PRICE coins (at most DIAMOND_DAILY_CAP per IST day).
export function buyDiamond(state, { now } = {}) {
  const s = clone(sanitize(state));
  const day = dayIndex(Number.isFinite(now) ? now : 0);
  if (s.dbuy.day !== day) s.dbuy = { day, n: 0 };
  if (s.dbuy.n >= DIAMOND_DAILY_CAP) return { state: s, ok: false, reason: 'cap' };
  if (s.diamonds >= MAX_DIAMONDS) return { state: s, ok: false, reason: 'max' };
  if (s.coins < DIAMOND_PRICE) return { state: s, ok: false, reason: 'coins' };
  s.coins -= DIAMOND_PRICE;
  s.diamonds += 1;
  s.dbuy.n += 1;
  return { state: s, ok: true, reason: '' };
}
// How many diamonds can still be bought today.
export function diamondsLeftToday(state, now) {
  const s = sanitize(state);
  return s.dbuy.day === dayIndex(Number.isFinite(now) ? now : 0) ? DIAMOND_DAILY_CAP - s.dbuy.n : DIAMOND_DAILY_CAP;
}
// Pays for a Save me continue (n from engine.continueCost).
export function spendDiamonds(state, n) {
  const s = clone(sanitize(state));
  if (!Number.isInteger(n) || n < 1 || s.diamonds < n) return { state: s, ok: false };
  s.diamonds -= n;
  return { state: s, ok: true };
}

// ---- potli ---------------------------------------------------------------------------------------
// Picks a table row for a roll r in [0, 1).
export function potliRow(r) {
  let x = (Number.isFinite(r) ? Math.min(Math.max(r, 0), 0.999999999) : 0) * POTLI_TOTAL;
  for (const row of POTLI_TABLE) {
    if (x < row.weight) return row;
    x -= row.weight;
  }
  return POTLI_TABLE[POTLI_TABLE.length - 1];
}
export function openPotli(state, rng) {
  const s = clone(sanitize(state));
  if (s.potli < 1) return { state: s, reward: null };
  let r = 0;
  try { r = typeof rng === 'function' ? Number(rng()) : 0; } catch { r = 0; }
  const row = potliRow(r);
  s.potli -= 1;
  let reward;
  if (row.kind === 'coins') {
    s.coins = Math.min(MAX_COINS, s.coins + row.coins);
    reward = { kind: 'coins', id: row.id, coins: row.coins };
  } else if (row.kind === 'diamond') {
    s.diamonds = Math.min(MAX_DIAMONDS, s.diamonds + row.diamonds);
    reward = { kind: 'diamond', id: row.id, diamonds: row.diamonds };
  } else if (row.kind === 'revive') {
    if (s.tokens < MAX_TOKENS) {
      s.tokens += row.tokens;
      reward = { kind: 'revive', id: row.id };
    } else {
      s.coins = Math.min(MAX_COINS, s.coins + 300);
      reward = { kind: 'coins', id: row.id, coins: 300 };
    }
  } else {
    const missing = OUTFITS.filter((o) => !s.owned.outfits.includes(o.id));
    if (missing.length) {
      const pick = missing[Math.floor(Math.abs(r * 7919)) % missing.length].id;
      s.owned.outfits = OUTFITS.map((o) => o.id).filter((x) => x === pick || s.owned.outfits.includes(x));
      reward = { kind: 'outfit', id: row.id, outfit: pick };
    } else {
      s.coins = Math.min(MAX_COINS, s.coins + row.coins);
      reward = { kind: 'coins', id: row.id, coins: row.coins };
    }
  }
  s.last = reward;
  return { state: s, reward };
}
