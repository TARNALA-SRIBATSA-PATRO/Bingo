import test from 'node:test';
import assert from 'node:assert/strict';
import game, { loadWords, getWords, splitUnits, setWords, MAX_LANTERNS, HI_CONSONANTS, CATEGORIES, BETWEEN_MS, SOLVE_BONUS, POINTS_PER_TILE } from './index.js';
import { botMove, candidates } from './bot.js';
import fs from 'node:fs';

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
await game.prepare();
const P = ['a', 'b', 'c', 'd'];
const start = (o = {}, n = 2, seed = 1) => game.setup({ players: P.slice(0, n), options: o, rng: mulberry32(seed), now: 1000 });
// Replace the word with a known one (tests only; state is plain JSON).
const withWord = (s, text) => {
  const c = JSON.parse(JSON.stringify(s));
  const known = (getWords(c.options.language) || []).find((w) => w.t === text);
  c.words[c.round - 1] = { t: text, c: known ? known.c : 'things' };
  c.cat = c.words[c.round - 1].c;
  c.units = splitUnits(text, c.options.language);
  c.revealed = c.units.map(() => false); c.guessed = []; c.wrong = [];
  return c;
};
const L = (s, ch, now = 2000) => game.apply(s, s.turn, { type: 'letter', ch }, { now });

test('word files: size, count, shape', () => {
  for (const lang of ['en', 'hi']) {
    const size = fs.statSync(new URL(`./words-${lang}.json`, import.meta.url)).size;
    assert.ok(size < 30 * 1024, `${lang} size ${size}`);
    const list = getWords(lang);
    assert.ok(list.length >= 300, `${lang} has ${list.length}`);
    assert.equal(new Set(list.map((w) => w.t)).size, list.length);
    for (const w of list) {
      assert.equal(w.u.join(''), w.t);
      assert.equal(w.t, w.t.normalize('NFC'));
    }
  }
  // Hindi words use only simple aksharas (ड़ and ढ़ count as letters).
  for (const w of getWords('hi')) assert.ok(/^(?:(?:[\u0921\u0922]\u093C|[क-ह])[ािीुूेैोौंँ]?|[अआइईउऊएऐओऔ])+$/u.test(w.t), w.t);
  // Correct spellings with the nukta letters, split into one unit each.
  assert.deepEqual(splitUnits('लड़की', 'hi'), ['ल', 'ड़', 'की']);
  assert.deepEqual(splitUnits('\u095C', 'hi'), ['\u0921\u093C']); // precomposed ड़ normalises to the same unit
  assert.ok(HI_CONSONANTS.includes('\u0921\u093C') && HI_CONSONANTS.includes('\u0922\u093C'));
  const hi = getWords('hi').map((w) => w.t);
  for (const w of ['केकड़ा', 'लड़का', 'खिचड़ी', 'चिड़िया']) assert.ok(hi.includes(w), w);
  for (const w of ['केकडा', 'लडका', 'मधुमास']) assert.ok(!hi.includes(w), w); // misspelt or wrong topic
  assert.ok(!getWords('hi').some((w) => w.c === 'animals' && w.t === 'खरबूजा'));
  for (const w of getWords('hi')) assert.ok(CATEGORIES.includes(w.c), w.c);
  assert.deepEqual(splitUnits('काला', 'hi'), ['का', 'ला']);
  assert.equal(splitUnits('क्ष', 'hi'), null);
  assert.equal(splitUnits('कि\u093C', 'hi'), null);
  assert.equal(splitUnits('ab1', 'en'), null);
  assert.deepEqual(splitUnits('का'.normalize('NFD'), 'hi'), ['का']);
});

test('setup, options, defaults', () => {
  const s = start();
  assert.equal(s.options.language, 'en');
  assert.equal(s.options.words, 1);
  assert.equal(s.options.turnTime, 15);
  assert.equal(s.words.length, 2);
  assert.equal(s.turn, 'a');
  assert.equal(s.lit, MAX_LANTERNS);
  assert.equal(game.deadline(s), 1000 + 15000);
  assert.deepEqual(game.actors(s), ['a']);
  assert.equal(start({ words: 2 }, 3).words.length, 6);
  assert.equal(start({ language: 'hi', turnTime: 25 }).options.turnTime, 25);
  assert.throws(() => start({ words: 3 }));
  assert.throws(() => start({ language: 'fr' }));
  assert.throws(() => start({ turnTime: 20 }));
  assert.throws(() => game.setup({ players: ['a'], options: {} }));
  assert.throws(() => game.setup({ players: ['a', 'a'], options: {} }));
  assert.throws(() => game.setup({ players: ['a', 'b', 'c', 'd', 'e'], options: {} }));
  // Distinct words, deterministic by seed.
  const t = start({ words: 2 }, 4, 9);
  assert.equal(new Set(t.words.map((w) => w.t)).size, 8);
  assert.deepEqual(start({}, 2, 5).words, start({}, 2, 5).words);
});

test('view hides the word until it ends', () => {
  let s = withWord(start(), 'lantern');
  let v = game.view(s, 'b');
  assert.ok(v.word.every((x) => x === null));
  assert.ok(!JSON.stringify(v).includes('lantern'));
  s = L(s, 'n');
  v = game.view(s, null);
  assert.deepEqual(v.word, [null, null, 'n', null, null, null, 'n']);
  assert.ok(!JSON.stringify(v).includes('lantern'));
  assert.equal(v.cat, 'things');
  for (const bad of ['l', 'a', 'e', 'r', 't']) assert.ok(!JSON.stringify(game.view(s, 'b').word).includes(`"${bad}"`) || bad === 'n');
  assert.equal(v.len, 7);
  JSON.parse(JSON.stringify(v));
  // After the word the answer is public.
  const done = game.apply(s, s.turn, { type: 'solve', text: 'lantern' }, { now: 3000 });
  assert.equal(game.view(done, 'b').word.join(''), 'lantern');
});

test('scoring: correct letters, go again, wrong passes, lantern goes out', () => {
  let s = withWord(start(), 'lantern');
  s = L(s, 'n'); // 2 tiles
  assert.equal(s.scores.a, 2 * POINTS_PER_TILE);
  assert.equal(s.turn, 'a');
  assert.equal(s.lit, 7);
  assert.deepEqual(s.revealed.map(Number), [0, 0, 1, 0, 0, 1, 0].map((_, i) => ('lantern'[i] === 'n' ? 1 : 0)));
  s = L(s, 'z');
  assert.equal(s.lit, 6);
  assert.equal(s.turn, 'b');
  assert.deepEqual(s.wrong, ['z']);
  assert.equal(game.validate(s, 'b', { type: 'letter', ch: 'z' }), 'already-guessed');
  assert.equal(game.validate(s, 'b', { type: 'letter', ch: 'N' }), 'already-guessed');
  assert.equal(s.event.ok, false);
});

test('solve: right gives bonus, wrong costs two lanterns and passes', () => {
  let s = withWord(start(), 'lantern');
  s = L(s, 'l');
  const wrong = game.apply(s, 'a', { type: 'solve', text: 'lanterns' }, { now: 2000 });
  assert.equal(wrong.lit, 5);
  assert.equal(wrong.turn, 'b');
  const right = game.apply(wrong, 'b', { type: 'solve', text: 'LANTERN' }, { now: 2000 });
  assert.equal(right.scores.b, 6 * POINTS_PER_TILE + SOLVE_BONUS);
  assert.equal(right.outcome, 'solved');
  assert.equal(right.solvedBy, 'b');
  assert.equal(right.phase, 'between');
  assert.equal(right.deadline, 2000 + BETWEEN_MS);
  assert.deepEqual(game.actors(right), []);
});

test('completing the word with letters gives the bonus', () => {
  let s = withWord(start({ words: 2 }), 'lamp');
  for (const ch of 'lamp') s = L(s, ch);
  assert.equal(s.outcome, 'solved');
  assert.equal(s.scores.a, 4 * POINTS_PER_TILE + SOLVE_BONUS);
});

test('all lanterns out: word revealed, no bonus, next word starts with next player', () => {
  let s = withWord(start({ words: 2 }), 'lantern');
  for (const ch of 'zqxjvwk') s = L(s, ch);
  assert.equal(s.lit, 0);
  assert.equal(s.outcome, 'failed');
  assert.equal(s.solvedBy, null);
  assert.ok(Object.values(s.scores).every((x) => x === 0));
  assert.equal(game.view(s, 'a').word.join(''), 'lantern');
  assert.deepEqual(game.view(s, 'a').missed, [0, 1, 2, 3, 4, 5, 6]);
  assert.equal(game.validate(s, 'a', { type: 'letter', ch: 'e' }), 'round-over');
  const n = game.onDeadline(s, { now: 9000 });
  assert.equal(n.round, 2);
  assert.equal(n.turn, 'b');
  assert.equal(n.lit, 7);
  assert.equal(n.phase, 'play');
  assert.deepEqual(n.guessed, []);
});

test('two wrong solves can put the last lanterns out', () => {
  let s = withWord(start(), 'lantern');
  for (const ch of 'zqx') s = L(s, ch); // lit 4, turn alternates
  s = game.apply(s, s.turn, { type: 'solve', text: 'xxxxxxx' }, { now: 2000 }); // 2
  s = game.apply(s, s.turn, { type: 'solve', text: 'xxxxxxx' }, { now: 2000 }); // 0
  assert.equal(s.outcome, 'failed');
});

test('match ends after players x words and ranks scores', () => {
  let s = start({ words: 1 });
  s = withWord(s, 'lantern');
  s = game.apply(s, 'a', { type: 'solve', text: 'lantern' }, { now: 2000 });
  s = game.onDeadline(s, { now: 3000 });
  assert.equal(s.round, 2);
  assert.equal(s.turn, 'b'); // second word starts with the second player
  s = withWord(s, 'garden');
  s = L(s, 'x'); // b wrong -> a
  s = game.apply(s, 'a', { type: 'solve', text: 'garden' }, { now: 4000 });
  assert.equal(s.phase, 'over');
  assert.deepEqual(game.result(s), { winners: ['a'], draw: false, scores: s.scores });
  assert.equal(game.deadline(s), null);
  assert.equal(game.validate(s, 'a', { type: 'letter', ch: 'g' }), 'game-over');
  assert.deepEqual(game.onDeadline(s, { now: 9 }), s);
});

test('ties produce several winners and a draw flag', () => {
  let s = start();
  s = withWord(s, 'lantern');
  for (const ch of 'zqxjvwk') s = L(s, ch);
  s = game.onDeadline(s, { now: 5000 });
  s = withWord(s, 'garden');
  for (const ch of 'zqxjvwk') s = L(s, ch);
  assert.equal(s.phase, 'over');
  assert.deepEqual(game.result(s).winners, ['a', 'b']);
  assert.equal(game.result(s).draw, true);
});

test('timer: timeout passes the turn without a lantern; idle tables give the word up', () => {
  let s = start({}, 3);
  s = game.onDeadline(s, { now: 20000 });
  assert.equal(s.turn, 'b');
  assert.equal(s.lit, 7);
  assert.equal(s.event.kind, 'pass');
  assert.equal(s.event.auto, true);
  assert.equal(s.timeouts.a, 1);
  assert.equal(game.deadline(s), 20000 + 15000);
  for (let i = 0; i < 5; i++) s = game.onDeadline(s, { now: 30000 + i });
  assert.equal(s.phase, 'between');
  assert.equal(s.outcome, 'failed');
  assert.equal(game.deadline(s), 30004 + BETWEEN_MS);
});

test('removePlayer: turn moves on, last player standing wins', () => {
  let s = start({}, 3);
  let r = game.removePlayer(s, 'a', { now: 5000 });
  assert.equal(r.turn, 'b');
  assert.deepEqual(r.order, ['b', 'c']);
  assert.equal(r.phase, 'play');
  assert.equal(game.validate(r, 'a', { type: 'letter', ch: 'e' }), 'not-a-player');
  assert.equal(game.deadline(r), 5000 + 15000);
  r = game.removePlayer(r, 'b', { now: 6000 });
  assert.equal(r.phase, 'over');
  assert.deepEqual(game.result(r).winners, ['c']);
  assert.equal(game.removePlayer(s, 'zzz'), s);
  // Not their turn: turn stays.
  const q = game.removePlayer(s, 'c', { now: 5000 });
  assert.equal(q.turn, 'a');
  // Leaving during the pause between words.
  let b = withWord(s, 'lantern');
  b = game.apply(b, 'a', { type: 'solve', text: 'lantern' }, { now: 1 });
  b = game.removePlayer(b, 'a', { now: 2 });
  const nb = game.onDeadline(b, { now: 3 });
  assert.equal(nb.turn, b.order[1 % b.order.length]);
});

test('hostile input', () => {
  const s = withWord(start(), 'lantern');
  const bad = [
    null, undefined, 5, 'x', [], {}, { type: 'letter' }, { type: 'letter', ch: 5 }, { type: 'letter', ch: '' },
    { type: 'letter', ch: 'ab' }, { type: 'letter', ch: '1' }, { type: 'letter', ch: 'é' }, { type: 'letter', ch: 'a', extra: 1 },
    { type: 'letter', ch: 'का' }, { type: 'solve' }, { type: 'solve', text: '' }, { type: 'solve', text: 'a'.repeat(41) },
    { type: 'solve', text: 'lan tern' }, { type: 'solve', text: 'x', ch: 'a' }, { type: 'solve', text: 42 }, { type: 'pass' },
    { type: '__proto__', ch: 'a' },
  ];
  for (const m of bad) assert.ok(game.validate(s, 'a', m), JSON.stringify(m));
  assert.equal(game.validate(s, 'b', { type: 'letter', ch: 'a' }), 'not-your-turn');
  assert.equal(game.validate(s, 'x', { type: 'letter', ch: 'a' }), 'not-a-player');
  assert.equal(game.validate(s, 'a', { type: 'letter', ch: 'a' }), null);
  assert.equal(game.validate(s, 'a', { type: 'letter', ch: 'A' }), null);
  assert.throws(() => game.apply(s, 'b', { type: 'letter', ch: 'a' }));
  assert.throws(() => game.apply(s, 'a', { type: 'letter', ch: 'ab' }));
});

test('Hindi: aksharas are the guess unit, NFC normalised', () => {
  let s = start({ language: 'hi' });
  s = withWord(s, 'कमल');
  assert.equal(game.validate(s, 'a', { type: 'letter', ch: 'का' }), null);
  assert.equal(game.validate(s, 'a', { type: 'letter', ch: 'a' }), 'bad-letter');
  assert.equal(game.validate(s, 'a', { type: 'letter', ch: 'कमल' }), 'bad-letter');
  assert.equal(game.validate(s, 'a', { type: 'letter', ch: '\u094D' }), 'bad-letter');
  s = L(s, 'क');
  assert.deepEqual(game.view(s, 'b').word, ['क', null, null]);
  s = L(s, 'का'); // a different akshara: wrong
  assert.equal(s.lit, 6);
  const solved = game.apply(s, s.turn, { type: 'solve', text: 'कमल'.normalize('NFD') }, { now: 5 });
  assert.equal(solved.outcome, 'solved');
  // The matra form is its own unit.
  let t = withWord(start({ language: 'hi' }), 'काला');
  t = L(t, 'ला');
  assert.deepEqual(game.view(t, null).word, [null, 'ला']);
  assert.equal(game.view(t, null).len, 2);
});

test('purity: no mutation, JSON round-trip, determinism', () => {
  const s = withWord(start({ words: 2 }, 3), 'lantern');
  const frozen = JSON.stringify(s);
  const steps = [
    () => game.apply(s, 'a', { type: 'letter', ch: 'n' }, { now: 5 }),
    () => game.apply(s, 'a', { type: 'letter', ch: 'z' }, { now: 5 }),
    () => game.apply(s, 'a', { type: 'solve', text: 'lantern' }, { now: 5 }),
    () => game.onDeadline(s, { now: 99999 }),
    () => game.removePlayer(s, 'a', { now: 5 }),
  ];
  for (const f of steps) {
    const out = f();
    assert.equal(JSON.stringify(s), frozen);
    assert.deepEqual(JSON.parse(JSON.stringify(out)), out);
    assert.deepEqual(f(), out);
    JSON.parse(JSON.stringify(game.view(out, 'a')));
  }
  const v = game.view(s, 'a');
  v.word[0] = 'Q'; v.wrong.push('q');
  assert.equal(JSON.stringify(s), frozen);
});

// ---- bot ---------------------------------------------------------------------------------
function playSolo(lang, difficulty, seed, nWords) {
  const rng = mulberry32(seed);
  const list = getWords(lang);
  let solved = 0, lanternsLeft = 0, guesses = 0, maxMs = 0;
  for (let i = 0; i < nWords; i++) {
    const w = list[Math.floor(rng() * list.length)];
    let s = game.setup({ players: ['bot', 'x'], options: { language: lang }, rng, now: 0 });
    s = withWord(s, w.t);
    s.turn = 'bot';
    let n = 0;
    while (s.phase === 'play' && n++ < 60) {
      s.turn = 'bot';
      const t0 = performance.now();
      const r = botMove(game.view(s, 'bot'), 'bot', difficulty, rng);
      maxMs = Math.max(maxMs, performance.now() - t0);
      assert.equal(game.validate(s, 'bot', r.move), null, JSON.stringify(r.move));
      assert.ok(r.thinkMs >= 400 && r.thinkMs <= 2500);
      s = game.apply(s, 'bot', r.move, { now: 0, rng });
      guesses++;
    }
    if (s.outcome === 'solved') { solved++; lanternsLeft += s.lit; }
  }
  return { solved: solved / nWords, avgLit: lanternsLeft / Math.max(1, solved), guesses: guesses / nWords, maxMs };
}

test('bot: valid moves, hidden info only, difficulty ordering, speed', () => {
  const out = {};
  for (const lang of ['en', 'hi']) {
    for (const d of ['easy', 'medium', 'hard']) out[`${lang}-${d}`] = playSolo(lang, d, 7, 150);
  }
  console.log(JSON.stringify(out, null, 1));
  for (const lang of ['en', 'hi']) {
    const e = out[`${lang}-easy`], m = out[`${lang}-medium`], h = out[`${lang}-hard`];
    assert.ok(h.solved >= (lang === 'en' ? 0.97 : 0.7), `${lang} hard ${h.solved}`);
    assert.ok(h.solved >= m.solved && m.solved >= e.solved - 0.05, `${lang} ordering`);
    for (const k of [e, m, h]) assert.ok(k.maxMs < 50, `${lang} slow ${k.maxMs}`);
  }
  // Random baseline: always guesses a random unused letter.
  const rng = mulberry32(3);
  let ok = 0;
  for (let i = 0; i < 150; i++) {
    const list = getWords('en');
    let s = withWord(start(), list[Math.floor(rng() * list.length)].t);
    while (s.phase === 'play') {
      const free = 'abcdefghijklmnopqrstuvwxyz'.split('').filter((c) => !s.guessed.includes(c) && !s.wrong.includes(c));
      s.turn = 'a';
      s = game.apply(s, 'a', { type: 'letter', ch: free[Math.floor(rng() * free.length)] }, { now: 0 });
    }
    if (s.outcome === 'solved') ok++;
  }
  console.log('random baseline solved', ok / 150);
  assert.ok(out['en-hard'].solved > ok / 150 + 0.4);
});

test('bot only reads the view; it does not see the answer', () => {
  const s = withWord(start(), 'lantern');
  const v = game.view(s, 'a');
  assert.equal(JSON.stringify(v).includes('lantern'), false);
  const r = botMove(v, 'a', 'hard', mulberry32(1));
  assert.equal(r.move.type, 'letter');
  assert.ok(candidates(v, 'a', 'hard', false).length > 10);
  assert.equal(botMove(v, 'b', 'hard', mulberry32(1)), null); // not its turn
});

test('bot solves when one candidate remains', () => {
  let s = withWord(start(), 'garden');
  for (const ch of 'garde') s = game.apply({ ...s, turn: 'a' }, 'a', { type: 'letter', ch }, { now: 0 });
  const v = game.view(s, 'a');
  const r = botMove(v, 'a', 'hard', mulberry32(1));
  assert.deepEqual(r.move, { type: 'solve', text: 'garden' });
});
