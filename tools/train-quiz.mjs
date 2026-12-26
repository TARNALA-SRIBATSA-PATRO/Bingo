// Fits the Quiz Antakshari bot's accuracy and speed (games/quiz/policy.json).
// Per difficulty, a bisection on the accuracy shift ("skill") finds the value where the bot wins
// about easy 30 % / medium 50 % / hard 70 % (draws count half) against a population of simulated
// humans, 1v1, 10 questions, 15 s, through the real rules module. Speed is fixed per level.
//   node tools/train-quiz.mjs          train and write policy.json
//   node tools/train-quiz.mjs --eval   report the current policy.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import rules from '../games/quiz/index.js';
import { botMove, accuracy, responseMs, gauss, POLICY } from '../games/quiz/bot.js';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'games', 'quiz', 'policy.json');
export const TARGETS = { easy: 0.3, medium: 0.5, hard: 0.7 };
const SPEED = { easy: 0.3, medium: 0, hard: -0.25 };

export function rngFrom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const drawHuman = (rng) => ({ skill: 0.5 * gauss(rng), speed: 0.25 * gauss(rng) });

// Plays one match through the rules. seats: [{ id, bot: difficulty } | { id, human }].
export function playMatch(seats, rng, policy = POLICY, options = {}, kit = { rules, botMove }) {
  const { rules, botMove } = kit;
  const T0 = 1_000_000;
  let now = T0;
  let s = rules.setup({ players: seats.map((x) => x.id), options, rng, now });
  let guard = 0;
  while (s.phase !== 'over' && guard++ < 500) {
    if (s.phase === 'question') {
      const lim = s.options.time * 1000;
      const plays = seats.map((seat) => {
        const info = rules.lookup(s.q.id);
        if (seat.bot) {
          const m = botMove(rules.view(s, seat.id), seat.id, seat.bot, rng, policy);
          return { id: seat.id, ms: m.thinkMs, move: m.move };
        }
        const right = rng() < accuracy(policy.base, info.diff, seat.human.skill);
        const wrong = [0, 1, 2, 3].filter((i) => i !== info.answer);
        const choice = right ? info.answer : wrong[Math.floor(rng() * 3)];
        return { id: seat.id, ms: responseMs(policy.base, info.diff, seat.human.speed, rng), move: { type: 'answer', choice } };
      }).filter((p) => p.ms < lim).sort((a, b) => a.ms - b.ms);
      for (const p of plays) {
        if (s.phase !== 'question') break;
        s = rules.apply(s, p.id, p.move, { rng, now: s.startedAt + p.ms });
      }
      if (s.phase === 'question') { now = s.endsAt; s = rules.onDeadline(s, { rng, now }); }
    } else if (s.phase === 'pick') {
      s = rules.apply(s, s.pickerId, { type: 'pick-category', id: s.offered[Math.floor(rng() * s.offered.length)] }, { rng, now: s.endsAt - 5000 });
    } else {
      now = s.endsAt;
      s = rules.onDeadline(s, { rng, now });
    }
  }
  return s;
}

export function winRate(difficulty, policy, matches = 400, seed0 = 1) {
  let score = 0;
  for (let i = 0; i < matches; i++) {
    const rng = rngFrom(seed0 * 100003 + i * 7919);
    const human = drawHuman(rng);
    const botFirst = i % 2 === 0;
    const seats = botFirst ? [{ id: 'bot', bot: difficulty }, { id: 'hum', human }] : [{ id: 'hum', human }, { id: 'bot', bot: difficulty }];
    const r = rules.result(playMatch(seats, rng, policy));
    if (r.draw) score += 0.5; else if (r.winners.includes('bot')) score += 1;
  }
  return score / matches;
}

export function report(policy = POLICY, matches = 400) {
  return Object.fromEntries(['easy', 'medium', 'hard'].map((d) => [d, winRate(d, policy, matches)]));
}

function train() {
  const policy = JSON.parse(JSON.stringify(POLICY));
  for (const d of ['easy', 'medium', 'hard']) {
    let lo = -4, hi = 4;
    policy.difficulty[d].speed = SPEED[d];
    for (let it = 0; it < 12; it++) {
      const mid = (lo + hi) / 2;
      policy.difficulty[d].skill = mid;
      if (winRate(d, policy, 500, 7) < TARGETS[d]) lo = mid; else hi = mid;
    }
    policy.difficulty[d].skill = Math.round(((lo + hi) / 2) * 1000) / 1000;
  }
  fs.writeFileSync(OUT, JSON.stringify(policy));
  return policy;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  if (process.argv.includes('--eval')) console.log(report(POLICY, 1000));
  else { const p = train(); console.log(JSON.stringify(p.difficulty)); console.log(report(p, 1000)); }
}
