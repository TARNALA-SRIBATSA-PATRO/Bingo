// A 1080 x 1080 card for a finished game: the game's art, its name, the result line, the player's
// display name, the date and the app's name. Colours are read from the App.css tokens.
import { drawBrandMark } from './brandMark.js';

const SIZE = 1080;

// The art on screen is styled with CSS variables, which a picture of the SVG cannot see: copy the
// computed paint onto a clone, together with the gradients and patterns it points to.
function standaloneSvg(svg) {
  const defs = new Map();
  const want = [];
  const inline = (from, to) => {
    const cs = getComputedStyle(from);
    for (const prop of ['fill', 'stroke', 'stop-color', 'stop-opacity']) {
      const v = cs.getPropertyValue(prop);
      if (v) to.style.setProperty(prop, v);
    }
    for (const text of [from.getAttribute('fill'), from.getAttribute('stroke'), from.getAttribute('href'), cs.fill, cs.stroke]) {
      const id = /#([\w-]+)/.exec(text || '')?.[1];
      if (id && !/^#[0-9a-f]{3,8}$/i.test(text)) want.push(id);
    }
    for (let i = 0; i < from.children.length; i++) inline(from.children[i], to.children[i]);
  };
  const copy = svg.cloneNode(true);
  inline(svg, copy);
  while (want.length) {
    const id = want.pop();
    if (defs.has(id) || copy.querySelector(`#${id}`)) continue;
    const el = document.getElementById(id);
    if (!el) continue;
    const clone = el.cloneNode(true);
    defs.set(id, clone);
    inline(el, clone);
  }
  if (defs.size) {
    const box = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
    box.append(...defs.values());
    copy.prepend(box);
  }
  copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  copy.setAttribute('width', '420');
  copy.setAttribute('height', '420');
  return new XMLSerializer().serializeToString(copy);
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

// Shrinks the text until it fits, then cuts it with an ellipsis (very long names).
function line(ctx, text, y, weight, px, color) {
  const max = SIZE - 144;
  let size = px;
  const font = (s) => `${weight} ${s}px Rubik, system-ui, sans-serif`;
  ctx.font = font(size);
  while (size > 30 && ctx.measureText(text).width > max) ctx.font = font(size -= 2);
  let out = text;
  while (out.length > 1 && ctx.measureText(out).width > max) out = `${out.replace(/…$/, '').slice(0, -1)}…`;
  ctx.fillStyle = color;
  ctx.fillText(out, SIZE / 2, y);
}

export async function renderShareCard({ art, game, result, name, app, site }) {
  const cs = getComputedStyle(document.documentElement);
  const token = (k) => cs.getPropertyValue(k).trim();
  try { await Promise.race([document.fonts.load('700 40px Rubik'), new Promise(r => setTimeout(r, 600))]); } catch {}
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no canvas');
  ctx.fillStyle = token('--bg');
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.strokeStyle = token('--line-strong');
  ctx.lineWidth = 4;
  ctx.strokeRect(26, 26, SIZE - 52, SIZE - 52);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  drawBrandMark(ctx, SIZE / 2 - 40, 64, 80, { brass: token('--brass'), deep: token('--brass-deep'), ink: token('--brass-ink') });
  line(ctx, app, 190, 700, 44, token('--ink-2'));
  if (art) {
    try {
      const img = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(standaloneSvg(art))}`);
      ctx.drawImage(img, (SIZE - 420) / 2, 240, 420, 420);
    } catch {} // the card still works without the picture
  }
  line(ctx, game, 724, 700, 64, token('--ink'));
  line(ctx, result, 812, 700, 56, token('--brass'));
  if (name) line(ctx, name, 892, 500, 42, token('--ink-2'));
  const date = new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  line(ctx, `${date}  ·  ${site}`, 988, 500, 32, token('--ink-3'));

  return new Promise((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(new Error('no picture'))), 'image/png'));
}
