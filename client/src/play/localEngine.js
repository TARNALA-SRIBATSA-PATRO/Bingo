// Offline bot games: the same rules module and bot the server uses, run on this device. Produces
// the same frames as server/gameRooms.js so the room screen does not care where a game runs.
// Every module call is guarded: a throw ends the game with errorCode 'game-error'.
import { UNDO_DEPTH } from '../../../games/undoable.js';

export function clientRng() {
  try {
    const a = new Uint32Array(2);
    crypto.getRandomValues(a);
    return (a[0] * 2 ** 21 + (a[1] >>> 11)) / 2 ** 53;
  } catch {
    return Math.random();
  }
}

const BOT_THINK_MIN = 150;
const BOT_THINK_MAX = 6000;

// players: [{ id, name, color, isBot, difficulty }], me: the human's id.
// botObserve / botForget: optional, for bots that remember between turns (see games/README.md).
// worker: optional (play/botWorkerClient.js) — bots then think off the main thread; the module's
// own botMove stays as the fallback when the worker cannot load the bot.
export function createLocalRoom({ gameId, rules, botMove, botObserve, botForget, players, me, options, worker = null, undo = false, restore = null, setupRng = null }) {
  let remote = worker;
  const listeners = new Set();
  let state = null;
  let status = 'playing';
  let seq = 0;
  let round = 0;
  let result = null;
  let errorCode = null;
  let deadlineAt = null;
  let deadlineTimer = null;
  const botTimers = new Map();
  let order = players.slice();
  const wins = Object.fromEntries(players.map(p => [p.id, 0]));
  let startedAt = Date.now();
  let destroyed = false;
  let burst = { at: 0, n: 0 };
  // Undo (games/undoable.js): the states from before each of my moves; the latest goes back.
  let history = [];

  const ctx = () => ({ rng: clientRng, now: Date.now() });

  function fail(label, err) {
    console.error(`[local ${gameId}] ${label} failed:`, err);
    clearTimers();
    errorCode = 'game-error';
    result = { winners: [], draw: true, scores: {}, reason: 'error' };
    status = 'finished';
    state = null;
    emit();
  }

  function guard(label, fn) {
    try { return { ok: true, value: fn() }; } catch (err) { fail(label, err); return { ok: false }; }
  }

  function clearTimers() {
    clearTimeout(deadlineTimer);
    deadlineTimer = null;
    for (const t of botTimers.values()) { t.cancelled = true; clearTimeout(t.timer); }
    botTimers.clear();
  }

  function actors() {
    if (status !== 'playing' || !state) return [];
    const r = guard('actors', () => rules.actors(state));
    return r.ok && Array.isArray(r.value) ? r.value : [];
  }

  // The actors as this player may see them: while who moves is secret (privateActors, e.g. Mafia
  // at night) only whether it is you.
  function shownActors() {
    const list = actors();
    if (typeof rules.privateActors !== 'function' || !state) return list;
    const r = guard('privateActors', () => rules.privateActors(state));
    if (!r.ok || !r.value) return list;
    return list.includes(me) ? [me] : [];
  }

  function frame() {
    let view = null;
    if (state) {
      const r = guard('view', () => rules.view(state, me));
      if (!r.ok) return null;
      view = r.value;
    }
    return {
      code: 'LOCAL',
      gameId,
      status,
      mode: 'bot',
      options,
      hostId: me,
      round,
      seq,
      minPlayers: rules.minPlayers,
      maxPlayers: rules.maxPlayers,
      canBot: true,
      players: order.map(p => ({ id: p.id, name: p.name, color: p.color, isBot: p.isBot, connected: true, wins: wins[p.id] || 0, difficulty: p.difficulty })),
      actors: shownActors(),
      deadline: deadlineAt,
      serverNow: Date.now(),
      receivedAt: Date.now(),
      result,
      rematch: [],
      errorCode,
      canUndo: undo && status === 'playing' && history.length > 0,
      you: me,
      view,
      startedAt
    };
  }

  function emit() {
    if (destroyed) return;
    const f = frame();
    if (!f) return;
    for (const fn of listeners) fn(f);
  }

  function start({ deal } = {}) {
    clearTimers();
    // setupRng: a seeded deal (the daily challenge).
    const args = { players: order.map(p => p.id), options, rng: setupRng ? setupRng() : clientRng, now: Date.now(), previous: state };
    // A chosen deal number (solitaire "replay this deal"), for rules that offer setupDeal.
    const r = guard('setup', () => (deal && rules.setupDeal ? rules.setupDeal({ ...args, deal }) : rules.setup(args)));
    if (!r.ok) return;
    round += 1;
    status = 'playing';
    result = null;
    errorCode = null;
    startedAt = Date.now();
    history = [];
    commit(r.value);
  }

  function commit(next) {
    if (status !== 'playing' || destroyed) return;
    state = next;
    seq += 1;
    if (typeof botObserve === 'function') {
      for (const bot of order) {
        if (!bot.isBot) continue;
        const v = guard('view', () => rules.view(state, bot.id));
        if (!v.ok) return;
        if (remote) { remote.observe(v.value, bot.id); continue; }
        try { botObserve(v.value, bot.id); } catch (err) { console.warn(`[local ${gameId}] botObserve failed:`, err); }
      }
    }
    const r = guard('result', () => rules.result(state));
    if (!r.ok) return;
    if (r.value) { finish(r.value); return; }
    armDeadline();
    if (status !== 'playing') return;
    emit();
    scheduleBots();
  }

  function finish(res) {
    clearTimers();
    const ids = new Set(order.map(p => p.id));
    const winners = Array.isArray(res.winners) ? res.winners.filter(id => ids.has(id)) : [];
    const draw = Boolean(res.draw) || (winners.length === 0 && order.length > 1);
    result = { winners, draw, scores: res.scores && typeof res.scores === 'object' ? res.scores : {}, reason: res.reason };
    status = 'finished';
    deadlineAt = null;
    if (!draw) for (const id of winners) wins[id] = (wins[id] || 0) + 1;
    emit();
  }

  function armDeadline() {
    clearTimeout(deadlineTimer);
    deadlineTimer = null;
    deadlineAt = null;
    if (typeof rules.deadline !== 'function' || typeof rules.onDeadline !== 'function') return;
    const r = guard('deadline', () => rules.deadline(state));
    if (!r.ok || typeof r.value !== 'number' || !Number.isFinite(r.value)) return;
    deadlineAt = r.value;
    const delay = Math.min(Math.max(0, r.value - Date.now()), 24 * 3600 * 1000);
    deadlineTimer = setTimeout(() => {
      deadlineTimer = null;
      if (status !== 'playing') return;
      const now = Date.now();
      if (now - burst.at > 1000) burst = { at: now, n: 0 };
      if (++burst.n > 40) { fail('onDeadline', new Error('deadline loop')); return; }
      const n = guard('onDeadline', () => rules.onDeadline(state, ctx()));
      if (n.ok) commit(n.value);
    }, delay + 5);
  }

  function clearBot(id) {
    const t = botTimers.get(id);
    if (t) { t.cancelled = true; clearTimeout(t.timer); }
    botTimers.delete(id);
  }

  // The bot's answer arrived (from the worker or the main thread): wait out the rest of its
  // human-like thinking time, then play it if it is still valid.
  function playLater(bot, entry, out, seqAt) {
    if (entry.cancelled || status !== 'playing' || destroyed) return;
    // No move (null) means the bot waits for the deadline.
    if (!out || typeof out !== 'object' || out.move === null || out.move === undefined) {
      if (botTimers.get(bot.id) === entry) botTimers.delete(bot.id);
      return;
    }
    const think = Math.min(BOT_THINK_MAX, Math.max(BOT_THINK_MIN, Number(out.thinkMs) || 800));
    const move = out.move;
    entry.timer = setTimeout(() => {
      if (botTimers.get(bot.id) === entry) botTimers.delete(bot.id);
      if (entry.cancelled || status !== 'playing' || destroyed) return;
      const err = guard('validate', () => rules.validate(state, bot.id, move));
      if (!err.ok) return;
      if (err.value) {
        if (seq !== seqAt) { scheduleBots(); return; }
        fail('botMove', new Error(`bot move refused: ${err.value}`));
        return;
      }
      const n = guard('apply', () => rules.apply(state, bot.id, move, ctx()));
      if (n.ok) commit(n.value);
    }, Math.max(0, think - (Date.now() - entry.at)));
  }

  function scheduleBots() {
    if (!botMove || status !== 'playing') return;
    const list = actors();
    if (status !== 'playing') return;
    for (const bot of order) {
      if (!bot.isBot) continue;
      if (!list.includes(bot.id)) { clearBot(bot.id); continue; }
      if (botTimers.has(bot.id)) continue;
      const v = guard('view', () => rules.view(state, bot.id));
      if (!v.ok) return;
      const entry = { timer: null, cancelled: false, at: Date.now() };
      botTimers.set(bot.id, entry);
      const seqAt = seq;
      const local = () => {
        const out = guard('botMove', () => botMove(v.value, bot.id, bot.difficulty || 'medium', clientRng));
        if (out.ok) playLater(bot, entry, out.value, seqAt);
      };
      if (!remote) { local(); continue; }
      remote.move(v.value, bot.id, bot.difficulty || 'medium').then(
        out => playLater(bot, entry, out, seqAt),
        err => {
          if (entry.cancelled || status !== 'playing' || destroyed) return;
          if (err?.load) { remote = null; local(); return; } // worker unavailable: think here instead
          fail('botMove', err);
        }
      );
    }
  }

  return {
    subscribe(fn) {
      listeners.add(fn);
      const f = frame();
      if (f) fn(f);
      return () => listeners.delete(fn);
    },
    start,
    // Same answer shape as the server's g:move ack.
    move(move) {
      if (status !== 'playing') return { success: false, code: 'not-playing' };
      const err = guard('validate', () => rules.validate(state, me, move));
      if (!err.ok) return { success: false, code: 'game-error' };
      if (err.value) return { success: false, code: String(err.value) };
      const n = guard('apply', () => rules.apply(state, me, move, ctx()));
      if (!n.ok) return { success: false, code: 'game-error' };
      if (undo) {
        history.push(state);
        if (history.length > UNDO_DEPTH) history.shift();
      }
      commit(n.value);
      return { success: true };
    },
    // Back to before my last move, which also takes back the bots' replies to it.
    undo() {
      if (!undo || status !== 'playing' || !history.length) return { success: false, code: 'no-undo' };
      const back = history.pop();
      for (const t of botTimers.values()) { t.cancelled = true; clearTimeout(t.timer); }
      botTimers.clear();
      commit(back);
      return { success: true };
    },
    rematch() {
      if (status !== 'finished') return;
      // The table turns: whoever went first goes last.
      order = [...order.slice(1), order[0]];
      start();
    },
    // Leave this game and deal again (the same deal number when `deal` is given).
    restart(extra) {
      if (status === 'playing' || status === 'finished') start(extra);
    },
    isPlaying: () => status === 'playing',
    // Plain JSON of the game so far, kept by the room screen so a reload continues it (null while
    // nothing is running).
    snapshot() {
      if (status !== 'playing' || !state || destroyed) return null;
      return { v: 1, gameId, state, seq, round, order, wins, startedAt };
    },
    // Continue the `restore` snapshot: true when it fits these rules and players, else false
    // (then call start()).
    resume() {
      const r = restore;
      if (!r || r.v !== 1 || r.gameId !== gameId || !r.state || !Array.isArray(r.order)) return false;
      const ids = new Set(players.map(p => p.id));
      if (r.order.length !== players.length || !r.order.every(p => p && ids.has(p.id))) return false;
      try {
        rules.view(r.state, me);
        if (!Array.isArray(rules.actors(r.state))) return false;
      } catch { return false; }
      order = r.order;
      for (const [k, v] of Object.entries(r.wins || {})) if (ids.has(k)) wins[k] = Number(v) || 0;
      round = Number(r.round) || 1;
      seq = Number(r.seq) || 0;
      startedAt = Number(r.startedAt) || Date.now();
      status = 'playing';
      commit(r.state);
      return true;
    },
    destroy() {
      destroyed = true;
      clearTimers();
      if (typeof botForget === 'function') {
        for (const bot of order) if (bot.isBot) { try { if (remote) remote.forget(bot.id); else botForget(bot.id); } catch {} }
      }
      listeners.clear();
    }
  };
}
