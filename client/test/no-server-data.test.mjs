// Server-only game files (games/<id>/server/**, e.g. the online quiz with its answers) must never
// be bundled into the client. After `npm run build`, no text from those files may appear in
// client/dist. Skipped when there is no build.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '..', '..');
const DIST = path.join(ROOT, 'client', 'dist');
const GAMES = path.join(ROOT, 'games');

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

// Distinctive strings from a server-only file: long string values from JSON, long string
// literals from code.
function samples(file) {
  const text = fs.readFileSync(file, 'utf8');
  const found = new Set();
  const add = (s) => { if (typeof s === 'string' && s.length >= 16) found.add(s); };
  if (file.endsWith('.json')) {
    const visit = (v) => {
      if (found.size >= 40) return;
      if (typeof v === 'string') add(v);
      else if (Array.isArray(v)) v.forEach(visit);
      else if (v && typeof v === 'object') Object.values(v).forEach(visit);
    };
    try { visit(JSON.parse(text)); } catch {}
  } else if (/\.(m?js)$/.test(file)) {
    for (const m of text.matchAll(/'([^'\n]{24,})'|"([^"\n]{24,})"/g)) {
      if (found.size >= 40) break;
      add(m[1] || m[2]);
    }
  }
  return [...found].filter(s => s.length >= 16);
}

test('client build contains nothing from games/*/server/', { skip: !fs.existsSync(DIST) && 'no client/dist build' }, () => {
  const serverFiles = fs.readdirSync(GAMES, { withFileTypes: true })
    .filter(d => d.isDirectory() && fs.existsSync(path.join(GAMES, d.name, 'server')))
    .flatMap(d => walk(path.join(GAMES, d.name, 'server')))
    .filter(f => /\.(json|m?js)$/.test(f));
  const needles = serverFiles.flatMap(f => samples(f).map(s => ({ s, f })));
  if (serverFiles.length) assert.ok(needles.length > 0, 'found text to look for');
  const shared = new Set();
  // Strings that also appear in shared (client-visible) game files are not secrets.
  for (const d of fs.readdirSync(GAMES, { withFileTypes: true })) {
    if (!d.isDirectory()) continue;
    for (const f of walk(path.join(GAMES, d.name))) {
      if (f.includes(`${path.sep}server${path.sep}`) || !/\.(json|m?js)$/.test(f)) continue;
      const text = fs.readFileSync(f, 'utf8');
      for (const n of needles) if (text.includes(n.s)) shared.add(n.s);
    }
  }
  const dist = walk(DIST).filter(f => /\.(js|json|html|css|map)$/.test(f)).map(f => fs.readFileSync(f, 'utf8')).join('\n');
  const leaks = needles.filter(n => !shared.has(n.s) && dist.includes(n.s));
  assert.deepEqual(leaks.map(l => `${path.relative(ROOT, l.f)}: ${l.s.slice(0, 40)}`), [], 'server-only text found in client/dist');
});
