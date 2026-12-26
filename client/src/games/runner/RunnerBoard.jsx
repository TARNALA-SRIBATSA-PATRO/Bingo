// Shared board for the runner games: runs the deterministic simulation locally at a fixed 60 Hz,
// draws it on one canvas (renderer.js + the game's art), takes swipes and arrow keys, and sends
// verified checkpoints (games/runner/rules.js). Opponents appear as ghosts from their checkpoints.
//
// The HUD is plain DOM that is written at most ~10 times a second through refs; nothing in the
// frame loop goes through React state.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n/index.js';
import { useGameSound, useViewSound } from '../../play/feel/sound';
import { haptic } from '../../utils/haptics';
import {
  getTrack, initSim, step, encodeInputs, metres, speedAt, ACT, POSE, JUMP_T, ITEM, TICK_HZ,
  RIDE_FULL, SLIP_T, SLIDE_T, SHIELD_T, MAX_REVIVES, revive as reviveSim, strHash, ENDS_REVIVABLE, continueCost,
} from '../../../../games/runner/engine.js';
import { makeContext, plan } from '../../../../games/runner/bot.js';
import {
  runSummary, applyRun, levelsFor, canRevive, useRevive as spendRevive, splitGraphemes, refresh, spendDiamonds,
} from '../../../../games/runner/economy.js';
import { createRenderer } from './renderer.js';
import { chaseGap, drawChase, drawCaught, CAUGHT_MS } from './chaser.js';
import { css } from './palette.js';
import { readBest, saveBest } from './best.js';
import { load as loadWallet, update as updateWallet } from './wallet.js';
import RunnerSheets, { RunEndRewards } from './RunnerSheets.jsx';
import RunnerIcon from './RunnerIcon.jsx';
import { themeFor, readOverride, saveOverride } from './themes.js';
import { startAmbient, playAmbient } from './ambient.js';
import ShareCard from '../../components/ShareCard';
import './RunnerBoard.css';

const STEP_MS = 1000 / TICK_HZ;
const CHUNK = 120;          // ticks per checkpoint (2 s)
const RESYNC_MS = 7000;     // a checkpoint not verified by then: rewind to the server's state
const SWIPE_PX = 24;
const DOUBLE_TAP_MS = 300;
const TAP_SLOP_PX = 14;
const HINT_KEY = 'khelo_runner_hints_v1';
// HUD power-up chips: [hud key, icon (ride/glide differ per game), sim field, kit index or total].
const CHIPS = [['mag', 'magnet', 'm', 0], ['dbl', 'double', 'x', 1], ['shd', 'shield', 's', -1], ['rid', 'ride', 'rd', 2], ['kit', 'glide', 'kt', 3], ['chp', 'chappal', 'ch', 4]];
const ITEM_HINT = { [ITEM.MAGNET]: 'magnet', [ITEM.DOUBLE]: 'double', [ITEM.SHIELD]: 'shield', [ITEM.RIDE]: 'ride', [ITEM.KITE]: 'kite', [ITEM.CHAPPAL]: 'chappal', [ITEM.LETTER]: 'letter', [ITEM.DIAMOND]: 'diamondHint' };
const DOWN_MS = 5000;       // the Save me / revive offer counts down this long
const STILL_MS = 1100;      // reduced motion or lite: the caught scene is one still frame
function readHints() { try { return JSON.parse(localStorage.getItem(HINT_KEY) || '{}') || {}; } catch { return {}; } }
function markHint(k) { try { const h = readHints(); if (h[k]) return false; h[k] = 1; localStorage.setItem(HINT_KEY, JSON.stringify(h)); return true; } catch { return false; } }
function debugHitbox() {
  try { return Boolean(import.meta.env && import.meta.env.DEV) && new URLSearchParams(window.location.search).get('debug') === 'hitbox'; } catch { return false; }
}
const fill = (str, vars) => String(str).replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k])));
const fmt = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

function reducedMotion() {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
}
function isLite() {
  try { return document.documentElement.classList.contains('lite'); } catch { return false; }
}

// Ghost distance (mm) of a runner at tick T from their verified trail.
// A name with no letter or digit (for example only punctuation) is shown as the fallback: "You" /
// "आप" for your own row.
const HAS_ALNUM = /[\p{L}\p{N}]/u;
function shownName(name, fallback) {
  const n = String(name || '').trim();
  return HAS_ALNUM.test(n) ? n : fallback || '';
}

function ghostZ(cfg, run, T) {
  const tr = run.trail;
  if (!tr || !tr.length) return run.sim.z;
  if (T <= tr[0][0]) return tr[0][1];
  for (let i = 0; i < tr.length - 1; i++) {
    const [t0, z0] = tr[i];
    const [t1, z1] = tr[i + 1];
    if (T <= t1) return t1 === t0 ? z1 : z0 + ((z1 - z0) * (T - t0)) / (t1 - t0);
  }
  const [tl, zl] = tr[tr.length - 1];
  if (run.end || run.left) return run.sim.z;
  return zl + speedAt(cfg, zl) * Math.min(T - tl, 240);
}

export default function RunnerBoard({ view, me, players, onMove, disabled, clockSkew = 0, cfg, art, meta }) {
  // The clock offset is read through a ref: it changes with server messages and must not restart the run.
  const skewRef = useRef(clockSkew);
  skewRef.current = clockSkew;
  const lang = useLang();
  const t = meta.text[lang] || meta.text.en;
  const sound = useGameSound();
  const stageRef = useRef(null);
  const canvasRef = useRef(null);
  const hud = useRef({});
  const G = useRef(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  const moveRef = useRef(onMove);
  moveRef.current = onMove;
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;
  const tRef = useRef(t);
  tRef.current = t;
  const [phase, setPhase] = useState('countdown'); // ready | countdown | run | paused | down | over | watch
  const [held, setHeld] = useState(false); // the full-screen layer's own pause menu is open
  const [count, setCount] = useState(3);
  const [endInfo, setEndInfo] = useState(null);
  const [toast, setToast] = useState(null);
  const [sheet, setSheet] = useState(null); // null | 'tasks' | 'shop' | 'board'
  const [world, setWorld] = useState(() => readOverride(cfg.id));
  const [tokens, setTokens] = useState(0);
  const [save, setSave] = useState(null); // { token, cost, have } while the down card shows
  const toastT = useRef(0);
  const say = useCallback((text, ms = 2000) => {
    clearTimeout(toastT.current);
    setToast(text);
    toastT.current = setTimeout(() => setToast(null), ms);
  }, []);
  useEffect(() => () => clearTimeout(toastT.current), []);

  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  const byIdRef = useRef(byId);
  byIdRef.current = byId;
  const isPlayer = Boolean(view.runs && view.runs[me]);
  const solo = view.players.length === 1;
  const multi = view.players.length > 1;
  const rideIcon = art.items && art.id === 'pahadidash' ? 'pony' : 'cycle';
  const glideIcon = art.id === 'pahadidash' ? 'wing' : 'kite';

  // Other runners finishing: a short sound.
  useViewSound(view, (p, n, s) => {
    for (const id of n.players) {
      if (id === me) continue;
      if (!p.runs?.[id]?.end && n.runs?.[id]?.end) s('tick');
    }
  });

  const queueAct = useCallback((a) => {
    const g = G.current;
    if (!g || g.demo || g.phase !== 'run' || g.paused || !g.sim.al) return;
    if (g.queue.length < 3) g.queue.push(a);
  }, []);

  // ---- the run --------------------------------------------------------------------------------
  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return undefined;
    const v0 = viewRef.current;
    const demo = Boolean(stage.closest('[inert]'));
    const tr = getTrack(cfg, v0.seed);
    const mine = v0.runs && v0.runs[me];
    const reduce = reducedMotion();
    let lite = isLite();
    const renderer = createRenderer(canvas, art);
    const isPlayerRef = Boolean(mine);
    const soloRun = v0.players.length === 1;
    const multiRun = !soloRun;
    // Today's wallet: look, upgrade levels (solo only) and the word to find.
    let wallet = null;
    try { wallet = refresh(loadWallet(), { now: Date.now(), lang }); } catch { wallet = null; }
    const levels = wallet ? levelsFor(wallet, { multiplayer: multiRun }) : null;
    const look = wallet ? wallet.look : null;
    const letters = wallet && wallet.akshar && wallet.akshar.word ? splitGraphemes(wallet.akshar.word) : [];
    const firstMissing = wallet ? Math.max(0, letters.findIndex((_, i) => !wallet.akshar.found.includes(i))) : 0;
    const theme = themeFor(art, v0.seed >>> 0, Date.now(), soloRun ? readOverride(cfg.id) : '');
    const debug = !demo && debugHitbox();
    const freshStart = Boolean(mine && mine.sim.t === 0 && mine.sim.al);
    const g = {
      demo,
      sim: mine ? (freshStart && soloRun && levels ? initSim(levels) : { ...mine.sim }) : initSim(),
      prevZ: mine ? mine.sim.z : 0,
      acc: 0,
      last: performance.now(),
      queue: [],
      log: [],
      lastCut: mine ? mine.sim.t : 0,
      outbox: [],          // [{ move, sentAt }]
      lastSendAt: 0,
      collected: new Set(),
      visX: mine ? (mine.sim.l - 1) * art.laneW : 0,
      camX: 0,
      shake: 0,
      shakeT: 0,
      turnAnim: 0,
      turnDir: 0,
      phase: 'countdown',
      paused: false,
      endedAt: 0,
      hudAt: 0,
      lastCount: 4,
      auto: demo ? makeContext(cfg, v0.seed, 7, 'perfect') : null,
      startLocal: v0.runAt - (skewRef.current || 0),
      hold: false,
      hitId: -1,
      mud: null,
      lastTrain: false,
      rideHinted: false,
      finalized: false,
      downAt: 0,
      chase: { gap: undefined, t0: 0 },
      fly: [],             // coins on their way in to the magnet: { i, x, z, at, ms }
      caught: null,        // { at, ms, still } during the caught scene
      pv: null,            // what the post-draw layer needs this frame
      perf: typeof window !== 'undefined' && window.__runnerPerfOn ? (window.__runnerPerf = window.__runnerPerf || { dt: [], work: [] }) : null,
    };
    G.current = g;
    try { if (import.meta.env && import.meta.env.DEV && !demo) window.__runnerG = g; } catch { /* dev aid only */ }
    const setPh = (p) => { if (g.phase !== p) { g.phase = p; setPhase(p); } };
    if (!mine) setPh('watch');
    else if (!mine.sim.al || mine.end) { setPh('over'); }
    else if (!demo && soloRun && freshStart) setPh('ready'); // solo: tap to start
    else if (demo || mine.sim.t > 0 || Date.now() >= g.startLocal) setPh('run');
    if (demo) { g.sim = initSim(); g.prevZ = 0; }

    // Zero-size layouts happen mid full-screen change: the renderer keeps its old size then.
    const resize = () => {
      const r = stage.getBoundingClientRect();
      if (!(r.width >= 2 && r.height >= 2)) return;
      renderer.resize(r.width, r.height, window.devicePixelRatio || 1, lite, theme);
    };
    resize();
    let ro = null;
    try { ro = new ResizeObserver(resize); ro.observe(stage); } catch { window.addEventListener('resize', resize); }

    // The run is over for good: best distance, wallet rewards, end card. Runs once.
    const finalize = (e) => {
      if (g.finalized) return;
      g.finalized = true;
      // A hint still showing must not cover the end card.
      clearTimeout(toastT.current);
      setToast(null);
      const s = g.sim;
      const vv = viewRef.current;
      const m = metres(s.z);
      const res = saveBest(cfg.id, vv.opts.track, vv.day, m);
      let rewards = null;
      try {
        const sum = runSummary(s, { game: cfg.id, multiplayer: multiRun, daily: vv.opts.track === 'daily' });
        const out = updateWallet((w) => applyRun(w, sum, { now: Date.now(), lang }));
        rewards = out.result && out.result.rewards ? out.result.rewards : null;
      } catch { rewards = null; }
      setEndInfo({ m, c: s.c, e: e || s.e || 'time', kind: s.hk ? cfg.kinds[s.hk - 1].name : null, best: res.best, newBest: res.newBest, rewards });
      setPh('over');
    };
    const sendCtl = (move) => { g.outbox.push({ move, sentAt: 0, ctl: true }); };
    const finishRun = () => {
      const s = g.sim;
      g.endedAt = performance.now();
      if (demo) { setPh('over'); return; }
      if (s.e === 'time') sound('goal'); else sound(s.e === 'fell' ? 'miss' : 'foul');
      if (s.e !== 'time') haptic('line');
      if (!reduce && s.e !== 'time') { g.shake = 1; g.shakeT = performance.now(); }
      // The obstacle you hit, highlighted on the frozen frame.
      if (s.hk) {
        const rows = tr.rows;
        for (let j = Math.max(0, s.ri - 4); j < rows.length && rows[j].z < s.z + 1; j++) {
          const r = rows[j];
          if (r.c[s.l] === s.hk && s.z > r.z && s.z - 500 < r.z + r.dd[s.l]) { g.hitId = j * 3 + s.l; break; }
        }
      }
      // Coins still flying in to the magnet were not counted: put them back.
      for (const f of g.fly) g.collected.delete(f.i);
      g.fly.length = 0;
      // Gali Runner: the bagwaan catches up for a short slapstick scene first (tap skips it).
      if (cfg.chaser && s.e !== 'time') {
        const still = reduce || lite;
        // The bagwaan takes the side next to you with the fewest obstacles at the crash (his lane
        // and the one his catch hangs over), preferring the road to the verge and the middle.
        const near = (lane) => {
          if (lane < 0 || lane > 2) return 0;
          for (let j = Math.max(0, s.ri - 3); j < tr.rows.length && tr.rows[j].z < s.z + 6000; j++) {
            const r = tr.rows[j];
            if (r.z + r.dd[lane] > s.z - 3000 && r.c[lane]) {
              const kd = cfg.kinds[r.c[lane] - 1];
              if (kd.act !== 'fall' && !(art.kinds[kd.name] && art.kinds[kd.name].decal)) return 1; // ground decals do not block the view
            }
          }
          return 0;
        };
        const score = (sd) => near(s.l + sd) * 3 + near(s.l + 2 * sd) + (s.l + sd < 0 || s.l + sd > 2 ? 2 : 0) + (sd === (s.l === 0 ? 1 : -1) ? 0 : 0.5);
        const side = score(1) <= score(-1) ? 1 : -1;
        g.caught = { at: performance.now(), ms: still ? STILL_MS : CAUGHT_MS, still, side, out: near(s.l + side) === 1, fade: [s.z / 1000 - 3, s.z / 1000 + 6] };
        setPh('caught');
        return;
      }
      afterCrash();
    };
    // Solo: the server waits a moment for a revive or Save me (rules.js REVIVE_MS).
    const afterCrash = () => {
      const s = g.sim;
      g.caught = null;
      const cost = cfg.diamonds ? continueCost(s) : null;
      const serverWaits = soloRun && ENDS_REVIVABLE.includes(s.e) && (s.rv < MAX_REVIVES || cost !== null) && s.t < viewRef.current.maxTicks;
      if (serverWaits) {
        let w = null;
        try { w = loadWallet(); } catch { w = null; }
        const token = Boolean(w && s.rv < MAX_REVIVES && canRevive(w));
        const have = w ? w.diamonds | 0 : 0;
        const dia = cost !== null && have >= cost;
        if (token || dia) {
          setTokens(w.tokens);
          setSave({ token, cost: dia ? cost : 0, have });
          g.downAt = performance.now();
          setPh('down');
          return;
        }
        cut();
        sendCtl({ type: 'end' });
      }
      finalize(s.e);
    };
    g.skipCaught = () => { if (g.phase === 'caught') afterCrash(); };
    g.doRevive = (yes, pay = 'token') => {
      if (g.phase !== 'down') return;
      if (!yes) { cut(); sendCtl({ type: 'end' }); finalize(g.sim.e); return; }
      const cost = pay === 'diamond' ? continueCost(g.sim) : 0;
      const out = pay === 'diamond' ? updateWallet((w) => spendDiamonds(w, cost)) : updateWallet((w) => spendRevive(w));
      if (!out.result || !out.result.ok) { cut(); sendCtl({ type: 'end' }); finalize(g.sim.e); return; }
      cut();
      sendCtl(pay === 'diamond' ? { type: 'revive', pay: 'diamond' } : { type: 'revive' });
      reviveSim(g.sim, tr, cfg, pay);
      g.prevZ = g.sim.z;
      g.lastCut = g.sim.t;
      g.log = [];
      g.queue = [];
      g.hitId = -1;
      g.shake = 0;
      g.acc = 0;
      g.last = performance.now();
      sound('goal');
      setPh('run');
    };
    g.begin = () => {
      if (g.phase !== 'ready') return;
      if (levels && soloRun) sendCtl({ type: 'kit', lv: levels });
      g.startLocal = Date.now() + 3000;
      g.lastCount = 4;
      setPh('countdown');
    };

    // Cut a checkpoint from the inputs since the last one.
    const cut = () => {
      const s = g.sim;
      if (s.t <= g.lastCut) return;
      g.outbox.push({ move: { type: 'cp', from: g.lastCut, to: s.t, in: encodeInputs(g.lastCut, g.log), d: metres(s.z), c: s.c }, sentAt: 0 });
      g.log = [];
      g.lastCut = s.t;
    };
    const flush = (now) => {
      if (demo || disabledRef.current) return;
      const vv = viewRef.current;
      const verified = vv.runs?.[me]?.sim?.t ?? 0;
      while (g.outbox.length && g.outbox[0].sentAt && (g.outbox[0].ctl || g.outbox[0].move.to <= verified)) g.outbox.shift();
      const head = g.outbox[0];
      if (head && head.sentAt && !head.ctl && now - head.sentAt > RESYNC_MS) { resync(); return; }
      if (now - g.lastSendAt < 160) return;
      const next = g.outbox.find((o) => !o.sentAt);
      if (!next) return;
      next.sentAt = now;
      g.lastSendAt = now;
      try { moveRef.current?.(next.move); } catch { /* the room shows its own error */ }
    };
    // The server did not take a checkpoint (lost or refused): continue from its verified state.
    const resync = () => {
      const vv = viewRef.current;
      const run = vv.runs?.[me];
      if (!run) return;
      g.sim = { ...run.sim };
      g.prevZ = g.sim.z;
      g.log = [];
      g.outbox = [];
      g.queue = [];
      g.lastCut = g.sim.t;
      g.collected.clear();
      if (run.end) finalize(run.end);
      else if (!g.sim.al && g.phase === 'run') finishRun();
    };

    const onStep = (a) => {
      const s = g.sim;
      const pi0 = s.pi;
      const ti0 = s.ti;
      const tk0 = s.tk;
      const sh0 = s.s;
      const a0 = s.a;
      const sl0 = s.sl;
      const su0 = s.su || 0;
      const l0 = s.l;
      const rm0 = s.rm;
      const rd0 = s.rd; const kt0 = s.kt;
      g.prevZ = s.z;
      step(s, tr, cfg, a);
      if (s.al && s.t >= viewRef.current.maxTicks) { s.al = 0; s.e = 'time'; }
      if (a >= 0 && !demo) g.log.push([s.t, a]);
      // Pickups: one can be crossed per tick at most (they are 1.5 m apart).
      for (let i = pi0; i < s.pi; i++) {
        const it = tr.items[i];
        const coinLike = it.k === ITEM.COIN || it.k === ITEM.BONUS;
        // Same rule as the engine: gliding, only the magnet collects (coins, from every lane).
        if (kt0 > 1 ? coinLike && s.m > 0 : it.l === s.l || (coinLike && s.m > 0)) {
          g.collected.add(i);
          if (!demo) {
            sound(it.k === ITEM.COIN ? 'pick' : it.k === ITEM.BONUS || it.k === ITEM.DIAMOND ? 'match' : 'goal');
            if (it.k === ITEM.DIAMOND) haptic('capture');
            const hk = ITEM_HINT[it.k];
            if (hk && markHint('item-' + art.id + '-' + hk)) { const tt = tRef.current; say(tt[hk] || ''); }
          }
        } else if (g.collected.has(i)) {
          // Pulled in early by the magnet but not counted after all (a glide began): show it again.
          g.collected.delete(i);
          const fi = g.fly.findIndex((f) => f.i === i);
          if (fi >= 0) g.fly.splice(fi, 1);
        }
      }
      if (g.collected.size > 200) { for (const i of g.collected) if (i < s.pi - 40) g.collected.delete(i); }
      if (!demo) {
        if (a === ACT.U && s.a === POSE.JUMP && a0 !== POSE.JUMP) sound('move');
        if (a === ACT.D) sound('drop');
        if (sh0 > 0 && s.s === 0 && s.iv > 0) sound('capture');
        if (!tk0 && s.tk) sound('turn');
        if (!sl0 && s.sl) {
          playAmbient('splash');
          playAmbient('whoa');
          haptic('tap');
          g.mud = { from: s.z / 1000, until: s.z / 1000 + 9 };
        }
        // Side clip: bounced back with a stumble (and a flash), not the end of the run.
        if (!su0 && s.su > 0) {
          playAmbient('whoa');
          sound('foul');
          haptic('alert');
          g.bump = { at: performance.now(), dir: Math.sign(s.lf - s.l) || (l0 === s.l ? 0 : Math.sign(l0 - s.l)) };
          if (!reduce) { g.shake = 0.45; g.shakeT = performance.now(); }
          if (markHint('stumble-' + art.id)) say(tRef.current.stumble || '', 2600);
        }
        if (a === ACT.C && rd0 > 0) playAmbient('bell');
        if (!rd0 && s.rd) { sound('goal'); playAmbient('bell'); }
        if (cfg.ride && rm0 < RIDE_FULL && s.rm >= RIDE_FULL && !s.rd && !g.rideHinted) {
          g.rideHinted = true;
          if (markHint('ride-' + art.id)) say(tRef.current.rideReady, 3500);
        }
      }
      if (s.ti !== ti0) { g.turnAnim = performance.now(); g.turnDir = tr.turns[ti0]?.dir || 0; }
      if (!s.al) finishRun();
    };

    // Display state per other runner (see the runners loop below).
    const ghostAt = (gg, id, run, T, now) => {
      const map = gg.ghosts || (gg.ghosts = new Map());
      let e = map.get(id);
      const base = run.sim;
      if (!e || e.t0 !== base.t || e.z0 !== base.z) {
        e = { ...(e || {}), t0: base.t, z0: base.z, sim: { ...base }, ctx: e?.ctx || makeContext(cfg, v0.seed >>> 0, strHash(String(id)), 'perfect') };
        if (e.visX === undefined) { e.visX = (base.l - 1) * art.laneW; e.from = e.visX; e.to = e.visX; e.lt = now; }
        map.set(id, e);
      }
      let z; let l; let y = 0; let pose = POSE.RUN; let trick = 0; let trickU = 0;
      if (run.end || run.left || T <= base.t) {
        z = run.end || run.left ? base.z : ghostZ(cfg, run, T);
        l = base.l;
      } else {
        const sim = e.sim;
        const to = Math.min(T, base.t + 300);
        while (sim.al && sim.t < to) step(sim, tr, cfg, plan(e.ctx, sim));
        z = sim.z; l = sim.l;
        if (sim.a === POSE.JUMP) { const q = sim.at / JUMP_T; y = 4 * q * (1 - q) * 1.4; pose = POSE.JUMP; } else if (sim.a === POSE.SLIDE) pose = POSE.SLIDE;
        if (sim.rd > 0 && !(sim.kt > 0)) {
          pose = 3;
          if (sim.a === POSE.JUMP) { trick = 1; trickU = sim.at / JUMP_T; } else if (sim.a === POSE.SLIDE) { trick = 2; trickU = sim.at / SLIDE_T; }
        }
      }
      const tx = (l - 1) * art.laneW;
      if (tx !== e.to) { e.from = e.visX; e.to = tx; e.lt = now; }
      const k = Math.min(1, (now - e.lt) / 200);
      e.visX = e.from + (e.to - e.from) * (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
      return { z: z / 1000, x: e.visX, y, pose, trick, trickU };
    };

    // Rows cleared by Save me ([from, to) in mm), kept as one array per continue.
    let clearKey = -1; let clearArr = null;
    const clearSpan = (sim) => {
      if (clearKey !== sim.cz) { clearKey = sim.cz; clearArr = [sim.cz - speedAt(cfg, sim.z) * 100 - 2000, sim.cz]; }
      return clearArr;
    };
    // Caught scene: the runner's own sprite, painted once per scene.
    const caughtSprite = (P) => {
      if (g.caughtImg) return g.caughtImg;
      const sz = art.runnerSize ? art.runnerSize(0) : { w: 0.8, h: 1.3 };
      const c = document.createElement('canvas');
      c.width = Math.max(8, Math.round(sz.w * 160)); c.height = Math.max(8, Math.round(sz.h * 160));
      try { art.paintRunner(c.getContext('2d'), c.width, c.height, P, 0, 0, null, look, theme); } catch { /* drawn without it */ }
      g.caughtImg = { c, w: sz.w, h: sz.h };
      return g.caughtImg;
    };
    const isDadi = Boolean(look && look.char === 'dadi');
    const post = (ctx, pg, P, W, H, dpr) => {
      const v = g.pv;
      if (!v) return;
      const now = v.now;
      if (v.chaser) {
        drawChase(ctx, P, {
          pg, st: g.chase, runnerX: v.x, runnerZ: v.z, camZ: v.camZ, gap: g.chase.gap === undefined ? 0.4 : g.chase.gap,
          intro: v.intro, t: now, shout: v.intro && g.phase === 'countdown' ? tRef.current.chaseShout : '', laneW: art.laneW, dpr,
        });
      }
      // Magnet: a soft ring around the runner, and coins curving in with a short trail.
      if (v.mag > 0) {
        const [px, py, ps] = pg(v.x, 0, v.z);
        const fade = Math.min(1, v.mag / 45);
        const pulse = reduce ? 0 : 0.06 * Math.sin(now / 160);
        ctx.lineWidth = Math.max(1.5, 0.04 * ps);
        ctx.strokeStyle = css(P.brass, 0.55 * fade);
        ctx.beginPath(); ctx.ellipse(px, py - 0.02 * ps, 0.62 * ps * (1 + pulse), 0.2 * ps * (1 + pulse), 0, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = css(P.brass, 0.22 * fade);
        ctx.beginPath(); ctx.ellipse(px, py - 0.7 * ps, 0.55 * ps * (1 - pulse), 0.7 * ps * (1 - pulse), 0, 0, Math.PI * 2); ctx.stroke();
      }
      for (let j = g.fly.length - 1; j >= 0; j--) {
        const f = g.fly[j];
        const u = (now - f.at) / f.ms;
        if (u >= 1 || f.z < v.camZ + 0.8) { g.fly.splice(j, 1); continue; }
        for (let k = 3; k >= 0; k--) {
          const q = Math.max(0, u - k * 0.07);
          const e = q * q * (3 - 2 * q);
          const z = f.z + (v.z + 0.15 - f.z) * q;
          const x = f.x + (v.x - f.x) * e;
          const y = 0.45 + 0.45 * e + 0.9 * Math.sin(Math.PI * e) * 0.6;
          const [cx, cy, cs] = pg(x, y, z);
          const r = Math.max(1.5, (k ? 0.13 - k * 0.025 : 0.16) * cs);
          ctx.fillStyle = css(k ? P.brass : P['brass-deep'], k ? 0.45 - k * 0.12 : 1);
          ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
          if (!k) { ctx.fillStyle = css(P.brass); ctx.beginPath(); ctx.arc(cx - r * 0.12, cy - r * 0.12, r * 0.72, 0, Math.PI * 2); ctx.fill(); }
        }
      }
      if (g.caught && g.phase === 'caught') {
        const rs = caughtSprite(P);
        drawCaught(ctx, P, { W, H, t: now - g.caught.at, still: g.caught.still, runner: rs.c, runnerWm: rs.w, runnerHm: rs.h, dadi: isDadi, rode: g.chase.mode === 'ride' || g.chase.mode === 'mount', side: g.caught.side, out: g.caught.out, dpr, pg, runnerX: v.x, runnerZ: v.z, laneW: art.laneW });
      }
    };

    let raf = 0;
    const frame = (now) => {
      raf = requestAnimationFrame(frame);
      const w0 = performance.now();
      let dt = now - g.last;
      g.last = now;
      if (g.perf) { g.perf.dt.push(dt); if (g.perf.dt.length > 4000) g.perf.dt.shift(); }
      if (dt > 250) dt = 250;
      const vv = viewRef.current;
      const s = g.sim;
      // The server ended this run (time, idle) or the race while it was still going here.
      if (isPlayerRef && !demo && g.phase !== 'over' && (g.phase !== 'caught' || vv.over) && (vv.over || vv.runs[me]?.end)) {
        const r = vv.runs[me];
        if (g.phase === 'run' && s.al && !vv.over && r.end !== 'idle') { /* our own end is on its way */ } else {
          g.paused = true;
          if (r.sim.t >= g.sim.t) g.sim = { ...r.sim };
          finalize(ENDS_REVIVABLE.includes(r.end) ? r.end : 'time');
        }
      }
      // Revive offer: counts down DOWN_MS (well inside the server's REVIVE_MS wait).
      if (g.phase === 'down' && now - g.downAt > Math.min(DOWN_MS, (vv.reviveMs || 9000) - 1500)) g.doRevive(false);
      if (g.phase === 'caught' && g.caught && now - g.caught.at >= g.caught.ms) afterCrash();
      // Countdown, then run.
      if (g.phase === 'countdown') {
        const left = g.startLocal - Date.now();
        const n = Math.ceil(left / 1000);
        if (n !== g.lastCount && n >= 1 && n <= 3) { g.lastCount = n; setCount(n); sound(n === 1 ? 'tickLast' : 'tick'); }
        if (left <= 0) { g.paused = Boolean(g.hold); setPh(g.hold ? 'paused' : 'run'); g.acc = 0; }
      }
      if (g.phase === 'run' && !g.paused && s.al) {
        g.acc += dt;
        let n = 0;
        while (g.acc >= STEP_MS && n < 8 && s.al) {
          let a = g.queue.length ? g.queue.shift() : -1;
          if (demo) a = plan(g.auto, s);
          onStep(a);
          g.acc -= STEP_MS;
          n++;
          if (!demo && g.sim.t - g.lastCut >= CHUNK) cut();
          if (!demo && g.log.length >= 200) cut();
        }
        if (n >= 8) g.acc = 0;
        if (!s.al && !demo) cut();
      }
      if (!demo && g.phase === 'over' && g.sim.t > g.lastCut) cut();
      flush(now);
      // Magnet: coins from the other lanes that it will surely pull in (it lasts until the runner
      // gets there) leave their lane now and fly in, timed to land as the engine counts them.
      if (s.m > 0 && s.al && g.phase === 'run') {
        const v = speedAt(cfg, s.z);
        const reach = Math.min(v * 28, v * (s.m - 2));
        const items = tr.items;
        for (let i = s.pi; i < items.length && items[i].z <= s.z + reach; i++) {
          const it = items[i];
          if ((s.kt === 0 && it.l === s.l) || (it.k !== ITEM.COIN && it.k !== ITEM.BONUS) || g.collected.has(i)) continue;
          g.collected.add(i);
          g.fly.push({ i, x: (it.l - 1) * art.laneW, z: it.z / 1000, at: now, ms: Math.max(120, ((it.z - s.z) / v) * STEP_MS), k: it.k });
        }
      }

      // Camera.
      const alpha = g.phase === 'run' && !g.paused && s.al ? Math.min(1, g.acc / STEP_MS) : 1;
      const zr = (g.prevZ + (s.z - g.prevZ) * alpha) / 1000;
      const targetX = (s.l - 1) * art.laneW;
      // Lane change: a timed glide with ease-in-out (same length at any frame rate), not a snap.
      // A new swipe mid-glide starts from where the runner is now, so double swipes stay smooth.
      if (g.laneTo !== targetX) { g.laneFrom = g.laneTo === undefined ? targetX : g.visX; g.laneTo = targetX; g.laneT0 = now; }
      const laneK = Math.min(1, (now - g.laneT0) / (reduce ? 120 : 200));
      const laneE = laneK < 0.5 ? 4 * laneK * laneK * laneK : 1 - Math.pow(-2 * laneK + 2, 3) / 2;
      g.visX = g.laneFrom + (g.laneTo - g.laneFrom) * laneE;
      // Side clip: a short push toward the obstacle and back (the engine already put you back).
      if (g.bump) {
        const bk = (now - g.bump.at) / 280;
        if (bk >= 1) g.bump = null;
        else g.visX += g.bump.dir * art.laneW * (reduce ? 0.12 : 0.32) * Math.sin(Math.PI * bk);
      }
      g.lean = laneK < 1 && !reduce ? -Math.sign(g.laneTo - g.laneFrom) * 0.16 * Math.sin(Math.PI * laneK) : 0;
      // Whose run the camera follows: yours; or after your run, the leader still running.
      let focusZ = zr;
      let focusX = g.visX;
      const serverTick = Math.floor(((Date.now() + (skewRef.current || 0) - vv.runAt) * TICK_HZ) / 1000);
      const ghostT = g.phase === 'run' ? s.t : Math.max(0, serverTick);
      const runners = [];
      let leader = null;
      for (const id of vv.players) {
        if (id === me && isPlayerRef) continue;
        const run = vv.runs[id];
        if (!run) continue;
        const p = byIdRef.current[id];
        // Other runners: from their last verified checkpoint the same engine plays on to now (an
        // assumed careful runner), so they jump, slide and change lane at the obstacles instead of
        // gliding through them; the next checkpoint corrects it.
        const gh = ghostAt(g, id, run, ghostT, now);
        runners.push({ id, z: gh.z, x: gh.x, y: gh.y, pose: gh.pose, trick: gh.trick, trickU: gh.trickU, frame: Math.floor(gh.z / 0.9) % 4, ghost: true, color: p?.color || null, label: shownName(p?.name, '?') });
        if (!run.end && !run.left && (!leader || gh.z > leader.z)) leader = runners[runners.length - 1];
      }
      if ((g.phase === 'watch' || (g.phase === 'over' && now - g.endedAt > 2500)) && leader) { focusZ = leader.z; focusX = leader.x; }
      g.camX += (focusX * 0.5 - g.camX) * Math.min(1, (dt / 1000) * (reduce ? 4 : 6));
      // In the caught scene the runner is drawn hanging from the bagwaan's hand instead.
      if ((isPlayerRef || demo) && !(g.phase === 'caught' && !isDadi)) {
        let y = 0;
        let pose = s.a;
        if (s.kt > 0) {
          const kd = (s.kd && s.kd[3]) || 360;
          y = 2.0 * Math.min(1, (kd - s.kt) / 30, s.kt / 45);
          pose = 4;
        } else {
          if (s.a === POSE.JUMP) { const p = s.at / JUMP_T; y = 4 * p * (1 - p) * (s.ch > 0 ? 2.0 : 1.4); }
          if (s.sl > 0) pose = 5;
          else if (s.rd > 0) pose = 3;
        }
        // Cycle tricks (drawn by the art): 1 a roll in the air on a jump, 2 a lean low to one side on
        // a slide; trickU is the progress 0..1.
        const trick = s.rd > 0 && s.kt === 0 && (s.a === POSE.JUMP || s.a === POSE.SLIDE) ? (s.a === POSE.JUMP ? 1 : 2) : 0;
        const trickU = s.a === POSE.JUMP ? s.at / JUMP_T : s.a === POSE.SLIDE ? s.at / SLIDE_T : 0;
        const slip = s.sl > 0 ? 1 - s.sl / SLIP_T : 0;
        runners.push({
          id: me, z: zr, x: g.visX, y, pose, frame: Math.floor(zr / (pose === 3 ? 0.6 : 0.9)) % 4, ghost: false,
          shield: s.s > 0, blink: (s.iv > 0 || s.su > 0) && Math.floor(now / 90) % 2 === 0,
          look, lookKey: look ? look.char + '.' + look.outfit : '', lite,
          slip, tilt: slip && !reduce ? -0.22 * Math.sin(Math.PI * slip) : (g.lean || 0),
          mud: g.mud && zr < g.mud.until ? g.mud : null,
          trick, trickU, reduce,
        });
      }
      // Bend ahead (Pahadi Dash): the trail beyond it curves away; after a turn it straightens.
      let bend = null;
      let pan = 0;
      if (cfg.gen.turns) {
        // The next bend ahead of whoever the camera follows.
        const fz = focusZ * 1000;
        let ti = s.ti;
        if (focusZ !== zr) { ti = 0; while (ti < tr.turns.length && tr.turns[ti].z <= fz) ti++; }
        const T = tr.turns[ti];
        if (T) bend = { dz: T.z / 1000 - (focusZ - art.camBack), dir: T.dir, k: art.bendK || 0.5 };
        const since = now - g.turnAnim;
        if (g.turnAnim && since < 380) pan = -g.turnDir * 0.35 * (1 - since / 380) * (reduce ? 0.3 : 1);
      }
      let shakeX = 0;
      let shakeY = 0;
      if (g.shake) {
        const e = (now - g.shakeT) / 420;
        if (e >= 1) g.shake = 0;
        else { const amp = 9 * g.shake * (1 - e); shakeX = Math.sin(now / 21) * amp; shakeY = Math.cos(now / 27) * amp * 0.6; }
      }
      // The layer over the scene: the bagwaan, the magnet pull, the caught scene.
      const chaser = cfg.chaser && (isPlayerRef || demo) && focusZ === zr;
      if (chaser) {
        if (g.phase === 'run' && !g.chase.t0) g.chase.t0 = now;
        chaseGap(g.chase, s, g.phase === 'run' && !g.paused && s.al, now, dt, reduce || lite);
      }
      const pv = g.pv || (g.pv = {});
      pv.now = now; pv.x = g.visX; pv.z = zr; pv.camZ = focusZ - art.camBack; pv.mag = s.al ? s.m : 0;
      pv.chaser = chaser && g.phase !== 'caught' && g.phase !== 'over' && g.phase !== 'down';
      pv.intro = g.phase === 'ready' || g.phase === 'countdown';
      try {
        renderer.draw({
          camZ: focusZ - art.camBack, camX: g.camX, tr, cfg, runners, collected: g.collected, t: now, lite, bend, pan, shakeX, shakeY,
          theme, seed: v0.seed >>> 0, debug,
          sky: (isPlayerRef || demo) && s.kt > 0 ? s : null,
          letter: letters.length ? letters[(firstMissing + s.lt) % letters.length] : '',
          hit: g.hitId >= 0 && (g.phase === 'over' || g.phase === 'down' || g.phase === 'caught') ? { id: g.hitId } : null,
          clear: (isPlayerRef || demo) && s.cz ? clearSpan(s) : null,
          post: (isPlayerRef || demo) ? post : null,
          fade: g.phase === 'caught' && g.caught ? g.caught.fade : null,
        });
      } catch (err) {
        // A drawing bug must never stop the run itself; report it once.
        if (!g.drawErr) { g.drawErr = true; console.error('[runner] draw failed:', err); }
      }

      // HUD at ~10 Hz.
      if (now - g.hudAt > 100) {
        g.hudAt = now;
        const h = hud.current;
        if (h.dist) h.dist.textContent = String(metres(s.z));
        if (h.coins) h.coins.textContent = String(s.c);
        if (h.dia) { const n = s.dm | 0; h.dia.hidden = !(n > 0); if (n > 0) h.diaN.textContent = String(n); }
        if (h.time) h.time.textContent = vv.endsAt ? fmt(vv.endsAt - (Date.now() + (skewRef.current || 0))) : '';
        for (const [k, , field, ki] of CHIPS) {
          const el = h[k];
          if (!el) continue;
          const left = s[field] || 0;
          const total = ki < 0 ? SHIELD_T : (s.kd && s.kd[ki]) || 600;
          el.hidden = !(left > 0) || !isPlayerRef;
          if (left > 0) el.style.setProperty('--left', String(Math.min(1, left / total)));
        }
        if (h.ride) {
          const full = s.rm >= RIDE_FULL && !s.rd && s.al;
          h.ride.style.setProperty('--fill', String(Math.min(1, s.rm / RIDE_FULL)));
          h.ride.classList.toggle('is-ready', full);
          h.ride.disabled = !full;
        }
        // A passing train sounds its horn as it comes into view (Gali Runner).
        if (art.trainAt && !demo && g.phase === 'run') {
          let on = false;
          try { on = Boolean(art.trainAt(focusZ - art.camBack, now, v0.seed >>> 0)); } catch { on = false; }
          if (on && !g.lastTrain) playAmbient('horn');
          g.lastTrain = on;
        }
        if (h.bar && multi) {
          let maxM = 50;
          const pos = {};
          for (const id of vv.players) {
            const run = vv.runs[id];
            const z = id === me && isPlayerRef ? s.z : ghostZ(cfg, run, ghostT);
            pos[id] = z / 1000;
            if (pos[id] > maxM) maxM = pos[id];
          }
          for (const id of vv.players) {
            const el = h['m_' + id];
            if (el) el.style.setProperty('--p', String(Math.min(1, pos[id] / (maxM * 1.05))));
          }
        }
      }
      const work = performance.now() - w0;
      if (g.perf) { g.perf.work.push(work); if (g.perf.work.length > 4000) g.perf.work.shift(); }
      // Slow device: after a short look, drop to the light drawing mode (1x pixels, fewer layers)
      // so the run stays smooth and the battery lasts. Never switches back during a run.
      if (!lite && g.phase === 'run' && !g.paused) {
        g.workEma = g.workEma === undefined ? work : g.workEma * 0.95 + work * 0.05;
        g.workN = (g.workN || 0) + 1;
        if (g.workN > 90 && g.workEma > 9) { lite = true; resize(); }
      }
    };
    raf = requestAnimationFrame(frame);
    const stopAmbient = demo ? () => {} : startAmbient(art.ambientFor ? art.ambientFor(theme) : [], () => g.phase === 'run' && !g.paused && document.visibilityState === 'visible');

    // Pause when the tab is hidden; resume with a tap.
    const onVis = () => {
      if (document.visibilityState === 'hidden' && g.phase === 'run' && !demo && g.sim.al) {
        g.paused = true;
        setPh('paused');
        cut();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      cancelAnimationFrame(raf);
      stopAmbient();
      document.removeEventListener('visibilitychange', onVis);
      if (ro) ro.disconnect(); else window.removeEventListener('resize', resize);
      // Leaving the board mid-run: hand in what was run so far.
      if (!demo && g.sim.t > g.lastCut && g.sim.al === 1) {
        cut();
        const o = g.outbox.find((x) => !x.sentAt);
        if (o && !disabledRef.current) { try { moveRef.current?.(o.move); } catch { /* ignore */ } }
      }
      G.current = null;
    };
  }, [cfg, art, me, sound, multi, world]); // eslint-disable-line react-hooks/exhaustive-deps

  const resume = useCallback(() => {
    const g = G.current;
    if (!g) return;
    g.paused = false;
    g.last = performance.now();
    g.acc = 0;
    g.phase = 'run';
    setPhase('run');
  }, []);
  const pause = useCallback(() => {
    const g = G.current;
    if (!g || g.demo) return;
    if (g.phase === 'countdown') { g.hold = true; return; }
    if (g.phase !== 'run') return;
    g.paused = true;
    g.phase = 'paused';
    setPhase('paused');
  }, []);

  // ---- input --------------------------------------------------------------------------------
  useEffect(() => {
    const keys = { ArrowLeft: ACT.L, ArrowRight: ACT.R, ArrowUp: ACT.U, ArrowDown: ACT.D, a: ACT.L, d: ACT.R, w: ACT.U, s: ACT.D, A: ACT.L, D: ACT.R, W: ACT.U, S: ACT.D, ' ': ACT.U, Enter: ACT.C };
    const onKey = (e) => {
      const tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON' || e.ctrlKey || e.metaKey || e.altKey) return;
      if (sheetRef.current) return;
      const g0 = G.current;
      if (g0 && g0.phase === 'ready' && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); g0.begin(); return; }
      if (g0 && g0.phase === 'caught' && (e.key === ' ' || e.key === 'Enter' || e.key === 'Escape')) { e.preventDefault(); g0.skipCaught(); return; }
      if (e.key === 'p' || e.key === 'P') {
        const g = G.current;
        if (g && g.phase === 'run' && solo) { pause(); e.preventDefault(); }
        return;
      }
      const a = keys[e.key];
      if (a === undefined) return;
      const g = G.current;
      if (!g || g.phase !== 'run') return;
      e.preventDefault();
      if (!e.repeat) queueAct(a);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [queueAct, pause, solo]);

  const sheetRef = useRef(null);
  sheetRef.current = sheet;
  // Full-screen layer (play/immersive.js) pauses and resumes the run with these events.
  useEffect(() => {
    const stop = () => { const g = G.current; if (!g) return; g.hold = true; setHeld(true); pause(); };
    const go = () => { const g = G.current; if (!g) return; g.hold = false; setHeld(false); if (g.phase === 'paused') resume(); };
    window.addEventListener('khelo:pause', stop);
    window.addEventListener('khelo:resume', go);
    return () => { window.removeEventListener('khelo:pause', stop); window.removeEventListener('khelo:resume', go); };
  }, [pause, resume]);

  const swipe = useRef(null);
  const lastTap = useRef({ at: 0, x: 0, y: 0 });
  const onDown = (e) => {
    if (e.button > 0) return;
    if (e.target && e.target.closest && e.target.closest('button, select, a, [role="dialog"]')) return;
    const g = G.current;
    if (g && g.phase === 'ready') { g.begin(); return; }
    if (g && g.phase === 'caught') { g.skipCaught(); return; }
    swipe.current = { x: e.clientX, y: e.clientY, id: e.pointerId, done: false };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
  };
  const onMoveP = (e) => {
    const s = swipe.current;
    if (!s || s.done || s.id !== e.pointerId) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_PX) return;
    s.done = true;
    queueAct(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? ACT.R : ACT.L) : (dy > 0 ? ACT.D : ACT.U));
  };
  // A tap that is not a swipe; two within DOUBLE_TAP_MS close together start a ride.
  const onUp = (e) => {
    const s = swipe.current;
    if (!s || s.id !== e.pointerId) return;
    swipe.current = null;
    if (s.done || Math.hypot(e.clientX - s.x, e.clientY - s.y) > TAP_SLOP_PX) return;
    const now = performance.now();
    const p = lastTap.current;
    if (now - p.at < DOUBLE_TAP_MS && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 60) {
      lastTap.current = { at: 0, x: 0, y: 0 };
      queueAct(ACT.C);
    } else lastTap.current = { at: now, x: e.clientX, y: e.clientY };
  };

  // ---- HUD ------------------------------------------------------------------------------------
  const setRef = (k) => (el) => { hud.current[k] = el; };
  const ranking = useMemo(() => view.players.slice().sort((a, b) => (view.runs[b].sim.z - view.runs[a].sim.z) || (view.runs[b].sim.c - view.runs[a].sim.c)), [view]);
  const best = isPlayer ? readBest(cfg.id, view.opts.track, view.day) : 0;
  const endText = (e, kind) => {
    if (e === 'time') return t.endTime;
    if (e === 'fell') return t.endFell;
    if (e === 'caught') return t.endCaught;
    return (kind && t.hit && t.hit[kind]) || t.endCrash;
  };
  let banner = null;
  if (view.over && multi) {
    const w = view.winners;
    const nm = (id) => (byId[id] ? byId[id].name : '');
    banner = <b>{w.length !== 1 ? t.draw : w[0] === me ? t.won : fill(t.lost, { name: nm(w[0]) })}</b>;
  }

  return (
    <div className={`rn-root rn-${cfg.id}`}>
      <div
        className="rn-stage"
        ref={stageRef}
        role="application"
        aria-label={t.board}
        onPointerDown={onDown}
        onPointerMove={onMoveP}
        onPointerUp={onUp}
        onPointerCancel={() => { swipe.current = null; }}
        onDragStart={(e) => e.preventDefault()}
        onContextMenu={(e) => e.preventDefault()}
      >
        <canvas ref={canvasRef} className="rn-canvas" aria-hidden="true" />

        <div className="rn-hud">
          <div className="rn-stats">
            <div className="rn-dist"><b ref={setRef('dist')} className="rn-num">0</b><span>{t.metres}</span></div>
            <div className="rn-coins" aria-label={t.coins}><i className="rn-coin" aria-hidden="true" /><b ref={setRef('coins')} className="rn-num">0</b></div>
            {cfg.diamonds ? <div ref={setRef('dia')} className="rn-coins rn-dia" aria-label={t.diamond} hidden><RunnerIcon name="diamond" size={22} /><b ref={setRef('diaN')} className="rn-num">0</b></div> : null}
            <div className="rn-pu">
              {CHIPS.map(([k, icon]) => {
                const name = icon === 'ride' ? rideIcon : icon === 'glide' ? glideIcon : icon;
                const label = icon === 'ride' ? t.ride : icon === 'glide' ? t.kite : t[icon];
                return (
                  <span key={k} ref={setRef(k)} className="rn-chip" role="img" aria-label={label} title={label} hidden>
                    <RunnerIcon name={name} size={26} />
                  </span>
                );
              })}
            </div>
          </div>
          <div className="rn-right">
            {view.endsAt ? <span ref={setRef('time')} className="rn-time rn-num" role="timer" aria-label={t.timeLeft} /> : null}
            {view.opts.track === 'daily' ? <span className="rn-tag">{t.daily}</span> : null}
            {isPlayer && best > 0 ? <span className="rn-best">{fill(t.bestShort, { m: best })}</span> : null}
            {solo && isPlayer && phase === 'run' ? (
              <button type="button" className="rn-btn rn-pause" onClick={pause} aria-label={t.pause}>
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor" /><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor" /></svg>
              </button>
            ) : null}
          </div>
        </div>

        {cfg.ride && isPlayer && (phase === 'run' || phase === 'paused') ? (
          <button
            type="button"
            ref={setRef('ride')}
            className="rn-ride"
            onClick={() => queueAct(ACT.C)}
            aria-label={`${t.rideMeter}: ${t.rideReadyKey}`}
            title={t.rideReadyKey}
            disabled
          >
            <RunnerIcon name={rideIcon} size={30} />
          </button>
        ) : null}

        {toast ? <div className="rn-toast" role="status" aria-live="polite">{toast}</div> : null}

        {multi ? (
          <div className="rn-bar" ref={setRef('bar')} aria-hidden="true">
            {view.players.map((id) => (
              <i key={id} ref={setRef('m_' + id)} className={`rn-mark${id === me ? ' is-me' : ''}${view.runs[id].end ? ' is-done' : ''}`} style={{ '--pc': byId[id]?.color || 'var(--ink)' }} />
            ))}
          </div>
        ) : null}

        {phase === 'ready' ? (
          <div className="rn-over rn-ready">
            <div className="rn-card">
              <b>{t.tapStart}</b>
              <span>{t.swipeHint}</span>
              <small>{t.rideReadyKey}</small>
              <div className="rn-actions">
                <button type="button" className="btn btn-ghost rn-act" onClick={() => setSheet('tasks')}><RunnerIcon name="tasks" size={22} /><span>{t.tasks}</span></button>
                <button type="button" className="btn btn-ghost rn-act" onClick={() => setSheet('shop')}><RunnerIcon name="characters" size={22} /><span>{t.looks}</span></button>
                <button type="button" className="btn btn-ghost rn-act" onClick={() => setSheet('shop')}><RunnerIcon name="shop" size={22} /><span>{t.shop}</span></button>
                <button type="button" className="btn btn-ghost rn-act" onClick={() => setSheet('board')}><RunnerIcon name="leaderboard" size={22} /><span>{t.leaders}</span></button>
              </div>
              <label className="rn-world">
                <RunnerIcon name="festival" size={22} />
                <span>{t.world}</span>
                <select value={world} onChange={(e) => { saveOverride(cfg.id, e.target.value); setWorld(e.target.value); }}>
                  <option value="">{t.worldAuto}</option>
                  {(art.themes || []).map((th) => <option key={th} value={th}>{(t.themes && t.themes[th]) || th}</option>)}
                </select>
              </label>
              <button type="button" className="btn btn-accent rn-go" onClick={() => G.current?.begin()}>{t.tapStart}</button>
            </div>
          </div>
        ) : null}
        {phase === 'down' ? (
          <div className="rn-over">
            <div className="rn-card">
              <b>{save && save.cost ? t.saveQ : t.reviveQ}</b>
              {save && save.cost ? <span><RunnerIcon name="diamond" size={22} /> {fill(t.saveHave, { n: save.have })}</span> : null}
              {!save || save.token ? <span><RunnerIcon name="revive" size={22} /> {fill(t.reviveLeft, { n: tokens })}</span> : null}
              <i className="rn-drain" style={{ '--ms': `${DOWN_MS}ms` }} aria-hidden="true" />
              <div className="rn-actions">
                {save && save.cost ? (
                  <button type="button" className="btn btn-accent rn-go" onClick={() => G.current?.doRevive(true, 'diamond')}><RunnerIcon name="diamond" size={22} /><span>{save.cost === 1 ? t.saveBtn1 : fill(t.saveBtn, { n: save.cost })}</span></button>
                ) : null}
                {!save || save.token ? (
                  <button type="button" className={`btn ${save && save.cost ? 'btn-secondary' : 'btn-accent'} rn-go`} onClick={() => G.current?.doRevive(true)}><RunnerIcon name="revive" size={22} /><span>{t.reviveBtn}</span></button>
                ) : null}
                <button type="button" className="btn btn-ghost rn-go" onClick={() => G.current?.doRevive(false)}>{t.reviveNo}</button>
              </div>
            </div>
          </div>
        ) : null}
        {phase === 'countdown' ? (
          <div className="rn-over rn-count" aria-live="polite"><b key={count}>{count}</b><span>{t.swipeHint}</span></div>
        ) : null}
        {phase === 'paused' && !held ? (
          <div className="rn-over">
            <div className="rn-card">
              <b>{t.paused}</b>
              <span>{multi ? t.pausedMulti : t.pausedSolo}</span>
              <button type="button" className="btn btn-accent rn-go" onClick={resume}>{t.resume}</button>
            </div>
          </div>
        ) : null}
        {phase === 'over' || (phase === 'watch' && view.over) ? (
          <div className="rn-over rn-end">
            <div className="rn-card">
              {endInfo ? (
                <>
                  <b>{endText(endInfo.e, endInfo.kind)}</b>
                  {endInfo.e === 'caught' ? <span className="rn-how">{t.caughtHow}</span> : null}
                  {endInfo.e !== 'time' && endInfo.e !== 'caught' && endInfo.kind && t.names && t.names[endInfo.kind] ? (
                    <span className="rn-how">{t.names[endInfo.kind]}: {t.howTo[endInfo.kind]}</span>
                  ) : null}
                  <span className="rn-big rn-num">{fill(t.ranM, { m: endInfo.m })}</span>
                  <span>{fill(t.coinsN, { n: endInfo.c })}</span>
                  {endInfo.newBest ? <span className="rn-new">{t.newBest}</span> : endInfo.best ? <span>{fill(t.bestShort, { m: endInfo.best })}</span> : null}
                </>
              ) : null}
              {banner}
              {multi ? (
                <ol className="rn-rank">
                  {ranking.map((id) => (
                    <li key={id} className={id === me ? 'is-me' : ''} style={{ '--pc': byId[id]?.color || 'var(--ink)' }}>
                      <span className="rn-rank-name">{shownName(byId[id]?.name, id === me ? t.you : '?')}</span>
                      <span className="rn-num">{fill(t.mShort, { m: view.runs[id].m })}</span>
                      <small>{view.runs[id].left ? t.leftShort : view.runs[id].end ? '' : t.running}</small>
                    </li>
                  ))}
                </ol>
              ) : null}
              {multi && !view.over ? <small>{t.watchOthers}</small> : null}
              {endInfo ? <ShareCard gameId={cfg.id} resultKey="run" vars={{ m: Math.round(endInfo.m).toLocaleString('en-IN') }} /> : null}
              {endInfo && endInfo.rewards ? <RunEndRewards rewards={endInfo.rewards} lang={lang} /> : null}
              {isPlayer ? (
                <div className="rn-actions">
                  <button type="button" className="btn btn-ghost rn-act" onClick={() => setSheet('tasks')}><RunnerIcon name="tasks" size={22} /><span>{t.tasks}</span></button>
                  <button type="button" className="btn btn-ghost rn-act" onClick={() => setSheet('shop')}><RunnerIcon name="shop" size={22} /><span>{t.shop}</span></button>
                  <button type="button" className="btn btn-ghost rn-act" onClick={() => setSheet('board')}><RunnerIcon name="leaderboard" size={22} /><span>{t.leaders}</span></button>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
        {phase === 'watch' && !view.over ? <div className="rn-watch">{t.watching}</div> : null}
        {phase === 'caught' ? <div className="rn-watch rn-skip" aria-live="polite">{t.skipTap}</div> : null}
      </div>
      <RunnerSheets open={Boolean(sheet)} tab={sheet || 'tasks'} onClose={() => setSheet(null)} gameId={cfg.id} lang={lang} multiplayer={multi} />
    </div>
  );
}
