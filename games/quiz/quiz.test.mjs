import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import rules, { lookup, pointsFor, REVEAL_MS, PICK_MS, CATEGORIES } from './index.js';
import { botMove } from './bot.js';
import { rngFrom, report, playMatch, TARGETS } from '../../tools/train-quiz.mjs';

const T0 = 1_000_000;
const mk = (players = ['a', 'b'], options = {}, seed = 1) => rules.setup({ players, options, rng: rngFrom(seed), now: T0 });
const ctx = (now = T0 + 1000, seed = 2) => ({ rng: rngFrom(seed), now });
const ans = (s, id, choice, now = T0 + 1000) => {
  const mv = { type: 'answer', choice };
  assert.equal(rules.validate(s, id, mv), null);
  return rules.apply(s, id, mv, ctx(now));
};

test('banks: offline ~120 and online 300+ per language, valid, disjoint, small files', async () => {
  const dir = new URL('.', import.meta.url);
  const off = JSON.parse(fs.readFileSync(new URL('offline.json', dir)));
  const on = JSON.parse(fs.readFileSync(new URL('server/online.json', dir)));
  assert.ok(off.q.length >= 100 && off.q.length <= 140, 'offline ' + off.q.length);
  assert.ok(on.q.length >= 300, 'online ' + on.q.length);
  for (const f of ['offline.json', 'server/online.json']) assert.ok(fs.statSync(new URL(f, dir)).size < 200_000);
  const ids = new Set();
  for (const pool of [off, on]) {
    assert.equal(pool.cats.length, 8);
    for (const x of pool.q) {
      assert.ok(!ids.has(x.id), 'id shared between pools: ' + x.id);
      ids.add(x.id);
      assert.ok(pool.cats.includes(x.cat) && x.answer >= 0 && x.answer <= 3 && [1, 2, 3].includes(x.diff));
      for (const l of ['en', 'hi']) {
        assert.equal(x[l].options.length, 4);
        assert.equal(new Set(x[l].options).size, 4);
      }
      assert.ok(/[\u0900-\u097F]/.test(x.hi.q) || /^[\d\s+x\-/.=?A-Za-z]+$/.test(x.hi.q), 'hindi q ' + x.id);
    }
  }
  const texts = [...off.q, ...on.q].map((x) => x.en.q);
  assert.equal(new Set(texts).size, texts.length, 'duplicate questions');
  for (const c of off.cats) assert.ok(off.q.filter((x) => x.cat === c).length >= 10);
  assert.equal(CATEGORIES.length, 8);
});

test('server binding: online rules/bot use the online pool and play full matches', async () => {
  const online = (await import('./server/rules.js')).default;
  const { botMove: onBot } = await import('./server/bot.js');
  assert.notEqual(online, rules);
  assert.ok(online.lookup(1000000) === null);
  const on = JSON.parse(fs.readFileSync(new URL('server/online.json', import.meta.url)));
  const s = online.setup({ players: ['a', 'b'], options: { lang: 'hi' }, rng: rngFrom(4), now: T0 });
  assert.ok(on.q.some((x) => x.id === s.q.id));
  assert.equal(rules.lookup(s.q.id), null, 'offline pool must not contain online ids');
  const v = online.view(s, 'a');
  assert.ok(v.q.text && v.q.options.length === 4);
  assert.ok(on.q.find((x) => x.id === s.q.id).hi.q === v.q.text);
  assert.equal(botMove(online.view(s, 'b'), 'b', 'hard', rngFrom(1)), null, 'offline bot cannot answer online ids');
  const m = onBot(online.view(s, 'b'), 'b', 'hard', rngFrom(1));
  assert.equal(online.validate(s, 'b', m.move), null);
  const seats = ['a', 'b', 'c'].map((id) => ({ id, bot: 'medium' }));
  const end = playMatch(seats, rngFrom(3), undefined, { questions: 15 }, { rules: online, botMove: onBot });
  assert.equal(end.phase, 'over');
});

test('no client code can reach games/quiz/server/ (answer-bearing online pool)', () => {
  const root = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));
  const clientDir = path.join(root, 'client');
  const bad = /games\/quiz\/server|quiz\/server\/|online\.json/;
  // 1. grep the whole client tree (source only)
  const walk = (d, out = []) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name === 'node_modules' || e.name === 'dist' || e.name.startsWith('.')) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p, out); else if (/\.(jsx?|mjs|cjs|css|html|json)$/.test(e.name)) out.push(p);
    }
    return out;
  };
  for (const f of walk(path.join(clientDir, 'src'))) {
    assert.ok(!bad.test(fs.readFileSync(f, 'utf8')), 'client file mentions the online pool: ' + f);
  }
  // 2. follow every relative import reachable from the client entry points of this game
  const seen = new Set();
  const visit = (file) => {
    if (seen.has(file) || !fs.existsSync(file)) return;
    seen.add(file);
    assert.ok(!file.split(path.sep).join('/').includes('games/quiz/server/'), 'client reaches ' + file);
    if (!/\.(jsx?|mjs)$/.test(file)) return;
    const src = fs.readFileSync(file, 'utf8');
    for (const m of src.matchAll(/(?:from\s+|import\s*\(\s*|import\s+)['"](\.{1,2}\/[^'"]+)['"]/g)) visit(path.resolve(path.dirname(file), m[1]));
  };
  const clientGame = path.join(clientDir, 'src', 'games', 'quiz');
  for (const f of ['Board.jsx', 'meta.js']) visit(path.join(clientGame, f));
  visit(path.join(root, 'games', 'quiz', 'index.js'));
  visit(path.join(root, 'games', 'quiz', 'bot.js'));
  assert.ok([...seen].some((f) => f.endsWith('offline.json')));
  assert.ok(![...seen].some((f) => f.endsWith('online.json')));
});

test('setup: defaults, option validation, first question', () => {
  const s = mk(['a', 'b', 'c'], { questions: 99, lang: 'fr', time: 10 });
  assert.deepEqual(s.options, { questions: 10, lang: 'en', time: 10 });
  assert.equal(s.phase, 'question');
  assert.ok(lookup(s.q.id));
});

test('scoring: speed bonus, wrong gives 0, one answer only', () => {
  assert.equal(pointsFor(0, 15), 150);
  assert.equal(pointsFor(15000, 15), 100);
  assert.equal(pointsFor(7500, 15), 125);
  let s = mk();
  const right = s.q.answer;
  s = ans(s, 'a', right, T0 + 3000);
  assert.equal(s.scores.a, pointsFor(3000, 15));
  assert.equal(rules.validate(s, 'a', { type: 'answer', choice: 0 }), 'already-answered');
  s = ans(s, 'b', (right + 1) % 4, T0 + 4000);
  assert.equal(s.scores.b, 0);
  assert.equal(s.phase, 'reveal');
  assert.equal(s.last.winnerId, 'a');
});

test('hidden info: view never carries the answer before reveal, nor others choices', () => {
  let s = mk(['a', 'b', 'c']);
  const right = s.q.answer;
  s = ans(s, 'a', (right + 1) % 4);
  const vb = rules.view(s, 'b');
  assert.equal(vb.reveal, null);
  assert.equal(vb.mine, null);
  assert.deepEqual(Object.keys(vb.q).sort(), ['difficulty', 'id', 'options', 'text']);
  assert.equal(vb.q.options.length, 4);
  assert.equal(vb.status.a, 'answered');
  assert.ok(!JSON.stringify(vb).includes('choice'));
  assert.ok(!('answer' in vb) && !('answer' in vb.q));
  assert.deepEqual(rules.view(s, 'a').mine, { choice: (right + 1) % 4 });
  assert.equal(rules.view(s, null).mine, null);
  s = ans(s, 'b', right);
  s = ans(s, 'c', right);
  const v = rules.view(s, 'b');
  assert.equal(v.reveal.answer, right);
  assert.equal(v.reveal.winnerId, 'b');
});

test('flow: reveal, winner picks category, next question, last round ends', () => {
  let s = mk(['a', 'b'], { questions: 10 });
  const r0 = s.q.id;
  s = ans(s, 'a', s.q.answer, T0 + 1000);
  s = ans(s, 'b', (s.q.answer + 1) % 4, T0 + 2000);
  assert.equal(rules.deadline(s), T0 + 2000 + REVEAL_MS);
  s = rules.onDeadline(s, ctx(s.endsAt));
  assert.equal(s.phase, 'pick');
  assert.equal(s.pickerId, 'a');
  assert.equal(s.offered.length, 3);
  assert.equal(new Set(s.offered).size, 3);
  assert.deepEqual(rules.actors(s), ['a']);
  assert.equal(rules.validate(s, 'b', { type: 'pick-category', id: s.offered[0] }), 'not-your-turn');
  assert.equal(rules.validate(s, 'a', { type: 'pick-category', id: 'nope' }), 'bad-category');
  assert.equal(rules.validate(s, 'a', { type: 'answer', choice: 0 }), 'round-closed');
  const v = rules.view(s, 'b');
  assert.equal(v.pickerId, 'a');
  const pick = s.offered[1];
  const s2 = rules.apply(s, 'a', { type: 'pick-category', id: pick }, ctx(s.endsAt + 3000));
  assert.equal(s2.phase, 'question');
  assert.equal(s2.cat, pick);
  assert.notEqual(s2.q.id, r0);
  assert.equal(lookup(s2.q.id).cat, pick);
  // timeout in pick uses first offered
  const s3 = rules.onDeadline(s, ctx(s.endsAt + PICK_MS));
  assert.equal(s3.phase, 'question');
  assert.equal(s3.cat, s.offered[0]);
});

test('no repeats within a match, and every match ends', () => {
  let s = mk(['a', 'b'], { questions: 20 }, 5);
  const seen = new Set();
  let guard = 0;
  while (s.phase !== 'over' && guard++ < 200) {
    if (s.phase === 'question') { seen.add(s.q.id); s = rules.onDeadline(s, ctx(s.endsAt)); }
    else s = rules.onDeadline(s, ctx(s.endsAt));
  }
  assert.equal(s.phase, 'over');
  assert.equal(seen.size, 20);
  assert.equal(rules.result(s).draw, true);
  assert.equal(rules.deadline(s), null);
});

test('timeout with no answers: no points, no picker, next round starts', () => {
  let s = mk();
  s = rules.onDeadline(s, ctx(s.endsAt));
  assert.equal(s.phase, 'reveal');
  assert.equal(s.last.winnerId, null);
  assert.equal(rules.view(s, 'a').status.a, 'missed');
  s = rules.onDeadline(s, ctx(s.endsAt));
  assert.equal(s.phase, 'question');
  assert.equal(s.round, 1);
});

test('removePlayer: continues with 2+, last one wins, picker leaving auto-picks', () => {
  let s = mk(['a', 'b', 'c', 'd']);
  s = ans(s, 'a', s.q.answer);
  s = ans(s, 'b', s.q.answer);
  s = ans(s, 'd', 0);
  s = rules.removePlayer(s, 'c', ctx());
  assert.equal(s.phase, 'reveal');
  s = rules.onDeadline(s, ctx(s.endsAt));
  assert.equal(s.phase, 'pick');
  const first = s.offered[0];
  s = rules.removePlayer(s, 'a', ctx(s.endsAt + 100));
  assert.equal(s.phase, 'question');
  assert.equal(s.cat, first);
  s = rules.removePlayer(s, 'b', ctx());
  assert.equal(s.phase, 'over');
  assert.deepEqual(rules.result(s).winners, ['d']);
  let t = mk(['a', 'b']);
  t = rules.removePlayer(t, 'a', ctx());
  assert.deepEqual(rules.result(t).winners, ['b']);
});

test('hostile input is rejected and state is untouched', () => {
  const s = mk();
  const frozen = JSON.stringify(s);
  const bad = [null, undefined, 5, 'x', [], {}, { type: 'answer' }, { type: 'answer', choice: 4 }, { type: 'answer', choice: -1 },
    { type: 'answer', choice: 1.5 }, { type: 'answer', choice: '1' }, { type: 'answer', choice: NaN }, { type: 'answer', choice: 1, extra: 1 },
    { type: 'pick-category', id: 'geo' }, { type: 'nope' }];
  for (const m of bad) assert.notEqual(rules.validate(s, 'a', m), null, JSON.stringify(m));
  assert.equal(rules.validate(s, 'zzz', { type: 'answer', choice: 0 }), 'not-in-game');
  assert.equal(JSON.stringify(s), frozen);
});

test('purity: apply never mutates, state survives JSON round-trip, deterministic', () => {
  const s = mk();
  const before = JSON.stringify(s);
  const s2 = rules.apply(s, 'a', { type: 'answer', choice: 0 }, ctx());
  assert.equal(JSON.stringify(s), before);
  assert.deepEqual(JSON.parse(JSON.stringify(s2)), s2);
  assert.deepEqual(mk(['a', 'b'], {}, 9), mk(['a', 'b'], {}, 9));
});

test('six players, simultaneous answers', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
  let s = mk(ids);
  assert.equal(rules.actors(s).length, 6);
  ids.forEach((id, i) => { s = ans(s, id, i % 4, T0 + 500 * (i + 1)); });
  assert.equal(s.phase, 'reveal');
});

test('bot: answers only its own view, picks categories, never acts when it should not', () => {
  const s = mk();
  const v = rules.view(s, 'b');
  const m = botMove(v, 'b', 'hard', rngFrom(3));
  assert.equal(rules.validate(s, 'b', m.move), null);
  assert.ok(m.thinkMs >= 900);
  assert.equal(botMove(rules.view(ans(s, 'b', 0), 'b'), 'b', 'hard', rngFrom(3)), null);
  const p = rules.onDeadline(ans(ans(s, 'a', s.q.answer), 'b', 0), ctx(T0 + 20000));
  assert.equal(botMove(rules.view(p, 'a'), 'a', 'easy', rngFrom(1)).move.type, 'pick-category');
  assert.equal(botMove(rules.view(p, 'b'), 'b', 'easy', rngFrom(1)), null);
});

test('bot strength: win rates near 30 / 50 / 70 percent against simulated humans', () => {
  const r = report(undefined, 600);
  for (const d of ['easy', 'medium', 'hard']) assert.ok(Math.abs(r[d] - TARGETS[d]) < 0.1, `${d}: ${r[d]}`);
  assert.ok(r.easy < r.medium && r.medium < r.hard);
});

test('bot speed: under 1 ms per move; full 6-seat bot matches always finish', () => {
  const s = mk();
  const v = rules.view(s, 'b');
  const t = performance.now();
  for (let i = 0; i < 1000; i++) botMove(v, 'b', 'hard', rngFrom(i));
  assert.ok((performance.now() - t) / 1000 < 1);
  const seats = ['a', 'b', 'c', 'd', 'e', 'f'].map((id, i) => ({ id, bot: ['easy', 'medium', 'hard'][i % 3] }));
  for (let i = 0; i < 10; i++) {
    const end = playMatch(seats, rngFrom(i + 1), undefined, { questions: 20 });
    assert.equal(end.phase, 'over');
    assert.ok(rules.result(end).winners.length >= 1);
  }
});

test('chatSecrets: the correct option is secret for everyone during a question only', () => {
  const s = mk(['a', 'b'], { lang: 'hi' });
  const b = lookup(s.q.id);
  const want = [b.hi.options[s.q.answer], b.en.options[s.q.answer]].filter((v, i, a) => a.indexOf(v) === i);
  assert.deepEqual(rules.chatSecrets(s, 'a'), want);
  assert.deepEqual(rules.chatSecrets(s, 'b'), want);
  assert.deepEqual(rules.chatSecrets(s, 'zz'), []);
  const r = rules.onDeadline(s, ctx(s.endsAt + 1));
  assert.equal(r.phase, 'reveal');
  assert.deepEqual(rules.chatSecrets(r, 'a'), []);
  const en = mk(['a', 'b'], { lang: 'en' });
  assert.deepEqual(rules.chatSecrets(en, 'a'), [lookup(en.q.id).en.options[en.q.answer]]);
});

test('difficulty rises through the match and nothing repeats', async () => {
  const { default: online } = await import('./server/rules.js');
  for (const r of [rules, online]) {
    let x = 3;
    const rng = () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 4294967296; };
    let s = r.setup({ players: ['a', 'b'], options: { questions: 20 }, rng, now: 0 });
    const diffs = [];
    const ids = [];
    while (s.phase !== 'over') {
      if (s.phase === 'question') { const q = r.lookup(s.q.id); diffs.push(q.diff); ids.push(q.id); }
      s = r.onDeadline(s, { rng, now: r.deadline(s) });
    }
    assert.equal(new Set(ids).size, ids.length);
    const avg = (a) => a.reduce((p, c) => p + c, 0) / a.length;
    assert.ok(avg(diffs.slice(0, 6)) < avg(diffs.slice(-4)), diffs.join(','));
  }
});

test('quiz: a rematch in the same room repeats no question', () => {
  const rng = rngFrom(9);
  let previous = null;
  const matches = [];
  for (let m = 0; m < 5; m += 1) {
    let s = rules.setup({ players: ['a', 'b'], options: { questions: 20 }, rng, now: 0, previous });
    while (s.phase !== 'over') s = rules.onDeadline(s, { rng, now: s.endsAt });
    matches.push(s.used);
    assert.ok(s.past.length <= 3);
    previous = JSON.parse(JSON.stringify(s));
  }
  for (let m = 1; m < matches.length; m += 1) {
    assert.equal(matches[m].length, 20);
    assert.deepEqual(matches[m].filter((id) => matches[m - 1].includes(id)), []);
  }
});
