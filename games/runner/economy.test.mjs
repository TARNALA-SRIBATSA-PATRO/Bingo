// Run: node --test games/runner/economy.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from './economy.js';
import { UPGRADE_KINDS, MAX_LEVEL, dayIndex, initSim } from './engine.js';

const DAY_MS = 86400000;
const NOW = Date.UTC(2026, 11, 26, 6, 0, 0); // noon IST
const DAY = dayIndex(NOW);
const run = (over = {}) => ({ ...E.runSummary(initSim(), { game: 'galirunner' }), ...over });
const seq = (vals) => { let i = 0; return () => vals[i++ % vals.length]; };

test('defaultState is valid and survives sanitize unchanged', () => {
  const d = E.defaultState();
  assert.deepEqual(E.sanitize(d), d);
  assert.equal(d.v, 1);
  assert.equal(d.mult, 1);
  assert.deepEqual(d.owned, { chars: ['runner'], outfits: ['everyday'] });
  assert.deepEqual(Object.keys(d.levels), UPGRADE_KINDS);
});

test('sanitize never throws on garbage', () => {
  const bad = [
    undefined, null, 0, 1, -1, NaN, Infinity, '', 'x', '{"coins":5}', [], [1, 2], true, () => 1, Symbol('s'),
    { coins: 'lots' }, { coins: NaN }, { coins: -50 }, { coins: 1e30 }, { coins: Infinity },
    { levels: { magnet: 99, double: -3, ride: 2.7, kite: 'x', chappal: null } },
    { owned: { chars: ['dadi', 'bogus', 5, null], outfits: 'kurta' }, look: { char: 'dadi', outfit: 'festive' } },
    { tasks: { day: 'today', set: 'x' } }, { tasks: { day: DAY, done: -5, set: [{ id: 'x', n: -1, p: 1e9 }] } },
    { akshar: { day: DAY, lang: 'fr', found: [99, -1, 0, 0, 'a', 1.5] } }, { streak: { day: NaN, n: 1e12 } },
    { mult: 500, tokens: 1e9, potli: -2 }, { mult: 0 }, { last: { kind: 'evil', coins: 1e12 } },
    { best: { galirunner: 500, pahadidash: -1, 'a b': 4, __proto__x: 3, constructor: 9 } },
  ];
  for (const b of bad) {
    const s = E.sanitize(b);
    assert.equal(typeof s, 'object');
    assert.ok(Number.isInteger(s.coins) && s.coins >= 0 && s.coins <= E.MAX_COINS);
    assert.ok(s.mult >= 1 && s.mult <= E.MULT_CAP);
    assert.ok(s.tokens >= 0 && s.tokens <= E.MAX_TOKENS);
    assert.ok(s.potli >= 0 && s.potli <= E.MAX_POTLI);
    for (const k of UPGRADE_KINDS) assert.ok(Number.isInteger(s.levels[k]) && s.levels[k] >= 1 && s.levels[k] <= MAX_LEVEL);
    assert.ok(s.owned.chars.includes('runner') && s.owned.outfits.includes('everyday'));
    assert.ok(s.owned.chars.includes(s.look.char) && s.owned.outfits.includes(s.look.outfit));
    assert.doesNotThrow(() => JSON.stringify(s));
  }
  assert.equal(E.sanitize({ coins: 1e30 }).coins, E.MAX_COINS);
  assert.equal(E.sanitize({ coins: -50 }).coins, 0);
  assert.equal(E.sanitize({ mult: 500 }).mult, 30);
  const l = E.sanitize({ levels: { magnet: 99, double: -3, ride: 2.7 } }).levels;
  assert.deepEqual([l.magnet, l.double, l.ride, l.kite], [6, 1, 2, 1]);
  const o = E.sanitize({ owned: { chars: ['dadi', 'bogus'] }, look: { char: 'dadi', outfit: 'festive' } });
  assert.deepEqual(o.owned.chars, ['runner', 'dadi']);
  assert.equal(o.look.char, 'dadi');
  assert.equal(o.look.outfit, 'everyday');
  const b = E.sanitize({ best: { galirunner: 500, pahadidash: -1, 'a b': 4, constructor: 9 } }).best;
  assert.deepEqual(b, { galirunner: 500 });
  const ak = E.sanitize({ akshar: { day: DAY, lang: 'fr', found: [99, -1, 0, 0, 'a', 1.5] } }).akshar;
  assert.equal(ak.lang, 'en');
  assert.deepEqual(ak.found, [0]);
  assert.equal(ak.word, E.wordFor(DAY, 'en'));
});

test('sanitize drops prototype-pollution keys', () => {
  const evil = JSON.parse('{"__proto__":{"polluted":1},"coins":10,"constructor":{"prototype":{"x":1}},"best":{"__proto__":{"p":1}},"levels":{"__proto__":{"magnet":6}}}');
  const s = E.sanitize(evil);
  assert.equal(s.coins, 10);
  assert.equal({}.polluted, undefined);
  assert.equal(Object.prototype.polluted, undefined);
  assert.equal(s.levels.magnet, 1);
  assert.deepEqual(Object.keys(s.best), []);
  assert.equal(Object.getPrototypeOf(s), Object.prototype);
  assert.ok(!Object.keys(s).includes('constructor'));
});

test('sanitize re-derives tasks from their day (stored targets cannot be lowered)', () => {
  const tampered = { tasks: { day: DAY, done: 0, set: E.drawTasks(DAY, 0).map((t) => ({ ...t, n: 1, p: 5 })) } };
  const s = E.sanitize(tampered);
  const fresh = E.drawTasks(DAY, 0);
  s.tasks.set.forEach((t, i) => { assert.equal(t.n, fresh[i].n); assert.ok(t.p <= t.n); });
});

test('runSummary reads the sim counters', () => {
  const sim = { ...initSim(), z: 1234567, c: 88, nj: 3, ns: 4, nl: 5, nr: 1, nk: 2, nch: 1, nm: 2, lt: 3 };
  const r = E.runSummary(sim, { game: 'pahadidash', multiplayer: true, daily: true, verified: true });
  assert.deepEqual(r, {
    game: 'pahadidash', m: 1234, c: 88, jumps: 3, slides: 4, lanes: 5, rides: 1, kites: 2, chappals: 1, magnets: 2,
    letters: 3, diamonds: 0, multiplayer: true, daily: true, verified: true,
  });
  assert.doesNotThrow(() => E.runSummary(null));
  assert.equal(E.runSummary({ z: -5, c: NaN }).m, 0);
});

test('one wallet shared by both games', () => {
  let s = E.defaultState();
  s = E.applyRun(s, run({ game: 'galirunner', c: 40, m: 300 }), { now: NOW, lang: 'en' }).state;
  const after1 = s.coins;
  s = E.applyRun(s, run({ game: 'pahadidash', c: 60, m: 200 }), { now: NOW, lang: 'en' }).state;
  assert.equal(s.coins, after1 + 60);
  assert.deepEqual(s.best, { galirunner: 300, pahadidash: 200 });
  // races do not set personal bests
  s = E.applyRun(s, run({ game: 'pahadidash', c: 1, m: 900, multiplayer: true }), { now: NOW }).state;
  assert.equal(s.best.pahadidash, 200);
});

test('daily tasks: same for a day, different the next day, 3 distinct, at most one rare', () => {
  const a = E.drawTasks(DAY, 0);
  assert.deepEqual(a, E.drawTasks(DAY, 0));
  assert.equal(a.length, 3);
  let differs = 0;
  for (let d = DAY; d < DAY + 60; d++) {
    const t = E.drawTasks(d, 0);
    assert.equal(new Set(t.map((x) => x.id)).size, 3);
    assert.ok(t.filter((x) => E.TASK_POOL.find((p) => p.id === x.id).rare).length <= 1);
    for (let set = 0; set < 6; set++) assert.equal(E.drawTasks(d, set).length, 3);
    if (JSON.stringify(t) !== JSON.stringify(E.drawTasks(d + 1, 0))) differs += 1;
  }
  assert.ok(differs >= 55);
  assert.notDeepEqual(E.drawTasks(DAY, 0), E.drawTasks(DAY + 1, 0));
  // refresh rolls over at IST midnight
  const s1 = E.refresh(E.defaultState(), { now: NOW, lang: 'en' });
  assert.equal(s1.tasks.day, DAY);
  const s2 = E.refresh(s1, { now: NOW + DAY_MS, lang: 'en' });
  assert.equal(s2.tasks.day, DAY + 1);
  assert.deepEqual(s2.tasks.set, E.drawTasks(DAY + 1, 0));
});

function finishSet(s, now) {
  const r = { c: 0, m: 0, jumps: 0, slides: 0, lanes: 0, rides: 0, kites: 0, chappals: 0, magnets: 0, letters: 0 };
  for (const t of E.refresh(s, { now }).tasks.set) {
    const def = E.TASK_POOL.find((p) => p.id === t.id);
    if (def.stat === 'runs') continue;
    r[def.stat] = Math.max(r[def.stat], t.n);
  }
  let out = E.applyRun(s, { game: 'galirunner', ...r }, { now });
  // a runs task may need more runs
  while (!out.rewards.setDone) out = E.applyRun(out.state, { game: 'galirunner', ...r }, { now });
  return out;
}

test('finishing a set raises the multiplier, gives a potli, draws a new set; caps at 30', () => {
  let s = E.refresh(E.defaultState(), { now: NOW });
  const out = finishSet(s, NOW);
  assert.equal(out.rewards.setDone, true);
  assert.equal(out.rewards.multUp, true);
  assert.equal(out.state.mult, 2);
  assert.equal(out.state.tasks.done, 1);
  assert.deepEqual(out.state.tasks.set, E.drawTasks(DAY, 1));
  assert.ok(out.state.potli >= 1);
  s = out.state;
  for (let i = 0; i < 40; i++) s = finishSet(s, NOW).state;
  assert.equal(s.mult, 30);
  const last = finishSet(s, NOW);
  assert.equal(last.rewards.setDone, true);
  assert.equal(last.rewards.multUp, false);
  assert.equal(last.state.mult, 30);
});

test('task modes: best-of-run vs summed over the day; partial progress kept', () => {
  const day = [...Array(400).keys()].map((i) => DAY + i).find((d) => {
    const ids = E.drawTasks(d, 0).map((t) => t.id);
    return ids.includes('coinsRun') && ids.includes('jumps');
  });
  assert.ok(day, 'some day has both coinsRun and jumps');
  const now = day * DAY_MS - 19800000 + 3600000;
  assert.equal(dayIndex(now), day);
  let s = E.refresh(E.defaultState(), { now });
  const tc = s.tasks.set.find((t) => t.id === 'coinsRun');
  const tj = s.tasks.set.find((t) => t.id === 'jumps');
  s = E.applyRun(s, run({ c: tc.n - 1, jumps: 5 }), { now }).state;
  s = E.applyRun(s, run({ c: tc.n - 1, jumps: 5 }), { now }).state;
  assert.equal(s.tasks.set.find((t) => t.id === 'coinsRun').p, tc.n - 1);
  assert.equal(s.tasks.set.find((t) => t.id === 'jumps').p, Math.min(tj.n, 10));
});

test('score: metres times multiplier plus coins', () => {
  assert.equal(E.score(100, 25, 3), 325);
  assert.equal(E.score(100, 25, 99), 100 * 30 + 25);
  assert.equal(E.score(-5, NaN, 0), 0);
});

test('upgrades: rising costs, level cap, multiplayer always base', () => {
  const costs = [1, 2, 3, 4, 5].map((lv) => E.upgradeCost('magnet', lv));
  assert.deepEqual(costs, E.UPGRADE_COSTS);
  for (let i = 1; i < costs.length; i++) assert.ok(costs[i] > costs[i - 1]);
  assert.equal(E.upgradeCost('magnet', MAX_LEVEL), null);
  assert.equal(E.upgradeCost('rocket', 1), null);
  let s = { ...E.defaultState(), coins: 100000 };
  let r = E.buyUpgrade(s, 'kite');
  assert.ok(r.ok);
  assert.equal(r.state.coins, 100000 - 200);
  assert.equal(r.state.levels.kite, 2);
  s = r.state;
  for (let i = 0; i < 10; i++) s = E.buyUpgrade(s, 'kite').state;
  assert.equal(s.levels.kite, MAX_LEVEL);
  assert.equal(E.buyUpgrade(s, 'kite').reason, 'max');
  assert.equal(s.coins, 100000 - E.UPGRADE_COSTS.reduce((a, b) => a + b, 0));
  assert.equal(E.buyUpgrade(E.defaultState(), 'magnet').reason, 'coins');
  assert.equal(E.buyUpgrade(E.defaultState(), 'nope').reason, 'unknown');
  assert.deepEqual(E.levelsFor(s), [1, 1, 1, 6, 1]);
  assert.deepEqual(E.levelsFor(s, { multiplayer: true }), [1, 1, 1, 1, 1]);
  assert.deepEqual(E.levelsFor({ levels: { magnet: 99 } }, { multiplayer: false }), [6, 1, 1, 1, 1]);
});

test('characters and outfits: buy, select, locked', () => {
  let s = { ...E.defaultState(), coins: 2000 };
  assert.equal(E.selectItem(s, 'chars', 'dadi').reason, 'locked');
  assert.equal(E.buyItem(s, 'chars', 'dadi').reason, 'coins');
  const r = E.buyItem(s, 'chars', 'schoolgirl');
  assert.ok(r.ok);
  assert.equal(r.state.coins, 500);
  assert.equal(r.state.look.char, 'schoolgirl');
  assert.equal(E.buyItem(r.state, 'chars', 'schoolgirl').reason, 'owned');
  s = E.selectItem(r.state, 'chars', 'runner').state;
  assert.equal(s.look.char, 'runner');
  assert.equal(E.buyItem(s, 'outfits', 'nope').reason, 'unknown');
  assert.equal(E.priceOf('chars', 'runner'), 0);
  assert.equal(E.priceOf('outfits', 'everyday'), 0);
});

test('revive: never in races, only with tokens', () => {
  const none = E.defaultState();
  assert.equal(E.canRevive(none), false);
  assert.equal(E.useRevive(none).ok, false);
  const one = { ...none, tokens: 1 };
  assert.equal(E.canRevive(one), true);
  assert.equal(E.canRevive(one, { multiplayer: true }), false);
  const r = E.useRevive(one);
  assert.ok(r.ok);
  assert.equal(r.state.tokens, 0);
  assert.equal(E.buyRevive(none).reason, 'coins');
  assert.equal(E.buyRevive({ ...none, coins: E.REVIVE_COST }).state.tokens, 1);
});

test('potli: weights sum to 100, every outcome reachable, only earned', () => {
  assert.equal(E.POTLI_TOTAL, 100);
  for (const row of E.POTLI_TABLE) assert.ok(row.weight > 0);
  const seen = new Set();
  for (let i = 0; i < 1000; i++) seen.add(E.potliRow(i / 1000).id);
  assert.deepEqual([...seen].sort(), E.POTLI_TABLE.map((r) => r.id).sort());
  // frequencies match the published weights
  const counts = {};
  for (let i = 0; i < 10000; i++) { const id = E.potliRow(i / 10000).id; counts[id] = (counts[id] || 0) + 1; }
  for (const row of E.POTLI_TABLE) assert.equal(counts[row.id], row.weight * 100);
  // no potli, no reward
  assert.equal(E.openPotli(E.defaultState(), () => 0.5).reward, null);
  const base = { ...E.defaultState(), potli: 3 };
  const c = E.openPotli(base, () => 0);
  assert.deepEqual(c.reward, { kind: 'coins', id: 'coins100', coins: 100 });
  assert.equal(c.state.potli, 2);
  assert.equal(c.state.coins, 100);
  assert.equal(E.openPotli(base, () => 0.8).reward.kind, 'revive');
  assert.equal(E.openPotli(base, () => 0.8).state.tokens, 1);
  const o = E.openPotli(base, () => 0.95);
  assert.equal(o.reward.kind, 'outfit');
  assert.ok(o.state.owned.outfits.includes(o.reward.outfit));
  // every outfit can come out of a potli
  const got = new Set();
  for (let i = 0; i < 2000; i++) got.add(E.openPotli(base, () => 0.9 + i / 20000).reward.outfit);
  for (const of of E.OUTFITS.filter((x) => x.price > 0)) assert.ok(got.has(of.id), of.id);
  // all owned: coins instead
  const full = { ...base, owned: { chars: ['runner'], outfits: E.OUTFITS.map((x) => x.id) } };
  assert.deepEqual(E.openPotli(full, () => 0.95).reward, { kind: 'coins', id: 'outfit', coins: 300 });
  // a broken rng does not throw
  assert.doesNotThrow(() => E.openPotli(base, () => { throw new Error('x'); }));
  assert.doesNotThrow(() => E.openPotli(base, () => NaN));
  assert.equal(typeof E.buyPotli, 'undefined');
});

test('Akshar Hunt: grapheme split for Hindi', () => {
  assert.deepEqual(E.splitGraphemes('पतंग'), ['प', 'तं', 'ग']);
  assert.deepEqual(E.splitGraphemes('दीया'), ['दी', 'या']);
  assert.deepEqual(E.splitGraphemes('आँगन'), ['आँ', 'ग', 'न']);
  assert.deepEqual(E.splitGraphemes('गुड़िया'), ['गु', 'ड़ि', 'या']);
  assert.deepEqual(E.splitGraphemes('कुल्फी'), ['कु', 'ल्फी']);
  assert.deepEqual(E.splitGraphemes('MANGO'), ['M', 'A', 'N', 'G', 'O']);
  assert.deepEqual(E.splitGraphemes(''), []);
  assert.deepEqual(E.splitGraphemes(null), []);
  assert.ok(E.WORDS.en.length >= 20 && E.WORDS.hi.length >= 20);
  for (const w of E.WORDS.hi) {
    const g = E.splitGraphemes(w);
    assert.equal(g.join(''), w);
    for (const t of g) assert.ok(!/^[\u093e-\u094d\u0901-\u0903\u093c]/.test(t), `${w}: tile ${t} starts with a mark`);
  }
  for (const w of E.WORDS.en) assert.match(w, /^[A-Z]{3,8}$/);
});

test('Akshar Hunt: letters reveal tiles in order and the word pays once', () => {
  const lang = 'hi';
  let s = E.refresh(E.defaultState(), { now: NOW, lang });
  const word = E.wordFor(DAY, lang);
  assert.equal(s.akshar.word, word);
  assert.equal(E.wordFor(DAY, lang), E.wordFor(DAY, lang));
  const len = E.splitGraphemes(word).length;
  let r = E.applyRun(s, run({ letters: 1 }), { now: NOW, lang });
  assert.deepEqual(r.rewards.letters, [0]);
  assert.equal(r.rewards.wordDone, false);
  const before = r.state.coins;
  r = E.applyRun(r.state, run({ letters: 50 }), { now: NOW, lang });
  assert.equal(r.rewards.letters.length, len - 1);
  assert.equal(r.rewards.wordDone, true);
  assert.equal(r.state.coins, before + E.WORD_REWARD.coins);
  r = E.applyRun(r.state, run({ letters: 5 }), { now: NOW, lang });
  assert.equal(r.rewards.wordDone, false);
  assert.deepEqual(r.rewards.letters, []);
  // a new day, a new word
  const next = E.refresh(r.state, { now: NOW + DAY_MS, lang });
  assert.deepEqual(next.akshar.found, []);
  assert.equal(next.akshar.day, DAY + 1);
  let changes = 0;
  for (let d = DAY; d < DAY + 30; d++) if (E.wordFor(d, 'en') !== E.wordFor(d + 1, 'en')) changes += 1;
  assert.ok(changes >= 20);
});

test('streak: consecutive days count up, gaps reset, days 3 and 7 give a potli', () => {
  let s = E.defaultState();
  const rewards = [];
  for (let i = 0; i < 8; i++) {
    const r = E.touchDay(s, NOW + i * DAY_MS);
    rewards.push(r.reward);
    s = r.state;
    assert.equal(E.touchDay(s, NOW + i * DAY_MS + 1000).reward, null); // same day: nothing
  }
  assert.deepEqual(rewards.map((r) => r.streak), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(rewards.map((r) => r.potli), [0, 0, 1, 0, 0, 0, 1, 0]);
  assert.equal(s.potli, 2);
  const gap = E.touchDay(s, NOW + 10 * DAY_MS);
  assert.equal(gap.state.streak.n, 1);
});

test('determinism and purity: same input, same output; input not mutated', () => {
  const s0 = E.refresh({ ...E.defaultState(), coins: 5000, potli: 2 }, { now: NOW, lang: 'en' });
  const snap = JSON.stringify(s0);
  const a = E.applyRun(s0, run({ c: 77, m: 400, jumps: 12, letters: 2 }), { now: NOW, lang: 'en' });
  const b = E.applyRun(s0, run({ c: 77, m: 400, jumps: 12, letters: 2 }), { now: NOW, lang: 'en' });
  assert.deepEqual(a, b);
  assert.equal(JSON.stringify(s0), snap);
  E.buyUpgrade(s0, 'magnet'); E.openPotli(s0, seq([0.3])); E.buyItem(s0, 'chars', 'schoolgirl'); E.useRevive(s0);
  assert.equal(JSON.stringify(s0), snap);
  assert.deepEqual(E.sanitize(JSON.parse(JSON.stringify(a.state))), a.state);
});

test('applyRun tolerates junk summaries and options', () => {
  for (const junk of [null, undefined, 5, 'x', { c: -5, m: NaN }, { c: 1e12 }]) {
    const r = E.applyRun(E.defaultState(), junk, { now: NOW });
    assert.ok(r.state.coins >= 0 && r.state.coins <= E.MAX_COINS);
  }
  assert.doesNotThrow(() => E.applyRun(E.defaultState(), run(), {}));
  assert.doesNotThrow(() => E.applyRun(undefined, run()));
});
