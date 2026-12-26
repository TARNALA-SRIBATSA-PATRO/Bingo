// Shared board for the arcade games (bubbles, match3, snake, pinball, bricks). It runs the game's
// deterministic simulation (games/<id>/sim.js) locally at a fixed 60 Hz, draws it on one canvas
// through the game's painter, takes keys and pointer input through the game's input handlers, and
// sends verified checkpoints (games/arcade/rules.js). Opponents appear in a live score list built
// from their verified checkpoints; when watching, the leader's last verified game is drawn.
//
// A game passes a `kit`:
//   def                 the shared simulation (games/<id>/sim.js)
//   meta                its meta.js (text in en + hi)
//   makeController      the bot controller (games/<id>/bot.js), used for the tutorial demo
//   createPainter(canvas) -> { resize(w, h, dpr, lite), draw(frame), events?(ev, now), toBoard?(x, y) }
//                       frame = { sim, alpha, now, dt, lite, reduce, ui, demo, phase, watching }
//   initUi?()           per-game UI state shared by input and painter (aim, held flippers)
//   input               { key?(e, api, down) -> bool, down?(p, api), move?(p, api), up?(p, api) }
//                       p = { x, y, id } in canvas CSS pixels; api = { emit(code, arg, replace),
//                       ui, sim(), painter, running() }
//   onEvents?(ev, fx)   sim events -> fx.sound(name), fx.haptic(kind), fx.shake(amp)
//   stats?(sim, t)      -> [{ k, label, value }] small HUD chips next to the score
//   endText?(sim, t)    title on the end card
//   bestKey?(opts)      variant key for the personal best
//   hint?(t)            line under the countdown
//   waiting?(sim, t)    text while the sim waits for a first input ('' once it is moving)
//
// The HUD is plain DOM written at most ~10 times a second through refs; nothing in the frame loop
// goes through React state.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n/index.js';
import { useGameSound, useViewSound } from '../../play/feel/sound';
import { haptic } from '../../utils/haptics';
import { encodeLog, digest, TICK_HZ } from '../../../../games/arcade/core.js';
import { tick, cloneSim } from '../../../../games/arcade/rules.js';
import { readBest, saveBest } from './best.js';
import './ArcadeBoard.css';

const STEP_MS = 1000 / TICK_HZ;
const CHUNK = 120;          // ticks per checkpoint (2 s)
const LOG_CUT = 1100;       // characters: cut a checkpoint early when the log gets long
const RESYNC_MS = 7000;     // a checkpoint not verified by then: rewind to the server's state
const fill = (str, vars) => String(str).replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k])));
const fmt = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

function reducedMotion() {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
}
function isLite() {
  try { return document.documentElement.classList.contains('lite'); } catch { return false; }
}

export default function ArcadeBoard({ view, me, players, onMove, disabled, clockSkew = 0, kit }) {
  const { def, meta } = kit;
  const lang = useLang();
  const t = meta.text[lang] || meta.text.en;
  const sound = useGameSound();
  const stageRef = useRef(null);
  const canvasRef = useRef(null);
  const hud = useRef({});
  const G = useRef(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  // The room measures the clock offset again with every server message; the running game must not
  // restart when it moves by a few milliseconds.
  const skewRef = useRef(clockSkew);
  skewRef.current = clockSkew;
  const moveRef = useRef(onMove);
  moveRef.current = onMove;
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;
  const tRef = useRef(t);
  tRef.current = t;
  const [phase, setPhase] = useState('countdown'); // countdown | run | paused | over | watch
  const [count, setCount] = useState(3);
  const [endInfo, setEndInfo] = useState(null);

  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  const isPlayer = Boolean(view.runs && view.runs[me]);
  const solo = view.players.length === 1;
  const multi = view.players.length > 1;
  const bestKey = kit.bestKey ? kit.bestKey(view.opts) : def.id;

  useViewSound(view, (p, n, s) => {
    for (const id of n.players) {
      if (id === me) continue;
      if (!p.runs?.[id]?.end && n.runs?.[id]?.end) s('tick');
    }
  });

  // ---- the game -------------------------------------------------------------------------------
  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return undefined;
    const v0 = viewRef.current;
    const demo = Boolean(stage.closest('[inert]'));
    const mine = v0.runs && v0.runs[me];
    const reduce = reducedMotion();
    const lite = isLite();
    const painter = kit.createPainter(canvas);
    const isPlayerRef = Boolean(mine);
    const start = mine ? cloneSim(def, mine.sim) : def.init(v0.seed, v0.opts);
    const g = {
      demo,
      sim: demo ? def.init(v0.seed, v0.opts) : start,
      acc: 0,
      last: performance.now(),
      queue: [],
      log: [],
      lastCut: start.t,
      outbox: [],
      lastSendAt: 0,
      phase: 'countdown',
      paused: false,
      endedAt: 0,
      hudAt: 0,
      shownSc: start.sc,
      lastCount: 4,
      ui: kit.initUi ? kit.initUi() : {},
      ctl: demo && kit.makeController ? kit.makeController({ def, seed: v0.seed, key: 7, difficulty: 'hard', opts: v0.opts }) : null,
      startLocal: v0.runAt - (skewRef.current || 0),
      shake: 0,
      shakeT: 0,
      ev: [],
      perf: typeof window !== 'undefined' && window.__arcadePerfOn ? (window.__arcadePerf = window.__arcadePerf || { dt: [], work: [] }) : null,
    };
    G.current = g;
    const setPh = (p) => { if (g.phase !== p) { g.phase = p; setPhase(p); } };
    if (!mine && !demo) setPh('watch');
    else if (!demo && (!mine.sim.al || mine.end)) setPh('over');
    else if (demo || mine.sim.t > 0 || Date.now() >= g.startLocal) setPh('run');

    const resize = () => {
      const r = canvas.getBoundingClientRect();
      painter.resize(Math.max(1, r.width), Math.max(1, r.height), window.devicePixelRatio || 1, lite);
    };
    resize();
    let ro = null;
    try { ro = new ResizeObserver(resize); ro.observe(stage); } catch { window.addEventListener('resize', resize); }

    const fx = {
      sound: (name) => { if (!demo) sound(name); },
      haptic: (kind) => { if (!demo && !reduce) haptic(kind); },
      shake: (amp) => { if (!reduce && !lite) { g.shake = Math.max(g.shake, amp || 1); g.shakeT = performance.now(); } },
    };

    const finishRun = () => {
      const s = g.sim;
      g.endedAt = performance.now();
      if (!demo) {
        const vv = viewRef.current;
        const res = saveBest(bestKey, vv.opts.seed, vv.day, s.sc);
        sound(s.e === 'time' || s.e === 'clear' || res.newBest ? 'goal' : 'lose');
        haptic('line');
        setEndInfo({ sc: s.sc, title: kit.endText ? kit.endText(s, tRef.current) : (s.e === 'time' ? tRef.current.endTime : tRef.current.endOver), best: res.best, newBest: res.newBest });
      }
      setPh('over');
    };

    const cut = () => {
      const s = g.sim;
      if (s.t <= g.lastCut) return;
      g.outbox.push({ move: { type: 'cp', from: g.lastCut, to: s.t, in: encodeLog(g.lastCut, g.log, def.argCodes || ''), s: s.sc, h: digest(s) }, sentAt: 0 });
      g.log = [];
      g.logLen = 0;
      g.lastCut = s.t;
    };
    const resync = () => {
      const vv = viewRef.current;
      const run = vv.runs?.[me];
      if (!run) return;
      g.sim = cloneSim(def, run.sim);
      g.log = [];
      g.logLen = 0;
      g.outbox = [];
      g.queue = [];
      g.lastCut = g.sim.t;
      if (!g.sim.al || run.end) finishRun();
    };
    const flush = (now) => {
      if (demo || disabledRef.current) return;
      const vv = viewRef.current;
      const verified = vv.runs?.[me]?.sim?.t ?? 0;
      while (g.outbox.length && g.outbox[0].move.to <= verified && g.outbox[0].sentAt) g.outbox.shift();
      const head = g.outbox[0];
      if (head && head.sentAt && now - head.sentAt > RESYNC_MS) { resync(); return; }
      if (now - g.lastSendAt < 160) return;
      const next = g.outbox.find((o) => !o.sentAt);
      if (!next) return;
      next.sentAt = now;
      g.lastSendAt = now;
      try { moveRef.current?.(next.move); } catch { /* the room shows its own error */ }
    };

    const api = {
      emit: (code, arg = 0, replace = false) => {
        if (g.demo || g.phase !== 'run' || g.paused || !g.sim.al) return;
        if (replace) g.queue = g.queue.filter((q) => q[0] !== code);
        if (g.queue.length < 8) g.queue.push([code, arg | 0]);
      },
      ui: g.ui,
      sim: () => g.sim,
      painter,
      running: () => g.phase === 'run' && !g.paused && g.sim.al === 1 && !g.demo,
    };
    g.api = api;

    const onStep = (buf) => {
      const s = g.sim;
      g.ev.length = 0;
      tick(def, s, buf, viewRef.current.maxTicks, g.ev);
      if (!demo) for (const [c, a] of buf) { g.log.push([s.t, c, a]); g.logLen += (def.argCodes || '').includes(c) ? 10 : 5; }
      if (g.ev.length) {
        if (kit.onEvents) kit.onEvents(g.ev, fx);
        if (painter.events) painter.events(g.ev, performance.now());
      }
      if (!s.al) finishRun();
    };

    let raf = 0;
    let lastRivalAt = 0;
    const frame = (now) => {
      raf = requestAnimationFrame(frame);
      const w0 = performance.now();
      let dt = now - g.last;
      g.last = now;
      if (g.perf) { g.perf.dt.push(dt); if (g.perf.dt.length > 4000) g.perf.dt.shift(); }
      if (dt > 250) dt = 250;
      const vv = viewRef.current;
      const s = g.sim;
      // The server ended this game (time, idle) while it was still going here.
      if (isPlayerRef && !demo && g.phase !== 'over' && (vv.over || vv.runs[me]?.end)) {
        const r = vv.runs[me];
        if (g.phase === 'run' && s.al && !vv.over && r.end !== 'idle') { /* our own end is on its way */ } else {
          setEndInfo({ sc: r.sc, title: r.end === 'time' || vv.reason === 'time' ? tRef.current.endTime : tRef.current.endOver, best: readBest(bestKey, vv.opts.seed, vv.day), newBest: false });
          g.paused = true;
          setPh('over');
        }
      }
      if (g.phase === 'countdown') {
        const left = g.startLocal - Date.now();
        const n = Math.ceil(left / 1000);
        if (n !== g.lastCount && n >= 1 && n <= 3) { g.lastCount = n; setCount(n); sound(n === 1 ? 'tickLast' : 'tick'); }
        if (left <= 0) { setPh('run'); g.acc = 0; }
      }
      if (g.phase === 'run' && !g.paused && s.al) {
        g.acc += dt;
        let n = 0;
        while (g.acc >= STEP_MS && n < 8 && g.sim.al) {
          let buf;
          if (demo) buf = g.ctl ? (g.ctl.act(g.sim) || []).slice(0, 4) : [];
          else buf = g.queue.length ? g.queue.splice(0, 4) : [];
          onStep(buf);
          g.acc -= STEP_MS;
          n++;
          if (!demo && (g.sim.t - g.lastCut >= CHUNK || g.logLen >= LOG_CUT)) cut();
        }
        if (n >= 8) g.acc = 0;
        if (!g.sim.al && !demo) cut();
        // The demo starts over when its game ends.
        if (demo && !g.sim.al) { g.sim = def.init(vv.seed, vv.opts); g.ctl = kit.makeController({ def, seed: vv.seed, key: 7, difficulty: 'hard', opts: vv.opts }); g.phase = 'run'; }
      }
      if (!demo && g.phase === 'over' && g.sim.t > g.lastCut) cut();
      flush(now);

      // What to draw: your game; when watching (or a while after your game ended in a race), the
      // leader's last verified game.
      let drawSim = g.sim;
      let watching = false;
      if (g.phase === 'watch' || (multi && g.phase === 'over' && now - g.endedAt > 2500)) {
        let lead = null;
        for (const id of vv.players) {
          const run = vv.runs[id];
          if (!run || run.end || run.left || id === me) continue;
          if (!lead || run.sc > lead.sc) lead = run;
        }
        if (lead) { drawSim = lead.sim; watching = true; }
      }
      const alpha = g.phase === 'run' && !g.paused && g.sim.al ? Math.min(1, g.acc / STEP_MS) : 1;
      let shakeX = 0;
      let shakeY = 0;
      if (g.shake) {
        const e = (now - g.shakeT) / 380;
        if (e >= 1) g.shake = 0;
        else { const amp = 6 * g.shake * (1 - e); shakeX = Math.sin(now / 19) * amp; shakeY = Math.cos(now / 23) * amp * 0.7; }
      }
      painter.draw({ sim: drawSim, alpha, now, dt, lite, reduce, ui: g.ui, demo, phase: g.phase, watching, shakeX, shakeY });

      // HUD at ~10 Hz.
      if (now - g.hudAt > 100) {
        g.hudAt = now;
        const h = hud.current;
        const ts = tRef.current;
        if (h.score) {
          h.score.textContent = String(drawSim.sc);
          // The score gives a small jump when points come in.
          if (drawSim.sc > g.shownSc && !reduce && !lite) h.score.animate?.([{ transform: 'scale(1.35)' }, { transform: 'none' }], { duration: 220, easing: 'ease-out' });
          g.shownSc = drawSim.sc;
        }
        if (h.wait) {
          const w = kit.waiting && g.phase === 'run' && !demo ? kit.waiting(g.sim, tRef.current) : '';
          if (h.wait.textContent !== w) h.wait.textContent = w;
          h.wait.hidden = !w;
        }
        if (kit.stats) {
          const st = kit.stats(drawSim, ts);
          st.forEach((x, i) => {
            const el = h['st' + i];
            if (el) { el.firstChild.textContent = x.label; el.lastChild.textContent = String(x.value); }
          });
        }
        if (h.time) h.time.textContent = vv.endsAt ? fmt(vv.endsAt - (Date.now() + (skewRef.current || 0))) : '';
        if (multi && now - lastRivalAt > 300) {
          lastRivalAt = now;
          for (const id of vv.players) {
            const el = h['r_' + id];
            if (!el) continue;
            const sc = id === me && isPlayerRef ? g.sim.sc : (vv.runs[id]?.sc ?? 0);
            el.textContent = String(sc);
          }
        }
      }
      if (g.perf) { g.perf.work.push(performance.now() - w0); if (g.perf.work.length > 4000) g.perf.work.shift(); }
    };
    raf = requestAnimationFrame(frame);

    const onVis = () => {
      if (document.visibilityState === 'hidden' && g.phase === 'run' && !demo && g.sim.al) {
        g.paused = true;
        setPh('paused');
        cut();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVis);
      if (ro) ro.disconnect(); else window.removeEventListener('resize', resize);
      if (painter.dispose) painter.dispose();
      if (!demo && g.sim.t > g.lastCut && g.sim.al === 1) {
        cut();
        const o = g.outbox.find((x) => !x.sentAt);
        if (o && !disabledRef.current) { try { moveRef.current?.(o.move); } catch { /* ignore */ } }
      }
      G.current = null;
    };
  }, [kit, me, sound, multi, bestKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const resume = useCallback(() => {
    const g = G.current;
    if (!g) return;
    g.paused = false;
    g.last = performance.now();
    g.acc = 0;
    g.phase = 'run';
    setPhase('run');
  }, []);
  const pause = useCallback(() => {
    const g = G.current;
    if (!g || g.phase !== 'run' || g.demo) return;
    g.paused = true;
    g.phase = 'paused';
    setPhase('paused');
  }, []);

  // ---- input --------------------------------------------------------------------------------
  useEffect(() => {
    const onKey = (e, down) => {
      const tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.ctrlKey || e.metaKey || e.altKey) return;
      const g = G.current;
      if (!g) return;
      if (down && (e.key === 'p' || e.key === 'P') && solo) {
        if (g.phase === 'run') { pause(); e.preventDefault(); }
        return;
      }
      if (g.phase !== 'run' || !kit.input?.key) return;
      if (kit.input.key(e, g.api, down)) e.preventDefault();
    };
    const kd = (e) => onKey(e, true);
    const ku = (e) => onKey(e, false);
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    return () => { window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); };
  }, [kit, pause, solo]);

  const pt = (e) => {
    const r = canvasRef.current.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, id: e.pointerId, w: r.width, h: r.height };
  };
  const onDown = (e) => {
    if (e.button > 0) return;
    const g = G.current;
    if (!g || !kit.input?.down) return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
    kit.input.down(pt(e), g.api);
  };
  const onMoveP = (e) => {
    const g = G.current;
    if (g && kit.input?.move) kit.input.move(pt(e), g.api);
  };
  const onUp = (e) => {
    const g = G.current;
    if (g && kit.input?.up) kit.input.up(pt(e), g.api);
  };

  // ---- HUD ------------------------------------------------------------------------------------
  const setRef = (k) => (el) => { hud.current[k] = el; };
  const ranking = useMemo(() => view.players.slice().sort((a, b) => (view.runs[b].sc - view.runs[a].sc)), [view]);
  const best = isPlayer ? readBest(bestKey, view.opts.seed, view.day) : 0;
  const statsNow = kit.stats ? kit.stats(view.runs[me]?.sim || view.runs[view.players[0]].sim, t) : [];
  let banner = null;
  if (view.over && multi) {
    const w = view.winners;
    const nm = (id) => (byId[id] ? byId[id].name : '');
    banner = <b>{w.length !== 1 ? t.draw : w[0] === me ? t.won : fill(t.lost, { name: nm(w[0]) })}</b>;
  }

  return (
    <div className={`ar-root ar-${def.id}`}>
      <div
        className="ar-stage"
        ref={stageRef}
        role="application"
        aria-label={t.board}
        onPointerDown={onDown}
        onPointerMove={onMoveP}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onDragStart={(e) => e.preventDefault()}
        onContextMenu={(e) => e.preventDefault()}
      >
        <canvas ref={canvasRef} className="ar-canvas" aria-hidden="true" />

        <div className="ar-hud">
          <div className="ar-stats">
            <div className="ar-score" aria-label={t.score}><b ref={setRef('score')} className="ar-num">0</b></div>
            <div className="ar-chips">
              {statsNow.map((x, i) => (
                <span key={x.k} ref={setRef('st' + i)} className="ar-chip"><span>{x.label}</span><b className="ar-num">{x.value}</b></span>
              ))}
            </div>
          </div>
          <div className="ar-right">
            {view.endsAt ? <span ref={setRef('time')} className="ar-time ar-num" role="timer" aria-label={t.timeLeft} /> : null}
            {view.opts.seed === 'daily' ? <span className="ar-tag">{t.daily}</span> : null}
            {isPlayer && best > 0 && !multi ? <span className="ar-tag">{fill(t.bestShort, { n: best })}</span> : null}
            {multi ? (
              <ol className="ar-rivals" aria-label={t.rivals}>
                {view.players.map((id) => (
                  <li key={id} className={`${id === me ? 'is-me' : ''}${view.runs[id].end ? ' is-done' : ''}`} style={{ '--pc': byId[id]?.color || 'var(--ink)' }}>
                    <span className="ar-rname">{byId[id]?.name || ''}</span>
                    <b ref={setRef('r_' + id)} className="ar-num">{view.runs[id].sc}</b>
                  </li>
                ))}
              </ol>
            ) : null}
            {solo && isPlayer && phase === 'run' ? (
              <button type="button" className="ar-btn" onClick={pause} onPointerDown={(e) => e.stopPropagation()} aria-label={t.pause}>
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor" /><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor" /></svg>
              </button>
            ) : null}
          </div>
        </div>

        {phase === 'countdown' ? (
          <div className="ar-over ar-count" aria-live="polite"><b key={count}>{count}</b>{kit.hint ? <span>{kit.hint(t)}</span> : null}</div>
        ) : null}
        {phase === 'paused' ? (
          <div className="ar-over">
            <div className="ar-card" onPointerDown={(e) => e.stopPropagation()}>
              <b>{t.paused}</b>
              <span>{multi ? t.pausedMulti : t.pausedSolo}</span>
              <button type="button" className="btn btn-accent ar-go" onClick={resume}>{t.resume}</button>
            </div>
          </div>
        ) : null}
        {phase === 'over' || (phase === 'watch' && view.over) ? (
          <div className={`ar-over ar-end${multi && !view.over ? ' ar-low' : ''}`}>
            <div className="ar-card" onPointerDown={(e) => e.stopPropagation()}>
              {endInfo ? (
                <>
                  <b>{endInfo.title}</b>
                  <span className="ar-big ar-num">{fill(t.scoreN, { n: endInfo.sc })}</span>
                  {endInfo.newBest ? <span className="ar-new">{t.newBest}</span> : endInfo.best ? <span>{fill(t.bestShort, { n: endInfo.best })}</span> : null}
                </>
              ) : null}
              {banner}
              {multi ? (
                <ol className="ar-rank">
                  {ranking.map((id) => (
                    <li key={id} className={id === me ? 'is-me' : ''} style={{ '--pc': byId[id]?.color || 'var(--ink)' }}>
                      <span className="ar-rname">{byId[id]?.name || ''}</span>
                      <span className="ar-num">{view.runs[id].sc}</span>
                      <small>{view.runs[id].left ? t.leftShort : view.runs[id].end ? '' : t.playing}</small>
                    </li>
                  ))}
                </ol>
              ) : null}
              {multi && !view.over ? <small>{t.watchOthers}</small> : null}
            </div>
          </div>
        ) : null}
        {kit.waiting && phase === 'run' ? <div ref={setRef('wait')} className="ar-watch" hidden /> : null}
        {phase === 'watch' && !view.over ? <div className="ar-watch">{t.watching}</div> : null}
      </div>
    </div>
  );
}
