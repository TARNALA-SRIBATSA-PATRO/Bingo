// Drag-and-drop check for the solitaire table (Klondike or FreeCell), driven by real pointer
// events. Run it with the Playwright MCP "run code" tool (filename: tools/solitaire-drag.pw.js)
// on an open game page, e.g. http://localhost:5401/play/klondike/bot?n=1&d=easy, or paste the
// function into any Playwright script as `await check(page)`.
//
// It reads the table from the DOM (cards are .sol-card[data-key="c:<card>"], piles are
// .sol-slot[data-pile]), finds legal and illegal drags, and for each one presses on a chosen
// point of the card (corners, middle, a run's first card), moves in steps, lets go, and checks:
//   legal drop:   the card ends in the target pile, nothing else moved, then Undo restores it
//   illegal drop: the table is unchanged and the card is back where it was
//   tap-sized moves (under 6 px) do not start a drag
//   no card is left lifted (.is-dragging), every column's last card is the topmost element at
//   its centre (so the face-up card is never under the face-down ones), and no horizontal scroll.
async (page) => {
  const read = () => page.evaluate(() => {
    const felt = document.querySelector('.sol-felt');
    const fr = felt.getBoundingClientRect();
    const slots = [...document.querySelectorAll('.sol-slot')].map((s) => {
      const r = s.getBoundingClientRect();
      return { id: s.dataset.pile, x: r.x, y: r.y, w: r.width, h: r.height };
    });
    const cards = [...document.querySelectorAll('.sol-card')].map((el) => {
      const r = el.getBoundingClientRect();
      return { key: el.dataset.key, x: r.x, y: r.y, w: r.width, h: r.height, z: Number(getComputedStyle(el).zIndex) || 0, dragging: el.classList.contains('is-dragging') };
    });
    const piles = {};
    for (const s of slots) piles[s.id] = [];
    for (const c of cards) {
      // A card belongs to the slot whose left edge it sits on (waste fans are within its fan).
      let best = null, bd = 1e9;
      for (const s of slots) {
        const dx = c.x - s.x, dy = c.y - s.y;
        if (dy < -2) continue;
        if (s.id === 'w' && dx >= -1 && dx <= s.w && dy < s.h * 0.6) { if (0 < bd) { best = s; bd = 0; } continue; }
        if (Math.abs(dx) < 2 && Math.abs(dx) + (s.id[0] === 't' ? 0 : dy) < bd) { best = s; bd = Math.abs(dx) + (s.id[0] === 't' ? 0 : dy); }
      }
      if (best) piles[best.id].push(c);
    }
    for (const id of Object.keys(piles)) piles[id].sort((a, b) => a.z - b.z || a.y - b.y || a.x - b.x);
    // The top card of each column must be what the finger touches at its centre.
    const buried = [];
    for (const id of Object.keys(piles)) {
      const p = piles[id];
      if (!p.length || id[0] !== 't') continue;
      const top = p[p.length - 1];
      const hit = document.elementFromPoint(top.x + top.w / 2, top.y + top.h * 0.75)?.closest('[data-key]');
      if (!hit || hit.dataset.key !== top.key) buried.push(`${id}:${top.key} under ${hit?.dataset.key}`);
    }
    // Every card carries its own stacking order (an animation must never leave it on 'auto').
    for (const c of cards) if (!c.z && !c.dragging) buried.push(`${c.key} has no z-index`);
    return { piles, slots, felt: { x: fr.x, y: fr.y, w: fr.width, h: fr.height }, buried, lifted: cards.filter((c) => c.dragging).map((c) => c.key), scroll: document.documentElement.scrollWidth > innerWidth };
  });
  const RANKS = { A: 1, J: 11, Q: 12, K: 13 };
  const parse = (key) => {
    if (!key.startsWith('c:')) return null;
    const f = key.slice(2).replace(/#\d+$/, '');
    const suit = f.slice(-1), r = f.slice(0, -1);
    return { rank: RANKS[r] || Number(r), suit, red: suit === 'H' || suit === 'D' };
  };
  const sig = (s) => Object.entries(s.piles).map(([id, p]) => `${id}=${p.map((c) => c.key).join(',')}`).sort().join('|');
  const fits = (card, pile, id) => {
    if (pile.length && !parse(pile[pile.length - 1].key)) return false; // a face-down top takes nothing
    const top = pile.length ? parse(pile[pile.length - 1].key) : null;
    if (id[0] === 't') return top ? top.red !== card.red && top.rank === card.rank + 1 : card.rank === 13;
    if (id[0] === 'f') return top ? top.suit === card.suit && top.rank + 1 === card.rank : card.rank === 1;
    if (id[0] === 'c') return !pile.length;
    return false;
  };
  const sleep = (ms) => page.waitForTimeout(ms);
  let lastLift = '';
  async function drag(from, to, steps = 12) {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    for (let i = 1; i <= steps; i++) await page.mouse.move(from.x + ((to.x - from.x) * i) / steps, from.y + ((to.y - from.y) * i) / steps);
    lastLift = await page.evaluate(([x, y]) => {
      const held = [...document.querySelectorAll('.sol-card.is-dragging')].map((e) => e.dataset.key).join(',');
      const drop = document.querySelector('.sol-drop') ? 'target shown' : 'no target';
      const under = document.elementFromPoint(x, y)?.closest('[data-key],[data-pile]');
      return `lifted ${held || 'none'}, ${drop}, finger over ${under?.dataset.key || under?.dataset.pile || 'felt'}`;
    }, [to.x, to.y]);
    await page.mouse.up();
    await sleep(900);
  }
  const results = [];
  const log = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'} ${name}${extra ? ` (${extra})` : ''}`);
  const undo = async () => { await page.getByRole('button', { name: /^(Undo|वापस)$/ }).click(); await sleep(700); };
  // Corners and middle of a card, a few px inside its visible part.
  const grips = (c, visibleH) => [
    ['top-left', c.x + 5, c.y + 5], ['top-right', c.x + c.w - 5, c.y + 5], ['middle', c.x + c.w / 2, c.y + Math.min(c.h, visibleH) / 2],
    ['bottom-left', c.x + 5, c.y + Math.min(c.h, visibleH) - 5], ['bottom-right', c.x + c.w - 5, c.y + Math.min(c.h, visibleH) - 5],
  ];
  const visible = (pile, i) => (i < pile.length - 1 ? pile[i + 1].y - pile[i].y : pile[i].h);
  const dropPoint = (s, id, corner) => {
    const p = s.piles[id];
    const base = p.length ? p[p.length - 1] : s.slots.find((x) => x.id === id);
    const pts = { c: [base.x + base.w / 2, base.y + base.h / 2], tl: [base.x + 6, base.y + 6], br: [base.x + base.w - 6, base.y + base.h - 6], tr: [base.x + base.w - 6, base.y + 8] };
    return pts[corner] || pts.c;
  };

  let s = await read();
  log('starts clean', !s.buried.length && !s.lifted.length && !s.scroll, s.buried.join('; '));

  // Every legal single-card or run move on the table now.
  const legalMoves = (st) => {
    const out = [];
    for (const [from, pile] of Object.entries(st.piles)) {
      if (from === 's' || from[0] === 'f') continue;
      for (let i = 0; i < pile.length; i++) {
        const card = parse(pile[i].key);
        if (!card) continue;
        if (from[0] !== 't' && i !== pile.length - 1) continue;
        const n = pile.length - i;
        let run = true;
        for (let j = i + 1; j < pile.length; j++) { const a = parse(pile[j - 1].key), b = parse(pile[j].key); if (!a || !b || a.red === b.red || a.rank !== b.rank + 1) run = false; }
        if (!run || (from[0] === 't' && 'c0' in st.piles && n > 2)) continue;
        for (const [to, tp] of Object.entries(st.piles)) {
          if (to === from || to === 's' || to === 'w' || (to[0] === 'c' && n !== 1)) continue;
          if (to[0] === 'f' && n !== 1) continue;
          if (fits(card, tp, to)) out.push({ from, to, i, n, key: pile[i].key });
        }
      }
    }
    return out;
  };

  let count = 0;
  for (let round = 0; round < 6 && count < 30; round++) {
    s = await read();
    let moves = legalMoves(s);
    if (!moves.length) {
      // Turn the stock to find something to play.
      const stock = s.slots.find((x) => x.id === 's');
      if (!stock) break;
      await page.mouse.click(stock.x + stock.w / 2, stock.y + stock.h / 2);
      await sleep(700);
      continue;
    }
    for (const mv of moves.slice(0, 3)) {
      s = await read();
      const pile = s.piles[mv.from];
      const i = pile.findIndex((c) => c.key === mv.key);
      if (i < 0) continue;
      const before = sig(s);
      const corners = ['c', 'tl', 'br', 'tr'];
      for (const [gName, gx, gy] of grips(pile[i], visible(pile, i))) {
        if (count >= 30) break;
        const [tx, ty] = dropPoint(s, mv.to, corners[count % corners.length]);
        await drag({ x: gx, y: gy }, { x: tx, y: ty });
        count++;
        const after = await read();
        const moved = after.piles[mv.to].some((c) => c.key === mv.key);
        const clean = !after.buried.length && !after.lifted.length && !after.scroll;
        log(`drag ${mv.key}${mv.n > 1 ? ` +${mv.n - 1}` : ''} ${mv.from}->${mv.to} grabbed ${gName}`, moved && clean, `${moved ? '' : `not moved: ${lastLift}; target ${s.piles[mv.to].map((c) => `${c.key}@${Math.round(c.y)}z${c.z}`).join(' ')}; `}${after.buried.join('; ')}${after.lifted.join(',')}`);
        if (moved) {
          await undo();
          const back = await read();
          log(`  undo restores ${mv.key}`, sig(back) === before);
          s = back;
        }
      }
    }
    // Illegal drops: a card onto a column it does not fit, then onto its own column.
    s = await read();
    for (const [from, pile] of Object.entries(s.piles)) {
      if (from[0] !== 't' || !pile.length || count >= 40) continue;
      const top = pile[pile.length - 1];
      const card = parse(top.key);
      if (!card) continue;
      const bad = Object.entries(s.piles).find(([to, tp]) => to[0] === 't' && to !== from && tp.length && !fits(card, tp, to));
      if (!bad) continue;
      const before = sig(s);
      const [tx, ty] = dropPoint(s, bad[0], 'c');
      await drag({ x: top.x + top.w / 2, y: top.y + top.h / 2 }, { x: tx, y: ty });
      count++;
      const after = await read();
      const home = after.piles[from].find((c) => c.key === top.key);
      log(`illegal ${top.key} ${from}->${bad[0]} springs back`, sig(after) === before && home && Math.abs(home.x - top.x) < 2 && Math.abs(home.y - top.y) < 2 && !after.lifted.length && !after.buried.length);
      s = after;
      break;
    }
    // A press that moves less than the drag threshold is a tap, not a drag (it may still play the card).
    s = await read();
    const t = Object.values(s.piles).flat().find((c) => c.key.startsWith('c:'));
    if (t) {
      await page.mouse.move(t.x + t.w / 2, t.y + 10);
      await page.mouse.down();
      await page.mouse.move(t.x + t.w / 2 + 3, t.y + 12);
      const lifted = await page.evaluate(() => document.querySelectorAll('.sol-card.is-dragging').length);
      await page.mouse.up();
      await sleep(800);
      count++;
      log('small move is not a drag', lifted === 0);
      const after = await read();
      if (sig(after) !== sig(s)) await undo();
    }
    // Play one move for real so the next round sees a new table.
    s = await read();
    moves = legalMoves(s);
    if (moves.length) {
      const mv = moves[0];
      const pile = s.piles[mv.from];
      const c = pile.find((x) => x.key === mv.key);
      const [tx, ty] = dropPoint(s, mv.to, 'c');
      await drag({ x: c.x + c.w / 2, y: c.y + 8 }, { x: tx, y: ty });
      count++;
    } else {
      const stock = s.slots.find((x) => x.id === 's');
      if (stock) { await page.mouse.click(stock.x + stock.w / 2, stock.y + stock.h / 2); await sleep(700); }
    }
  }
  const end = await read();
  log('ends clean', !end.buried.length && !end.lifted.length && !end.scroll, end.buried.join('; '));
  const fails = results.filter((r) => r.startsWith('FAIL')).length;
  return { drags: count, fails, results };
}
