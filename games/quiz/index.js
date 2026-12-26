// Quiz Antakshari: a fast general-knowledge race for 2-6 players with a turn-passing twist.
//
// Every round shows one multiple-choice question to everyone at once. A correct answer scores 100
// plus a speed bonus of up to 50 (linear in the time used); a wrong answer or no answer scores 0
// and an answer cannot be changed. After the reveal the round winner (fastest correct answer)
// picks the next round's category from three offered, the "passing the turn" feel of antakshari.
// If nobody was right, or the winner left or is too slow, the first offered category is used.
//
// QUESTION BANKS AND CHEATING. A bank holds the answers, so an online match must never ship one
// to a client. There are two pools:
//   offline.json         ~120 questions, imported below, bundled into the client; used only by the
//                        default export, i.e. offline games against bots on the device.
//   server/online.json   the rest; loaded ONLY by server/rules.js, which the server registry loads.
//                        No client code may import anything under games/quiz/server/ (a test checks).
// createRules(bank) builds a rules object bound to one bank. The view carries the question text
// and the four options in the room's language, and the correct index only at reveal.
import OFFLINE from './offline.json' with { type: 'json' };

export const REVEAL_MS = 2500;
export const PICK_MS = 8000;
export const BASE_POINTS = 100;
export const MAX_BONUS = 50;
export const HISTORY_MATCHES = 3; // rematches in a room skip the questions of this many matches

const clone = (s) => JSON.parse(JSON.stringify(s));
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);

export function pointsFor(ms, timeLimitS) {
  const total = timeLimitS * 1000;
  const frac = Math.min(1, Math.max(0, ms / total));
  return BASE_POINTS + Math.round(MAX_BONUS * (1 - frac));
}

export function createRules(BANK) {
  const CATEGORIES = BANK.cats;
  const BY_ID = new Map(BANK.q.map((q) => [q.id, q]));
  const lookup = (id) => BY_ID.get(id) || null;
  const unused = (s, cat) => BANK.q.filter((q) => (cat === null || q.cat === cat) && !s.used.includes(q.id)
    && !s.past.some((ids) => ids.includes(q.id)));

  // Difficulty curve, as in TV and app quiz shows: easy questions open the match, the middle is
  // medium and the last fifth is hard. A category without that level falls back to the nearest one.
  function targetDiff(s) {
    const f = s.options.questions > 1 ? s.round / (s.options.questions - 1) : 0;
    return f < 0.4 ? 1 : f < 0.8 ? 2 : 3;
  }

  function pickQuestion(s, cat, rng) {
    const all = unused(s, cat);
    const t = targetDiff(s);
    for (const d of [t, t - 1, t + 1, t - 2, t + 2]) {
      const at = all.filter((q) => q.diff === d);
      if (at.length) return at[Math.floor(rng() * at.length)].id;
    }
    let pool = all;
    if (!pool.length) pool = unused(s, null);
    // Bank used up: forget the oldest match first, and only then repeat within this one.
    while (!pool.length && s.past.length) {
      s.past.shift();
      pool = unused(s, cat).length ? unused(s, cat) : unused(s, null);
    }
    if (!pool.length) { s.used = []; pool = unused(s, cat); }
    return pool[Math.floor(rng() * pool.length)].id;
  }

  function offerCategories(s, rng) {
    const left = CATEGORIES.filter((c) => c !== s.cat && unused(s, c).length);
    const bag = [...(left.length >= 3 ? left : CATEGORIES.filter((c) => c !== s.cat))];
    const out = [];
    while (out.length < 3 && bag.length) out.push(bag.splice(Math.floor(rng() * bag.length), 1)[0]);
    return out;
  }

  function startRound(s, cat, rng, now) {
    const id = pickQuestion(s, cat, rng);
    s.cat = lookup(id).cat; // differs only when the chosen category had nothing fresh left
    s.used.push(id);
    s.q = { id, answer: lookup(id).answer };
    s.phase = 'question';
    s.startedAt = now;
    s.endsAt = now + s.options.time * 1000;
    s.subs = {};
    s.offered = [];
    s.pickerId = null;
  }

  function allDone(s) { return s.active.every((id) => s.subs[id]); }

  function reveal(s, now) {
    let winnerId = null;
    let best = Infinity;
    for (const id of s.players) {
      const sub = s.subs[id];
      if (sub && sub.points > 0 && sub.ms < best) { best = sub.ms; winnerId = id; }
    }
    s.last = { round: s.round, id: s.q.id, cat: s.cat, answer: s.q.answer, winnerId, results: clone(s.subs) };
    s.phase = 'reveal';
    s.endsAt = now + REVEAL_MS;
  }

  function finish(s) { s.phase = 'over'; s.endsAt = null; s.offered = []; s.pickerId = null; }

  function questionView(s, id) {
    const b = lookup(id);
    const t = b[s.options.lang] || b.en;
    return { id, difficulty: b.diff, text: t.q, options: [...t.options] };
  }

  const rules = {
    lookup,
    categories: CATEGORIES,
    id: 'quiz',
    minPlayers: 2,
    maxPlayers: 6,
    options: {
      questions: { values: [10, 15, 20], default: 10 },
      lang: { values: ['en', 'hi'], default: 'en' },
      time: { values: [10, 15], default: 15 },
    },

    // `previous` is the last match's state in the same room, if any (server/gameRooms.js).
    // What a later match must not repeat, kept by the server for a new room with the same people
    // (a rematch invite): server/gameRooms.js passes it back to setup as `previous`.
    carry(state) { return { past: state.past || [], used: state.used || [] }; },
    setup({ players, options = {}, rng, now, previous = null }) {
      const o = {};
      for (const [k, spec] of Object.entries(rules.options)) {
        o[k] = spec.values.includes(options[k]) ? options[k] : spec.default;
      }
      const s = {
        players: [...players], active: [...players], options: o, round: 0,
        scores: Object.fromEntries(players.map((p) => [p, 0])),
        phase: 'question', cat: null, q: null, used: [], startedAt: 0, endsAt: null,
        subs: {}, offered: [], pickerId: null, last: null, forfeitWinner: null,
        past: [...(previous?.past || []), previous?.used || []].filter((ids) => ids.length).slice(-HISTORY_MATCHES),
      };
      const fresh = CATEGORIES.filter((c) => unused(s, c).length);
      const open = fresh.length ? fresh : CATEGORIES;
      startRound(s, open[Math.floor(rng() * open.length)], rng, now);
      return s;
    },

    view(state, playerId) {
      const s = state;
      const inQ = s.phase === 'question';
      const status = {};
      for (const id of s.players) {
        const sub = s.subs[id];
        if (!s.active.includes(id)) status[id] = 'left';
        else if (inQ) status[id] = sub ? 'answered' : 'thinking';
        else if (!sub) status[id] = 'missed';
        else status[id] = sub.points > 0 ? 'correct' : 'wrong';
      }
      const mineSub = playerId ? s.subs[playerId] : null;
      const shown = inQ ? s.q : (s.last ? { id: s.last.id } : null);
      const v = {
        game: 'quiz',
        phase: s.phase,
        round: s.round + 1,
        total: s.options.questions,
        timeLimit: s.options.time,
        lang: s.options.lang,
        players: [...s.players],
        active: [...s.active],
        scores: { ...s.scores },
        cat: inQ ? s.cat : (s.last ? s.last.cat : s.cat),
        q: shown ? questionView(s, shown.id) : null,
        startedAt: s.startedAt,
        deadline: s.endsAt,
        status,
        mine: mineSub ? { choice: mineSub.choice } : null,
        pickerId: s.phase === 'pick' ? s.pickerId : null,
        offered: s.phase === 'pick' ? [...s.offered] : [],
        reveal: null,
        result: null,
      };
      if (!inQ && s.last) {
        v.reveal = { round: s.last.round + 1, answer: s.last.answer, winnerId: s.last.winnerId, results: clone(s.last.results) };
      }
      if (s.phase === 'over') v.result = rules.result(s);
      return v;
    },

    // Fair play (platform hook, games/README.md): while a question is open nobody may type the
    // correct option in room chat, in the room's language or in English.
    chatSecrets(state, playerId) {
      if (state.phase !== 'question' || !state.q || !state.players.includes(playerId)) return [];
      const b = lookup(state.q.id);
      if (!b) return [];
      const out = [];
      for (const lang of [state.options.lang, 'en']) {
        const t = b[lang];
        const text = t && Array.isArray(t.options) ? t.options[state.q.answer] : null;
        if (typeof text === 'string' && text.trim() && !out.includes(text)) out.push(text);
      }
      return out;
    },

    actors(state) {
      if (state.phase === 'question') return state.active.filter((id) => !state.subs[id]);
      if (state.phase === 'pick') return [state.pickerId];
      return [];
    },

    validate(state, playerId, move) {
      if (state.phase === 'over') return 'game-over';
      if (!state.players.includes(playerId) || !state.active.includes(playerId)) return 'not-in-game';
      if (!move || typeof move !== 'object' || Array.isArray(move)) return 'bad-move';
      const keys = Object.keys(move).sort().join(',');
      if (move.type === 'answer') {
        if (keys !== 'choice,type') return 'bad-move';
        if (!isInt(move.choice) || move.choice < 0 || move.choice > 3) return 'bad-choice';
        if (state.phase !== 'question') return 'round-closed';
        if (state.subs[playerId]) return 'already-answered';
        return null;
      }
      if (move.type === 'pick-category') {
        if (keys !== 'id,type') return 'bad-move';
        if (typeof move.id !== 'string') return 'bad-category';
        if (state.phase !== 'pick') return 'not-picking';
        if (state.pickerId !== playerId) return 'not-your-turn';
        if (!state.offered.includes(move.id)) return 'bad-category';
        return null;
      }
      return 'bad-move';
    },

    apply(state, playerId, move, { rng, now }) {
      const s = clone(state);
      if (move.type === 'answer') {
        const ms = Math.max(0, now - s.startedAt);
        const ok = move.choice === s.q.answer;
        const points = ok ? pointsFor(ms, s.options.time) : 0;
        s.scores[playerId] += points;
        s.subs[playerId] = { choice: move.choice, points, ms };
        if (allDone(s)) reveal(s, now);
      } else {
        startRound(s, move.id, rng, now);
      }
      return s;
    },

    deadline(state) { return state.phase === 'over' ? null : state.endsAt; },

    onDeadline(state, { rng, now }) {
      const s = clone(state);
      if (s.phase === 'question') {
        reveal(s, now);
      } else if (s.phase === 'reveal') {
        if (s.round + 1 >= s.options.questions) { finish(s); return s; }
        s.round += 1;
        const w = s.last.winnerId;
        if (w && s.active.includes(w)) {
          s.offered = offerCategories(s, rng);
          s.pickerId = w;
          s.phase = 'pick';
          s.endsAt = now + PICK_MS;
        } else {
          startRound(s, offerCategories(s, rng)[0], rng, now);
        }
      } else if (s.phase === 'pick') {
        startRound(s, s.offered[0], rng, now);
      }
      return s;
    },

    result(state) {
      if (state.phase !== 'over') return null;
      const scores = { ...state.scores };
      if (state.forfeitWinner) return { winners: [state.forfeitWinner], draw: false, scores };
      if (!state.active.length) return { winners: [], draw: true, scores };
      const best = Math.max(...state.active.map((id) => scores[id]));
      const winners = state.active.filter((id) => scores[id] === best);
      return { winners, draw: winners.length > 1, scores };
    },

    removePlayer(state, playerId, { rng, now }) {
      if (!state.active.includes(playerId) || state.phase === 'over') return state;
      const s = clone(state);
      s.active = s.active.filter((id) => id !== playerId);
      if (s.active.length < 2) {
        s.forfeitWinner = s.active[0] || null;
        finish(s);
        return s;
      }
      if (s.phase === 'question' && allDone(s)) reveal(s, now);
      else if (s.phase === 'pick' && s.pickerId === playerId) startRound(s, s.offered[0], rng, now);
      return s;
    },
  };


  return rules;
}

export const CATEGORIES = OFFLINE.cats;
const offlineRules = createRules(OFFLINE);
export const lookup = offlineRules.lookup;
export default offlineRules;
