// Prints one result file (or several) as compact text: server numbers, latency percentiles, errors.
import fs from 'node:fs';
for (const f of process.argv.slice(2)) {
  const j = JSON.parse(fs.readFileSync(f, 'utf8'));
  console.log(`\n### ${j.label} — ${j.users} users, ${j.durationSec}s, procs ${j.procs}, generator lag p99 ${j.generatorLagP99Ms} ms`);
  console.log('server', JSON.stringify(j.server));
  const want = ['connect', 'g:move', 'game:callNumber', 'g:chat', 'chat:send', 'g:quick', 'quick wait', 'storm resync', 'http /api/analytics/heartbeat', 'http /api/announcement', 'http /version.json'];
  for (const r of j.latency) if (want.includes(r.op)) console.log(`  ${r.op.padEnd(30)} n=${String(r.n).padStart(6)} p50=${r.p50} p95=${r.p95} p99=${r.p99} max=${r.max}`);
  console.log('errors', JSON.stringify(j.errors));
  console.log('counts', JSON.stringify({ users: j.counts['users connected'], never: j.counts['users never connected'], games: j.counts['games finished'], bingo: j.counts['bingo rounds finished'], moves: j.counts['g:move:ok'], stormFail: j.counts['storm reconnect failed'] }));
  console.log('lag by sample', j.samples.map((s) => `${s.t}:${s.lagP99Ms}/${s.cpuPct}%`).join(' '));
}
