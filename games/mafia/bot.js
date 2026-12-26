// Village Mystery bot. It reads only its own view.
//
// Hand-written rules with a few suspicion weights calibrated by self-play (policy.json, written by
// tools/train-mafia.mjs). The public record (votes, revealed roles, who was named) is all they read,
// and bots do not chat.
//
//  - Villagers vote from a suspicion score built from public votes: whoever voted to exile someone
//    later revealed as a villager (or the taken) looks worse, whoever voted for a revealed thief looks better.
//  - The Kotwal inspects the most suspicious player it has not inspected, and votes for a thief it found.
//  - The Vaidya guards players that look like the village's leaders (they voted for revealed thieves),
//    and itself once, now and then.
//  - Thieves never target each other. They take the player who looks most dangerous (voted for revealed
//    thieves), and all thieves rank candidates the same way so their votes land together.
// Easy adds randomness, hard follows the heuristics most closely.

import POLICY from './policy.json' with { type: 'json' };

const between = (rng, lo, hi) => Math.round(lo + rng() * (hi - lo));
const pick = (rng, a) => a[Math.min(a.length - 1, Math.floor(rng() * a.length))];

function suspicion(view, me, w = view.weights || POLICY) {
  const score = {};
  for (const id of view.players) score[id] = 0;
  // Today's talk: being named by others adds a little (a claim from someone who says they checked
  // weighs more); a thief named by many is likely to be voted out.
  for (const [who, a] of Object.entries(view.accuse || {})) {
    if (!a || !a.target || who === me || !(a.target in score)) continue;
    score[a.target] += a.why === 'claim' ? w.claim : w.named;
  }
  for (const e of view.log || []) {
    if (e.kind !== 'exile' || !e.votes) continue;
    const role = e.target ? view.roles[e.target] : null;
    for (const [voter, t] of Object.entries(e.votes)) {
      if (t === null || voter === me) continue;
      if (role === 'thief') score[voter] -= w.caughtThief; // voted out a thief: probably honest
      else if (role) score[voter] += w.innocent;          // pushed out an innocent
      else if (e.target && t === e.target) score[voter] += w.follow;
    }
  }
  return score;
}

// Players who most often voted for revealed thieves: the likely Kotwal / sharp villagers.
function threat(view, me) {
  const s = suspicion(view, me);
  const out = {};
  for (const id of view.players) out[id] = -s[id];
  return out;
}

const aliveOthers = (view, me) => view.players.filter(id => id !== me && !view.out[id]);

function best(ids, score, rng, noise) {
  let top = null; let topV = -Infinity;
  for (const id of ids) {
    const v = (score[id] || 0) + rng() * noise;
    if (v > topV) { topV = v; top = id; }
  }
  return top;
}

function thinkTime(view, rng, difficulty, phase) {
  const total = phase === 'night' ? view.nightMs : phase === 'day' ? view.dayMs : view.voteMs;
  const cap = Math.max(1200, Math.floor(total * 0.7));
  const lo = difficulty === 'easy' ? 3000 : difficulty === 'hard' ? 1600 : 2200;
  const hi = difficulty === 'easy' ? 9000 : difficulty === 'hard' ? 6500 : 7500;
  return Math.min(cap, between(rng, lo, Math.min(hi, cap)));
}

export function botMove(input, botId, difficulty, rng, weights = POLICY) {
  const view = input && { ...input, weights };
  if (!view || view.out?.[botId]) return null;
  const role = view.myRole;
  if (!role) return null;
  const noise = difficulty === 'easy' ? 4 : difficulty === 'hard' ? 0.6 : 1.8;
  const others = aliveOthers(view, botId);

  if (view.phase === 'night') {
    if (view.myAct) return null;
    if (role === 'villager') return null;
    let target = null;
    if (role === 'thief') {
      const allies = new Set(view.allies);
      const cands = others.filter(id => !allies.has(id));
      if (!cands.length) return null;
      // follow an ally's pick when there is one (so the vote is not split), otherwise the biggest threat
      const picks = Object.entries(view.thiefVotes || {}).filter(([id]) => id !== botId).map(([, t]) => t).filter(t => cands.includes(t));
      target = picks.length && difficulty !== 'easy' ? picks[0] : best(cands, threat(view, botId), rng, noise);
    } else if (role === 'vaidya') {
      const t = threat(view, botId);
      const pool = view.players.filter(id => !view.out[id] && (id !== botId || !view.selfProtectUsed));
      const selfBias = view.selfProtectUsed ? 0 : 0.9;
      const score = {};
      for (const id of pool) score[id] = (t[id] || 0) + (id === botId ? selfBias : 0);
      target = best(pool, score, rng, noise);
    } else if (role === 'kotwal') {
      const done = new Set((view.inspections || []).map(x => x.target));
      const cands = others.filter(id => !done.has(id));
      const pool = cands.length ? cands : others;
      if (!pool.length) return null;
      target = best(pool, suspicion(view, botId), rng, noise);
    }
    if (!target) return null;
    return { move: { type: 'night', target }, thinkMs: thinkTime(view, rng, difficulty, 'night') };
  }

  if (view.phase === 'day') {
    if (view.accuse && botId in view.accuse) return null;
    return { move: dayTalk(view, botId, role, difficulty, rng, others), thinkMs: talkTime(view, rng, difficulty) };
  }

  if (view.phase === 'vote') {
    if (view.myVote || (view.voted || []).includes(botId)) return null;
    // In a runoff only the tied players can be voted for.
    if (view.runoff) {
      const pool = others.filter(id => view.runoff.includes(id));
      if (!pool.length) return { move: { type: 'vote', target: null }, thinkMs: thinkTime(view, rng, difficulty, 'vote') };
      let target;
      if (role === 'thief') {
        const allies = new Set(view.allies);
        const safe = pool.filter(id => !allies.has(id));
        target = safe.length ? best(safe, threat(view, botId), rng, 0.3) : null;
        if (!target) return { move: { type: 'vote', target: null }, thinkMs: thinkTime(view, rng, difficulty, 'vote') };
      } else {
        const found = (view.inspections || []).filter(x => x.thief).map(x => x.target);
        target = pool.find(id => found.includes(id)) || best(pool, suspicion(view, botId), rng, noise);
      }
      return { move: { type: 'vote', target }, thinkMs: thinkTime(view, rng, difficulty, 'vote') };
    }
    if (!others.length) return { move: { type: 'vote', target: null }, thinkMs: 1000 };
    let target = null;
    if (role === 'kotwal') {
      const found = (view.inspections || []).filter(x => x.thief && !view.out[x.target]).map(x => x.target);
      if (found.length) target = found[0];
    }
    if (!target && role === 'thief') {
      const allies = new Set(view.allies);
      const cands = others.filter(id => !allies.has(id));
      // same ranking for every thief so the votes coincide
      target = best(cands, threat(view, botId), rng, difficulty === 'easy' ? 4 : 0.05);
    }
    if (!target && role !== 'thief') {
      const s = suspicion(view, botId);
      const knownThief = others.filter(id => view.roles[id] === 'thief');
      if (knownThief.length) target = knownThief[0];
      else {
        const spread = Math.max(...others.map(id => s[id]), 0);
        // nothing to go on: easy sometimes abstains, otherwise vote the best guess
        if (spread <= 0 && difficulty === 'easy' && rng() < 0.3) return { move: { type: 'vote', target: null }, thinkMs: thinkTime(view, rng, difficulty, 'vote') };
        target = best(others, s, rng, noise);
      }
    }
    if (!target) target = pick(rng, others);
    return { move: { type: 'vote', target }, thinkMs: thinkTime(view, rng, difficulty, 'vote') };
  }
  return null;
}

export default botMove;

// Day talk: name one suspect with a reason the table can read, or say "ready" with no suspect.
// Reasons are honest about what the bot knows from public info, except that a thief may lie
// about why (it never claims an inspection on easy).
function dayTalk(view, botId, role, difficulty, rng, others) {
  if (!others.length) return { type: 'accuse', target: null };
  const s = suspicion(view, botId);
  const quietIds = others.filter(id => !(view.accuse && id in view.accuse));
  if (role === 'kotwal') {
    const found = (view.inspections || []).filter(x => x.thief && !view.out[x.target]).map(x => x.target);
    // Easy keeps it to itself; medium and hard speak up about a found thief.
    if (found.length && difficulty !== 'easy') return { type: 'accuse', target: found[0], why: 'claim' };
  }
  if (role === 'thief') {
    const allies = new Set(view.allies);
    const cands = others.filter(id => !allies.has(id));
    if (!cands.length) return { type: 'accuse', target: null };
    // Join a pile-on against a villager when one is forming, otherwise point at the biggest threat.
    const named = Object.values(view.accuse || {}).map(a => a && a.target).filter(t => cands.includes(t));
    const target = named.length && rng() < 0.6 ? named[0] : best(cands, threat(view, botId), rng, 1.5);
    const why = s[target] > 0.4 ? 'votes' : quietIds.includes(target) && rng() < 0.4 ? 'quiet' : 'hunch';
    return { type: 'accuse', target, why };
  }
  const known = others.filter(id => view.roles[id] === 'thief');
  if (known.length) return { type: 'accuse', target: known[0], why: 'votes' };
  const spread = Math.max(...others.map(id => s[id]), 0);
  // Nothing to go on: sometimes stay silent (ready to vote) rather than invent a suspect.
  if (spread <= 0.3 && rng() < (difficulty === 'hard' ? 0.5 : 0.3)) return { type: 'accuse', target: null };
  const target = best(others, s, rng, difficulty === 'easy' ? 3 : 1);
  const why = s[target] > 0.4 ? 'votes' : quietIds.includes(target) && rng() < 0.3 ? 'quiet' : 'hunch';
  return { type: 'accuse', target, why };
}

// Bots speak a few seconds apart (the server caps bot thinking at 6 s), so the talk reads as a
// conversation rather than all at once.
function talkTime(view, rng, difficulty) {
  return difficulty === 'easy' ? between(rng, 3500, 6000) : between(rng, 2200, 5800);
}
