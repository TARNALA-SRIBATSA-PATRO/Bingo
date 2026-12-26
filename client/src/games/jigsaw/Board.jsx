// Jigsaw board: the frame on a felt table, a paged tray of loose pieces, a box-lid picture and an
// edge-only filter. Pieces are cut once into bitmaps; dragging only moves one absolutely placed
// canvas with a transform, so it stays smooth with 96 pieces. Loose pieces that belong together
// join into groups (glue in pieces.js) and move as one; a group at its place locks in one move.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n/index.js';
import { useViewSound, useGameSound } from '../../play/feel/sound';
import { useReal } from '../../play/real';
import { calm } from '../../play/real/motion.js';
import { makeScene, W, H } from '../../../../games/scenes/scene.js';
import { seededRng } from '../../play/tutorial/script.js';
import { outline, homeOf, isEdge, snaps, shuffled, startTurn, cellSize, KNOB, members, glue, turnGroup, keepOn } from '../../../../games/jigsaw/pieces.js';
import { sceneCanvas } from '../scenes/paint.js';
import { useSize, useNow, clock, fill } from '../scenes/hooks.js';
import meta from './meta.js';
import '../scenes/bar.css';
import './Board.css';

const GAP = 8;

export default function Board({ view, me, players = [], onMove, disabled, clockSkew = 0 }) {
  useReal();
  useViewSound(view, (p, n, sound) => {
    if ((n.mine?.placed.length || 0) > (p.mine?.placed.length || 0)) sound('place');
  });
  const sound = useGameSound();
  const lang = useLang();
  const tx = meta.text[lang] || meta.text.en;
  const [stageRef, size] = useSize();
  const [preview, setPreview] = useState(false);
  const [edges, setEdges] = useState(false);
  const [page, setPage] = useState(0);
  const [picked, setPicked] = useState(null);
  const [pending, setPending] = useState(() => new Set());
  const { cols, rows, pieces, seed, theme, rotate } = view;
  const key = `jg:${seed}:${pieces}:${me || ''}`;
  const load = () => { try { return JSON.parse(sessionStorage.getItem(key) || '{}') || {}; } catch { return {}; } };
  const [loose, setLoose] = useState(() => load().loose || {}); // piece -> [x, y, z] in picture units
  const [turns, setTurns] = useState(() => load().turns || {});
  const [glued, setGlued] = useState(() => load().glued || {}); // piece -> group id
  useEffect(() => { try { sessionStorage.setItem(key, JSON.stringify({ loose, turns, glued })); } catch { /* off */ } }, [key, loose, turns, glued]);

  const turnOf = (p) => (rotate ? (turns[p] ?? startTurn(seed, p)) : 0);
  const placed = useMemo(() => new Set([...(view.mine?.placed || []), ...pending]), [view.mine, pending]);
  useEffect(() => { setPending((s) => (s.size && (view.mine?.placed || []).some((p) => s.has(p)) ? new Set([...s].filter((p) => !view.mine.placed.includes(p))) : s)); }, [view.mine]);
  const canAct = view.phase === 'play' && !!view.mine && !disabled;

  // ---- layout ----
  const wide = size.w > size.h * 1.15;
  const layout = useMemo(() => {
    if (!size.w || !size.h) return null;
    const maxW = wide ? Math.min(size.w * 0.64, size.w - 164) : size.w;
    const maxH = wide ? size.h : size.h - Math.max(128, Math.min(220, size.h * 0.26));
    const bw = Math.floor(Math.max(120, Math.min(maxW - 8, (maxH - 8) * (W / H))));
    const bh = Math.floor((bw * H) / W);
    const trayW = Math.floor(wide ? size.w - bw - 8 - GAP : size.w);
    const trayH = Math.floor(wide ? size.h : size.h - bh - 8 - GAP);
    const { pw, ph } = cellSize(cols, rows);
    const aspect = ph / pw;
    // Tray cells: at least 48 px, up to 96, as large as the space allows.
    // The four buttons sit in one row, or two by two in a narrow side tray.
    const narrow = trayW < 290;
    const room = Math.max(48, trayH - (narrow ? 122 : 74));
    const want = Math.min(96, Math.max(52, (bw / cols) * 1.5));
    const cell = Math.floor(Math.min(want, trayW, room));
    const nx = Math.max(1, Math.floor(trayW / cell));
    const ny = Math.max(1, Math.floor(room / cell));
    // Bitmap scale of a piece in the tray (CSS px per picture unit).
    const tray = (cell - 2) / (Math.max(pw, pw * aspect) + 0.4 * Math.min(pw, ph));
    return { bw, bh, scale: bw / W, trayScale: tray, cell, nx, per: nx * ny, trayW, trayH, narrow };
  }, [size.w, size.h, wide, cols, rows]);

  // ---- piece bitmaps ----
  const scene = useMemo(() => makeScene(seededRng(seed), theme), [seed, theme]);
  const art = useMemo(() => {
    if (!layout) return null;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const k = Math.max(layout.scale, layout.trayScale) * dpr; // bitmap px per picture unit
    const full = sceneCanvas(scene, W * k);
    const { pw, ph } = cellSize(cols, rows);
    const m = KNOB * Math.min(pw, ph);
    const list = [];
    for (let p = 0; p < pieces; p += 1) {
      const o = outline(seed, p, cols, rows);
      const path = new Path2D();
      path.moveTo(...o.start);
      for (const s of o.segments) path.bezierCurveTo(...s);
      path.closePath();
      const cv = document.createElement('canvas');
      cv.width = Math.ceil((pw + 2 * m) * k);
      cv.height = Math.ceil((ph + 2 * m) * k);
      const g = cv.getContext('2d');
      const h = homeOf(p, cols, rows);
      g.scale(k, k);
      g.translate(pw / 2 + m, ph / 2 + m);
      g.save();
      g.clip(path);
      g.drawImage(full, -h.x, -h.y, W, H);
      // A lit edge at the top left and a shaded one at the bottom right make it card.
      const bevel = 3 / layout.scale;
      for (const [d, c] of [[1, 'rgba(255,255,255,0.55)'], [-1, 'rgba(0,0,0,0.45)']]) {
        g.save();
        g.translate(d * bevel * 0.4, d * bevel * 0.4);
        g.strokeStyle = c;
        g.lineWidth = bevel;
        g.stroke(path);
        g.restore();
      }
      g.restore();
      g.strokeStyle = 'rgba(0,0,0,0.4)';
      g.lineWidth = 0.8 / layout.scale;
      g.stroke(path);
      list.push({ cv, path, home: h });
    }
    return { list, full, dpr, unitW: pw + 2 * m, unitH: ph + 2 * m };
  }, [scene, layout?.scale, layout?.trayScale, cols, rows, pieces, seed]); // eslint-disable-line react-hooks/exhaustive-deps

  // Copies a piece bitmap into a canvas shown at `scale` CSS px per picture unit.
  const drawPiece = (cv, p, scale, turn) => {
    const { dpr, unitW, unitH, list } = art;
    const side = Math.max(unitW, unitH) * scale;
    cv.width = cv.height = Math.ceil(side * dpr);
    cv.style.width = cv.style.height = `${side}px`;
    const g = cv.getContext('2d');
    g.translate(cv.width / 2, cv.height / 2);
    g.rotate((turn * Math.PI) / 2);
    g.drawImage(list[p].cv, (-unitW * scale * dpr) / 2, (-unitH * scale * dpr) / 2, unitW * scale * dpr, unitH * scale * dpr);
  };

  // Draws pieces `ps` as they lie on the board around `anchor`, at `scale` CSS px per picture
  // unit. Returns where the anchor's centre is inside the canvas, in CSS px.
  const drawGroup = (cv, ps, anchor, scale) => {
    const { dpr, unitW, unitH, list } = art;
    const half = Math.max(unitW, unitH) / 2;
    const rel = ps.map((m) => [m, loose[m][0] - loose[anchor][0], loose[m][1] - loose[anchor][1]]);
    const x0 = Math.min(...rel.map((r) => r[1])) - half;
    const y0 = Math.min(...rel.map((r) => r[2])) - half;
    const w = (Math.max(...rel.map((r) => r[1])) + half - x0) * scale;
    const h = (Math.max(...rel.map((r) => r[2])) + half - y0) * scale;
    cv.width = Math.ceil(w * dpr);
    cv.height = Math.ceil(h * dpr);
    cv.style.width = `${w}px`;
    cv.style.height = `${h}px`;
    const g = cv.getContext('2d');
    g.scale(dpr * scale, dpr * scale);
    g.translate(-x0, -y0);
    for (const [m, dx, dy] of rel) {
      g.save();
      g.translate(dx, dy);
      g.rotate((turnOf(m) * Math.PI) / 2);
      g.drawImage(list[m].cv, -unitW / 2, -unitH / 2, unitW, unitH);
      g.restore();
    }
    return { ax: -x0 * scale, ay: -y0 * scale };
  };

  // ---- the board canvas: placed pieces, then loose ones ----
  const boardRef = useRef(null);
  const [dragging, setDragging] = useState(null);
  const looseList = Object.keys(loose).map(Number).filter((p) => !placed.has(p)).sort((a, b) => (loose[a][2] || 0) - (loose[b][2] || 0));
  const groupOf = (p) => members(glued, p).filter((m) => loose[m] && !placed.has(m));
  // With Edges on, a group stays in view while any of its pieces is a border piece.
  const shownLoose = looseList.filter((p) => !edges || groupOf(p).some((m) => isEdge(m, cols, rows)));
  const lifted = new Set(dragging || []);
  useLayoutEffect(() => {
    const cv = boardRef.current;
    if (!cv || !art || !layout) return;
    const { bw, bh, scale } = layout;
    const { dpr, unitW, unitH, list } = art;
    cv.width = bw * dpr;
    cv.height = bh * dpr;
    const g = cv.getContext('2d');
    g.scale(dpr * scale, dpr * scale);
    g.strokeStyle = 'rgba(255,255,255,0.14)';
    g.lineWidth = 1 / scale;
    for (const it of list) { g.save(); g.translate(it.home.x, it.home.y); g.stroke(it.path); g.restore(); }
    const put = (p, x, y, turn, lift) => {
      g.save();
      g.translate(x, y);
      g.rotate((turn * Math.PI) / 2);
      if (lift && !calm()) { g.shadowColor = 'rgba(0,0,0,0.5)'; g.shadowBlur = 6 * dpr; g.shadowOffsetY = 3 * dpr; }
      g.drawImage(list[p].cv, -unitW / 2, -unitH / 2, unitW, unitH);
      g.restore();
    };
    for (const p of placed) put(p, list[p].home.x, list[p].home.y, 0, false);
    // Joined pieces lie flat so no shadow falls across the seams inside a group.
    for (const p of shownLoose) if (!lifted.has(p)) put(p, loose[p][0], loose[p][1], turnOf(p), glued[p] === undefined);
  }, [art, layout, placed, loose, turns, glued, edges, dragging]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- tray ----
  const order = useMemo(() => shuffled(seed, pieces), [seed, pieces]);
  const tray = order.filter((p) => !placed.has(p) && !loose[p] && (!edges || isEdge(p, cols, rows)));
  const per = layout?.per || 1;
  const pages = Math.max(1, Math.ceil(tray.length / per));
  const at = Math.min(page, pages - 1);
  const shown = tray.slice(at * per, at * per + per);

  // ---- placing ----
  const topZ = () => Object.values(loose).reduce((z, v) => Math.max(z, v[2] || 0), 0) + 1;
  // After pieces `ps` (one group) moved to their spots in `pos`: join neighbours, then lock the
  // whole group if it is upright and at its place.
  const commit = (ps, pos, tn = turns) => {
    const turn = {};
    for (const k of Object.keys(pos)) turn[k] = rotate ? (tn[k] ?? startTurn(seed, Number(k))) : 0;
    const live = {};
    for (const k of Object.keys(pos)) if (!placed.has(Number(k))) live[k] = pos[k];
    const out = glue({ pos: live, turn, group: glued }, ps, cols, rows);
    const all = out.members;
    const a = all[0];
    const x = Math.round(out.pos[a][0]);
    const y = Math.round(out.pos[a][1]);
    if (turn[a] === 0 && snaps(a, x, y, cols, rows)) {
      const gone = new Set(all);
      setPending((s) => new Set([...s, ...all]));
      setLoose(Object.fromEntries(Object.entries(out.pos).filter(([k]) => !gone.has(Number(k)))));
      setGlued(Object.fromEntries(Object.entries(out.group).filter(([k]) => !gone.has(Number(k)))));
      Promise.resolve(onMove?.(all.length > 1 ? { type: 'group', ps: all, x, y, r: 0 } : { type: 'drop', p: a, x, y, r: 0 }));
      setTimeout(() => setPending((s) => (all.some((p) => s.has(p)) ? new Set([...s].filter((p) => !gone.has(p))) : s)), 2500);
      return;
    }
    if (out.joined.length) sound('tap');
    setLoose(out.pos);
    setGlued(out.group);
  };
  // A single piece let go at (x, y), from the tray or the board.
  const settle = (p, x, y) => {
    commit([p], { ...loose, [p]: [Math.min(W, Math.max(0, x)), Math.min(H, Math.max(0, y)), topZ()] });
  };
  // A whole group shifted by (dx, dy); it stays on the board and comes to the top.
  const shift = (ps, dx, dy) => {
    const [mx, my] = keepOn(loose, ps, dx, dy, W, H);
    const z = topZ();
    const pos = { ...loose };
    for (const m of ps) pos[m] = [loose[m][0] + mx, loose[m][1] + my, z];
    commit(ps, pos);
  };
  const turnPiece = (p) => setTurns((o) => ({ ...o, [p]: (turnOf(p) + 1) % 4 }));
  // Turn a loose piece or group a quarter turn about the piece tapped.
  const turnLoose = (p) => {
    const ps = groupOf(p);
    const tn = {};
    for (const m of ps) tn[m] = turnOf(m);
    const t = turnGroup({ pos: loose, turn: tn }, ps, p);
    const [mx, my] = keepOn(t.pos, ps, 0, 0, W, H);
    for (const m of ps) t.pos[m] = [t.pos[m][0] + mx, t.pos[m][1] + my, ...t.pos[m].slice(2)];
    const next = { ...turns, ...t.turn };
    setTurns(next);
    commit(ps, t.pos, next);
  };

  // ---- pointer ----
  const drag = useRef(null);
  const ghost = useRef(null);
  const rootRef = useRef(null);
  const boardPoint = (e) => {
    const r = boardRef.current.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H, inside: e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom };
  };
  const moveGhost = (e) => {
    const d = drag.current;
    const r = rootRef.current.getBoundingClientRect();
    // The room may be zoomed (desktop-site phones): convert screen px to this element's px.
    const z = rootRef.current.offsetWidth / r.width || 1;
    ghost.current.style.transform = `translate3d(${(e.clientX - d.ox - r.left) * z - d.ax}px, ${(e.clientY - d.oy - r.top) * z - d.ay}px, 0)`;
  };
  const start = (e, p, ox, oy, from) => {
    e.preventDefault();
    rootRef.current.setPointerCapture?.(e.pointerId);
    drag.current = { p, ps: from === 'board' ? groupOf(p) : [p], ox, oy, from, x0: e.clientX, y0: e.clientY, live: false, id: e.pointerId, ax: 0, ay: 0 };
  };
  const onTrayDown = (e, p) => {
    if (!canAct || drag.current) return;
    const r = e.currentTarget.getBoundingClientRect();
    const grow = layout.scale / layout.trayScale; // the grab point keeps its place on the piece
    start(e, p, (e.clientX - (r.left + r.width / 2)) * grow, (e.clientY - (r.top + r.height / 2)) * grow, 'tray');
  };
  const onBoardDown = (e) => {
    if (!canAct || drag.current || !art) return;
    const pt = boardPoint(e);
    const g = boardRef.current.getContext('2d');
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    let hit = null;
    for (let i = shownLoose.length - 1; i >= 0 && hit === null; i -= 1) {
      const p = shownLoose[i];
      const a = (-turnOf(p) * Math.PI) / 2;
      const dx = pt.x - loose[p][0];
      const dy = pt.y - loose[p][1];
      const lx = dx * Math.cos(a) - dy * Math.sin(a);
      const ly = dx * Math.sin(a) + dy * Math.cos(a);
      // Small pieces stay grabbable: a 22 px radius counts as a touch.
      if (g.isPointInPath(art.list[p].path, lx, ly) || Math.hypot(dx, dy) * layout.scale < 14) hit = p;
    }
    g.restore();
    if (hit !== null) {
      const r = boardRef.current.getBoundingClientRect();
      start(e, hit, e.clientX - (r.left + (loose[hit][0] / W) * r.width), e.clientY - (r.top + (loose[hit][1] / H) * r.height), 'board');
    } else if (picked !== null && !placed.has(picked)) {
      settle(picked, pt.x, pt.y);
      setPicked(null);
    }
  };
  const onPointerMove = (e) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    if (!d.live) {
      if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 6) return;
      d.live = true;
      if (d.from === 'board') Object.assign(d, drawGroup(ghost.current, d.ps, d.p, layout.scale));
      else {
        drawPiece(ghost.current, d.p, layout.scale, turnOf(d.p));
        d.ax = d.ay = (parseFloat(ghost.current.style.width) || 0) / 2;
      }
      ghost.current.style.display = 'block';
      setDragging(d.ps);
      setPicked(null);
    }
    moveGhost(e);
  };
  const end = (e, cancelled) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    drag.current = null;
    ghost.current.style.display = 'none';
    setDragging(null);
    if (cancelled) return;
    if (!d.live) {
      if (rotate && d.from === 'board') turnLoose(d.p);
      else if (rotate && picked === d.p) turnPiece(d.p);
      if (d.from === 'tray') setPicked(d.p);
      return;
    }
    const pt = boardPoint({ clientX: e.clientX - d.ox, clientY: e.clientY - d.oy });
    if (d.ps.length > 1) {
      // A group let go off the board stays where it was rather than falling apart.
      if (pt.inside) shift(d.ps, pt.x - loose[d.p][0], pt.y - loose[d.p][1]);
    } else if (pt.inside) settle(d.p, pt.x, pt.y);
    else setLoose((o) => { const n = { ...o }; delete n[d.p]; return n; });
  };

  const byId = Object.fromEntries(players.map((pl) => [pl.id, pl]));
  const now = useNow(view.phase === 'play', clockSkew);
  const elapsed = (view.endedAt || now) - view.startedAt;
  const done = view.mine ? view.mine.placed.length : 0;

  return (
    <div
      className="jg"
      ref={rootRef}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => end(e, false)}
      onPointerCancel={(e) => end(e, true)}
    >
      <div className="sc-bar">
        <b aria-label={tx.time}>{clock(Math.max(0, elapsed))}</b>
        <span>{fill(tx.count, { n: done, total: pieces })}</span>
        <span className="sc-racers">
          {view.players.filter((id) => id !== me).map((id) => (
            <span key={id} className="sc-racer" style={{ '--pc': byId[id]?.color }}><i /><span>{byId[id]?.name || ''}</span><b>{view.progress[id]}%</b></span>
          ))}
        </span>
      </div>
      <div className={`jg-stage${wide ? ' wide' : ''}`} ref={stageRef}>
        {layout && art && (
          <>
            <div className="jg-frame rl-mat rl-wood">
              <div className="jg-surface rl-mat rl-felt" style={{ width: layout.bw, height: layout.bh }}>
                <canvas ref={boardRef} className="jg-board" style={{ width: layout.bw, height: layout.bh }} onPointerDown={onBoardDown} aria-label={tx.board} />
                {preview && <Lid art={art} w={layout.bw} h={layout.bh} label={tx.hidePicture} onClose={() => setPreview(false)} />}
              </div>
            </div>
            <div className="jg-tray" style={{ width: layout.trayW, height: layout.trayH }}>
              <div className={`jg-tools${layout.narrow ? ' narrow' : ''}`}>
                <button type="button" className={`sc-btn${preview ? ' on' : ''}`} onClick={() => setPreview((v) => !v)} aria-pressed={preview}>{tx.picture}</button>
                <button type="button" className={`sc-btn${edges ? ' on' : ''}`} onClick={() => { setEdges((v) => !v); setPage(0); }} aria-pressed={edges}>{tx.edges}</button>
                <span className="jg-pager">
                  <button type="button" className="sc-btn" onClick={() => setPage((at - 1 + pages) % pages)} disabled={pages < 2} aria-label={tx.prev}>&lsaquo;</button>
                  <button type="button" className="sc-btn" onClick={() => setPage((at + 1) % pages)} disabled={pages < 2} aria-label={tx.next}>&rsaquo;</button>
                </span>
              </div>
              <div className="jg-cells" style={{ gridTemplateColumns: `repeat(${layout.nx}, ${layout.cell}px)`, gridAutoRows: layout.cell }}>
                {shown.map((p) => (
                  <button
                    key={p}
                    type="button"
                    className={`jg-cell${picked === p ? ' is-picked' : ''}${lifted.has(p) ? ' is-gone' : ''}`}
                    data-piece={p}
                    aria-label={fill(tx.piece, { n: p + 1 })}
                    aria-pressed={picked === p}
                    onPointerDown={(e) => onTrayDown(e, p)}
                  >
                    <Thumb draw={drawPiece} art={art} p={p} scale={layout.trayScale} turn={turnOf(p)} />
                  </button>
                ))}
              </div>
              <p className="jg-hint">{view.phase !== 'play' ? (done === pieces ? tx.complete : tx.over) : !view.mine ? tx.watching : rotate ? tx.turnHint : tx.dragHint}</p>
            </div>
          </>
        )}
      </div>
      <canvas ref={ghost} className="jg-ghost" aria-hidden="true" />
    </div>
  );
}

function Thumb({ draw, art, p, scale, turn }) {
  const ref = useRef(null);
  useLayoutEffect(() => { draw(ref.current, p, scale, turn); }, [art, p, scale, turn]); // eslint-disable-line react-hooks/exhaustive-deps
  return <canvas ref={ref} />;
}

// The box lid: the finished picture laid over the frame.
function Lid({ art, w, h, label, onClose }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const cv = ref.current;
    cv.width = art.full.width;
    cv.height = art.full.height;
    cv.getContext('2d').drawImage(art.full, 0, 0);
  }, [art]);
  return (
    <button type="button" className="jg-lid" onClick={onClose} aria-label={label}>
      <canvas ref={ref} style={{ width: w, height: h }} />
    </button>
  );
}
