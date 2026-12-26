// Seasonal festival events, planned automatically. No admin action is needed for them to run.
//
// About 14 days before each festival in the calendar below, the hourly planner asks Gemini once
// for a plan in strict JSON (name, dates, card theme, game mode, goal, copy). Every field is
// checked here; a plan that fails gets one retry with the list of problems, and after that the
// built-in template for the festival is used. An accepted plan is stored for good (analytics
// store key 'seasonal_events') and never asked for again.
//
// Gemini budget: at most MAX_GEMINI_CALLS_PER_PLAN requests per festival occurrence (first try
// plus one retry), one request at a time, a 30-minute back-off after a failed request, and none at
// all while players use the app: players only ever read stored plans.
//
//   GET  /api/event/current                       the running event or null (public, 5 min cache, ETag)
//   GET  /api/admin/seasonal-events               plans, upcoming festivals, switch, call count (admin)
//   POST /api/admin/seasonal-events/enabled       { enabled } global on/off (admin)
//   POST /api/admin/seasonal-events/:key/replan   plan an upcoming event again (admin)
// Socket: 'event:update' { event } when an event starts or ends, or the admin changes something.
import crypto from 'crypto';
import {
  saveStoreKey, loadStoreKey, getAiAutoPilotConfig, sendBroadcastPushNotification,
  getSentTodayAndRecent, storeReady
} from './analyticsStore.js';
import { logEvent } from './adminEvents.js';
import { requireAdminAuth } from './adminAuth.js';
import { maskAbuse } from './moderation.js';
import { PATTERNS } from './gameModes.js';

const STORE_KEY = 'seasonal_events';
const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const IST_OFFSET = 5.5 * HOUR;

const PLAN_LEAD_DAYS = 14; // plan this many days before the festival
const MAX_EVENT_DAYS = 10;
const MAX_GEMINI_CALLS_PER_PLAN = 2; // first try + one retry with the validation errors
const MAX_REPLANS = 3; // admin re-plans per festival occurrence
let GEMINI_TIMEOUT_MS = 9000; // covers the body read too
const GEMINI_BACKOFF_MS = 30 * 60 * 1000;
const GEMINI_MODELS = ['gemini-2.5-flash', 'gemini-2.0-flash'];
const PUSH_HOURS_IST = [10, 21]; // send the start notice between 10:00 and 21:00 IST
const PUSH_MAX_SENT_TODAY = 3; // skip a day that already had this many pushes

// Card themes an event can use (client: utils/seasonalEvent.js and styles/festivalThemes.css).
export const EVENT_THEMES = {
  'fest-lights': 'warm lamp light, gold on deep brown (Diwali)',
  'fest-colours': 'bright mixed colours (Holi)',
  'fest-crescent': 'deep green with a gold crescent glow (Eid)',
  'fest-pine': 'pine green with berry red (Christmas)',
  'fest-midnight': 'midnight blue with gold sparkle (New Year)',
  'fest-harvest': 'sunlit gold and leaf green (harvest festivals: Pongal, Onam)',
  'fest-marigold': 'marigold orange and red (Navratri, Durga Puja, Ganesh Chaturthi)',
  'fest-tricolour': 'saffron, white and green (Republic Day, Independence Day)',
  'fest-thread': 'rose red and gold thread (Raksha Bandhan)'
};
const THEME_IDS = Object.keys(EVENT_THEMES);
const MODE_IDS = ['classic', 'blitz', 'pattern', 'speed'];
const PATTERN_IDS = Object.keys(PATTERNS);
const GOAL_RANGES = { wins: [1, 10], rounds: [2, 20], lines: [5, 60], fastWin: [1, 5] };
const LINES_FOR_MODE = { classic: 5, speed: 5, blitz: 3, pattern: null };
// Fewest calls a fast win can ask for: a win needs at least this many numbers called.
const MIN_FAST_CALLS = { classic: 12, speed: 12, blitz: 9, pattern: 6 };
const MAX_FAST_CALLS = 22;
const COPY_LIMITS = { banner: 90, goalText: 60, notifyTitle: 40, notifyBody: 100 };

// Festival calendar. Fixed dates repeat every year. Lunar festivals move: their dates are listed
// for 2026-2028 (IST). EXTEND the `dates` tables before the end of 2028; a missing year is simply
// skipped. `before`/`after` bound the event window around the festival day (neighbouring windows
// are split so two events never overlap).
export const FESTIVALS = [
  {
    id: 'new-year', name: 'New Year', fixed: '01-01', before: 3, after: 3,
    about: 'the start of the new calendar year, celebrated around the world',
    tmpl: { name: 'New Year Countdown', theme: 'fest-midnight', mode: { mode: 'blitz' }, goal: { type: 'wins', target: 3 },
      banner: 'New Year Countdown is on. Quick Blitz rounds to start the year.', notifyTitle: 'New Year Countdown', notifyBody: 'Win 3 games before the event ends to keep the Midnight card.' }
  },
  {
    id: 'pongal', name: 'Pongal and Makar Sankranti', dates: { 2026: '2026-01-14', 2027: '2027-01-14', 2028: '2028-01-15' }, before: 4, after: 3,
    about: 'the winter harvest festival: kites, sugarcane and sweet pongal',
    tmpl: { name: 'Harvest Kite Cup', theme: 'fest-harvest', mode: { mode: 'classic' }, goal: { type: 'rounds', target: 5 },
      banner: 'Harvest Kite Cup is on for Pongal and Sankranti. Play a few festive rounds.', notifyTitle: 'Harvest Kite Cup', notifyBody: 'Play 5 games during the event to keep the Harvest card.' }
  },
  {
    id: 'republic-day', name: 'Republic Day', fixed: '01-26', before: 3, after: 1,
    about: "India's Republic Day",
    tmpl: { name: 'Republic Day Rally', theme: 'fest-tricolour', mode: { mode: 'pattern', pattern: 'plus' }, goal: { type: 'wins', target: 3 },
      banner: 'Republic Day Rally is on. Plus pattern rounds all week.', notifyTitle: 'Republic Day Rally', notifyBody: 'Win 3 games during the event to keep the Tricolour card.' }
  },
  {
    id: 'holi', name: 'Holi', dates: { 2026: '2026-03-04', 2027: '2027-03-22', 2028: '2028-03-11' }, before: 5, after: 2,
    about: 'the festival of colours',
    tmpl: { name: 'Holi Colour Rush', theme: 'fest-colours', mode: { mode: 'speed' }, goal: { type: 'rounds', target: 5 },
      banner: 'Holi Colour Rush is on. Fast Speed rounds with a colourful card.', notifyTitle: 'Holi Colour Rush', notifyBody: 'Play 5 games during the event to keep the Colours card.' }
  },
  {
    id: 'eid-al-fitr', name: 'Eid al-Fitr', dates: { 2026: '2026-03-20', 2027: '2027-03-10', 2028: '2028-02-27' }, before: 3, after: 3,
    about: 'the festival that ends Ramadan, shared with family and friends',
    tmpl: { name: 'Eid Moonlight Games', theme: 'fest-crescent', mode: { mode: 'classic' }, goal: { type: 'wins', target: 3 },
      banner: 'Eid Moonlight Games are on. Invite family for a friendly round.', notifyTitle: 'Eid Moonlight Games', notifyBody: 'Win 3 games during the event to keep the Crescent card.' }
  },
  {
    id: 'eid-al-adha', name: 'Eid al-Adha', dates: { 2026: '2026-05-27', 2027: '2027-05-17', 2028: '2028-05-05' }, before: 3, after: 3,
    about: 'the festival of sacrifice, a time for family gatherings',
    tmpl: { name: 'Eid Family Cup', theme: 'fest-crescent', mode: { mode: 'pattern', pattern: 'corners' }, goal: { type: 'rounds', target: 5 },
      banner: 'Eid Family Cup is on. Four corners rounds with the whole family.', notifyTitle: 'Eid Family Cup', notifyBody: 'Play 5 games during the event to keep the Crescent card.' }
  },
  {
    id: 'raksha-bandhan', name: 'Raksha Bandhan', dates: { 2026: '2026-08-28', 2027: '2027-08-17', 2028: '2028-08-05' }, before: 3, after: 1,
    about: 'the festival of the bond between brothers and sisters',
    tmpl: { name: 'Rakhi Duo Days', theme: 'fest-thread', mode: { mode: 'classic' }, goal: { type: 'rounds', target: 4 },
      banner: 'Rakhi Duo Days are on. Play a round with your brother or sister.', notifyTitle: 'Rakhi Duo Days', notifyBody: 'Play 4 games during the event to keep the Thread card.' }
  },
  {
    id: 'independence-day', name: 'Independence Day', fixed: '08-15', before: 3, after: 1,
    about: "India's Independence Day",
    tmpl: { name: 'Freedom Cup', theme: 'fest-tricolour', mode: { mode: 'blitz' }, goal: { type: 'wins', target: 3 },
      banner: 'Freedom Cup is on for Independence Day. Blitz rounds, first to 3 lines.', notifyTitle: 'Freedom Cup', notifyBody: 'Win 3 games during the event to keep the Tricolour card.' }
  },
  {
    id: 'onam', name: 'Onam', dates: { 2026: '2026-08-26', 2027: '2027-09-12', 2028: '2028-08-31' }, before: 5, after: 2,
    about: 'the harvest festival of Kerala, with pookalam flower carpets',
    tmpl: { name: 'Onam Pookalam Cup', theme: 'fest-harvest', mode: { mode: 'pattern', pattern: 'frame' }, goal: { type: 'wins', target: 3 },
      banner: 'Onam Pookalam Cup is on. Fill the frame like a flower carpet.', notifyTitle: 'Onam Pookalam Cup', notifyBody: 'Win 3 games during the event to keep the Harvest card.' }
  },
  {
    id: 'ganesh-chaturthi', name: 'Ganesh Chaturthi', dates: { 2026: '2026-09-14', 2027: '2027-09-04', 2028: '2028-08-23' }, before: 3, after: 5,
    about: 'the festival of Lord Ganesha',
    tmpl: { name: 'Ganesh Utsav Games', theme: 'fest-marigold', mode: { mode: 'classic' }, goal: { type: 'lines', target: 20 },
      banner: 'Ganesh Utsav Games are on. Every line you complete counts.', notifyTitle: 'Ganesh Utsav Games', notifyBody: 'Complete 20 lines during the event to keep the Marigold card.' }
  },
  {
    id: 'navratri', name: 'Navratri and Durga Puja', dates: { 2026: '2026-10-11', 2027: '2027-09-30', 2028: '2028-09-19' }, before: 2, after: 9,
    about: 'nine nights of Navratri and Durga Puja, ending with Dussehra',
    tmpl: { name: 'Nine Nights Cup', theme: 'fest-marigold', mode: { mode: 'blitz' }, goal: { type: 'rounds', target: 9 },
      banner: 'Nine Nights Cup is on for Navratri and Durga Puja. One round a night.', notifyTitle: 'Nine Nights Cup', notifyBody: 'Play 9 games during the event to keep the Marigold card.' }
  },
  {
    id: 'diwali', name: 'Diwali', dates: { 2026: '2026-11-08', 2027: '2027-10-29', 2028: '2028-10-17' }, before: 5, after: 3,
    about: 'the festival of lights',
    tmpl: { name: 'Diwali Lights Cup', theme: 'fest-lights', mode: { mode: 'pattern', pattern: 'frame' }, goal: { type: 'wins', target: 5 },
      banner: 'Diwali Lights Cup is on. Light up the frame and win with the lamp card.', notifyTitle: 'Diwali Lights Cup', notifyBody: 'Win 5 games during the event to keep the Lights card.' }
  },
  {
    id: 'christmas', name: 'Christmas', fixed: '12-25', before: 6, after: 3,
    about: 'Christmas, celebrated around the world',
    tmpl: { name: 'Christmas Cup', theme: 'fest-pine', mode: { mode: 'classic' }, goal: { type: 'wins', target: 5 },
      banner: 'Christmas Cup is on. Win games this week to keep the Pine card.', notifyTitle: 'Christmas Cup', notifyBody: 'Win 5 games before the event ends to keep the Pine card.' }
  }
];

// Hindi copy for the built-in plans, keyed by festival id. `festival` is the festival name used when
// a Gemini plan (English only) has no matching template text.
export const HI = {
  'new-year': { festival: 'नया साल', name: 'नए साल की उलटी गिनती', banner: 'नए साल की उलटी गिनती शुरू है। साल की शुरुआत तेज़ ब्लिट्ज़ राउंड से करें।' },
  pongal: { festival: 'पोंगल और मकर संक्रांति', name: 'फसल पतंग कप', banner: 'पोंगल और संक्रांति के लिए फसल पतंग कप शुरू है। कुछ त्योहारी राउंड खेलें।' },
  'republic-day': { festival: 'गणतंत्र दिवस', name: 'गणतंत्र दिवस रैली', banner: 'गणतंत्र दिवस रैली शुरू है। पूरे हफ़्ते प्लस पैटर्न के राउंड।' },
  holi: { festival: 'होली', name: 'होली रंग रश', banner: 'होली रंग रश शुरू है। रंगीन कार्ड के साथ तेज़ स्पीड राउंड।' },
  'eid-al-fitr': { festival: 'ईद-उल-फ़ित्र', name: 'ईद चाँदनी खेल', banner: 'ईद चाँदनी खेल शुरू हैं। परिवार को बुलाकर दोस्ताना राउंड खेलें।' },
  'eid-al-adha': { festival: 'ईद-उल-अज़हा', name: 'ईद फ़ैमिली कप', banner: 'ईद फ़ैमिली कप शुरू है। पूरे परिवार के साथ चार कोनों वाले राउंड।' },
  'raksha-bandhan': { festival: 'रक्षा बंधन', name: 'राखी जोड़ी दिन', banner: 'राखी जोड़ी दिन शुरू हैं। अपने भाई या बहन के साथ एक राउंड खेलें।' },
  'independence-day': { festival: 'स्वतंत्रता दिवस', name: 'आज़ादी कप', banner: 'स्वतंत्रता दिवस के लिए आज़ादी कप शुरू है। ब्लिट्ज़ राउंड, 3 लाइन पहले पूरी करने वाला जीतेगा।' },
  onam: { festival: 'ओणम', name: 'ओणम पूकलम कप', banner: 'ओणम पूकलम कप शुरू है। फूलों की रंगोली की तरह फ्रेम भरें।' },
  'ganesh-chaturthi': { festival: 'गणेश चतुर्थी', name: 'गणेश उत्सव खेल', banner: 'गणेश उत्सव खेल शुरू हैं। आपकी पूरी की हुई हर लाइन गिनी जाएगी।' },
  navratri: { festival: 'नवरात्रि और दुर्गा पूजा', name: 'नौ रातों का कप', banner: 'नवरात्रि और दुर्गा पूजा के लिए नौ रातों का कप शुरू है। हर रात एक राउंड।' },
  diwali: { festival: 'दिवाली', name: 'दिवाली दीप कप', banner: 'दिवाली दीप कप शुरू है। फ्रेम को रोशन करें और दीया कार्ड के साथ जीतें।' },
  christmas: { festival: 'क्रिसमस', name: 'क्रिसमस कप', banner: 'क्रिसमस कप शुरू है। पाइन कार्ड पाने के लिए इस हफ़्ते गेम जीतें।' }
};

export function goalTextHi(goal) {
  const n = goal.target;
  // Wins and games played count in every game (Bingo and the others); lines and fast wins are Bingo's.
  if (goal.type === 'wins') return `कोई भी ${n} गेम जीतें`;
  if (goal.type === 'rounds') return `कोई भी ${n} गेम खेलें`;
  if (goal.type === 'lines') return `${n} लाइन पूरी करें`;
  return `${goal.maxCalls} या कम कॉल में ${n} राउंड जीतें`;
}

// Hindi name, banner and goal text for a stored plan. A plan still carrying the built-in English
// text gets the matching Hindi text; a Gemini plan gets a generic line naming the festival.
export function hindiCopy(p) {
  const h = HI[p.festivalId];
  if (!h) return null;
  const t = FESTIVALS.find(f => f.id === p.festivalId)?.tmpl;
  const isTmpl = t && p.name === t.name && p.copy?.banner === t.banner;
  return {
    name: isTmpl ? h.name : h.festival,
    banner: isTmpl ? h.banner : `${h.festival} इवेंट शुरू है। इस दौरान खेलकर इनाम कार्ड पाएँ।`,
    goalText: goalTextHi(p.goal)
  };
}

// ---------------------------------------------------------------------------------------------
// Dates. Day numbers count whole days since 1970-01-01; "today" is the date in IST.
// ---------------------------------------------------------------------------------------------
export function dayNum(str) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(str || ''));
  if (!m) return null;
  const y = Number(m[1]); const mo = Number(m[2]); const d = Number(m[3]);
  const ms = Date.UTC(y, mo - 1, d);
  const back = new Date(ms);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return null;
  return ms / DAY;
}
export function dayStr(n) { return new Date(n * DAY).toISOString().slice(0, 10); }
export function todayIST(ms = nowMs()) { return Math.floor((ms + IST_OFFSET) / DAY); }
function dayStartMs(n) { return n * DAY - IST_OFFSET; } // 00:00 IST of day n
function hourIST(ms = nowMs()) { return Math.floor(((ms + IST_OFFSET) % DAY) / HOUR); }

// Test and scratch hooks: a fixed clock (BINGO_EVENTS_NOW=YYYY-MM-DD or ISO time) and a fetch stub.
let testNow = null;
let fetchImpl = (...a) => fetch(...a);
const envNow = process.env.BINGO_EVENTS_NOW ? Date.parse(process.env.BINGO_EVENTS_NOW.length === 10 ? `${process.env.BINGO_EVENTS_NOW}T12:00:00+05:30` : process.env.BINGO_EVENTS_NOW) : NaN;
const bootAt = Date.now();
function nowMs() {
  if (testNow !== null) return testNow;
  return Number.isFinite(envNow) ? envNow + (Date.now() - bootAt) : Date.now();
}
export function __setTestHooks({ now, fetch: f, timeoutMs } = {}) {
  if (timeoutMs) GEMINI_TIMEOUT_MS = timeoutMs;
  if (now !== undefined) testNow = now === null ? null : Number(now);
  if (f) fetchImpl = f;
}

// Every festival occurrence (with its non-overlapping window) for the given years.
export function occurrences(fromYear, toYear) {
  const list = [];
  for (let y = fromYear; y <= toYear; y++) {
    for (const f of FESTIVALS) {
      const date = f.fixed ? `${y}-${f.fixed}` : f.dates?.[y];
      const n = dayNum(date);
      if (n === null) continue;
      list.push({ key: `${f.id}-${y}`, festival: f, year: y, date: n, lo: n - f.before, hi: n + f.after });
    }
  }
  list.sort((a, b) => a.date - b.date);
  const out = [];
  for (const o of list) {
    const prev = out[out.length - 1];
    if (prev && o.date <= prev.date) continue; // two festivals on one day: the first listed wins
    if (prev && prev.hi >= o.lo) {
      const mid = Math.floor((prev.date + o.date) / 2);
      prev.hi = Math.max(prev.date, Math.min(prev.hi, mid));
      o.lo = Math.max(o.lo, prev.hi + 1);
    }
    out.push(o);
  }
  return out;
}

function occurrenceByKey(key) {
  const m = /-(\d{4})$/.exec(String(key || ''));
  if (!m) return null;
  const y = Number(m[1]);
  return occurrences(y - 1, y + 1).find(o => o.key === key) || null;
}

// ---------------------------------------------------------------------------------------------
// State in the analytics store.
// ---------------------------------------------------------------------------------------------
function state() {
  const s = loadStoreKey(STORE_KEY);
  const ok = s && typeof s === 'object';
  return {
    enabled: ok && s.enabled === false ? false : true,
    plans: ok && s.plans && typeof s.plans === 'object' ? s.plans : {},
    pending: ok && s.pending && typeof s.pending === 'object' ? s.pending : {},
    calls: ok && s.calls && typeof s.calls === 'object' ? s.calls : {}
  };
}
function save(s) {
  // Keep the store small: plans older than two years go.
  const cutoff = todayIST() - 730;
  for (const [k, p] of Object.entries(s.plans)) if (!p || dayNum(p.endDate) < cutoff) delete s.plans[k];
  for (const k of Object.keys(s.pending)) if (s.plans[k] || !occurrenceByKey(k) || occurrenceByKey(k).hi < cutoff) delete s.pending[k];
  saveStoreKey(STORE_KEY, s);
}

// ---------------------------------------------------------------------------------------------
// Validation. Anything Gemini returns goes through here; problems come back as plain sentences
// that are sent with the retry.
// ---------------------------------------------------------------------------------------------
const EMOJI_RE = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{FE0F}\u{200D}\u{20E3}]/gu;
const URL_RE = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|in|net|org|io|app|gg|xyz|co|me|ly)\b)/i;

function cleanText(value, max, field, errors) {
  if (typeof value !== 'string' || !value.trim()) { errors.push(`${field} is missing.`); return ''; }
  let s = value.normalize('NFC')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(EMOJI_RE, '')
    .replace(/[<>{}[\]`*_#|\\]/g, '')
    .replace(/\s*!+/g, '.')
    .replace(/([?.,:;])\.+/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  if (s.length < 3) errors.push(`${field} is too short.`);
  if (s.length > max) errors.push(`${field} is ${s.length} characters; the limit is ${max}.`);
  if (URL_RE.test(s)) errors.push(`${field} must not contain a link or web address.`);
  if (maskAbuse(s).flagged) errors.push(`${field} contains a word that is not allowed.`);
  return s;
}

function intIn(v, lo, hi) {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return Number.isInteger(n) && n >= lo && n <= hi ? n : null;
}

export function goalTextFor(goal) {
  const n = goal.target;
  // Wins and games played count in every game (Bingo and the others); lines and fast wins are Bingo's.
  if (goal.type === 'wins') return `Win ${n} game${n === 1 ? '' : 's'}, any game`;
  if (goal.type === 'rounds') return `Play ${n} games, any game`;
  if (goal.type === 'lines') return `Complete ${n} lines`;
  return `Win ${n} round${n === 1 ? '' : 's'} in ${goal.maxCalls} calls or fewer`;
}

// Returns { plan, errors }. `plan` is null when anything is wrong.
export function validatePlan(raw, occ, today = todayIST()) {
  const errors = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { plan: null, errors: ['The answer is not a JSON object.'] };

  const name = cleanText(raw.name, 40, 'name', errors);

  const start = dayNum(raw.startDate);
  const end = dayNum(raw.endDate);
  if (start === null) errors.push('startDate must be a real date written YYYY-MM-DD.');
  if (end === null) errors.push('endDate must be a real date written YYYY-MM-DD.');
  if (start !== null && end !== null) {
    if (start < occ.lo || end > occ.hi) errors.push(`Dates must stay between ${dayStr(occ.lo)} and ${dayStr(occ.hi)}.`);
    if (start > occ.date || end < occ.date) errors.push(`The event must include the festival day ${dayStr(occ.date)}.`);
    const days = end - start + 1;
    if (days < 1 || days > MAX_EVENT_DAYS) errors.push(`The event must last 1 to ${MAX_EVENT_DAYS} days (it lasts ${days}).`);
    if (end < today) errors.push('The event would already be over.');
  }

  const themeId = THEME_IDS.includes(raw.themeId) ? raw.themeId : null;
  if (!themeId) errors.push(`themeId must be one of: ${THEME_IDS.join(', ')}.`);

  const m = raw.mode && typeof raw.mode === 'object' ? raw.mode : {};
  const modeId = MODE_IDS.includes(m.mode) ? m.mode : null;
  if (!modeId) errors.push(`mode.mode must be one of: ${MODE_IDS.join(', ')}.`);
  let pattern = null;
  if (modeId === 'pattern') {
    pattern = PATTERN_IDS.includes(m.pattern) ? m.pattern : null;
    if (!pattern) errors.push(`mode.pattern must be one of: ${PATTERN_IDS.join(', ')}.`);
  }
  const mode = modeId ? { mode: modeId, pattern, linesToWin: LINES_FOR_MODE[modeId] } : null;

  const g = raw.goal && typeof raw.goal === 'object' ? raw.goal : {};
  let goal = null;
  if (!GOAL_RANGES[g.type]) {
    errors.push(`goal.type must be one of: ${Object.keys(GOAL_RANGES).join(', ')}.`);
  } else {
    const [lo, hi] = GOAL_RANGES[g.type];
    const target = intIn(g.target, lo, hi);
    if (target === null) errors.push(`goal.target for ${g.type} must be a whole number from ${lo} to ${hi}.`);
    let maxCalls = null;
    if (g.type === 'fastWin') {
      const minCalls = MIN_FAST_CALLS[modeId] || 12;
      maxCalls = intIn(g.maxCalls, minCalls, MAX_FAST_CALLS);
      if (maxCalls === null) errors.push(`goal.maxCalls must be a whole number from ${minCalls} to ${MAX_FAST_CALLS} for ${modeId || 'this'} mode.`);
    }
    if (g.type === 'lines' && modeId === 'pattern') errors.push('A lines goal does not fit Pattern mode; use wins, rounds or fastWin.');
    if (target !== null) goal = { type: g.type, target, maxCalls };
  }

  const rewardTheme = raw.reward && typeof raw.reward === 'object' ? raw.reward.themeId : undefined;
  if (rewardTheme !== undefined && rewardTheme !== themeId) errors.push('reward.themeId must be the same as themeId.');

  const c = raw.copy && typeof raw.copy === 'object' ? raw.copy : {};
  const copy = {};
  for (const [field, max] of Object.entries(COPY_LIMITS)) copy[field] = cleanText(c[field], max, `copy.${field}`, errors);
  if (goal && copy.goalText) {
    if (!new RegExp(`\\b${goal.target}\\b`).test(copy.goalText)) errors.push(`copy.goalText must state the target number ${goal.target}.`);
    if (goal.maxCalls && !new RegExp(`\\b${goal.maxCalls}\\b`).test(copy.goalText)) errors.push(`copy.goalText must state the ${goal.maxCalls} call limit.`);
  }

  if (errors.length) return { plan: null, errors };
  return {
    plan: {
      name,
      startDate: dayStr(start),
      endDate: dayStr(end),
      themeId,
      mode,
      goal,
      reward: { type: 'cardTheme', themeId },
      copy
    },
    errors: []
  };
}

// The built-in plan for a festival: used without a key, after a bad retry, or when Gemini stays
// unreachable until the window opens.
export function templatePlan(occ, today = todayIST()) {
  const t = occ.festival.tmpl;
  let start = Math.max(occ.lo, Math.min(today, occ.date));
  let end = occ.hi;
  if (end - start + 1 > MAX_EVENT_DAYS) end = start + MAX_EVENT_DAYS - 1;
  if (end < occ.date) end = occ.date;
  const modeId = t.mode.mode;
  const goal = { type: t.goal.type, target: t.goal.target, maxCalls: t.goal.maxCalls || null };
  return {
    name: t.name,
    startDate: dayStr(start),
    endDate: dayStr(end),
    themeId: t.theme,
    mode: { mode: modeId, pattern: modeId === 'pattern' ? t.mode.pattern : null, linesToWin: LINES_FOR_MODE[modeId] },
    goal,
    reward: { type: 'cardTheme', themeId: t.theme },
    copy: { banner: t.banner, goalText: goalTextFor(goal), notifyTitle: t.notifyTitle, notifyBody: t.notifyBody }
  };
}

// ---------------------------------------------------------------------------------------------
// Gemini.
// ---------------------------------------------------------------------------------------------
let inFlight = false;
let lastFailureAt = 0;
export function __resetPlanner() { inFlight = false; lastFailureAt = 0; }
function backingOff() { return Boolean(lastFailureAt) && nowMs() - lastFailureAt < GEMINI_BACKOFF_MS; }

function apiKey() {
  try {
    const cfg = getAiAutoPilotConfig();
    return (cfg && cfg.geminiApiKey) || process.env.GEMINI_API_KEY || null;
  } catch {
    return process.env.GEMINI_API_KEY || null;
  }
}

function extractJson(text) {
  if (!text) return null;
  const trimmed = String(text).trim();
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const clean = fence ? fence[1].trim() : trimmed;
  try { return JSON.parse(clean); } catch {}
  const a = clean.indexOf('{');
  const b = clean.lastIndexOf('}');
  if (a !== -1 && b > a) { try { return JSON.parse(clean.slice(a, b + 1)); } catch {} }
  return null;
}

function buildPrompt(occ, today, previous) {
  const f = occ.festival;
  const lines = [
    'You plan a limited-time festival event for a 5x5 number Bingo game played on phones in India and worldwide.',
    'Players call numbers 1-25 in turns; a line is a full row, column or diagonal on their own card.',
    `Festival: ${f.name} (${f.about}) on ${dayStr(occ.date)}. Today is ${dayStr(today)}.`,
    '',
    'Reply with ONE JSON object only, no other text, exactly these keys:',
    '{"name": string, "startDate": "YYYY-MM-DD", "endDate": "YYYY-MM-DD", "themeId": string,',
    ' "mode": {"mode": string, "pattern": string or null}, "goal": {"type": string, "target": integer, "maxCalls": integer or null},',
    ' "reward": {"type": "cardTheme", "themeId": string},',
    ' "copy": {"banner": string, "goalText": string, "notifyTitle": string, "notifyBody": string}}',
    '',
    'Rules:',
    `- startDate and endDate between ${dayStr(occ.lo)} and ${dayStr(occ.hi)}, including ${dayStr(occ.date)}, 1 to ${MAX_EVENT_DAYS} days long.`,
    `- themeId (and reward.themeId, the same value): one of ${THEME_IDS.map(id => `${id} = ${EVENT_THEMES[id]}`).join('; ')}. Pick the one that fits the festival.`,
    '- mode.mode: classic (first to 5 lines), blitz (first to 3 lines, short rounds), speed (10-second turns), pattern (first to fill a shape).',
    `- mode.pattern only for pattern mode: ${PATTERN_IDS.map(id => `${id} (${PATTERNS[id].label})`).join(', ')}; otherwise null.`,
    '- Wins and rounds played count in every game of the app (Bingo, Ludo, Carrom and more), so call them games in the copy; lines and fastWin count Bingo rounds only.',
    `- goal.type: wins (target ${GOAL_RANGES.wins.join('-')}), rounds played (target ${GOAL_RANGES.rounds.join('-')}), lines completed (target ${GOAL_RANGES.lines.join('-')}, not with pattern mode), fastWin = wins in at most maxCalls calls (target ${GOAL_RANGES.fastWin.join('-')}, maxCalls ${MIN_FAST_CALLS.blitz}-${MAX_FAST_CALLS}). maxCalls is null unless fastWin.`,
    '- Pick a goal a casual player can reach in a few sessions over the event.',
    `- name at most 40 characters. copy.banner at most ${COPY_LIMITS.banner}, copy.goalText at most ${COPY_LIMITS.goalText} and it must state the target number, copy.notifyTitle at most ${COPY_LIMITS.notifyTitle}, copy.notifyBody at most ${COPY_LIMITS.notifyBody} characters.`,
    '- Plain, warm, game-like English. No emojis, no exclamation marks, no links, no hashtags, nothing religiously insensitive.'
  ];
  if (previous && previous.length) {
    lines.push('', 'Your previous answer was rejected for these reasons; fix all of them:', ...previous.map(e => `- ${e}`));
  }
  return lines.join('\n');
}

// One request; returns the model text, or null when no model answered (network, status, timeout).
async function askGemini(key, prompt) {
  for (const model of GEMINI_MODELS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);
    try {
      const generationConfig = { temperature: 0.7, maxOutputTokens: 700, responseMimeType: 'application/json' };
      if (model.startsWith('gemini-2.5')) generationConfig.thinkingConfig = { thinkingBudget: 0 };
      const res = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig })
      });
      if (!res.ok) {
        console.warn(`[SeasonalEvents] Gemini ${model} returned status ${res.status}`);
        // A bad key or a quota stop is the same for the other model.
        if (res.status === 400 || res.status === 401 || res.status === 403 || res.status === 429) return null;
        continue;
      }
      const data = await res.json(); // still under the timeout
      const text = data?.candidates?.[0]?.content?.parts?.map(p => p?.text || '').join('') || '';
      return text || '';
    } catch (err) {
      console.warn(`[SeasonalEvents] Gemini ${model} failed: ${err?.name === 'AbortError' ? 'timeout' : err?.message}`);
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

function countCall(s) {
  const y = String(new Date(nowMs() + IST_OFFSET).getUTCFullYear());
  s.calls[y] = (s.calls[y] || 0) + 1;
}

// Plan one festival occurrence. Returns the stored plan, or null when it should be tried again
// later (Gemini unreachable and the event window has not opened yet).
async function planOccurrence(occ, { force = false } = {}) {
  let s = state();
  if (!force && s.plans[occ.key]) return s.plans[occ.key];
  const today = todayIST();
  const pend = s.pending[occ.key] || { calls: 0, replans: 0 };
  const mustDecide = today >= occ.lo - 1; // no more waiting for Gemini once the window is about to open
  const key = apiKey();
  let plan = null;
  let source = 'template';
  let notes = [];

  if (key && pend.calls < MAX_GEMINI_CALLS_PER_PLAN) {
    if (backingOff() && !mustDecide) return null;
    if (!backingOff()) {
      let previous = null;
      while (pend.calls < MAX_GEMINI_CALLS_PER_PLAN) {
        pend.calls += 1;
        s = state();
        countCall(s);
        s.pending[occ.key] = pend;
        save(s);
        const text = await askGemini(key, buildPrompt(occ, today, previous));
        if (text === null) {
          lastFailureAt = nowMs();
          notes = ['Gemini did not answer.'];
          break;
        }
        lastFailureAt = 0;
        const { plan: ok, errors } = validatePlan(extractJson(text), occ, today);
        if (ok) { plan = ok; source = 'gemini'; break; }
        previous = errors;
        notes = errors;
        logEvent('warn', 'seasonal-event', `Gemini plan for ${occ.festival.name} rejected: ${errors.slice(0, 3).join(' ')}`, { key: occ.key });
      }
      if (!plan && notes[0] === 'Gemini did not answer.' && !mustDecide && pend.calls < MAX_GEMINI_CALLS_PER_PLAN) return null;
    }
  }

  if (!plan) plan = templatePlan(occ, today);
  s = state();
  const record = {
    key: occ.key,
    festivalId: occ.festival.id,
    festivalName: occ.festival.name,
    festivalDate: dayStr(occ.date),
    window: { from: dayStr(occ.lo), to: dayStr(occ.hi) },
    ...plan,
    source,
    notes: source === 'template' ? notes.slice(0, 5) : [],
    plannedAt: nowMs(),
    geminiCalls: pend.calls,
    replans: pend.replans || 0,
    pushedAt: null
  };
  s.plans[occ.key] = record;
  delete s.pending[occ.key];
  save(s);
  logEvent('info', 'seasonal-event', `Planned ${record.name} for ${occ.festival.name} (${record.startDate} to ${record.endDate}, ${source})`, { key: occ.key, source });
  return record;
}

// ---------------------------------------------------------------------------------------------
// Runtime: the current event, transitions, start notice.
// ---------------------------------------------------------------------------------------------
function planActiveOn(p, day) {
  const a = dayNum(p.startDate); const b = dayNum(p.endDate);
  return a !== null && b !== null && a <= day && day <= b;
}

export function currentPlan(ms = nowMs()) {
  const s = state();
  if (!s.enabled) return null;
  const day = todayIST(ms);
  return Object.values(s.plans).filter(p => p && planActiveOn(p, day)).sort((a, b) => dayNum(a.startDate) - dayNum(b.startDate))[0] || null;
}

export function publicView(p) {
  if (!p) return null;
  return {
    id: p.key,
    name: p.name,
    festivalName: p.festivalName,
    startDate: p.startDate,
    endDate: p.endDate,
    startsAt: dayStartMs(dayNum(p.startDate)),
    endsAt: dayStartMs(dayNum(p.endDate) + 1),
    themeId: p.themeId,
    mode: { mode: p.mode.mode, pattern: p.mode.pattern || null, linesToWin: p.mode.linesToWin ?? null },
    goal: { type: p.goal.type, target: p.goal.target, maxCalls: p.goal.maxCalls || null },
    reward: { type: 'cardTheme', themeId: p.reward?.themeId || p.themeId },
    // Wins and games played count in every game now, so the goal line always says so (a plan
    // written earlier may still say "rounds").
    copy: { banner: p.copy.banner, goalText: p.goal.type === 'wins' || p.goal.type === 'rounds' ? goalTextFor(p.goal) : p.copy.goalText },
    hi: hindiCopy(p)
  };
}

let ioRef = null;
let transitionTimer = null;
let lastBroadcastId = undefined;

function broadcast(force = false) {
  const view = publicView(currentPlan());
  const id = view ? `${view.id}:${view.startDate}:${view.endDate}:${view.name}` : null;
  if (!force && id === lastBroadcastId) return;
  lastBroadcastId = id;
  ioRef?.emit('event:update', { event: view });
}

// Wake at the next start or end (00:00 IST) within a day; the hourly tick re-arms beyond that.
function armTransition() {
  if (transitionTimer) clearTimeout(transitionTimer);
  transitionTimer = null;
  const now = nowMs();
  const edges = [];
  for (const p of Object.values(state().plans)) {
    const a = dayNum(p.startDate); const b = dayNum(p.endDate);
    if (a === null || b === null) continue;
    edges.push(dayStartMs(a), dayStartMs(b + 1));
  }
  const next = edges.filter(t => t > now).sort((x, y) => x - y)[0];
  if (!next || next - now > 25 * HOUR) return;
  transitionTimer = setTimeout(() => {
    transitionTimer = null;
    broadcast();
    maybePush().catch(() => {});
    armTransition();
  }, next - now + 1000);
  transitionTimer.unref?.();
}

// One push per event, at its start (between 10:00 and 21:00 IST, at most a day late), and not on
// a day that already had several pushes.
async function maybePush() {
  const p = currentPlan();
  if (!p || p.pushedAt) return;
  const h = hourIST();
  if (h < PUSH_HOURS_IST[0] || h >= PUSH_HOURS_IST[1]) return;
  if (todayIST() > dayNum(p.startDate) + 1) return;
  try { if (getSentTodayAndRecent().sentTodayCount >= PUSH_MAX_SENT_TODAY) return; } catch {}
  const s = state();
  if (!s.plans[p.key] || s.plans[p.key].pushedAt) return;
  s.plans[p.key].pushedAt = nowMs(); // marked before sending: a crash never sends twice
  save(s);
  try {
    const r = await sendBroadcastPushNotification({ title: p.copy.notifyTitle, message: p.copy.notifyBody, url: '/lobby', hi: eventPushHindi(p) });
    logEvent('info', 'seasonal-event', `Event start notice for ${p.name}: ${r?.deliveredCount || 0} delivered`, { key: p.key });
  } catch (err) {
    logEvent('warn', 'seasonal-event', `Event start notice for ${p.name} failed: ${err?.message}`, { key: p.key });
  }
}

// Hindi text for the event start push (Hindi subscribers get it; see sendBroadcastPushNotification).
export function eventPushHindi(p) {
  const h = hindiCopy(p);
  if (!h || !p?.goal) return null;
  return { title: h.name, message: `इवेंट के दौरान ${goalTextHi(p.goal)} और इनाम कार्ड हमेशा के लिए पाएँ।` };
}

let tickRunning = false;
// The hourly planner: plan each festival that is within PLAN_LEAD_DAYS, one at a time.
export async function plannerTick() {
  if (tickRunning || inFlight) return;
  tickRunning = true;
  try {
    const s = state();
    if (!s.enabled) return;
    const today = todayIST();
    const y = new Date(dayStartMs(today) + IST_OFFSET).getUTCFullYear();
    const due = occurrences(y - 1, y + 1).filter(o => today >= o.date - PLAN_LEAD_DAYS && today <= o.hi && !s.plans[o.key]);
    for (const occ of due) {
      inFlight = true;
      try { await planOccurrence(occ); } finally { inFlight = false; }
    }
    broadcast();
    armTransition();
    await maybePush();
  } catch (err) {
    console.warn('[SeasonalEvents] planner tick failed:', err?.message);
  } finally {
    tickRunning = false;
  }
}

// ---------------------------------------------------------------------------------------------
// HTTP.
// ---------------------------------------------------------------------------------------------
function adminView() {
  const s = state();
  const today = todayIST();
  const y = new Date(dayStartMs(today) + IST_OFFSET).getUTCFullYear();
  const plans = Object.values(s.plans).map(p => {
    const a = dayNum(p.startDate); const b = dayNum(p.endDate);
    const phase = today < a ? 'upcoming' : today > b ? 'past' : 'active';
    return { ...p, phase, canReplan: phase === 'upcoming' && (p.replans || 0) < MAX_REPLANS };
  }).sort((a, b) => dayNum(b.startDate) - dayNum(a.startDate));
  const next = occurrences(y, y + 1)
    .filter(o => o.hi >= today && !s.plans[o.key])
    .slice(0, 6)
    .map(o => ({ key: o.key, festivalName: o.festival.name, festivalDate: dayStr(o.date), plansOn: dayStr(Math.max(today, o.date - PLAN_LEAD_DAYS)), geminiCalls: s.pending[o.key]?.calls || 0 }));
  return {
    enabled: s.enabled,
    today: dayStr(today),
    hasKey: Boolean(apiKey()),
    backingOff: backingOff(),
    callsThisYear: s.calls[String(y)] || 0,
    maxCallsPerPlan: MAX_GEMINI_CALLS_PER_PLAN,
    current: publicView(currentPlan()),
    plans,
    next
  };
}

export function registerSeasonalEvents(app, io) {
  ioRef = io;

  app.get('/api/event/current', (req, res) => {
    const view = publicView(currentPlan());
    const body = JSON.stringify({ success: true, event: view });
    const etag = `"ev-${crypto.createHash('sha1').update(body).digest('hex').slice(0, 16)}"`;
    // Five minutes, or less when the event is about to end.
    let maxAge = 300;
    if (view) maxAge = Math.max(0, Math.min(maxAge, Math.floor((view.endsAt - nowMs()) / 1000)));
    res.setHeader('Cache-Control', `public, max-age=${maxAge}`);
    res.setHeader('ETag', etag);
    if (req.headers['if-none-match'] === etag) return res.status(304).end();
    res.type('application/json').send(body);
  });

  app.get('/api/admin/seasonal-events', requireAdminAuth, (req, res) => {
    res.json({ success: true, ...adminView() });
  });

  app.post('/api/admin/seasonal-events/enabled', requireAdminAuth, (req, res) => {
    const s = state();
    s.enabled = Boolean(req.body?.enabled);
    save(s);
    logEvent('info', 'seasonal-event', `Seasonal events turned ${s.enabled ? 'on' : 'off'}`);
    broadcast(true);
    if (s.enabled) setTimeout(() => plannerTick(), 100).unref?.();
    res.json({ success: true, ...adminView() });
  });

  app.post('/api/admin/seasonal-events/:key/replan', requireAdminAuth, async (req, res) => {
    const key = String(req.params.key || '');
    const s = state();
    const p = s.plans[key];
    const occ = occurrenceByKey(key);
    if (!p || !occ) return res.status(404).json({ success: false, error: 'No plan with that name.' });
    if (todayIST() >= dayNum(p.startDate)) return res.status(400).json({ success: false, error: 'Only an upcoming event can be planned again.' });
    if ((p.replans || 0) >= MAX_REPLANS) return res.status(400).json({ success: false, error: `This event was already planned again ${MAX_REPLANS} times.` });
    if (inFlight || tickRunning) return res.status(409).json({ success: false, error: 'The planner is busy. Try again in a minute.' });
    s.pending[key] = { calls: 0, replans: (p.replans || 0) + 1 };
    delete s.plans[key];
    save(s);
    inFlight = true;
    let plan = null;
    try { plan = await planOccurrence(occ, { force: true }); } finally { inFlight = false; }
    if (!plan) {
      // Gemini did not answer (or is cooling down after a failed call): keep the old plan.
      const again = state();
      if (!again.plans[key]) { again.plans[key] = { ...p, replans: (p.replans || 0) + 1 }; delete again.pending[key]; save(again); }
      return res.json({ success: true, queued: true, message: 'Gemini did not answer or is cooling down. The old plan stays.', ...adminView() });
    }
    armTransition();
    res.json({ success: true, plan, ...adminView() });
  });

  // First check once the store has loaded, then hourly.
  storeReady.catch(() => {}).finally(() => {
    setTimeout(() => plannerTick(), 15000).unref?.();
  });
  setInterval(() => plannerTick(), HOUR).unref?.();
}
