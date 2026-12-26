// The Khel Mandi mark on a canvas (share pictures). Same geometry as components/BrandLogo.jsx and
// tools/brand/mark.mjs: a 512 art space cropped to the square 46,70 to 448,472.
export function drawBrandMark(ctx, x, y, size, colors) {
  const {
    brass = '#ffb627', deep = '#e08f00', ink = '#2a1700',
    coral = '#ff6f61', green = '#4fd18b', sky = '#5cc8ff',
  } = colors || {};
  const k = size / 402;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k, k);
  ctx.translate(-46, -70);
  const rr = (rx, ry, w, h, r) => {
    ctx.beginPath();
    ctx.moveTo(rx + r, ry);
    ctx.arcTo(rx + w, ry, rx + w, ry + h, r);
    ctx.arcTo(rx + w, ry + h, rx, ry + h, r);
    ctx.arcTo(rx, ry + h, rx, ry, r);
    ctx.arcTo(rx, ry, rx + w, ry, r);
    ctx.closePath();
  };
  [[52, 196, 104, coral], [84, 256, 84, green], [64, 316, 96, sky]].forEach(([sx, sy, w, c]) => {
    ctx.fillStyle = c; rr(sx, sy, w, 36, 18); ctx.fill();
  });
  ctx.translate(294, 262);
  ctx.rotate((14 * Math.PI) / 180);
  ctx.translate(-294, -262);
  ctx.fillStyle = deep; rr(164, 150, 262, 262, 62); ctx.fill();
  const g = ctx.createLinearGradient(0, 128, 0, 390);
  g.addColorStop(0, '#ffd25e'); g.addColorStop(1, brass);
  ctx.fillStyle = g; rr(164, 128, 262, 262, 62); ctx.fill();
  ctx.globalAlpha = 0.24; ctx.fillStyle = '#fff'; rr(184, 142, 222, 74, 37); ctx.fill(); ctx.globalAlpha = 1;
  ctx.fillStyle = ink;
  [[242.6, 193.5], [242.6, 324.5], [352.64, 259]].forEach(([cx, cy]) => { ctx.beginPath(); ctx.arc(cx, cy, 31, 0, Math.PI * 2); ctx.fill(); });
  ctx.restore();
}
