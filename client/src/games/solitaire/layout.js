// Solitaire table geometry: where every pile and every card sits, in px inside the table box.
// Pure (no DOM), so the same numbers drive rendering, animation and hit-testing: a dragged card
// is dropped on the pile under the finger, because both come from here.
//
// A game describes its table once (see klondike/Board.jsx):
//   {
//     tableau: ['t0', ...],                         columns, fanned downwards
//     top: [['s', 0], ['w', 1, 'waste'], ['f0', 3], ...]   portrait: piles in the top row, by column
//     left: [['s', 'w']], right: [['f0', 'f1'], ['f2', 'f3']]   landscape: side columns, top to bottom
//   }
// Overlapping games (Pyramid, TriPeaks) give a grid instead of columns:
//     grid: { cols: <width in card widths>, rowStep: <card heights>, spots: [{ id, x, row }] },
//     bottom: [['s', x], ['w', x], ...]            piles under the grid (side columns when short)
// Pile kinds: 'spot' (one card, lower rows lie on top), 'tableau' (fan down), 'waste' (top cards fanned sideways, or down when in a side
// column), 'stack' (one card on top of another: stock, foundations, cells).

const SHORT = 480; // felt heights below this (landscape phones) put the top-row piles in side columns
const WIDE = 1.12; // ...and only when the felt is also wider than tall
const MAX_W = 200;
const RATIO = 1.4;
// Tableau fan steps, in card heights: comfortable, and the least that still shows a card's
// top-left rank and suit. Long columns squeeze from the first towards the second.
export const FAN = { down: 0.12, up: 0.27, downMin: 0.05, upMin: 0.19 };
// Room kept under a tableau card for its fan, in card heights. Columns that need more squeeze
// their fan first; only a column that cannot fit even at the minimum steps shrinks the cards.
const FAN_ROOM = 1.6;
// Height left over (a narrow phone, where width limits the cards) opens the fans and the peak rows
// by up to this much, so each card shows more and is easier to hit.
const SPREAD = 1.45;

function fanNeed(desc, board) {
  let k = FAN_ROOM;
  for (const id of desc.tableau) {
    const src = board.piles[id];
    if (!src) continue;
    const d = src.d, u = src.c.length - d;
    k = Math.max(k, d * FAN.downMin + Math.max(0, u - 1) * FAN.upMin);
  }
  return k;
}

// Cards narrower than this get a big corner index and a big suit (solitaire.css), and a fan step
// that just holds the index: TINY_UP and TINY_DOWN card heights.
export const TINY = 44;
const TINY_UP = 0.35;
const TINY_DOWN = 0.13;

function gridLayout(desc, w, h, board, { wasteFan }) {
  const { cols, rowStep, spots } = desc.grid;
  const wide = h < SHORT && w / Math.max(1, h) > WIDE && !!(desc.left || desc.right);
  const pad = Math.max(4, Math.min(14, w * 0.012));
  const gap = Math.max(2, Math.min(14, w * (cols > 8 ? 0.006 : 0.011)));
  const rows = 1 + Math.max(...spots.map((s) => s.row));
  const tall = 1 + rowStep * (rows - 1);
  const side = wide ? (desc.left || []).length + (desc.right || []).length : 0;
  const byW = (w - 2 * pad - (cols - 1) * gap - side * (gap * 4)) / (cols + side);
  const byH = wide ? (h - 2 * pad) / (RATIO * tall) : (h - 2 * pad - gap * 3) / (RATIO * (tall + 1));
  const cardW = Math.floor(Math.max(20, Math.min(byW, byH, MAX_W)));
  const cardH = Math.round(cardW * RATIO);
  const unit = cardW + gap;
  const gridW = cols * unit - gap;
  const room = wide ? h - 2 * pad : h - 2 * pad - gap * 3 - cardH; // height for the grid itself
  const step = rows > 1 ? Math.max(rowStep, Math.min(rowStep * SPREAD, (room / cardH - 1) / (rows - 1))) : rowStep;
  const gridH = cardH * (1 + step * (rows - 1));
  const piles = {};
  const left = (w - gridW) / 2;
  const top = wide ? Math.max(pad, (h - gridH) / 2) : Math.max(pad, (h - gridH - gap * 3 - cardH) / 3);
  for (const s of spots) piles[s.id] = { x: left + s.x * unit, y: top + s.row * cardH * step, kind: 'spot', row: s.row };
  if (wide) {
    const place = (cols2, x0) => cols2.forEach((col, i) => col.forEach((id, r) => {
      piles[id] = { x: x0 + i * unit, y: top + r * (cardH + gap * 3), kind: kindOf(desc, id), vertical: true };
    }));
    place(desc.left || [], Math.max(pad, left - (desc.left || []).length * unit - gap * 3));
    place(desc.right || [], Math.min(w - pad - (desc.right || []).length * unit + gap, left + gridW + gap * 3));
  } else {
    for (const [id, x] of desc.bottom || []) piles[id] = { x: left + x * unit, y: top + gridH + gap * 3, kind: kindOf(desc, id), vertical: false };
  }
  return finishLayout(piles, board, { cardW, cardH, wide, pad, gap, w, h, wasteFan });
}

export function makeLayout(desc, w, h, board, { wasteFan = 1 } = {}) {
  if (desc.grid) return gridLayout(desc, w, h, board, { wasteFan });
  const wide = h < SHORT && w / Math.max(1, h) > WIDE && !!(desc.left || desc.right);
  const cols = desc.tableau.length;
  const pad = Math.max(4, Math.min(14, w * 0.012));
  // Many columns on a narrow phone: thinner gutters, so each card gets the width.
  const gap = Math.max(cols > 8 && w < 480 ? 2 : 3, Math.min(16, w * (cols > 8 && w < 480 ? 0.007 : 0.011)));
  const need = fanNeed(desc, board);
  const piles = {};
  let cardW;
  let tabTop;
  let tabLeft;
  if (wide) {
    const left = desc.left || [];
    const right = desc.right || [];
    const side = left.length + right.length;
    const gutter = gap * 3;
    const byW = (w - 2 * pad - (cols + side - 1) * gap - (left.length ? gutter : 0) - (right.length ? gutter : 0)) / (cols + side);
    const rows = Math.max(1, ...left.map((c) => c.length), ...right.map((c) => c.length));
    // Side columns stack their piles; a fanned waste in a side column needs room for its fan.
    const sideRows = rows + (left.some((c) => c.includes('w')) && wasteFan > 1 ? 0.5 : 0);
    const byH = (h - 2 * pad - (rows - 1) * gap * 1.5) / (sideRows * RATIO);
    cardW = Math.floor(Math.max(24, Math.min(byW, byH, MAX_W, (h - 2 * pad) / (RATIO * (1 + need)))));
    const cardH = Math.round(cardW * RATIO);
    let x = pad;
    for (const col of left) {
      col.forEach((id, r) => { piles[id] = { x, y: pad + r * (cardH + gap * 1.5), kind: kindOf(desc, id), vertical: true }; });
      x += cardW + gap;
    }
    if (left.length) x += gutter - gap + gap;
    tabLeft = x;
    const tabWidth = cols * cardW + (cols - 1) * gap;
    const rightStart = w - pad - right.length * cardW - (right.length - 1) * gap;
    // Centre the tableau in the room between the side columns.
    const room = (right.length ? rightStart - gutter : w - pad) - tabLeft;
    tabLeft += Math.max(0, (room - tabWidth) / 2);
    let rx = rightStart;
    for (const col of right) {
      col.forEach((id, r) => { piles[id] = { x: rx, y: pad + r * (cardH + gap * 1.5), kind: kindOf(desc, id), vertical: true }; });
      rx += cardW + gap;
    }
    tabTop = pad;
  } else {
    // Top row (stock and waste on the left, foundations on the right), tableau below. Cards are
    // as large as the width allows, and as the height allows with the top row, one tableau card
    // and its fan room.
    const byW = (w - 2 * pad - (cols - 1) * gap) / cols;
    const byH = (h - 2 * pad - gap * 2) / (RATIO * (2 + need));
    cardW = Math.floor(Math.max(24, Math.min(byW, byH, MAX_W)));
    const cardH = Math.round(cardW * RATIO);
    const total = cols * cardW + (cols - 1) * gap;
    tabLeft = Math.max(pad, (w - total) / 2);
    for (const [id, col] of desc.top || []) piles[id] = { x: tabLeft + col * (cardW + gap), y: pad, kind: kindOf(desc, id), vertical: false };
    tabTop = pad + cardH + gap * 2;
  }
  const cardH = Math.round(cardW * RATIO);
  desc.tableau.forEach((id, i) => { piles[id] = { x: tabLeft + i * (cardW + gap), y: tabTop, kind: 'tableau' }; });
  return finishLayout(piles, board, { cardW, cardH, wide, pad, gap, w, h, wasteFan });
}

function finishLayout(piles, board, { cardW, cardH, wide, pad, gap, w, h, wasteFan }) {
  // Cards. Face-down and face-up steps shrink until the longest column fits the height.
  const cards = [];
  const bottom = h - pad;
  for (const [id, p] of Object.entries(piles)) {
    const src = board.piles[id];
    if (!src) continue;
    p.w = cardW; p.h = cardH; p.n = src.c.length; p.d = src.d;
    if (p.kind === 'spot') {
      src.c.forEach((c, i) => cards.push({ key: keyFor(id, c, i), card: c, pile: id, index: i, x: p.x, y: p.y, up: i >= src.d && !!c, z: 10 + p.row * 2 }));
    } else if (p.kind === 'tableau') {
      const n = src.c.length, d = src.d, u = n - d;
      let down = cardH * FAN.down, up = cardH * FAN.up;
      const room = bottom - p.y - cardH;
      const fan = () => d * down + Math.max(0, u - 1) * up;
      // Tiny cards draw a larger index and leave height spare, so more of each card shows.
      if (cardW < TINY) { up = cardH * TINY_UP; down = cardH * TINY_DOWN; }
      const spare = fan() > 0 ? Math.min(SPREAD, room / fan()) : 1;
      if (spare > 1) { up *= spare; down *= spare; }
      if (fan() > room + 0.5) up = Math.max(cardH * FAN.upMin, (room - d * down) / Math.max(1, u - 1));
      if (fan() > room) down = Math.max(cardH * FAN.downMin, (room - Math.max(0, u - 1) * up) / Math.max(1, d));
      if (fan() > room) up = Math.max(2, (room - d * down) / Math.max(1, u - 1));
      let y = p.y;
      const steps = [];
      for (let i = 0; i < n; i++) {
        steps.push(y);
        y += i < d ? down : up;
      }
      p.step = up;
      p.bottom = n ? steps[n - 1] + cardH : p.y + cardH;
      src.c.forEach((c, i) => cards.push({ key: keyFor(id, c, i), card: c, pile: id, index: i, x: p.x, y: steps[i], up: i >= src.d && !!c, z: i + 1 }));
    } else if (p.kind === 'waste') {
      // The top few cards fanned; the rest sit under the first of them.
      const n = src.c.length;
      const show = Math.min(n, Math.max(1, wasteFan));
      const step = p.vertical ? Math.round(cardH * 0.22) : Math.round(cardW * 0.32);
      src.c.forEach((c, i) => {
        const k = Math.max(0, i - (n - show));
        if (i < n - show - 1) return; // deeper cards are covered; one stays for the slide underneath
        cards.push({ key: keyFor(id, c, i), card: c, pile: id, index: i, x: p.x + (p.vertical ? 0 : k * step), y: p.y + (p.vertical ? k * step : 0), up: true, z: i + 1 });
      });
      p.fanStep = step;
      p.show = show;
    } else {
      // Stack: the stock shows one back; foundations and cells their top two.
      const n = src.c.length;
      src.c.forEach((c, i) => {
        if (i < n - 2) return;
        cards.push({ key: keyFor(id, c, i), card: c, pile: id, index: i, x: p.x, y: p.y, up: i >= src.d && !!c, z: i + 1 });
      });
    }
  }
  return { cardW, cardH, piles, cards, wide: !!wide, tiny: cardW < TINY, pad, gap, w, h };
}

function kindOf(desc, id) {
  if ((desc.waste || ['w']).includes(id)) return 'waste';
  return 'stack';
}

// Face-up cards are keyed by their id (unique), so they keep their element as they move;
// face-down cards by their place.
export function keyFor(pileId, card, index) {
  return card ? `c:${card}` : `d:${pileId}:${index}`;
}

// The pile under a point, and the best pile for a dragged card box (largest overlap).
export function zoneAt(L, x, y, ids) {
  // Lower rows of a grid lie on top, so they are tried first.
  const order = ids.slice().sort((a, b) => (L.piles[b]?.row ?? -1) - (L.piles[a]?.row ?? -1));
  for (const id of order) {
    const p = L.piles[id];
    if (!p || (p.kind === 'spot' && !p.n)) continue;
    const half = L.gap / 2 + 1;
    const left = p.x - half, right = p.x + L.cardW + half;
    const top = p.y - half;
    const bottom = p.kind === 'tableau' ? L.h : (p.kind === 'waste' && p.vertical ? p.y + L.cardH + (p.show - 1) * p.fanStep : p.y + L.cardH) + half;
    const wideRight = p.kind === 'waste' && !p.vertical ? right + (p.show - 1) * p.fanStep : right;
    if (x >= left && x <= wideRight && y >= top && y <= bottom) return id;
  }
  return null;
}
export function overlapOrder(L, box, ids) {
  const out = [];
  for (const id of ids) {
    const p = L.piles[id];
    if (!p) continue;
    const bottom = p.kind === 'tableau' ? Math.max(p.bottom, p.y + L.cardH) : p.y + L.cardH;
    const ox = Math.min(box.x + L.cardW, p.x + L.cardW) - Math.max(box.x, p.x);
    const oy = Math.min(box.y + L.cardH, bottom) - Math.max(box.y, p.y);
    if (ox > 0 && oy > 0) out.push({ id, a: ox * oy });
  }
  return out.sort((a, b) => b.a - a.a).map((o) => o.id);
}
