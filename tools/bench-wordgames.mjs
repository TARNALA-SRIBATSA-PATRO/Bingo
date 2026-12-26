// Head to head: the hard bot against easy and against random-legal play, for each word game.
//   node tools/bench-wordgames.mjs [games] [ids...]
import { pickFrom } from '../games/wordkit/akshar.js';

const ids = process.argv.slice(3).length ? process.argv.slice(3) : ['shabd', 'crossword', 'anagram', 'wordladder', 'antakshari'];
const N = Number(process.argv[2]) || 200;
let seed = 5;
const rng = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };

// A player with no skill: a random legal-looking move at an easy player's pace.
async function randomPlayer(id) {
  if (id === 'shabd') {
    const { vocabulary } = await import('../games/shabd/core.js');
    return (v) => ({ move: { type: 'guess', word: pickFrom(vocabulary(v.options.lang).list, rng) }, thinkMs: 15000 });
  }
  if (id === 'crossword') return (v) => {
    const open = v.block.map((b, i) => (!b && !v.fixed.includes(i) ? i : -1)).filter((i) => i >= 0);
    const cell = pickFrom(open, rng);
    const ch = pickFrom('abcdefghijklmnopqrstuvwxyz'.split('').filter((c) => c !== v.cells[cell]), rng);
    return { move: { type: 'set', cell, ch }, thinkMs: 5000 };
  };
  if (id === 'anagram') {
    const { solutions } = await import('../games/anagram/index.js');
    return (v, me) => {
      const left = solutions(v.tiles, v.options.lang).filter((w) => !v.players[me].words.includes(w));
      return left.length ? { move: { type: 'word', word: pickFrom(left, rng) }, thinkMs: 12000 } : { move: null, thinkMs: 5000 };
    };
  }
  if (id === 'wordladder') {
    const { graph } = await import('../games/wordladder/index.js');
    return (v, me) => {
      const path = v.players[me].path;
      const next = graph(v.options.lang).next.get(path.at(-1)).filter((w) => !path.includes(w));
      if (!next.length || path.length > 25) return { move: { type: 'undo' }, thinkMs: 5000 };
      return { move: { type: 'step', word: pickFrom(next, rng) }, thinkMs: 5000 };
    };
  }
  const { wordList } = await import('../games/antakshari/index.js');
  return (v) => {
    const all = wordList(v.options.lang, v.options.category);
    const used = new Set(v.words.map((w) => w.text));
    const left = (v.key ? all.starts.get(v.key) || [] : all.list).filter((w) => !used.has(w) && w.length >= 3);
    // A casual player who finds a word half of the time.
    return { move: left.length && rng() < 0.6 ? { type: 'word', text: pickFrom(left, rng) } : { type: 'pass' }, thinkMs: 6000 };
  };
}

// Simulated clock: each seat moves when its think time is up.
export function play(rules, players, options) {
  const seats = Object.keys(players);
  let s = rules.setup({ players: seats, options, rng, now: 0 });
  let now = 0;
  const due = new Map();
  let slowest = 0;
  for (let step = 0; step < 5000 && !rules.result(s); step++) {
    for (const id of rules.actors(s)) {
      if (due.has(id)) continue;
      const t = performance.now();
      const out = players[id](rules.view(s, id), id);
      slowest = Math.max(slowest, performance.now() - t);
      due.set(id, { at: now + out.thinkMs, move: out.move });
    }
    const actors = rules.actors(s);
    const next = [...due].filter(([id, d]) => actors.includes(id) && d.move).sort((a, b) => a[1].at - b[1].at)[0];
    const end = rules.deadline(s);
    if (next && (end == null || next[1].at <= end)) {
      const [id, d] = next;
      due.delete(id);
      now = d.at;
      if (!rules.validate(s, id, d.move)) s = rules.apply(s, id, d.move, { rng, now });
    } else {
      now = end;
      s = rules.onDeadline(s, { rng, now });
      due.clear();
    }
    for (const [id, d] of due) if (!d.move && d.at <= now + 1) due.delete(id);
  }
  return { result: rules.result(s), slowest };
}

for (const id of ids) {
  const rules = (await import(`../games/${id}/index.js`)).default;
  const { botMove } = await import(`../games/${id}/bot.js`);
  const level = (d) => (v, me) => botMove(v, me, d, rng);
  const random = await randomPlayer(id);
  for (const [name, other] of [['easy', level('easy')], ['random', random]]) {
    let w = 0;
    let l = 0;
    let slowest = 0;
    for (let g = 0; g < N; g++) {
      const hard = `h${g}`;
      const foe = `o${g}`;
      const players = g % 2 ? { [hard]: level('hard'), [foe]: other } : { [foe]: other, [hard]: level('hard') };
      const out = play(rules, players, { lang: 'en' });
      slowest = Math.max(slowest, out.slowest);
      if (out.result?.winners.includes(hard) && out.result.winners.length === 1) w++;
      else if (out.result?.winners.includes(foe) && out.result.winners.length === 1) l++;
    }
    console.log(`${id}: hard vs ${name}: ${w} wins, ${l} losses, ${N - w - l} draws of ${N} (slowest move ${slowest.toFixed(0)} ms)`);
  }
}
