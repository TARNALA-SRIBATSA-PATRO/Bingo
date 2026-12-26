// Canvas 2D pseudo-3D renderer shared by the runner games. One canvas, no DOM per frame.
//
// The world is in metres: x across (lane centres at -laneW, 0, +laneW), y up, z along the track.
// The camera sits camBack metres behind the focused runner and camH metres up. Everything that is
// not a flat polygon is a sprite painted once into an offscreen canvas (per size) by the game's
// art module and blitted with drawImage. Sky and far layers are single pre-rendered blits.
import { readPalette, css } from './palette.js';
import { ITEM, HIT_INSET, skyLane, skyZ } from '../../../../games/runner/engine.js';
import { withOutline } from './paint.js';

// Obstacles that are inside the drawn window for a camera at camZ (metres): the same rule draw()
// uses, kept pure so tests can check that every obstacle you can hit was on screen first.
export function obstaclesInView(tr, camZ, far = 70) {
  const out = [];
  const zNear = camZ + NEAR;
  const zFar = camZ + far;
  const rows = tr.rows;
  for (let j = Math.max(0, lowerBound(rows, (camZ - 4) * 1000)); j < rows.length; j++) {
    const row = rows[j];
    const rz = row.z / 1000;
    if (rz > zFar) break;
    for (let l = 0; l < 3; l++) if (row.c[l] && rz + row.dd[l] / 1000 >= zNear) out.push(j * 3 + l);
  }
  return out;
}

const NEAR = 0.8;
const SEG = 2;

function lowerBound(arr, z) {
  let lo = 0;
  let hi = arr.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m].z < z) lo = m + 1; else hi = m; }
  return lo;
}

export function createRenderer(canvas, art) {
  const ctx = canvas.getContext('2d', { alpha: false });
  let W = 1;
  let H = 1;
  let dpr = 1;
  let F = 1;
  let HZ = 1;
  let P = null;
  let sky = null;
  let far = null;
  let pxPerM = 100;
  let font = 'sans-serif';
  let camH = 2.4;
  let theme = '';
  let lastLite = false;
  let failed = 0;
  const sprites = new Map();
  const cmds = [];
  let cmdN = 0;
  const pool = [];
  // Per-frame camera state and projection scratch, shared by every draw step so a frame allocates
  // no closures or point arrays (get() hands back the same 3-slot array each time: read it at once).
  let camZ = 0; let camX = 0; let cx = 0; let hz = 0; let pan = 0; let bend = null; let curveA = 0;
  let PX = 0; let PY = 0; let PS = 0;
  const GP = [0, 0, 0];
  const off = (dz) => {
    let o = curveA * dz * dz;
    if (bend && dz > bend.dz) { const e = dz - bend.dz; o += bend.dir * bend.k * e * e; }
    return o;
  };
  const proj = (x, y, z) => {
    const dz = z - camZ;
    PS = F / dz;
    PX = cx + (x + off(dz) - camX) * PS + pan;
    PY = hz + (camH - y) * PS;
  };
  const get = () => { GP[0] = PX; GP[1] = PY; GP[2] = PS; return GP; };
  const projGet = (x, y, z) => { proj(x, y, z); return [PX, PY, PS]; };
  // Ground strip boundaries (far to near), reused every frame.
  const MAXB = 128;
  const bX = new Float64Array(MAXB); const bY = new Float64Array(MAXB); const bS = new Float64Array(MAXB);
  const bOdd = new Uint8Array(MAXB);
  // Sprites are painted lazily the first time they are needed. Scenery may wait a frame or two when
  // several new ones show up at once (they appear far away and faded), so one frame never stalls;
  // obstacles, pickups and runners are always painted at once, and warmed up ahead of time.
  const SPRITE_BUDGET = 3;
  let spriteMs = 0;
  const labs = new Float64Array(48); // name tags drawn this frame: x, y, width
  let labN = 0;
  let warm = null;
  const sceneSprite = (key, wM, hM, paint) => {
    const s = sprites.get(key);
    if (s) return s;
    if (spriteMs > SPRITE_BUDGET) return null;
    const t0 = performance.now();
    const c = sprite(key, wM, hM, paint);
    spriteMs += performance.now() - t0;
    return c;
  };
  const FAR = art.far || 70;
  const LW = art.laneW;
  const RW = LW * 1.5 + (art.kerb || 0.3);

  function cmd() {
    if (cmdN >= pool.length) pool.push({ z: 0, type: 0, a: null, b: 0, c: 0, d: 0, e: 0 });
    const o = pool[cmdN];
    cmds[cmdN] = o;
    cmdN++;
    return o;
  }

  // Returns false (and keeps the old size) while the element has no layout size yet, e.g. mid
  // way through a full-screen change; the caller tries again on the next resize event.
  function resize(cssW, cssH, ratio, lite, th) {
    if (!(cssW >= 2 && cssH >= 2)) return false;
    if (th) theme = th;
    lastLite = !!lite;
    dpr = Math.max(1, Math.min(lite ? 1 : 2, ratio || 1));
    W = Math.max(1, Math.round(cssW * dpr));
    H = Math.max(1, Math.round(cssH * dpr));
    canvas.width = W;
    canvas.height = H;
    HZ = Math.round(H * (art.horizon || 0.33));
    // Focal length: the road fills the width at the runner on a phone held upright, and the runner
    // is about a quarter of the height on a wide screen. The camera rises on tall screens so the
    // runner stands near the bottom.
    F = Math.min((W * art.camBack) / (2 * RW) * 0.98, H * art.camBack * 0.215);
    camH = Math.min(7, Math.max(1.8, ((H * 0.8 - HZ) * art.camBack) / F));
    pxPerM = Math.min(260 * dpr, F / (art.camBack * 0.8));
    P = readPalette(canvas);
    try { font = getComputedStyle(canvas).fontFamily || font; } catch { /* default */ }
    sprites.clear();
    warm = null;
    backdrop();
    return true;
  }

  function backdrop() {
    sky = art.makeSky(P, W, Math.max(2, HZ), theme || undefined);
    far = lastLite ? null : art.makeFar ? art.makeFar(P, Math.round(W * 1.4), Math.max(2, Math.round(H * 0.3)), theme || undefined) : null;
  }

  function setTheme(th) {
    if (!th || th === theme) return;
    theme = th;
    if (!P) return;
    sprites.clear();
    warm = null;
    backdrop();
  }

  // Offscreen sprite by key, painted once at the current resolution.
  function sprite(key, wM, hM, paint) {
    let s = sprites.get(key);
    if (s) return s;
    const c = document.createElement('canvas');
    c.width = Math.max(2, Math.ceil(wM * pxPerM));
    c.height = Math.max(2, Math.ceil(hM * pxPerM));
    const g = c.getContext('2d');
    try { paint(g, c.width, c.height, P); } catch { /* a broken painter leaves a blank sprite */ }
    s = c;
    sprites.set(key, s);
    return s;
  }

  function draw(f) {
    if (!P || !sky || W < 2 || H < 2) return;
    f.theme = theme || f.theme;
    const { tr, cfg } = f;
    camZ = f.camZ; camX = f.camX;
    cx = W / 2 + (f.shakeX || 0) * dpr;
    hz = HZ + (f.shakeY || 0) * dpr;
    pan = (f.pan || 0) * W;
    bend = f.bend || null; // { dz, dir, k } or null
    curveA = art.curve ? art.curve * Math.sin(camZ / 90) : 0;
    spriteMs = 0;
    labN = 0;
    // Background.
    ctx.globalAlpha = 1;
    if (hz !== HZ) { ctx.fillStyle = art.skyTop(P, theme); ctx.fillRect(0, 0, W, hz + 1); }
    ctx.drawImage(sky, 0, hz - HZ);
    // Optional backdrop between the sky and the far layer (Gali Runner's mountains, by stretch).
    if (art.drawBack && !f.lite) { try { art.drawBack(ctx, P, W, H, hz, f); } catch (e) { fail(e); } }
    if (far) {
      const fx = -((camX * 0.04 * W) / 4) - (far.width - W) / 2 + pan * 0.3 + (art.farDrift ? -((camZ * art.farDrift) % (far.width / 2)) : 0);
      // art.farDrop: the far layer sinks a little (in px) while mountains rise behind it.
      const fy = hz - far.height + 2 + (art.farDrop && !f.lite ? art.farDrop(f, H) : 0);
      ctx.drawImage(far, fx, fy);
      if (art.farDrift && fx + far.width < W) ctx.drawImage(far, fx + far.width, fy);
    }
    ctx.fillStyle = art.groundFill(P, theme);
    ctx.fillRect(0, hz, W, H - hz);

    // Ground: road segments far to near, then decals (puddles, gaps, bridges).
    const zFar = camZ + FAR;
    const zNear = camZ + NEAR;
    f.zNear = zNear;
    let zs = Math.floor(zFar / SEG) * SEG;
    const roadA = art.roadA(P, theme);
    const roadB = art.roadB(P, theme);
    const edgeA = art.edgeA(P, theme);
    const edgeB = art.edgeB(P, theme);
    const mark = art.laneMark ? art.laneMark(P, theme) : null;
    const sideW = art.sideW || 0;
    const sideC = art.sideFill ? art.sideFill(P, theme) : null;
    const kw = (art.kerb || 0.3);
    // Strip boundaries far to near (bX: left edge of the verge), then each layer is one path:
    // verge, road, kerbs as whole bands, and the alternate strips, lane marks and step lines as
    // sub-paths of one fill each (a few fills a frame instead of a few hundred).
    let nb = 0;
    for (; zs + SEG > zNear && nb < MAXB - 1; zs -= SEG) {
      const z0 = Math.max(zs, zNear);
      const z1 = zs + SEG;
      if (z1 <= z0) continue;
      if (nb === 0) { proj(-RW - sideW, 0, z1); bX[0] = PX; bY[0] = PY; bS[0] = PS; nb = 1; }
      proj(-RW - sideW, 0, z0);
      bX[nb] = PX; bY[nb] = PY; bS[nb] = PS;
      bOdd[nb - 1] = (Math.floor(zs / SEG) & 1) === 1 ? 1 : 0;
      nb++;
    }
    if (nb > 1) {
      const band = (x0, w, x1, w1) => {
        // A band from inner offset x0 (m from the verge edge) of width w, for every boundary.
        ctx.moveTo(bX[0] + x0 * bS[0], bY[0]);
        for (let i = 1; i < nb; i++) ctx.lineTo(bX[i] + x0 * bS[i], bY[i]);
        for (let i = nb - 1; i >= 0; i--) ctx.lineTo(bX[i] + (x0 + w) * bS[i], bY[i]);
        ctx.closePath();
        if (x1 !== undefined) {
          ctx.moveTo(bX[0] + x1 * bS[0], bY[0]);
          for (let i = 1; i < nb; i++) ctx.lineTo(bX[i] + x1 * bS[i], bY[i]);
          for (let i = nb - 1; i >= 0; i--) ctx.lineTo(bX[i] + (x1 + w1) * bS[i], bY[i]);
          ctx.closePath();
        }
      };
      const strips = (x0, w) => {
        for (let i = 0; i < nb - 1; i++) {
          if (!bOdd[i]) continue;
          const a1 = bX[i] + x0 * bS[i]; const a0 = bX[i + 1] + x0 * bS[i + 1];
          ctx.moveTo(a1, bY[i]); ctx.lineTo(a1 + w * bS[i], bY[i]); ctx.lineTo(a0 + w * bS[i + 1], bY[i + 1]); ctx.lineTo(a0, bY[i + 1]); ctx.closePath();
        }
      };
      // Verges only beside the road (they tuck under the kerbs), so the road area is not painted twice.
      if (sideC) { ctx.fillStyle = sideC; ctx.beginPath(); band(0, sideW + kw, sideW + RW * 2 - kw, sideW + kw); ctx.fill(); }
      ctx.fillStyle = roadB; ctx.beginPath(); band(sideW, RW * 2); ctx.fill();
      ctx.fillStyle = roadA; ctx.beginPath(); strips(sideW, RW * 2); ctx.fill();
      // Kerbs.
      ctx.fillStyle = edgeB; ctx.beginPath(); band(sideW, kw, sideW + RW * 2 - kw, kw); ctx.fill();
      ctx.fillStyle = edgeA; ctx.beginPath(); strips(sideW, kw); strips(sideW + RW * 2 - kw, kw); ctx.fill();
      if (mark && !f.lite) {
        ctx.fillStyle = mark; ctx.beginPath();
        strips(sideW + RW - LW / 2 - 0.04, 0.08); strips(sideW + RW + LW / 2 - 0.04, 0.08);
        ctx.fill();
      }
      if (art.stepLines && !f.lite) {
        ctx.fillStyle = art.stepLines(P, theme); ctx.beginPath();
        for (let i = 0; i < nb - 1; i++) {
          const ix = bX[i] + sideW * bS[i]; const rw = RW * 2 * bS[i]; const y1 = bY[i]; const th = Math.max(1, 0.05 * bS[i]);
          ctx.moveTo(ix, y1); ctx.lineTo(ix + rw, y1); ctx.lineTo(ix + rw, y1 + th); ctx.lineTo(ix, y1 + th); ctx.closePath();
        }
        ctx.fill();
      }
    }

    // Rows in view.
    const rows = tr.rows;
    const r0 = Math.max(0, lowerBound(rows, (camZ - 4) * 1000));
    cmdN = 0;
    for (let j = r0; j < rows.length; j++) {
      const row = rows[j];
      const rz = row.z / 1000;
      if (rz > zFar) break;
      for (let l = 0; l < 3; l++) {
        const k = row.c[l];
        if (!k) continue;
        const kind = cfg.kinds[k - 1];
        const a = art.kinds[kind.name];
        if (!a) continue;
        // Save me cleared these (the engine skips them; gaps still count).
        if (f.clear && row.z >= f.clear[0] && row.z < f.clear[1] && kind.act !== 'fall') continue;
        const depth = row.dd[l] / 1000;
        if (rz + depth < zNear) continue;
        if (a.decal) {
          try {
            a.decal(ctx, P, (x, y, z) => projGet(x, y, Math.max(z, zNear)), (l - 1) * LW, rz, depth, LW, f);
            if (f.drawn) f.drawn.push(j * 3 + l);
          } catch (e) { fail(e); }
          continue;
        }
        const c = cmd();
        c.type = 1; c.a = a; c.b = (l - 1) * LW; c.z = rz + Math.min(depth, 0.6) * 0.5; c.c = k; c.d = j * 3 + l;
      }
      if (row.turn && art.turnMark) {
        const c = cmd();
        c.type = 4; c.z = rz; c.b = row.turn; c.a = art.turnMark;
      }
    }
    // Pickups.
    const items = tr.items;
    for (let i = lowerBound(items, zNear * 1000), n = 0; i < items.length && n < 80; i++, n++) {
      const it = items[i];
      const iz = it.z / 1000;
      if (iz > zFar) break;
      if (f.collected && f.collected.has(i)) continue;
      const c = cmd();
      c.type = 2; c.z = iz; c.b = (it.l - 1) * LW; c.c = it.k; c.d = i; c.e = 0;
    }
    // Scenery along the sides.
    // Coins in the air while gliding (only the focused runner sees its own).
    if (f.sky) {
      const s = f.sky;
      for (let k = s.ki, n = 0; n < 14; k++, n++) {
        const z = skyZ(s, k) / 1000;
        if (z > zFar) break;
        if (z < zNear) continue;
        const c = cmd();
        c.type = 2; c.z = z; c.b = (skyLane(k) - 1) * LW; c.c = ITEM.COIN; c.d = 1000 + k; c.e = 2.1;
      }
    }
    if (art.scenery) {
      try {
        art.scenery(camZ, zNear, zFar, (z, type, x, v) => { const c = cmd(); c.type = 3; c.z = z; c.b = x; c.c = type; c.d = v; c.a = null; }, f.lite, theme, f.seed || 0);
      } catch (e) { fail(e); }
    }
    // Runners.
    // Other runners (ghosts) are fanned out a little when they share a lane and distance with you or
    // each other, and are drawn behind you when they are close, so you always stay readable.
    let me = null;
    for (const r of f.runners) if (!r.ghost) { me = r; break; }
    let gi = 0;
    for (const r of f.runners) {
      if (!r.ghost) continue;
      let slot = me && Math.abs(r.x - me.x) < 0.5 && Math.abs(r.z - me.z) < 1.5 ? 1 : 0;
      for (let j = 0, k = 0; j < f.runners.length && k < gi; j++) {
        const o = f.runners[j];
        if (!o.ghost) continue;
        k++;
        if (Math.abs(r.x - o.x) < 0.5 && Math.abs(r.z - o.z) < 1.5) slot++;
      }
      gi++;
      r.fan = slot ? ((slot & 1) ? 1 : -1) * Math.ceil(slot / 2) * 0.42 : 0;
    }
    for (const r of f.runners) {
      if (r.z < zNear || r.z > zFar) continue;
      const c = cmd();
      c.type = 5; c.a = r;
      c.z = r.ghost && me && Math.abs(r.z - me.z) < 3 ? Math.max(r.z, me.z + 0.01) : r.z;
    }
    cmds.length = cmdN;
    cmds.sort((p, q) => q.z - p.z);
    const t = f.t;
    for (let i = 0; i < cmdN; i++) {
      const c = cmds[i];
      const dz = c.z - camZ;
      if (dz < NEAR * 0.6) continue;
      const fade = Math.min(1, (FAR - dz) / 14);
      if (fade <= 0) continue;
      ctx.globalAlpha = fade;
      // One broken painter must never hide the rest of the frame (an obstacle you can hit is
      // always drawn): each command is guarded on its own.
      try {
        if (c.type === 1) drawObstacle(c, proj, get, f);
        else if (c.type === 2) drawItem(c, proj, get, f, t);
        else if (c.type === 3) art.drawScenery(ctx, c, proj, get, sceneSprite, P, f);
        else if (c.type === 4) c.a(ctx, P, c.b, projGet, c.z, f);
        else if (c.type === 5) drawRunner(c.a, proj, get);
      } catch (e) { fail(e); }
    }
    ctx.globalAlpha = 1;
    if (f.debug) drawHitboxes(f, proj, get, zNear, zFar);
    // The board's own layer over the scene (the chaser, the magnet pull), in device pixels.
    if (f.post) { try { f.post(ctx, projGet, P, W, H, dpr); } catch (e) { fail(e); } }
    if (art.overlay && !f.lite) { try { art.overlay(ctx, P, W, H, hz, f); } catch (e) { fail(e); } }
    warmUp(cfg);
  }

  // Paints the obstacle and pickup sprites ahead of time (during the countdown), a little per
  // frame, so the first of each kind never costs a frame mid-run.
  function warmUp(cfg) {
    if (!warm) {
      warm = [];
      (cfg.kinds || []).forEach((kind, i) => { const a = art.kinds[kind.name]; if (a && !a.decal) warm.push(['k', i + 1, a]); });
      for (const k of Object.keys(art.items || {})) warm.push(['i', k, art.items[k]]);
    }
    const t0 = performance.now();
    while (warm.length && spriteMs + performance.now() - t0 < 2) {
      const [type, k, a] = warm.pop();
      if (type === 'k') obstacleSprite(k, a);
      else sprite('i' + k, a.w, a.h, a.paint);
    }
  }

  function obstacleSprite(k, a) {
    return sprite('k' + k, a.w, a.h, (g, w, h, PP) => {
      const px = Math.max(1, Math.round(w / 90));
      withOutline(g, w, h, css(P.edge, 0.85), px, (gg) => a.paint(gg, w, h, PP, theme));
    });
  }

  // Puddle slip: ripple rings on the ground and a spray of droplets, all computed from the slip's
  // progress (0..1), so nothing is allocated per frame.
  function splash(x, y, s, p, lite) {
    const ga = ctx.globalAlpha;
    ctx.strokeStyle = css(P.info, 0.7 * (1 - p));
    ctx.lineWidth = Math.max(1, 0.025 * s);
    const rings = lite ? 1 : 3;
    for (let i = 0; i < rings; i++) {
      const q = Math.min(1, p * 1.4 + i * 0.18);
      ctx.beginPath(); ctx.ellipse(x, y, Math.max(1, 0.7 * q * s), Math.max(1, 0.16 * q * s), 0, 0, Math.PI * 2); ctx.stroke();
    }
    if (!lite) {
      ctx.fillStyle = css(P.info, 0.85 * (1 - p));
      for (let i = 0; i < 12; i++) {
        const ang = Math.PI * (0.1 + 0.8 * ((i * 37) % 12) / 12);
        const v = 0.9 + ((i * 53) % 7) / 10;
        const dx = Math.cos(ang) * v * p * 1.1;
        const dy = Math.sin(ang) * v * p * 1.6 - 2.2 * p * p;
        if (dy < -0.05) continue;
        ctx.beginPath(); ctx.arc(x + dx * s, y - dy * s, Math.max(1, 0.035 * s), 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = css(P.edge, 0.5 * (1 - p));
      for (let i = 0; i < 6; i++) {
        const dx = (((i * 71) % 11) / 11 - 0.5) * 1.2;
        const dy = 0.25 + ((i * 29) % 5) / 10;
        ctx.beginPath(); ctx.arc(x + dx * s * p, y - dy * s * Math.sin(Math.PI * p), Math.max(1, 0.03 * s), 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.globalAlpha = ga;
  }

  function fail(e) {
    failed += 1;
    if (failed === 1) console.error('[runner] draw step failed', e); // eslint-disable-line no-console
  }

  function drawObstacle(c, proj, get, f) {
    const a = c.a;
    const img = sprites.get('k' + c.c) || obstacleSprite(c.c, a);
    proj(c.b, a.y || 0, c.z);
    const [x, y, s] = get();
    const w = a.w * s; const h = a.h * s;
    // The board's caught scene: obstacles around it fade back (not the one you hit).
    if (f.fade && c.z >= f.fade[0] && c.z <= f.fade[1] && !(f.hit && f.hit.id === c.d)) ctx.globalAlpha *= 0.6;
    if (a.shadow !== false) shadowAt(x, y, w * 0.55, s, 0.34);
    ctx.drawImage(img, x - w / 2, y - h, w, h);
    if (f.drawn) f.drawn.push(c.d);
    if (f.hit && f.hit.id === c.d) {
      // What you hit: a soft warm glow that follows its shape (the frame is frozen, so the blur is cheap).
      ctx.save();
      ctx.globalAlpha = 1;
      ctx.shadowColor = css(P.brass, 0.95);
      ctx.shadowBlur = 16 * dpr;
      ctx.drawImage(img, x - w / 2, y - h, w, h);
      ctx.shadowBlur = 8 * dpr;
      ctx.drawImage(img, x - w / 2, y - h, w, h);
      ctx.restore();
    }
  }

  function drawItem(c, proj, get, f, t) {
    const ia = art.items[c.c];
    if (!ia) return;
    const coin = c.c === ITEM.COIN || c.c === ITEM.BONUS;
    const spin = coin ? Math.abs(Math.cos((t / 260) + c.d * 0.7)) : 1;
    const img = sprite('i' + c.c, ia.w, ia.h, ia.paint);
    const bob = f.lite ? 0 : Math.sin(t / 300 + c.d) * (coin ? 0.06 : 0.1);
    const lift = (c.e || 0) + (coin ? 0.35 : 0.55) + bob;
    proj(c.b, 0, c.z);
    const [gx, gy, gs] = get();
    if (!c.e) shadowAt(gx, gy, ia.w * gs * 0.35, gs, 0.28);
    proj(c.b, lift, c.z);
    const [x, y, s] = get();
    const w = ia.w * s * Math.max(0.18, spin); const h = ia.h * s;
    if (!coin) {
      // Power-ups: a soft glowing ring so they read as different from coins at a glance.
      const ga = ctx.globalAlpha;
      const pulse = f.lite ? 0.5 : 0.5 + 0.2 * Math.sin(t / 220 + c.d);
      ctx.globalAlpha = ga * pulse;
      ctx.fillStyle = css(P.glow || P.brass, 0.55);
      ctx.beginPath(); ctx.arc(x, y, ia.w * s * 0.72, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = ga;
      ctx.strokeStyle = css(P.brass, 0.9);
      ctx.lineWidth = Math.max(1, 0.035 * s);
      ctx.beginPath(); ctx.arc(x, y, ia.w * s * 0.66, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.drawImage(img, x - w / 2, y - h / 2, w, h);
    if (ia.glyph && f.letter) {
      const fs = Math.max(8, ia.h * s * ia.glyph.size);
      ctx.font = `700 ${fs}px ${font}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = css(P.ink || P.edge);
      ctx.fillText(f.letter, x - w / 2 + w * ia.glyph.x, y - h / 2 + h * ia.glyph.y);
      ctx.textBaseline = 'alphabetic';
    }
  }

  // Dev aid (?debug=hitbox): the exact boxes the engine collides with, drawn on the road.
  function drawHitboxes(f, proj, get, zNear, zFar) {
    const { tr, cfg, camZ } = f;
    const rows = tr.rows;
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = css(P.bad);
    for (let j = Math.max(0, lowerBound(rows, (camZ - 4) * 1000)); j < rows.length; j++) {
      const row = rows[j];
      if (row.z / 1000 > zFar) break;
      for (let l = 0; l < 3; l++) {
        const k = row.c[l];
        if (!k) continue;
        const kind = cfg.kinds[k - 1];
        const ins = kind.act === 'fall' ? 0 : Math.min(HIT_INSET, row.dd[l] >> 2);
        const z0 = Math.max(zNear, (row.z + ins) / 1000); const z1 = (row.z + row.dd[l] - ins) / 1000;
        if (z1 <= z0) continue;
        const x0 = (l - 1) * LW - LW * 0.4; const x1 = x0 + LW * 0.8;
        proj(x0, 0, z1); const [ax, ay] = get(); proj(x1, 0, z1); const [bx] = get();
        proj(x1, 0, z0); const [cx2, cy] = get(); proj(x0, 0, z0); const [dx] = get();
        quad(ax, ay, bx, ay, cx2, cy, dx, cy);
      }
    }
    ctx.fillStyle = css(P.info);
    for (const r of f.runners) {
      if (r.ghost || r.z - 0.5 < zNear) continue;
      proj(r.x - 0.3, 0, r.z); const [ax, ay] = get(); proj(r.x + 0.3, 0, r.z); const [bx] = get();
      proj(r.x + 0.3, 0, r.z - 0.5); const [cx2, cy] = get(); proj(r.x - 0.3, 0, r.z - 0.5); const [dx] = get();
      quad(ax, ay, bx, ay, cx2, cy, dx, cy);
    }
    ctx.globalAlpha = 1;
  }

  function drawRunner(r, proj, get) {
    // Muddy footprints for a few metres after a slip, fading out.
    if (r.mud && !r.ghost) {
      const left = r.mud.until - r.z;
      if (left > 0) {
        ctx.fillStyle = css(P.edge, 0.45 * Math.min(1, left / 3));
        for (let m = Math.ceil(r.mud.from * 1.6); m / 1.6 < r.z - 0.3; m++) {
          const fz = m / 1.6;
          if (fz < r.mud.from) continue;
          proj(r.x + ((m & 1) ? 0.12 : -0.12), 0, fz);
          const [fx, fy, fs] = get();
          ctx.beginPath(); ctx.ellipse(fx, fy, Math.max(1, 0.07 * fs), Math.max(1, 0.035 * fs), 0, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
    const rx = r.x + (r.fan || 0);
    proj(rx, 0, r.z);
    const [gx, gy, s] = get();
    if (r.slip > 0 && !r.ghost) splash(gx, gy, s, r.slip, r.lite);
    const shadowW = 0.42 * s * (1 - Math.min(0.5, r.y * 0.35));
    shadowAt(gx, gy, shadowW, s);
    proj(rx, r.y, r.z);
    const [px, py, ps] = get();
    let pose = r.pose;
    // Cycle tricks (art.rideTricks): a full roll over an obstacle, a hard lean with a leg out under
    // one. Visual only: trick 1 jump / 2 slide while riding, trickU its progress 0..1.
    let rot = r.tilt || 0;
    let mid = false;
    let squash = 1;
    const tk = art.rideTricks ? r.trick | 0 : 0;
    const tu = Math.min(1, Math.max(0, r.trickU || 0));
    if (tk === 2 && (pose === 3 || pose === 2)) {
      pose = 6;
      rot = -1.15 * Math.max(0, Math.min(1, tu / 0.16, (1 - tu) / 0.2));
    } else if (tk === 1 && pose === 3) {
      if (r.reduce || r.lite) rot = -0.3 * Math.sin(Math.PI * tu);
      else { const q = Math.min(1, Math.max(0, (tu - 0.12) / 0.66)); rot = -Math.PI * 2 * q * q * (3 - 2 * q); mid = rot !== 0 && q < 1; }
      if (tu > 0.86) {
        const k = (tu - 0.86) / 0.14;
        squash = 1 - 0.07 * Math.sin(Math.PI * k);
        if (!r.lite) {
          ctx.fillStyle = css(P['ink-3'], 0.35 * (1 - k));
          for (let d = -1; d <= 1; d += 2) { ctx.beginPath(); ctx.ellipse(gx + d * (0.3 + 0.25 * k) * s, gy - 0.05 * s, (0.14 + 0.12 * k) * s, (0.06 + 0.04 * k) * s, 0, 0, Math.PI * 2); ctx.fill(); }
        }
      }
    }
    const key = 'r' + (r.ghost ? 'g' + r.color : '') + pose + ':' + r.frame + ':' + (r.lookKey || '');
    const sz = art.runnerSize ? art.runnerSize(pose) : { w: pose === 2 ? 1.0 : 0.8, h: pose === 2 ? 0.75 : 1.3 };
    const hM = sz.h;
    const wM = sz.w;
    const img = sprite(key, wM, hM, (g, w, h, PP) => art.paintRunner(g, w, h, PP, pose, r.frame, r.ghost ? r.color : null, r.look, theme));
    const w = wM * ps; const h = hM * ps * squash;
    const a = ctx.globalAlpha;
    if (r.ghost) ctx.globalAlpha = a * 0.45;
    if (r.blink) ctx.globalAlpha = a * 0.55;
    if (mid) {
      ctx.save();
      ctx.translate(px, py - h / 2);
      ctx.rotate(rot);
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
      ctx.restore();
    } else if (rot) {
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(rot);
      ctx.drawImage(img, -w / 2, -h, w, h);
      ctx.restore();
    } else ctx.drawImage(img, px - w / 2, py - h, w, h);
    if (r.shield) {
      ctx.strokeStyle = css(P.info, 0.8);
      ctx.lineWidth = Math.max(1, 0.05 * ps);
      ctx.beginPath();
      ctx.ellipse(px, py - h / 2, w * 0.75, h * 0.62, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (r.label && r.z - camZ < 34) {
      // Name tag in the runner's colour on a dark outline, readable on sky, road and grass.
      ctx.globalAlpha = a;
      const fs = Math.max(12 * dpr, Math.min(15 * dpr, 0.22 * ps));
      ctx.font = `700 ${fs}px ${font}`;
      ctx.textAlign = 'center';
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(2, 3 * dpr);
      // Tags that would overlap one already drawn this frame move up a line.
      const tw = ctx.measureText(r.label).width + 6 * dpr;
      let ly = py - h - fs * 0.4;
      for (let tries = 0; tries < 4; tries++) {
        let hit = false;
        for (let i = 0; i < labN; i += 3) {
          if (Math.abs(labs[i] - px) < (labs[i + 2] + tw) / 2 && Math.abs(labs[i + 1] - ly) < fs * 1.05) { hit = true; break; }
        }
        if (!hit) break;
        ly -= fs * 1.1;
      }
      if (labN < labs.length) { labs[labN] = px; labs[labN + 1] = ly; labs[labN + 2] = tw; labN += 3; }
      ctx.strokeStyle = css(P.edge, 0.9);
      ctx.strokeText(r.label, px, ly);
      ctx.fillStyle = r.color || css(P.ink);
      ctx.fillText(r.label, px, ly);
    }
    ctx.globalAlpha = a;
  }

  function shadowAt(x, y, rx, s, a = 0.28) {
    ctx.fillStyle = a === 0.28 ? 'rgba(0,0,0,0.28)' : a === 0.34 ? 'rgba(0,0,0,0.34)' : `rgba(0,0,0,${a})`;
    ctx.beginPath();
    ctx.ellipse(x, y, Math.max(1, rx), Math.max(1, 0.12 * s), 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function quad(ax, ay, bx, by, cx2, cy, dx, dy) {
    ctx.beginPath();
    ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.lineTo(cx2, cy); ctx.lineTo(dx, dy);
    ctx.closePath();
    ctx.fill();
  }

  return { resize, draw, setTheme, get palette() { return P; }, get size() { return { W, H, dpr }; }, get camH() { return camH; } };
}
