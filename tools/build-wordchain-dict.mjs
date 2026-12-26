// Builds games/wordchain/words-en.json and words-hi.json from the curated lists in
// tools/wordchain-src/*.txt. No network. Run: node tools/build-wordchain-dict.mjs
//
// Output shape: { v:1, lang, w:"all words, most common first, space separated",
//                 places:"subset", food:"subset", animals:"subset" }
// "any" category = every word in w. Words in places/food/animals are also in w.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { normalize, shapeOk, wordLength, MIN_LEN } from '../games/wordchain/lang.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const blocked = JSON.parse(readFileSync(path.join(root, 'server/data/blocked-words.json'), 'utf8'));
const BLOCK_CONTAINS = blocked.contains.filter((w) => !w.includes(' '));
const BLOCK_EXACT = new Set(blocked.exact);
// Extra words kept out on purpose (violent, adult, body-shaming or fused place names).
const EXTRA_OUT = new Set(['kill', 'killed', 'kills', 'killing', 'death', 'drug', 'drugs', 'funeral', 'funerals', 'demon', 'demons', 'gun', 'guns', 'fat', 'ugly', 'weak', 'srilanka', 'tamilnadu', 'hongkong', 'zealand', 'kuwait2',
  'सुअर', 'उत्तरप्रदेश', 'मध्यप्रदेश', 'खरबूज़ीला', 'रहनेना', 'बंदना', 'खालीना',
  'गांडू', 'चूतिया', 'भोसड़ी', 'रंडी', 'हरामी', 'कमीना', 'लौड़ा', 'झाँट', 'चोद']);

function parse(file) {
  const sections = {};
  let cur = null;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (!line.trim() || line.startsWith('#')) continue;
    const m = line.match(/^\[(\w+)\]$/);
    if (m) { cur = m[1]; sections[cur] = []; continue; }
    sections[cur].push(...line.trim().split(/\s+/));
  }
  return sections;
}

const VOWELS = 'aeiou';
const IRREGULAR_PLURAL = { man: 'men', woman: 'women', child: 'children', foot: 'feet', tooth: 'teeth', mouse: 'mice', goose: 'geese', leaf: 'leaves', life: 'lives', wife: 'wives', knife: 'knives', shelf: 'shelves', wolf: 'wolves', half: 'halves', thief: 'thieves', loaf: 'loaves', scarf: 'scarves', calf: 'calves', elf: 'elves', dwarf: 'dwarves', person: 'people' };
const NO_PLURAL = new Set(['people', 'others', 'news', 'information', 'data', 'air', 'money', 'sheep', 'deer', 'moose', 'series', 'fish', 'staff', 'equipment', 'luggage', 'furniture', 'homework', 'weather', 'second', 'zero', 'hundred', 'thousand', 'million', 'dozen', 'pair', 'half', 'double', 'single', 'triple', 'quarter', 'third', 'lot', 'oil', 'earth', 'soap', 'advice', 'progress', 'traffic', 'research', 'health', 'sleep', 'rest', 'exercise', 'fiction', 'fantasy', 'wool', 'cotton', 'silk', 'linen', 'leather', 'denim', 'velvet', 'satin', 'coal', 'charcoal', 'ash', 'dust', 'dirt', 'mud', 'clay', 'soil', 'gravel', 'sand', 'ice', 'frost', 'fog', 'mist', 'smoke', 'gold', 'silver', 'copper', 'iron', 'steel', 'brass', 'bronze', 'tin', 'lead', 'zinc', 'nickel', 'metal', 'mineral', 'moss', 'grass', 'weed', 'bark', 'thunder', 'lightning', 'rain', 'snow', 'wind', 'sun', 'moon', 'sky', 'fire', 'love', 'fear', 'joy', 'anger', 'sorrow', 'courage', 'kindness', 'honesty', 'patience', 'wisdom', 'freedom', 'justice', 'peace', 'friendship', 'loyalty', 'trust', 'respect', 'pride', 'shame', 'guilt', 'envy', 'greed', 'luck', 'fortune', 'fate', 'destiny', 'safety', 'travel', 'sport', 'music', 'art', 'noon', 'midnight', 'dawn', 'dusk', 'today', 'tomorrow', 'yesterday', 'wish', 'hope', 'dream', 'sleep', 'blood', 'hair', 'skin', 'stone', 'energy', 'water', 'milk', 'tea', 'coffee', 'rice', 'bread', 'butter', 'cheese', 'sugar', 'salt', 'pepper', 'honey', 'flour', 'tennis', 'golf', 'hockey', 'rugby', 'baseball', 'basketball', 'volleyball', 'badminton', 'boxing', 'wrestling', 'karate', 'judo', 'archery', 'fencing', 'rowing', 'sailing', 'surfing', 'skiing', 'skating', 'cycling', 'running', 'jumping', 'swimming', 'diving', 'climbing', 'hiking', 'camping', 'fishing', 'hunting', 'racing', 'marathon', 'sprint']);
const O_ES = new Set(['potato', 'tomato', 'hero', 'echo']);

function plural(w) {
  if (IRREGULAR_PLURAL[w]) return IRREGULAR_PLURAL[w];
  if (NO_PLURAL.has(w)) return null;
  if (/(s|x|z|ch|sh)$/.test(w)) return w + 'es';
  if (/[^aeiou]y$/.test(w)) return w.slice(0, -1) + 'ies';
  if (O_ES.has(w)) return w + 'es';
  return w + 's';
}

function verbForms(w, dbl, irregular) {
  const out = [];
  const stem = w;
  // 3rd person
  if (/(s|x|z|ch|sh)$/.test(stem)) out.push(stem + 'es');
  else if (/[^aeiou]y$/.test(stem)) out.push(stem.slice(0, -1) + 'ies');
  else out.push(stem + 's');
  // -ing
  let ing;
  if (stem.endsWith('ie')) ing = stem.slice(0, -2) + 'ying';
  else if (/(ee|ye|oe)$/.test(stem)) ing = stem + 'ing';
  else if (stem.endsWith('e')) ing = stem.slice(0, -1) + 'ing';
  else if (dbl) ing = stem + stem[stem.length - 1] + 'ing';
  else ing = stem + 'ing';
  out.push(ing);
  // -ed (skipped for irregular verbs)
  if (!irregular) {
    if (stem.endsWith('e')) out.push(stem + 'd');
    else if (/[^aeiou]y$/.test(stem)) out.push(stem.slice(0, -1) + 'ied');
    else if (dbl) out.push(stem + stem[stem.length - 1] + 'ed');
    else out.push(stem + 'ed');
  }
  return out;
}

function buildEn() {
  const s = parse(path.join(root, 'tools/wordchain-src/en.txt'));
  const ranked = []; // base words in authored order
  const extra = [];  // inflections
  const cat = { places: new Set(), food: new Set(), animals: new Set() };
  const irregular = new Set(s.plain);
  for (const w of s.noun) { ranked.push(w); const p = plural(w); if (p) extra.push(p); }
  for (const w of s.mass) ranked.push(w);
  for (const w of s.adj) ranked.push(w);
  for (const w of s.plain) ranked.push(w);
  const dbl = new Set(s.verb.filter((w) => w.endsWith('*')).map((w) => w.slice(0, -1)));
  for (const raw of s.verb) {
    const w = raw.replace('*', '');
    ranked.push(w);
    extra.push(...verbForms(w, dbl.has(w), irregular.has(w)));
  }
  for (const w of s.places) { ranked.push(w); cat.places.add(w); }
  for (const w of s.food) { ranked.push(w); cat.food.add(w); }
  for (const w of s.animals) {
    ranked.push(w); cat.animals.add(w);
    const p = plural(w);
    if (p) { extra.push(p); cat.animals.add(p); }
  }
  return finish('en', ranked, extra, cat);
}

function buildHi() {
  const s = parse(path.join(root, 'tools/wordchain-src/hi.txt'));
  const ranked = [];
  const extra = [];
  const cat = { places: new Set(), food: new Set(), animals: new Set() };
  for (const w of s.noun) ranked.push(w);
  for (const w of s.adj) {
    ranked.push(w);
    if (w.endsWith('ा')) { extra.push(w.slice(0, -1) + 'ी', w.slice(0, -1) + 'े'); }
  }
  for (const w of s.verb) {
    ranked.push(w + 'ना');
    extra.push(w + 'ता', w + 'ती', w + 'ते');
    if (w !== 'कर') extra.push(w + 'कर');
  }
  for (const w of s.places) { ranked.push(w); cat.places.add(w); }
  for (const w of s.food) { ranked.push(w); cat.food.add(w); }
  for (const w of s.animals) { ranked.push(w); cat.animals.add(w); }
  return finish('hi', ranked, extra, cat);
}

function bad(word, lang) {
  if (EXTRA_OUT.has(word)) return true;
  if (lang === 'en') {
    if (BLOCK_EXACT.has(word)) return true;
    for (const b of BLOCK_CONTAINS) if (word.includes(b)) return true;
  }
  return false;
}

function finish(lang, ranked, extra, cat) {
  const seen = new Set();
  const out = [];
  let dropped = 0;
  for (const raw of [...ranked, ...extra]) {
    const w = normalize(raw, lang);
    if (!w || seen.has(w)) continue;
    if (!shapeOk(w, lang) || wordLength(w, lang) < MIN_LEN[lang] || bad(w, lang)) { dropped++; continue; }
    seen.add(w);
    out.push(w);
  }
  const sub = (set) => out.filter((w) => set.has(w) || [...set].some((x) => normalize(x, lang) === w)).join(' ');
  const res = { v: 1, lang, w: out.join(' ') };
  for (const k of ['places', 'food', 'animals']) {
    const norm = new Set([...cat[k]].map((x) => normalize(x, lang)));
    res[k] = out.filter((w) => norm.has(w)).join(' ');
  }
  void sub;
  const file = path.join(root, `games/wordchain/words-${lang}.json`);
  writeFileSync(file, JSON.stringify(res));
  const bytes = Buffer.byteLength(JSON.stringify(res));
  console.log(`${lang}: ${out.length} words (${dropped} dropped), ${(bytes / 1024).toFixed(1)} KB`,
    `places ${res.places.split(' ').filter(Boolean).length} food ${res.food.split(' ').filter(Boolean).length} animals ${res.animals.split(' ').filter(Boolean).length}`);
}

buildEn();
buildHi();
