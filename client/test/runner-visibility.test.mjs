// Runner games: you never crash into something that was not on screen. For many seeds a bot of
// medium skill runs until it crashes; the obstacle it hit must have been inside the drawn window
// (renderer.obstaclesInView, the same rule draw() uses) for at least 48 ticks (0.8 s) before, and
// every obstacle kind must have art. Also: hit boxes sit inside the drawn obstacle.
import test from 'node:test';
import assert from 'node:assert/strict';
import { getTrack, initSim, step, HIT_INSET, PD } from '../../games/runner/engine.js';
import { makeContext, plan } from '../../games/runner/bot.js';
import { obstaclesInView } from '../src/games/runner/renderer.js';
import gali from '../../games/galirunner/config.js';
import pahadi from '../../games/pahadidash/config.js';
import artGali from '../src/games/runner/art-gali.js';
import artPahadi from '../src/games/runner/art-pahadi.js';

const LEAD = 48;

for (const [cfg, art] of [[gali, artGali], [pahadi, artPahadi]]) {
  test(`${cfg.id}: every obstacle kind has art`, () => {
    for (const k of cfg.kinds) {
      const a = art.kinds[k.name];
      assert.ok(a && (typeof a.paint === 'function' || typeof a.decal === 'function'), `no art for ${k.name}`);
    }
  });

  test(`${cfg.id}: every crash is into an obstacle that was on screen for 0.8 s`, () => {
    let crashes = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const tr = getTrack(cfg, seed * 7919);
      const ctx = makeContext(cfg, seed * 7919, seed, seed % 2 ? 'easy' : 'medium');
      const s = initSim();
      const hist = [];
      while (s.al && s.t < 60 * 60 * 4) {
        hist.push(s.z);
        if (hist.length > LEAD + 2) hist.shift();
        step(s, tr, cfg, plan(ctx, s));
      }
      if (s.al || s.e === 'time' || !s.hk) continue; // a missed bend has no obstacle (its arrow shows from far away)
      crashes++;
      // The obstacle row the runner is in.
      const j = tr.rows.findIndex((r) => r.c[s.l] === s.hk && s.z > r.z && s.z - PD < r.z + r.dd[s.l]);
      assert.ok(j >= 0, `seed ${seed}: crash at ${s.z} with no obstacle row`);
      const id = j * 3 + s.l;
      const row = tr.rows[j];
      const kind = cfg.kinds[s.hk - 1];
      if (kind.act !== 'fall') {
        const ins = Math.min(HIT_INSET, row.dd[s.l] >> 2);
        assert.ok(s.z > row.z + ins, 'hit inside the forgiving edge');
      }
      const zBefore = hist[0] / 1000;
      const view = obstaclesInView(tr, zBefore - art.camBack, art.far || 70);
      assert.ok(view.includes(id), `seed ${seed}: ${kind.name} not on screen ${LEAD} ticks before the crash`);
    }
    assert.ok(crashes >= 20, `only ${crashes} crashes`);
  });
}
