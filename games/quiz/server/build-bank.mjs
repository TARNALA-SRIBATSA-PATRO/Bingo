// Builds the two question pools from the bilingual sources in server/src/src-*.txt.
// Line: cat|difficulty|English question|correct;wrong;wrong;wrong|Hindi question|correct;wrong;wrong;wrong
// A Hindi option of "=" reuses the English option. The correct option is moved to a slot derived
// from the question id (spread evenly, same slot in both languages).
//
//   ../offline.json     ~15 questions per category, bundled into the client for offline bot games
//   online.json         everything else; lives ONLY on the server and is never imported by client code
//
//   node games/quiz/server/build-bank.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DIR = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(DIR, 'src');
const PER_CAT_OFFLINE = 15;
const place = (opts, slot) => { const [c, ...w] = opts; const o = [...w]; o.splice(slot, 0, c); return o; };
const all = [];
let id = 0;
for (const f of fs.readdirSync(SRC).filter((x) => /^src-.*\.txt$/.test(x)).sort()) {
  for (const raw of fs.readFileSync(path.join(SRC, f), 'utf8').split(/\r?\n/)) {
    const line = raw.trim(); if (!line) continue;
    const p = line.split('|');
    if (p.length !== 6) throw new Error(`${f}: bad field count: ${line}`);
    const [cat, d, qe, oe, qh, oh] = p;
    const e = oe.split(';').map((s) => s.trim());
    const h = oh.split(';').map((s, i) => (s.trim() === '=' ? e[i] : s.trim()));
    if (e.length !== 4 || h.length !== 4 || new Set(e).size !== 4 || new Set(h).size !== 4) throw new Error(`bad options: ${line}`);
    id += 1;
    const slot = (id * 7 + (id >> 2)) % 4;
    all.push({ id, cat, diff: Number(d), answer: slot,
      en: { q: qe.trim(), options: place(e, slot) }, hi: { q: qh.trim(), options: place(h, slot) } });
  }
}
const cats = [...new Set(all.map((q) => q.cat))];
const offIds = new Set();
for (const c of cats) {
  const list = all.filter((q) => q.cat === c);
  for (let i = 0; i < PER_CAT_OFFLINE; i++) offIds.add(list[Math.floor((i * list.length) / PER_CAT_OFFLINE)].id);
}
const off = all.filter((q) => offIds.has(q.id));
const on = all.filter((q) => !offIds.has(q.id));
fs.writeFileSync(path.join(DIR, '..', 'offline.json'), JSON.stringify({ cats, q: off }));
fs.writeFileSync(path.join(DIR, 'online.json'), JSON.stringify({ cats, q: on }));
console.log(`offline ${off.length}, online ${on.length}, categories: ${cats.join(', ')}`);
