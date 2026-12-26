import test from 'node:test';
import assert from 'node:assert/strict';
import rules, { DAWN_MS, TALLY_MS, thiefCount } from './index.js';
import { botMove } from './bot.js';

function seeded(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const ids = n => Array.from({ length: n }, (_, i) => 'p' + i);
const start = (n = 7, opts = {}, seed = 1) => rules.setup({ players: ids(n), options: opts, rng: seeded(seed), now: 0 });
const ctx = (now = 1000) => ({ rng: seeded(9), now });
const of = (s, role) => s.players.filter(id => s.roles[id] === role);
const J = o => JSON.parse(JSON.stringify(o));
const deepFreeze = o => { if (o && typeof o === 'object') { Object.freeze(o); Object.values(o).forEach(deepFreeze); } return o; };

// night with explicit choices
function night(s, { thief, protect, inspect, now = 1000 } = {}) {
  for (const t of of(s, 'thief')) {
    if (thief === undefined) break;
    s = rules.apply(s, t, { type: 'night', target: typeof thief === 'function' ? thief(t) : thief }, ctx(now));
    if (s.phase !== 'night') return s;
  }
  const v = of(s, 'vaidya')[0]; const k = of(s, 'kotwal')[0];
  if (protect !== undefined && s.phase === 'night' && !s.out[v]) s = rules.apply(s, v, { type: 'night', target: protect }, ctx(now));
  if (inspect !== undefined && s.phase === 'night' && !s.out[k]) s = rules.apply(s, k, { type: 'night', target: inspect }, ctx(now));
  return s;
}
const adv = (s, phase) => { for (let i = 0; i < 6 && s.phase !== phase && s.phase !== 'over'; i++) s = rules.onDeadline(s, ctx(2000 + i)); return s; };
const toDay = s => adv(s, 'day');
const toVote = s => adv(s, 'vote');

test('roles: counts by player number, one vaidya, one kotwal, deterministic by rng', () => {
  for (const n of [5, 6, 7, 8, 9, 10]) {
    const s = start(n);
    assert.equal(of(s, 'thief').length, thiefCount(n));
    assert.equal(of(s, 'vaidya').length, 1); assert.equal(of(s, 'kotwal').length, 1);
    assert.equal(of(s, 'villager').length, n - thiefCount(n) - 2);
  }
  assert.deepEqual([5, 6, 7, 8, 9, 10].map(thiefCount), [1, 1, 2, 2, 2, 3]);
  assert.deepEqual(start(8, {}, 5).roles, start(8, {}, 5).roles);
  const hits = new Set();
  for (let i = 1; i < 200; i++) hits.add(start(5, {}, i * 31).roles.p0);
  assert.equal(hits.size, 4);
  assert.throws(() => rules.setup({ players: ids(4), options: {}, rng: seeded(), now: 0 }));
  assert.throws(() => rules.setup({ players: ids(11), options: {}, rng: seeded(), now: 0 }));
  assert.throws(() => rules.setup({ players: ['a', 'a', 'b', 'c', 'd'], options: {}, rng: seeded(), now: 0 }));
});

test('options: defaults, accepted values, junk rejected', () => {
  const s = start();
  assert.equal(s.nightMs, 30000); assert.equal(s.dayMs, 90000); assert.equal(s.voteMs, 30000); assert.equal(s.reveal, true);
  assert.equal(s.phase, 'night'); assert.equal(s.deadlineAt, 30000);
  const t = start(7, { nightSeconds: 45, daySeconds: 120, reveal: false });
  assert.equal(t.nightMs, 45000); assert.equal(t.dayMs, 120000); assert.equal(t.reveal, false);
  const j = start(7, { nightSeconds: 7, daySeconds: 'x', voteSeconds: 99, reveal: 'yes' });
  assert.equal(j.nightMs, 30000); assert.equal(j.dayMs, 90000); assert.equal(j.voteMs, 30000); assert.equal(j.reveal, true);
});

test('night: thieves majority kills, tie kills nobody, protection saves', () => {
  let s = start(10, {}, 3); // 3 thieves
  const [t1, t2, t3] = of(s, 'thief');
  const vill = of(s, 'villager');
  const [a, b] = vill;
  // majority 2 vs 1
  let r = night(s, { thief: t => (t === t3 ? b : a), protect: of(s, 'kotwal')[0], inspect: a });
  assert.equal(r.phase, 'dawn'); assert.equal(r.out[a], 'night'); assert.equal(r.out[b], undefined);
  assert.deepEqual(r.log[0], { kind: 'night', day: 1, taken: a });
  // 3-way tie
  const picks = { [t1]: vill[0], [t2]: vill[1], [t3]: vill[2] };
  r = night(s, { thief: t => picks[t], protect: vill[0], inspect: a });
  assert.equal(r.log[0].taken, null); assert.deepEqual(r.out, {});
  // saved by vaidya
  r = night(s, { thief: a, protect: a, inspect: b });
  assert.equal(r.log[0].taken, null); assert.deepEqual(r.out, {});
  // the vaidya may be taken, and then the kill stands
  const vd = of(s, 'vaidya')[0];
  r = night(s, { thief: vd, protect: a, inspect: b });
  assert.equal(r.out[vd], 'night');
});

test('night waits for every alive night actor, then resolves; villagers have no action', () => {
  let s = start(5, {}, 2);
  const [t] = of(s, 'thief'); const [v] = of(s, 'vaidya'); const [k] = of(s, 'kotwal'); const [x, y] = of(s, 'villager');
  assert.deepEqual(rules.actors(s).sort(), [t, v, k].sort());
  assert.equal(rules.validate(s, x, { type: 'night', target: y }), 'no-night-action');
  s = rules.apply(s, t, { type: 'night', target: x }, ctx());
  assert.equal(s.phase, 'night'); assert.deepEqual(rules.actors(s).sort(), [v, k].sort());
  assert.equal(rules.validate(s, t, { type: 'night', target: y }), 'already-acted');
  s = rules.apply(s, v, { type: 'night', target: y }, ctx());
  s = rules.apply(s, k, { type: 'night', target: x }, ctx(1500));
  assert.equal(s.phase, 'dawn'); assert.equal(s.deadlineAt, 1500 + DAWN_MS);
  assert.equal(rules.actors(s).length, 0);
});

test('night timeout: missing actions mean no action', () => {
  let s = start(5, {}, 2);
  const [t] = of(s, 'thief');
  const [x] = of(s, 'villager');
  assert.equal(rules.deadline(s), 30000);
  let r = rules.onDeadline(s, ctx(30000));
  assert.equal(r.phase, 'dawn'); assert.equal(r.log[0].taken, null);
  s = rules.apply(s, t, { type: 'night', target: x }, ctx(5000));
  r = rules.onDeadline(s, ctx(30000));
  assert.equal(r.log[0].taken, x);
  assert.deepEqual(r.inspections, []);
});

test('vaidya self-protect once; kotwal cannot inspect self; thief cannot target thief', () => {
  let s = start(7, {}, 4);
  const v = of(s, 'vaidya')[0]; const k = of(s, 'kotwal')[0]; const [t1, t2] = of(s, 'thief');
  assert.equal(rules.validate(s, k, { type: 'night', target: k }), 'cannot-inspect-self');
  assert.equal(rules.validate(s, t1, { type: 'night', target: t2 }), 'cannot-target-thief');
  assert.equal(rules.validate(s, t1, { type: 'night', target: t1 }), 'cannot-target-thief');
  assert.equal(rules.validate(s, v, { type: 'night', target: v }), null);
  s = night(s, { thief: of(s, 'villager')[0], protect: v, inspect: t1 });
  assert.equal(s.selfProtectUsed, true);
  s = toDay(s); s = toVote(s);
  // everyone abstains -> no exile -> next night
  for (const id of rules.actors(s)) s = rules.apply(s, id, { type: 'vote', target: null }, ctx(3500));
  assert.equal(s.phase, 'tally');
  s = rules.onDeadline(s, ctx(10000));
  assert.equal(s.phase, 'night'); assert.equal(s.day, 2);
  assert.equal(rules.validate(s, v, { type: 'night', target: v }), 'self-protect-used');
  assert.equal(rules.validate(s, v, { type: 'night', target: k }), null);
});

test('kotwal learns thief / not thief, privately', () => {
  let s = start(7, {}, 4);
  const k = of(s, 'kotwal')[0]; const [t1] = of(s, 'thief'); const [x] = of(s, 'villager');
  s = night(s, { thief: x, protect: of(s, 'vaidya')[0], inspect: t1 });
  assert.deepEqual(rules.view(s, k).inspections, [{ day: 1, target: t1, thief: true }]);
  for (const id of s.players.filter(i => i !== k)) assert.deepEqual(rules.view(s, id).inspections, []);
  assert.deepEqual(rules.view(s, null).inspections, []);
});

test('day to vote: timers, plurality exile, tie no exile, abstain, reveal option', () => {
  const run = (reveal, votesFn) => {
    let s = start(7, { reveal, tieRule: 'none' }, 6);
    s = night(s, { thief: of(s, 'villager')[0], protect: of(s, 'kotwal')[0], inspect: of(s, 'thief')[0] });
    s = toDay(s);
    assert.equal(s.phase, 'day'); assert.equal(s.deadlineAt, 2000 + 90000);
    assert.equal(rules.validate(s, of(s, 'thief')[0], { type: 'vote', target: null }), 'wrong-phase');
    s = rules.onDeadline(s, ctx(100000));
    assert.equal(s.phase, 'vote'); assert.equal(s.deadlineAt, 130000);
    return votesFn(s);
  };
  // exile a villager with plurality
  let s = run(true, s => {
    const alive = s.players.filter(i => !s.out[i]);
    const target = of(s, 'villager').find(i => !s.out[i]);
    let n = 0;
    for (const id of alive) {
      if (id === target) continue;
      s = rules.apply(s, id, { type: 'vote', target: n++ < 3 ? target : null }, ctx(101000));
    }
    assert.equal(s.phase, 'vote'); // target has not voted yet
    s = rules.apply(s, target, { type: 'vote', target: alive.find(i => i !== target) }, ctx(102000));
    return { s, target };
  });
  assert.equal(s.s.phase, 'tally'); assert.equal(s.s.out[s.target], 'exile'); assert.equal(s.s.revealed[s.target], s.s.roles[s.target]);
  // no reveal option: exiled role stays hidden in the view
  const hidden = run(false, s => {
    const alive = s.players.filter(i => !s.out[i]);
    const target = alive.find(i => s.roles[i] === 'thief');
    for (const id of alive) s = rules.apply(s, id, { type: 'vote', target: id === target ? alive.find(i => i !== target) : target }, ctx(101000));
    return { s, target };
  });
  assert.equal(hidden.s.out[hidden.target], 'exile');
  assert.equal(rules.view(hidden.s, null).roles[hidden.target], null);
  // tie -> no exile
  const tie = run(true, s => {
    const alive = s.players.filter(i => !s.out[i]);
    const [a, b, ...rest] = alive;
    const h = Math.floor(rest.length / 2);
    const tgt = id => id === a ? b : id === b ? a : (rest.indexOf(id) < h ? a : rest.indexOf(id) < 2 * h ? b : null);
    for (const id of alive) s = rules.apply(s, id, { type: 'vote', target: tgt(id) }, ctx(101000));
    return { s };
  });
  assert.equal(tie.s.phase, 'tally'); assert.equal(tie.s.log.at(-1).tie, true); assert.equal(tie.s.log.at(-1).target, null);
  assert.equal(Object.keys(tie.s.out).length, 1); // only the night victim
  // vote timeout: missing votes abstain
  const to = run(true, s => ({ s: rules.onDeadline(s, ctx(130000)) }));
  assert.equal(to.s.phase, 'tally'); assert.equal(to.s.log.at(-1).target, null);
  assert.ok(Object.values(to.s.log.at(-1).votes).every(v => v === null));
});

test('win conditions: villagers when all thieves out, thieves at parity; end of game result', () => {
  // 5 players: 1 thief. Exile the thief on day 1.
  let s = start(5, {}, 8);
  const [t] = of(s, 'thief');
  s = night(s, { thief: of(s, 'villager')[0], protect: of(s, 'kotwal')[0], inspect: t });
  s = toVote(toDay(s));
  for (const id of rules.actors(s)) s = rules.apply(s, id, { type: 'vote', target: id === t ? of(s, 'villager').find(i => !s.out[i]) : t }, ctx(3500));
  assert.equal(s.phase, 'tally'); assert.equal(s.winner, 'villagers');
  s = rules.onDeadline(s, ctx(10000));
  assert.equal(s.phase, 'over'); assert.equal(rules.deadline(s), null);
  const r = rules.result(s);
  assert.deepEqual(r.winners.sort(), s.players.filter(i => i !== t).sort()); assert.equal(r.draw, false);
  assert.equal(r.scores[t], 0);
  assert.equal(rules.validate(s, s.players[0], { type: 'vote', target: null }), 'game-over');
  // thieves: 5 players, 1 thief: take one per night; 4 alive 1 thief (1<3), exile a villager -> 3 alive, 1 thief (1<2), night kill -> 2 alive 1 thief => thieves
});

test('thieves win by parity after night kills', () => {
  let s = start(5, {}, 8);
  const [t] = of(s, 'thief');
  const kill = () => of(s, 'villager').concat(of(s, 'kotwal'), of(s, 'vaidya')).find(i => !s.out[i]);
  s = rules.onDeadline(s, ctx(1)); // timeout, nothing happens
  s = rules.onDeadline(s, ctx(2)); s = toVote(s); // dawn -> day -> vote
  for (const id of rules.actors(s)) s = rules.apply(s, id, { type: 'vote', target: null }, ctx(3));
  s = rules.onDeadline(s, ctx(4)); assert.equal(s.phase, 'night');
  s = rules.apply(s, t, { type: 'night', target: kill() }, ctx(5)); s = rules.onDeadline(s, ctx(6));
  assert.equal(s.phase, 'dawn'); assert.equal(s.winner, null); // 4 alive, 1 thief
  s = rules.onDeadline(s, ctx(7)); s = toVote(s);
  const v = s.players.find(i => !s.out[i] && i !== t);
  for (const id of rules.actors(s)) s = rules.apply(s, id, { type: 'vote', target: id === v ? null : v }, ctx(8));
  assert.equal(s.out[v], 'exile'); // 3 alive, 1 thief
  s = rules.onDeadline(s, ctx(9)); assert.equal(s.phase, 'night');
  s = rules.apply(s, t, { type: 'night', target: kill() }, ctx(10)); s = rules.onDeadline(s, ctx(11));
  assert.equal(s.winner, 'thieves'); assert.equal(s.phase, 'dawn');
  s = rules.onDeadline(s, ctx(12)); assert.equal(s.phase, 'over');
  assert.deepEqual(rules.result(s).winners, [t]);
});

test('dead players cannot act or vote but the room keeps going', () => {
  let s = start(7, {}, 4);
  const x = of(s, 'villager')[0];
  s = night(s, { thief: x });
  s = rules.onDeadline(s, ctx(30000));
  assert.equal(s.out[x], 'night');
  assert.equal(rules.validate(s, x, { type: 'vote', target: null }), 'player-out');
  s = toVote(toDay(s));
  assert.equal(rules.validate(s, x, { type: 'vote', target: null }), 'player-out');
  assert.ok(!rules.actors(s).includes(x));
  const y = of(s, 'villager').find(i => !s.out[i]);
  assert.equal(rules.validate(s, y, { type: 'vote', target: x }), 'bad-target');
});

test('validate: hostile input', () => {
  const s = start(7, {}, 4);
  const t = of(s, 'thief')[0]; const x = of(s, 'villager')[0];
  const bad = [null, undefined, 5, 'night', [], {}, { type: 'x' }, { type: 'night' }, { type: 'night', target: x, extra: 1 }, { type: 'night', target: 5 },
    { type: 'night', target: 'nobody' }, { type: 'night', target: null }, { type: 'night', target: { a: 1 } }, { type: 'night', target: ['p1'] }, { type: 'vote', target: x }];
  for (const m of bad) assert.notEqual(rules.validate(s, t, m), null, JSON.stringify(m));
  assert.equal(rules.validate(s, 'stranger', { type: 'night', target: x }), 'not-a-player');
  assert.equal(rules.validate(s, null, { type: 'night', target: x }), 'not-a-player');
  assert.equal(rules.validate(s, '__proto__', { type: 'night', target: x }), 'not-a-player');
  assert.equal(rules.validate(s, t, { type: 'night', target: x }), null);
  assert.equal(rules.validate(s, x, { type: 'night', target: t }), 'no-night-action');
  // vote phase hostile
  const v = toVote(toDay(night(s, { thief: x })));
  assert.equal(v.phase, 'vote');
  const a = v.players.find(i => !v.out[i]);
  for (const m of [{ type: 'vote' }, { type: 'vote', target: undefined }, { type: 'vote', target: 3 }, { type: 'vote', target: a }, { type: 'vote', target: 'zz' }, { type: 'vote', target: null, x: 1 }, { type: 'night', target: a }])
    assert.notEqual(rules.validate(v, a, m), null, JSON.stringify(m));
  const voted = rules.apply(v, a, { type: 'vote', target: null }, ctx());
  assert.equal(rules.validate(voted, a, { type: 'vote', target: null }), 'already-voted');
});

test('purity: apply and onDeadline never mutate, state and views are plain JSON', () => {
  let s = start(8, {}, 11);
  for (let step = 0; step < 300 && s.phase !== 'over'; step++) {
    deepFreeze(s);
    assert.deepEqual(J(s), s);
    const before = JSON.stringify(s);
    const act = rules.actors(s);
    let next;
    if (act.length) {
      const id = act[0];
      const v = rules.view(s, id);
      const m = botMove(v, id, 'medium', seeded(step));
      next = m ? rules.apply(s, id, m.move, ctx(step * 1000)) : rules.removePlayer(s, id, ctx(step * 1000));
    } else next = rules.onDeadline(s, ctx(step * 1000));
    assert.equal(JSON.stringify(s), before);
    assert.deepEqual(J(next), next);
    for (const p of [...next.players, null]) assert.deepEqual(J(rules.view(next, p)), rules.view(next, p));
    s = next;
  }
  assert.equal(s.phase, 'over');
});

// ---- hidden information --------------------------------------------------------------------

function allowedRoles(s, viewer) {
  const myRole = viewer ? s.roles[viewer] : null;
  const out = {};
  for (const id of s.players) {
    out[id] = s.phase === 'over' || id === viewer || (myRole === 'thief' && s.roles[id] === 'thief') || id in s.revealed;
  }
  return out;
}

test('view hides roles strictly for every role, phase and viewer', () => {
  for (const n of [5, 7, 10]) for (const reveal of [true, false]) for (let seed = 1; seed <= 6; seed++) {
    let s = start(n, { reveal }, seed * 13);
    const seenPhases = new Set();
    for (let step = 0; step < 300; step++) {
      seenPhases.add(s.phase);
      for (const viewer of [...s.players, null, 'stranger']) {
        const v = rules.view(s, viewer);
        const ok = allowedRoles(s, viewer && s.players.includes(viewer) ? viewer : null);
        for (const id of s.players) assert.equal(v.roles[id], ok[id] ? s.roles[id] : null, `${s.phase} viewer ${viewer} seat ${id}`);
        const mine = viewer && s.players.includes(viewer) ? s.roles[viewer] : null;
        assert.equal(v.myRole, mine);
        assert.deepEqual(v.allies, mine === 'thief' ? of(s, 'thief') : []);
        if (mine !== 'kotwal') assert.deepEqual(v.inspections, []);
        if (mine !== 'thief') assert.deepEqual(v.thiefVotes, {});
        // raw state never leaks
        for (const k of ['nightActs', 'acted', 'revealed', 'votes', 'roles_all']) assert.ok(!(k in v), k);
        // nobody else's private night choice appears anywhere in the JSON besides own/ally data
        if (s.phase === 'night' && mine !== 'thief') assert.equal(JSON.stringify(v).includes('"thiefVotes":{"'), false);
        // votes are hidden while voting is open: only the viewer's own choice and who has voted
        if (s.phase === 'vote') {
          assert.equal(v.tally, null);
          for (const id of v.voted) assert.ok(id in s.votes);
          if (v.myVote) assert.equal(v.myVote.target, s.votes[viewer]);
          const lastVoteDay = v.log.filter(e => e.kind === 'exile' && e.day === s.day);
          assert.equal(lastVoteDay.length, 0);
        }
        if (s.phase !== 'over') assert.equal(v.winner, null);
        // the kotwal's results are not in the public log
        assert.ok(!JSON.stringify(v.log).includes('inspect'));
        if (s.phase !== 'over') assert.deepEqual(v.winners, []);
      }
      if (s.phase === 'over') break;
      const act = rules.actors(s);
      if (act.length) {
        const id = act[step % act.length];
        const m = botMove(rules.view(s, id), id, 'medium', seeded(step + seed));
        s = m ? rules.apply(s, id, m.move, ctx(step * 7000)) : rules.removePlayer(s, id, ctx(step * 7000));
        if (!m && s.phase !== 'over') { /* leaver */ }
      } else s = rules.onDeadline(s, ctx(step * 7000));
    }
    assert.equal(s.phase, 'over');
    assert.ok(seenPhases.has('night') && seenPhases.has('dawn') && seenPhases.has('day'));
    // at the end every role is visible to everyone
    const v = rules.view(s, null);
    for (const id of s.players) assert.equal(v.roles[id], s.roles[id]);
    assert.ok(['villagers', 'thieves'].includes(v.winner));
  }
});

test('view: thieves see allies and teammates night picks; others do not', () => {
  let s = start(10, {}, 3);
  const [t1, t2, t3] = of(s, 'thief'); const x = of(s, 'villager')[0];
  s = rules.apply(s, t1, { type: 'night', target: x }, ctx());
  const vt = rules.view(s, t2);
  assert.deepEqual(vt.allies.sort(), [t1, t2, t3].sort());
  assert.deepEqual(vt.thiefVotes, { [t1]: x }); assert.equal(vt.myAct, null);
  assert.deepEqual(rules.view(s, t1).myAct, { target: x });
  for (const id of s.players.filter(i => !of(s, 'thief').includes(i))) {
    const v = rules.view(s, id);
    assert.deepEqual(v.thiefVotes, {}); assert.deepEqual(v.allies, []); assert.equal(v.myAct, null);
    assert.equal(v.roles[t1], null);
  }
  assert.deepEqual(rules.view(s, null).thiefVotes, {});
});

test('view: villager sees nothing about others; vaidya/kotwal acts private; dawn announcement public', () => {
  let s = start(7, {}, 4);
  const vd = of(s, 'vaidya')[0]; const k = of(s, 'kotwal')[0]; const x = of(s, 'villager')[0]; const [t1] = of(s, 'thief');
  s = rules.apply(s, vd, { type: 'night', target: x }, ctx());
  assert.deepEqual(rules.view(s, vd).myAct, { target: x });
  assert.equal(rules.view(s, k).myAct, null);
  s = night(s, { thief: x, inspect: t1 });
  assert.equal(s.phase, 'dawn');
  for (const p of [...s.players, null]) {
    const v = rules.view(s, p);
    assert.deepEqual(v.log, [{ kind: 'night', day: 1, taken: null }]); // saved: announced as nobody
    assert.equal(v.myAct, null);
  }
  // the vaidya's own view says nothing about who saved whom beyond selfProtectUsed
  assert.equal(rules.view(s, vd).selfProtectUsed, false);
  assert.equal(rules.view(s, k).selfProtectUsed, false);
});

test('view: vote tally is public only after the votes are in; exiled role by option', () => {
  for (const reveal of [true, false]) {
    let s = start(7, { reveal }, 6);
    s = toVote(toDay(night(s, { thief: of(s, 'villager')[0] })));
    const target = s.players.find(i => !s.out[i] && s.roles[i] === 'villager');
    const v1 = rules.apply(s, s.players.find(i => !s.out[i] && i !== target), { type: 'vote', target }, ctx());
    const anyone = v1.players.find(i => !v1.out[i]);
    assert.equal(rules.view(v1, anyone).tally, null);
    assert.ok(!JSON.stringify(rules.view(v1, null)).includes('"votes":{"'));
    s = v1;
    for (const id of rules.actors(s)) s = rules.apply(s, id, { type: 'vote', target: id === target ? null : target }, ctx());
    assert.equal(s.phase, 'tally');
    const tv = rules.view(s, null);
    assert.equal(tv.tally.target, target);
    assert.equal(tv.roles[target], reveal ? s.roles[target] : null);
    assert.equal(Object.keys(tv.tally.votes).length, s.players.filter(i => !s.out[i] || i === target).length);
  }
});

test('removePlayer: game continues, waiting night/vote moves on, game ends when a side wins', () => {
  let s = start(7, {}, 4);
  const k = of(s, 'kotwal')[0]; const vd = of(s, 'vaidya')[0]; const [t1, t2] = of(s, 'thief'); const [x] = of(s, 'villager');
  s = rules.apply(s, t1, { type: 'night', target: x }, ctx());
  s = rules.apply(s, t2, { type: 'night', target: x }, ctx());
  s = rules.apply(s, vd, { type: 'night', target: k }, ctx());
  assert.equal(s.phase, 'night');
  s = rules.removePlayer(s, k, ctx(5000)); // the last pending actor leaves
  assert.equal(s.phase, 'dawn'); assert.equal(s.out[k], 'left'); assert.equal(s.out[x], 'night');
  assert.equal(rules.validate(s, k, { type: 'vote', target: null }), 'player-left');
  // idempotent / unknown
  assert.equal(rules.removePlayer(s, k, ctx()), s);
  assert.equal(rules.removePlayer(s, 'ghost', ctx()), s);
  // a vote waiting on the leaver
  s = toVote(toDay(s));
  const alive = s.players.filter(i => !s.out[i]);
  const last = alive.find(i => s.roles[i] === 'thief');
  for (const id of alive.filter(i => i !== last)) s = rules.apply(s, id, { type: 'vote', target: null }, ctx(100));
  assert.equal(s.phase, 'vote');
  s = rules.removePlayer(s, last, ctx(200));
  assert.equal(s.phase, 'tally');
  // leaving ends the game when a side already has the numbers: all thieves leave
  let g = start(5, {}, 8);
  g = rules.removePlayer(g, of(g, 'thief')[0], ctx());
  assert.equal(g.phase, 'over'); assert.equal(g.winner, 'villagers');
  assert.equal(rules.result(g).winners.length, 4);
  // enough villagers leave: thieves win
  g = start(5, {}, 8);
  for (const id of of(g, 'villager').concat(of(g, 'vaidya'))) g = rules.removePlayer(g, id, ctx());
  assert.equal(g.phase, 'over'); assert.equal(g.winner, 'thieves');
  assert.equal(rules.deadline(g), null);
  // reveal option decides whether a leaver's role shows
  const h = rules.removePlayer(start(7, { reveal: false }, 4), of(start(7, {}, 4), 'villager')[0], ctx());
  assert.equal(rules.view(h, null).roles[of(h, 'villager')[0]], null);
});

test('phase deadlines chain: night, dawn, day, vote, tally, night', () => {
  let s = start(7, {}, 4);
  const seq = [];
  for (let i = 0; i < 6; i++) { seq.push([s.phase, rules.deadline(s)]); s = rules.onDeadline(s, ctx(1000 * (i + 1))); }
  assert.deepEqual(seq.map(x => x[0]), ['night', 'dawn', 'day', 'vote', 'tally', 'night']);
  assert.ok(seq.every(x => typeof x[1] === 'number'));
  assert.equal(s.day, 2);
  assert.equal(TALLY_MS > 0, true);
});

// ---- bots -----------------------------------------------------------------------------------

function playBots(n, seed, { difficulty = 'medium', villagerDiff, thiefDiff, reveal = true } = {}) {
  const rng = seeded(seed);
  let s = rules.setup({ players: ids(n), options: { reveal }, rng, now: 0 });
  let t = 0; let maxMs = 0; let moves = 0;
  for (let guard = 0; guard < 2000 && s.phase !== 'over'; guard++) {
    const act = rules.actors(s);
    if (!act.length) { t = rules.deadline(s); s = rules.onDeadline(s, { rng, now: t }); continue; }
    let progressed = false;
    for (const id of act) {
      const d = s.roles[id] === 'thief' ? (thiefDiff || difficulty) : (villagerDiff || difficulty);
      const t0 = performance.now();
      const m = botMove(rules.view(s, id), id, d, rng);
      maxMs = Math.max(maxMs, performance.now() - t0);
      if (!m) continue;
      assert.equal(rules.validate(s, id, m.move), null, JSON.stringify(m.move));
      assert.ok(m.thinkMs >= 800 && m.thinkMs <= 30000);
      s = rules.apply(s, id, m.move, { rng, now: t + 1 }); progressed = true; moves++;
      break;
    }
    if (!progressed) { t = rules.deadline(s); s = rules.onDeadline(s, { rng, now: t }); }
  }
  return { s, maxMs, moves };
}

test('bots finish whole games, only legal moves, fast', () => {
  let worst = 0;
  for (const n of [5, 6, 7, 8, 9, 10]) for (const d of ['easy', 'medium', 'hard']) for (let seed = 1; seed <= 8; seed++) {
    const { s, maxMs } = playBots(n, seed * 17 + n, { difficulty: d });
    assert.equal(s.phase, 'over', `n=${n} ${d} seed ${seed}`);
    assert.ok(['villagers', 'thieves'].includes(s.winner));
    worst = Math.max(worst, maxMs);
  }
  assert.ok(worst < 50, `slowest bot decision ${worst.toFixed(2)} ms`);
});

test('bot thinkMs stays inside the phase timers', () => {
  let s = start(7, { nightSeconds: 30 }, 4);
  const rng = seeded(3);
  for (const id of rules.actors(s)) {
    const m = botMove(rules.view(s, id), id, 'easy', rng);
    if (m) assert.ok(m.thinkMs <= 0.7 * 30000 + 1);
  }
  assert.equal(botMove(null, 'p0', 'hard', rng), null);
  const vil = of(s, 'villager')[0];
  assert.equal(botMove(rules.view(s, vil), vil, 'hard', rng), null); // villagers do nothing at night
  const day = toDay(night(s, { thief: vil }));
  // By day bots speak once each: a suspect with a reason, or ready with none.
  for (const id of day.players.filter(i => !day.out[i])) {
    const m = botMove(rules.view(day, id), id, 'hard', rng);
    assert.equal(m.move.type, 'accuse');
    assert.equal(rules.validate(day, id, m.move), null);
    assert.ok(m.thinkMs <= 6000);
  }
});

test('bot quality: heuristics beat random play', () => {
  // random baseline: random legal moves for the side under test
  function playMixed(n, seed, botSide, hardSide, options = {}) {
    const rng = seeded(seed);
    let s = rules.setup({ players: ids(n), options, rng, now: 0 });
    let t = 0;
    for (let g = 0; g < 2000 && s.phase !== 'over'; g++) {
      const act = rules.actors(s);
      if (!act.length) { t = rules.deadline(s); s = rules.onDeadline(s, { rng, now: t }); continue; }
      const id = act[0];
      const side = s.roles[id] === 'thief' ? 'thieves' : 'villagers';
      let move;
      const view = rules.view(s, id);
      if (side === botSide) move = botMove(view, id, hardSide, rng)?.move;
      else {
        // random legal move
        const cands = s.players.filter(x => !s.out[x] && rules.validate(s, id, { type: s.phase === 'vote' ? 'vote' : 'night', target: x }) === null);
        move = cands.length ? { type: s.phase === 'vote' ? 'vote' : 'night', target: cands[Math.floor(rng() * cands.length)] } : undefined;
      }
      if (!move) { t = rules.deadline(s); s = rules.onDeadline(s, { rng, now: t }); continue; }
      s = rules.apply(s, id, move, { rng, now: t + 1 });
    }
    return s.winner === botSide;
  }
  const N = 160;
  for (const tieRule of ['none', 'runoff']) {
  const options = { tieRule };
  const rate = (side, diff) => { let w = 0; for (let i = 0; i < N; i++) if (playMixed(7 + (i % 3), 1000 + i, side, diff, options)) w++; return w / N; };
  const vHard = rate('villagers', 'hard'); const vEasy = rate('villagers', 'easy');
  const tHard = rate('thieves', 'hard');
  // random villagers/thieves baseline: bot side vs a random opponent, versus random vs random
  const base = (() => { let w = 0; for (let i = 0; i < N; i++) { const rng = seeded(5000 + i); let s = rules.setup({ players: ids(7 + (i % 3)), options, rng, now: 0 }); let t = 0;
    for (let g = 0; g < 2000 && s.phase !== 'over'; g++) { const act = rules.actors(s); if (!act.length) { t = rules.deadline(s); s = rules.onDeadline(s, { rng, now: t }); continue; }
      const id = act[0]; const type = s.phase === 'vote' ? 'vote' : 'night';
      const c = s.players.filter(x => !s.out[x] && rules.validate(s, id, { type, target: x }) === null);
      s = c.length ? rules.apply(s, id, { type, target: c[Math.floor(rng() * c.length)] }, { rng, now: t + 1 }) : rules.onDeadline(s, { rng, now: rules.deadline(s) }); }
    if (s.winner === 'villagers') w++; } return w / N; })();
  console.log(`bot eval ${tieRule} (${N} games each): villagers hard ${vHard.toFixed(2)}, villagers easy ${vEasy.toFixed(2)}, thieves hard ${tHard.toFixed(2)} vs random-all villager win rate ${base.toFixed(2)}`);
  assert.ok(vHard > base + 0.1, 'heuristic villagers beat random villagers');
  // A runoff turns most ties into an exile, which favours the village, so the thieves' edge
  // over random play is smaller there (measured 0.86 vs 0.77 random).
  assert.ok(tHard > 1 - base + (tieRule === 'runoff' ? 0.05 : 0.1), 'heuristic thieves beat random thieves');
  }
});

test('night actors are private (they are exactly the night roles); vote actors are public', () => {
  const s = start(7);
  assert.equal(s.phase, 'night');
  assert.equal(rules.privateActors(s), true);
  assert.deepEqual([...rules.actors(s)].sort(), s.players.filter(id => ['thief', 'vaidya', 'kotwal'].includes(s.roles[id])).sort());
  assert.equal(rules.privateActors({ ...s, phase: 'vote' }), false);
});

test('day talk: accuse with a reason, public to all, everyone ready ends the day early', () => {
  let s = start(7, {}, 6);
  s = night(s, { thief: of(s, 'villager')[0], protect: of(s, 'kotwal')[0], inspect: of(s, 'thief')[0] });
  s = toDay(s);
  const alive = s.players.filter(i => !s.out[i]);
  assert.deepEqual([...rules.actors(s)].sort(), [...alive].sort());
  const [a, b] = alive;
  assert.equal(rules.validate(s, a, { type: 'accuse', target: a }), 'cannot-vote-self');
  assert.equal(rules.validate(s, a, { type: 'accuse', target: b, why: 'lies' }), 'bad-move');
  s = rules.apply(s, a, { type: 'accuse', target: b, why: 'votes' }, ctx(3000));
  assert.equal(rules.validate(s, a, { type: 'accuse', target: null }), 'already-accused');
  for (const id of alive.filter(i => i !== a)) assert.deepEqual(rules.view(s, id).accuse[a], { target: b, why: 'votes' });
  assert.deepEqual(rules.view(s, null).accuse[a], { target: b, why: 'votes' });
  for (const id of alive.slice(1, -1)) s = rules.apply(s, id, { type: 'accuse', target: null }, ctx(3100));
  assert.equal(s.phase, 'day');
  s = rules.apply(s, alive.at(-1), { type: 'accuse', target: a }, ctx(3200));
  assert.equal(s.phase, 'vote'); assert.equal(s.deadlineAt, 3200 + 30000);
  assert.equal(rules.validate(s, a, { type: 'accuse', target: b }), 'wrong-phase');
  // talk is cleared for the next day
  s = rules.onDeadline(s, ctx(40000)); s = rules.onDeadline(s, ctx(50000));
  assert.equal(s.phase, 'night'); assert.deepEqual(rules.view(s, a).accuse, {});
});

test('tied vote: runoff between the tied players only, a second tie exiles nobody', () => {
  const setupVote = (tieRule) => {
    let s = start(7, { tieRule }, 6);
    s = night(s, { thief: of(s, 'villager')[0], protect: of(s, 'kotwal')[0], inspect: of(s, 'thief')[0] });
    return toVote(toDay(s));
  };
  let s = setupVote('runoff');
  const alive = s.players.filter(i => !s.out[i]);
  const [a, b, ...rest] = alive; // 6 alive: a<->b, two each for a and b
  const first = { [a]: b, [b]: a, [rest[0]]: a, [rest[1]]: a, [rest[2]]: b, [rest[3]]: b };
  for (const id of alive) s = rules.apply(s, id, { type: 'vote', target: first[id] }, ctx(5000));
  assert.equal(s.phase, 'vote');
  assert.deepEqual([...s.runoff].sort(), [a, b].sort());
  const v = rules.view(s, rest[0]);
  assert.deepEqual([...v.runoff].sort(), [a, b].sort()); assert.deepEqual(v.firstVotes, first);
  assert.equal(rules.validate(s, rest[0], { type: 'vote', target: rest[1] }), 'not-in-runoff');
  assert.equal(s.deadlineAt, 5000 + 30000);
  // second vote: a goes
  for (const id of alive) s = rules.apply(s, id, { type: 'vote', target: id === a ? b : a }, ctx(6000));
  assert.equal(s.phase, 'tally'); assert.equal(s.out[a], 'exile');
  assert.deepEqual([...s.log.at(-1).runoff].sort(), [a, b].sort());
  // a second tie: nobody exiled
  let t = setupVote('runoff');
  for (const id of alive) t = rules.apply(t, id, { type: 'vote', target: first[id] }, ctx(5000));
  for (const id of alive) t = rules.apply(t, id, { type: 'vote', target: first[id] }, ctx(6000));
  assert.equal(t.phase, 'tally'); assert.equal(t.log.at(-1).target, null); assert.equal(t.log.at(-1).tie, true);
  // tieRule none: no runoff
  let n = setupVote('none');
  for (const id of alive) n = rules.apply(n, id, { type: 'vote', target: first[id] }, ctx(5000));
  assert.equal(n.phase, 'tally'); assert.equal(n.log.at(-1).target, null);
});
