// A 1080 x 1080 picture of a finished round, drawn on a canvas in the app's own colours (App.css
// tokens read at draw time) and font, for sharing: title, result line, mode, your final card with
// marked cells and completed lines, the date and the app's address. No emojis.
import { describeRound, isDrawResult, isAbandoned } from './roundResult';
import { roomSettings, modeLabel, targetOf, patternIndexSet } from './gameModes';
import { dailyLabel } from './dailyChallenge';
import { isDisguised, opponentName } from './opponent';
import { t as tr, tOr } from '../i18n/index.js';
import { drawBrandMark } from './brandMark.js';

const SIZE = 1080;
const FALLBACK = {
  '--bg': '#100e26', '--surface': '#1e1a48', '--surface-2': '#262157', '--line': '#2e2960',
  '--line-strong': '#463f85', '--ink': '#f7f4ff', '--ink-2': '#cdc7ea', '--ink-3': '#9d96c8',
  '--brass': '#ffb627', '--brass-deep': '#e08f00', '--brass-ink': '#2a1700', '--ok': '#4fd18b', '--bad': '#ff6f61', '--info': '#5cc8ff'
};

function tokens() {
  const out = { ...FALLBACK };
  try {
    const cs = getComputedStyle(document.documentElement);
    for (const k of Object.keys(FALLBACK)) {
      const v = cs.getPropertyValue(k).trim();
      if (v) out[k] = v;
    }
  } catch {}
  return out;
}

// Rubik when the page has it (it is loaded by App.css); a short wait at most, never a failure.
async function fontFamily() {
  const sys = 'system-ui, -apple-system, "Segoe UI", sans-serif';
  try {
    if (!document.fonts) return sys;
    if (!document.fonts.check('700 40px Rubik')) {
      await Promise.race([
        Promise.all([document.fonts.load('700 40px Rubik'), document.fonts.load('500 40px Rubik')]),
        new Promise(r => setTimeout(r, 800))
      ]);
    }
    return document.fonts.check('700 40px Rubik') ? `Rubik, ${sys}` : sys;
  } catch { return sys; }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fitText(ctx, text, maxWidth, weight, startPx, font) {
  let px = startPx;
  do {
    ctx.font = `${weight} ${px}px ${font}`;
    if (ctx.measureText(text).width <= maxWidth) break;
    px -= 2;
  } while (px > 18);
  return px;
}

// Pattern cells marked on this card.
function countPatternHits(me, settings) {
  const marked = new Set(Array.from(me.markedCells || []));
  let n = 0;
  for (const i of patternIndexSet(settings)) if (marked.has(me.board[Math.floor(i / 5)]?.[i % 5])) n++;
  return n;
}

// Everything the picture shows, from the game state. null when there is no card to draw.
export function resultImageData({ roomData, gameOver, playerId, daily = null }) {
  if (!roomData || !gameOver) return null;
  const myId = playerId || 'player-user';
  const me = (roomData.players || []).find(p => p.id === myId);
  if (!me || !Array.isArray(me.board) || me.board.length !== 5) return null;
  const isBot = Boolean(roomData.isBot);
  const disguised = isDisguised(roomData);
  const botLabels = isBot && !disguised;
  const calls = (gameOver.calledNumbers || roomData.calledNumbers || []).length;
  const winners = gameOver.winners || [];
  const draw = isDrawResult(gameOver);
  const ended = !draw && isAbandoned(gameOver);
  const won = !draw && !ended && winners.some(w => w.id === myId);
  const { title } = describeRound(gameOver, { playerId: myId, isBot: botLabels });
  const settings = roomSettings(roomData);

  let result;
  if (daily) result = won ? tr('result.img.bingoIn', { count: calls }) : tr('result.img.noBingoIn', { count: calls });
  else if (draw) result = tr('result.img.drawAfter', { count: calls });
  else if (ended) result = tr('result.img.endedAfter', { count: calls });
  else if (won) result = tr('result.img.bingoIn', { count: calls });
  else {
    // Lost: how close this card came, so the picture is about you rather than repeating the title.
    const progress = settings.mode === 'pattern'
      ? tr('game.progressOf', { count: countPatternHits(me, settings), target: targetOf(settings), unit: tr('game.unit.cells') })
      : tr('game.progressOf', { count: Array.from(me.bingoLines || []).length, target: targetOf(settings), unit: tr('game.unit.lines') });
    result = tr('result.img.progressIn', { progress, count: calls });
  }

  const mode = daily
    ? `${tr('setup.daily')} · ${dailyLabel(daily)}`
    : disguised
      ? tr('result.img.quickAgainst', { name: opponentName(roomData) })
      : botLabels
        ? `${tr('setup.againstBot')} · ${tOr(`game.level.${roomData.difficulty || 'pro'}`, roomData.difficulty || 'pro')}`
        : `${modeLabel(settings)} · ${tr('result.img.players', { count: (roomData.players || []).length })}`;

  return {
    outcome: draw || ended ? 'draw' : won ? 'win' : 'loss',
    title: daily ? (won ? tr('result.img.dailyDone') : tr('setup.daily')) : title,
    result,
    mode,
    board: me.board,
    marked: Array.from(me.markedCells || []),
    lines: Array.from(me.bingoLines || []),
    date: new Date(),
    url: typeof window !== 'undefined' ? window.location.host : ''
  };
}

export async function renderResultImage(data) {
  const t = tokens();
  const font = await fontFamily();
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available.');

  // Background and a thin frame.
  ctx.fillStyle = t['--bg'];
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.strokeStyle = t['--line'];
  ctx.lineWidth = 4;
  roundRect(ctx, 24, 24, SIZE - 48, SIZE - 48, 36);
  ctx.stroke();

  // BINGO tiles.
  const tile = 64, gap = 12;
  const tilesW = tile * 5 + gap * 4;
  let x = (SIZE - tilesW) / 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const l of 'BINGO') {
    ctx.fillStyle = t['--brass'];
    roundRect(ctx, x, 70, tile, tile, 12);
    ctx.fill();
    ctx.fillStyle = t['--brass-ink'];
    ctx.font = `700 38px ${font}`;
    ctx.fillText(l, x + tile / 2, 70 + tile / 2 + 2);
    x += tile + gap;
  }

  // Title, result, mode.
  const accent = data.outcome === 'win' ? t['--brass'] : data.outcome === 'draw' ? t['--info'] : t['--ink-2'];
  ctx.fillStyle = t['--ink'];
  fitText(ctx, data.title, SIZE - 160, 700, 68, font);
  ctx.fillText(data.title, SIZE / 2, 205);
  ctx.fillStyle = accent;
  fitText(ctx, data.result, SIZE - 160, 600, 46, font);
  ctx.fillText(data.result, SIZE / 2, 272);
  ctx.fillStyle = t['--ink-3'];
  fitText(ctx, data.mode, SIZE - 200, 500, 30, font);
  ctx.fillText(data.mode, SIZE / 2, 322);

  // The card.
  const cell = 104, cgap = 10;
  const gridW = cell * 5 + cgap * 4;
  const gx = (SIZE - gridW) / 2, gy = 372;
  const marked = new Set(data.marked);
  ctx.fillStyle = t['--surface'];
  roundRect(ctx, gx - 18, gy - 18, gridW + 36, gridW + 36, 24);
  ctx.fill();
  const center = (r, c) => ({ x: gx + c * (cell + cgap) + cell / 2, y: gy + r * (cell + cgap) + cell / 2 });
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 5; c++) {
      const v = data.board[r]?.[c];
      const on = marked.has(v);
      const cx = gx + c * (cell + cgap), cy = gy + r * (cell + cgap);
      ctx.fillStyle = on ? t['--brass'] : t['--surface-2'];
      roundRect(ctx, cx, cy, cell, cell, 14);
      ctx.fill();
      if (!on) {
        ctx.strokeStyle = t['--line-strong'];
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.fillStyle = on ? t['--brass-ink'] : t['--ink-2'];
      ctx.font = `${on ? 700 : 500} 42px ${font}`;
      ctx.fillText(String(v ?? ''), cx + cell / 2, cy + cell / 2 + 2);
    }
  }
  // Completed lines over the card.
  const ext = 30;
  ctx.strokeStyle = t['--ink'];
  ctx.globalAlpha = 0.85;
  ctx.lineWidth = 9;
  ctx.lineCap = 'round';
  for (const key of data.lines) {
    let a, b, dx = 0, dy = 0;
    if (key.startsWith('row-')) { const r = Number(key.slice(4)); a = center(r, 0); b = center(r, 4); dx = ext; }
    else if (key.startsWith('col-')) { const c = Number(key.slice(4)); a = center(0, c); b = center(4, c); dy = ext; }
    else if (key === 'diag-main') { a = center(0, 0); b = center(4, 4); dx = dy = ext * Math.SQRT1_2; }
    else if (key === 'diag-anti') { a = center(0, 4); b = center(4, 0); dx = -ext * Math.SQRT1_2; dy = ext * Math.SQRT1_2; }
    else continue;
    if (!a || !b || !Number.isFinite(a.x + b.x)) continue;
    ctx.beginPath();
    ctx.moveTo(a.x - dx, a.y - dy);
    ctx.lineTo(b.x + dx, b.y + dy);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Date and address.
  const footY = SIZE - 78;
  ctx.font = `500 28px ${font}`;
  ctx.fillStyle = t['--ink-3'];
  ctx.textAlign = 'left';
  const date = data.date instanceof Date ? data.date : new Date();
  // The Khel Mandi mark, then the date.
  drawBrandMark(ctx, 72, footY - 24, 44, { brass: t['--brass'], deep: t['--brass-deep'], ink: t['--brass-ink'] });
  ctx.fillText(date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }), 132, footY);
  ctx.textAlign = 'right';
  ctx.fillStyle = t['--brass'];
  ctx.font = `600 28px ${font}`;
  ctx.fillText(data.url || '', SIZE - 72, footY);

  return new Promise((resolve, reject) => {
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error('Could not make the picture.'))), 'image/png');
  });
}

// True when this browser can hand a PNG to the share sheet.
export function canShareFiles() {
  try {
    if (typeof navigator === 'undefined' || !navigator.canShare || typeof File !== 'function') return false;
    return navigator.canShare({ files: [new File([new Blob(['x'])], 'x.png', { type: 'image/png' })] });
  } catch { return false; }
}

// Share the picture where the device can share files; otherwise save it. text: optional caption.
// Returns 'shared' | 'downloaded' | 'cancelled'.
export async function shareResultImage(data, text = null) {
  const blob = await renderResultImage(data);
  const name = `bingo-result-${new Date().toISOString().slice(0, 10)}.png`;
  const file = typeof File === 'function' ? new File([blob], name, { type: 'image/png' }) : null;
  if (file && typeof navigator !== 'undefined' && navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: tr('result.img.shareTitle'), text: text || `${data.result}. ${data.url}` });
      return 'shared';
    } catch (err) {
      if (err?.name === 'AbortError') return 'cancelled';
      // Fall through to a download when the share sheet refuses.
    }
  }
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  return 'downloaded';
}
