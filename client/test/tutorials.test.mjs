// Every game tutorial script (src/games/<id>/tutorial.js) replays through the game's real rules:
// it loads, every scripted move is legal (validate returns null), captions exist in en and hi,
// and the video is 30 to 100 seconds long. See src/play/tutorial/README.md.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { timeline, replay, lintScript, LANGS } from '../src/play/tutorial/script.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CLIENT_GAMES = path.join(HERE, '..', 'src', 'games');
const SHARED_GAMES = path.join(HERE, '..', '..', 'games');
const ids = fs.readdirSync(CLIENT_GAMES).filter((id) => fs.existsSync(path.join(CLIENT_GAMES, id, 'tutorial.js'))).sort();

test('at least the three reference tutorials exist', () => {
  for (const id of ['tictactoe', 'ludo', 'chess']) assert.ok(ids.includes(id), `${id}/tutorial.js`);
});

for (const id of ids) {
  test(`tutorial: ${id}`, async () => {
    const script = (await import(pathToFileURL(path.join(CLIENT_GAMES, id, 'tutorial.js')).href)).default;
    const mod = await import(pathToFileURL(path.join(SHARED_GAMES, id, 'index.js')).href);
    const rules = mod.default;
    // Word lists and other data some games load before setup (as catalog.loadGame does).
    const prepare = typeof rules.prepare === 'function' ? rules.prepare : typeof mod.prepare === 'function' ? mod.prepare : null;
    if (prepare) await prepare();

    assert.deepEqual(lintScript(script, rules), [], 'script shape, captions and chapters');

    const tl = timeline(script);
    assert.ok(tl.total >= 30000 && tl.total <= 100000, `length ${tl.total / 1000}s should be 30 to 100 s`);
    assert.ok(tl.chapters.length >= 4 && tl.chapters.length <= 8, `${tl.chapters.length} chapters, want 4 to 8`);
    for (const c of tl.chapters) for (const l of LANGS) assert.ok(c.title?.[l], `chapter ${c.id} title.${l}`);

    // Every move, in order, is checked with validate before it is applied (replay throws otherwise).
    const out = replay(script, rules, { now: 0 });
    assert.equal(out.error, null, out.error || '');
    assert.ok(out.state, 'final state');
    assert.ok(script.players.some((p) => p.id === out.me), 'me is one of the players');

    // The view the board gets is plain JSON at every moment of the video.
    tl.steps.forEach((s) => {
      for (let k = 0; k <= s.moves.length; k++) {
        const r = replay(script, rules, { step: s.index, moves: k, now: 0 });
        assert.equal(r.error, null, r.error || '');
        assert.doesNotThrow(() => JSON.stringify(rules.view(r.state, r.me)), `view at step ${s.index}`);
      }
    });

    // Deterministic: two replays end in the same state.
    assert.deepEqual(replay(script, rules, { now: 0 }).state, out.state);
  });
}
