// Video-like tutorial: plays a game's real Board, driven by its tutorial script (see README.md)
// through the real rules module, with timed captions, optional voice-over, a tap "finger",
// play/pause, a scrub bar with chapter dots, 1x/1.5x speed and a remembered mute switch.
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { PLAYER_COLORS } from '../../utils/playerColors';
import { timeline, frameFor, stepAtTime, pickText, FINGER_LEAD } from './script.js';
import { speak, stopSpeech, primeVoices, pickVoice, speechSupported } from './speech.js';
import { say } from './copy.js';
import './TutorialPlayer.css';

const PREFS_KEY = 'khelo_tutorial_v1';
function readPrefs() {
  try { const p = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}'); return p && typeof p === 'object' ? p : {}; } catch { return {}; }
}
function writePrefs(patch) {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify({ ...readPrefs(), ...patch })); } catch {}
}

function quietMotion() {
  try {
    return document.documentElement.classList.contains('lite') || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch { return false; }
}

const fmt = (ms) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

// Where the finger should be at time `e` of a step: { tap, press, id } or null.
function fingerFor(st, done, e, slides) {
  if (!st) return null;
  const s = st.step;
  if (slides) {
    const lastTap = [...st.moves].reverse().find((m) => m.tap)?.tap;
    const tap = lastTap || s.tap;
    return tap ? { tap, press: false, id: `${st.index}-slide` } : null;
  }
  const next = st.moves[done];
  if (next && next.tap && e >= next.at - FINGER_LEAD) {
    const pressAt = next.tap.to ? next.at - 550 : next.at - 220;
    return { tap: next.tap, press: e >= pressAt, id: `${st.index}-${done}` };
  }
  const prev = done > 0 ? st.moves[done - 1] : null;
  if (prev && prev.tap && e < prev.at + 300) return { tap: prev.tap, press: true, id: `${st.index}-${done - 1}` };
  if (s.tap && e >= 300 && !(next && next.tap)) return { tap: s.tap, press: false, id: `${st.index}-s` };
  return null;
}

// Finds a target inside the board and returns its point relative to `stage`.
function locate(root, stage, tap, useTo) {
  const t = useTo && tap.to ? { ...tap, ...tap.to, to: undefined } : tap;
  if (!root || !stage || !t || !t.sel) return null;
  let list;
  try { list = Array.from(root.querySelectorAll(t.sel)); } catch { return null; }
  if (t.label) {
    let re;
    try { re = new RegExp(t.label); } catch { return null; }
    list = list.filter((el) => re.test(el.getAttribute('aria-label') || el.textContent || ''));
  }
  const el = list[t.i || 0];
  if (!el) return null;
  const r = el.getBoundingClientRect();
  const sr = stage.getBoundingClientRect();
  if (!r.width && !r.height) return null;
  return {
    x: r.left - sr.left + r.width * (Number.isFinite(t.x) ? t.x : 0.5),
    y: r.top - sr.top + r.height * (Number.isFinite(t.y) ? t.y : 0.5),
  };
}

// Most boards size themselves to the space they get, as in the game room. One that still comes out
// taller or wider than the stage (e.g. sized by dvh for the room's chrome) is scaled down to fit.
function useFitScale(fitRef, dep) {
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const el = fitRef.current;
    if (!el) return undefined;
    let raf = 0;
    const measure = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        // Layout sizes (scrollHeight/clientHeight) are not affected by the transform itself.
        const h = el.scrollHeight, ch = el.clientHeight, w = el.scrollWidth, cw = el.clientWidth;
        const s = Math.min(1, h > ch + 1 ? ch / h : 1, w > cw + 1 ? cw / w : 1);
        setScale((old) => (Math.abs(old - s) > 0.01 ? s : old));
      });
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    if (el.firstElementChild) ro?.observe(el.firstElementChild);
    return () => { cancelAnimationFrame(raf); ro?.disconnect(); };
  }, [fitRef, dep]);
  return scale;
}

const warned = new Set();
function warnMiss(gameId, t) {
  let dev = false;
  try { dev = Boolean(import.meta.env && import.meta.env.DEV); } catch { dev = false; }
  if (!dev) return;
  const key = `${gameId} ${t?.sel} ${t?.label || ''} ${t?.i || 0}`;
  if (warned.has(key)) return;
  warned.add(key);
  console.warn(`[tutorial] ${gameId}: finger target not found (sel "${t?.sel}"${t?.label ? `, label /${t.label}/` : ''}${t?.i ? `, i ${t.i}` : ''}); pointing at the board centre`);
}
function centreOf(root, stage) {
  if (!root || !stage) return null;
  const r = root.getBoundingClientRect();
  const sr = stage.getBoundingClientRect();
  if (!r.width || !r.height) return null;
  return { x: r.left - sr.left + r.width / 2, y: r.top - sr.top + r.height / 2 };
}

// The board, re-rendered only when the moment of the demo changes (not on every clock tick).
const BoardView = memo(function BoardView({ Board, frame, players, options, boardRef }) {
  const { view, me, actors, result, deadline } = frame;
  const fitRef = useRef(null);
  const scale = useFitScale(fitRef, frame);
  return (
    <div className="tutp-board" ref={boardRef} inert>
      <div className="tutp-fit" ref={fitRef} style={scale < 1 ? { transform: `scale(${scale.toFixed(3)})` } : undefined}>
        {view ? (
          <Board
            view={view}
            me={me}
            players={players}
            onMove={() => {}}
            disabled={false}
            myTurn={actors.includes(me)}
            clockSkew={0}
            lastMove={view.lastMove ?? null}
            actors={actors}
            status={result ? 'finished' : 'playing'}
            deadline={deadline}
            options={options}
            result={result}
          />
        ) : null}
      </div>
    </div>
  );
});

function Icon({ d, size = 20, fill = false }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill={fill ? 'currentColor' : 'none'}
      stroke={fill ? 'none' : 'currentColor'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}
const I = {
  play: 'M7 4.5v15l12.5-7.5z',
  pause: 'M7 4h3.5v16H7z M13.5 4H17v16h-3.5z',
  replay: 'M4 12a8 8 0 1 0 2.4-5.7 M4 4v4.5h4.5',
  prev: 'M6 5v14 M18 5l-9 7 9 7z',
  next: 'M18 5v14 M6 5l9 7-9 7z',
  vol: 'M4 9.5h3.5L12 5.5v13l-4.5-4H4z M15.5 9a4 4 0 0 1 0 6 M18 6.5a7.5 7.5 0 0 1 0 11',
  mute: 'M4 9.5h3.5L12 5.5v13l-4.5-4H4z M16 9.5l5 5 M21 9.5l-5 5',
  close: 'M6 6l12 12 M18 6L6 18',
};

export default function TutorialPlayer({ script, game, gameId = '', gameName, lang: langProp = 'en', onClose, autoPlay = true }) {
  const { Board, rules } = game;
  const tl = useMemo(() => timeline(script), [script]);
  const [lang, setLang] = useState(langProp === 'hi' ? 'hi' : 'en');
  const [pos, setPos] = useState({ step: 0, moves: 0 });
  const [playing, setPlaying] = useState(autoPlay);
  const [ended, setEnded] = useState(false);
  const [speed, setSpeed] = useState(() => (readPrefs().speed === 1.5 ? 1.5 : 1));
  const [muted, setMuted] = useState(() => readPrefs().muted === true);
  const [slides] = useState(quietMotion);
  const [finger, setFinger] = useState(null);
  const [fingerAt, setFingerAt] = useState(null);
  const [boardKey, setBoardKey] = useState(0);
  const [noVoice, setNoVoice] = useState(false);
  const [entry, setEntry] = useState(0); // bumps on every jump, so a replayed step speaks again

  const posRef = useRef(pos); posRef.current = pos;
  const speedRef = useRef(speed); speedRef.current = speed;
  const elapsed = useRef(0);
  const speech = useRef(null); // { cancel, finished }
  const fingerRef = useRef(null);
  const boardRef = useRef(null);
  const stageRef = useRef(null);
  const fillRef = useRef(null);
  const timeRef = useRef(null);
  const scrubRef = useRef(null);

  useEffect(() => { primeVoices(); }, []);

  // The moment on screen. `now` is the real clock so turn timers on the board look live.
  const frame = useMemo(() => {
    const f = frameFor(script, rules, { step: pos.step, moves: slides ? Infinity : pos.moves }, Date.now());
    if (f.error) console.warn('[tutorial]', f.error);
    return f;
  }, [script, rules, pos.step, pos.moves, slides]);

  const players = useMemo(() => (script.players || []).map((p, i) => ({
    id: p.id,
    name: pickText(p.name, lang),
    color: (PLAYER_COLORS[(p.color ?? i) % PLAYER_COLORS.length] || PLAYER_COLORS[0]).solid,
    isBot: Boolean(p.isBot),
  })), [script, lang]);

  const st = tl.steps[pos.step];
  const caption = st ? pickText(st.step.caption, lang) : '';
  const chapterIdx = Math.max(0, tl.chapters.findIndex((c, i) => c.step <= pos.step && (!tl.chapters[i + 1] || tl.chapters[i + 1].step > pos.step)));
  const chapter = tl.chapters[chapterIdx];

  const paint = useCallback(() => {
    const s = tl.steps[posRef.current.step];
    const t = s ? s.start + Math.min(elapsed.current, s.ms) : 0;
    if (fillRef.current) fillRef.current.style.transform = `scaleX(${tl.total ? t / tl.total : 0})`;
    if (timeRef.current) timeRef.current.textContent = `${fmt(t)} / ${fmt(tl.total)}`;
    if (scrubRef.current) scrubRef.current.setAttribute('aria-valuenow', String(Math.round(t / 1000)));
  }, [tl]);

  const showFinger = useCallback((f) => {
    const cur = fingerRef.current;
    if ((cur?.id || null) === (f?.id || null) && (cur?.press || false) === (f?.press || false)) return;
    fingerRef.current = f;
    setFinger(f);
  }, []);

  // Voice for the caption of the step on screen.
  const stopVoice = useCallback(() => {
    if (speech.current) { speech.current.cancel(); speech.current = null; }
    stopSpeech();
  }, []);
  const startVoice = useCallback((text) => {
    stopVoice();
    if (muted || !text || !speechSupported()) { setNoVoice(false); return; }
    if (!pickVoice(lang) && lang === 'hi') { setNoVoice(true); return; }
    let h = null;
    try { h = speak(text, lang, { rate: speedRef.current === 1.5 ? 1.3 : 1 }); } catch { h = null; }
    if (!h) { setNoVoice(true); return; }
    setNoVoice(false);
    const handle = { cancel: h.cancel, finished: false };
    speech.current = handle;
    h.done.then(() => { handle.finished = true; });
  }, [muted, lang, stopVoice]);

  // Entering a step (or resuming, or switching language/voice) starts its caption's voice.
  useEffect(() => {
    if (!playing) { stopVoice(); return undefined; }
    if (elapsed.current < (st?.ms || 0) * 0.6) startVoice(caption);
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pos.step, entry, playing, lang, muted]);
  useEffect(() => () => stopVoice(), [stopVoice]);

  const goStep = useCallback((i, { keepPlaying = true } = {}) => {
    const n = Math.max(0, Math.min(tl.steps.length - 1, i));
    elapsed.current = 0;
    stopVoice();
    setEnded(false);
    setPos({ step: n, moves: 0 });
    setEntry((k) => k + 1);
    showFinger(null);
    if (!keepPlaying) setPlaying(false);
  }, [tl, stopVoice, showFinger]);

  const seekTo = useCallback((ms) => {
    goStep(stepAtTime(tl, ms));
    setBoardKey((k) => k + 1);
  }, [goStep, tl]);

  // The clock: advances moves, steps and the finger; paints the bar without re-rendering.
  useEffect(() => {
    paint();
    if (!playing) return undefined;
    let raf = 0;
    let last = performance.now();
    const tick = (now) => {
      const dt = Math.min(100, Math.max(0, now - last));
      last = now;
      const p = posRef.current;
      const s = tl.steps[p.step];
      if (!s) return;
      let e = elapsed.current + dt * speedRef.current;
      let moves = p.moves;
      if (!slides) while (moves < s.moves.length && e >= s.moves[moves].at) moves += 1;
      if (moves !== p.moves) { const np = { step: p.step, moves }; posRef.current = np; setPos(np); }
      if (e >= s.ms) {
        const waiting = speech.current && !speech.current.finished;
        if (waiting) e = s.ms;
        else if (p.step >= tl.steps.length - 1) {
          elapsed.current = s.ms;
          paint();
          showFinger(null);
          setPlaying(false);
          setEnded(true);
          return;
        } else {
          elapsed.current = 0;
          const np = { step: p.step + 1, moves: 0 };
          posRef.current = np;
          setPos(np);
          showFinger(null);
          paint();
          raf = requestAnimationFrame(tick);
          return;
        }
      }
      elapsed.current = e;
      showFinger(fingerFor(s, moves, e, slides));
      paint();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, tl, slides, paint, showFinger]);

  // Paused or in slides: still show where to tap for the step on screen.
  useEffect(() => {
    if (playing) return;
    const s = tl.steps[pos.step];
    showFinger(fingerFor(s, pos.moves, elapsed.current, slides || pos.moves >= (s?.moves.length || 0)));
    paint();
  }, [playing, pos, tl, slides, showFinger, paint]);

  // Finger position: measured from the live board after it renders. A target can be briefly absent
  // (a board hides tap areas while a piece is still animating), so a miss is retried for a moment;
  // if it still misses (e.g. a board restyled with new class names) the finger points at the centre
  // of the board, and dev builds name the game and selector once.
  useLayoutEffect(() => {
    if (!finger) { setFingerAt(null); return undefined; }
    let raf = 0;
    let timer = 0;
    let tries = 0;
    const measure = () => {
      const board = boardRef.current, stage = stageRef.current;
      let from = locate(board, stage, finger.tap, false);
      let to = finger.tap.to ? locate(board, stage, finger.tap, true) : null;
      const missing = !from || (finger.tap.to && !to);
      if (missing && tries < 8) {
        tries += 1;
        clearTimeout(timer);
        timer = setTimeout(measure, 120);
        if (!from) { setFingerAt(null); return; }
      } else if (missing) {
        const name = gameId || script.id || '?';
        if (!from) { warnMiss(name, finger.tap); from = centreOf(board, stage); }
        if (finger.tap.to && !to) { warnMiss(name, finger.tap.to); to = from; }
      }
      const at = finger.press && to ? to : from;
      setFingerAt(at ? { ...at, press: finger.press, drag: Boolean(to) } : null);
    };
    // Now, and again after the board's own layout effects (sizes measured with ResizeObserver).
    measure();
    raf = requestAnimationFrame(measure);
    window.addEventListener('resize', measure);
    return () => { cancelAnimationFrame(raf); clearTimeout(timer); window.removeEventListener('resize', measure); };
  }, [finger, boardKey, frame, gameId, script.id]);

  const toggle = useCallback(() => {
    if (ended) { setBoardKey((k) => k + 1); goStep(0); setPlaying(true); return; }
    setPlaying((p) => !p);
  }, [ended, goStep]);

  const replay = useCallback(() => { setBoardKey((k) => k + 1); goStep(0); setPlaying(true); }, [goStep]);

  const chapterJump = useCallback((dir) => {
    const target = dir < 0
      ? (elapsed.current > 1500 || pos.step !== chapter?.step ? chapter : tl.chapters[chapterIdx - 1])
      : tl.chapters[chapterIdx + 1];
    if (!target) { if (dir < 0) seekTo(0); return; }
    seekTo(target.start);
  }, [chapter, chapterIdx, tl, seekTo, pos.step]);

  const setSpeedPref = () => { const v = speed === 1 ? 1.5 : 1; setSpeed(v); writePrefs({ speed: v }); };
  const setMutedPref = () => { const v = !muted; setMuted(v); writePrefs({ muted: v }); if (v) stopVoice(); };
  const setLangPref = (l) => { if (l !== lang) { setLang(l); } };

  // Scrub bar: tap or drag to seek; arrow keys step by parts.
  const onScrub = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const f = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    seekTo(f * tl.total);
  };
  const onScrubKey = (e) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); chapterJump(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); chapterJump(-1); }
    else if (e.key === 'Home') { e.preventDefault(); seekTo(0); }
  };
  const onKey = (e) => {
    if (e.target.closest?.('.tutp-scrub')) return;
    if (e.key === ' ' && !e.target.closest?.('button')) { e.preventDefault(); toggle(); }
  };

  const title = say('title', lang, { game: gameName || '' });
  const total = tl.chapters.length;

  return (
    <div className={`tutp${slides ? ' is-slides' : ''}`} onKeyDown={onKey}>
      <header className="tutp-head">
        <h2 className="tutp-title" id="tutp-title">{title}</h2>
        <div className="tutp-lang" role="group" aria-label={say('lang', lang)}>
          <button type="button" className={lang === 'en' ? 'is-on' : ''} aria-pressed={lang === 'en'} onClick={() => setLangPref('en')} lang="en">EN</button>
          <button type="button" className={lang === 'hi' ? 'is-on' : ''} aria-pressed={lang === 'hi'} onClick={() => setLangPref('hi')} lang="hi">हिं</button>
        </div>
        {onClose ? (
          <button type="button" className="tutp-icon" onClick={onClose} aria-label={say('close', lang)} title={say('close', lang)}>
            <Icon d={I.close} />
          </button>
        ) : null}
      </header>

      <div className="tutp-stage" ref={stageRef} onClick={toggle}>
        <BoardView key={boardKey} Board={Board} frame={frame} players={players} options={script.options || {}} boardRef={boardRef} />
        {fingerAt ? (
          <div className={`tutp-finger${fingerAt.press ? ' is-press' : ''}${fingerAt.drag ? ' is-drag' : ''}`}
            style={{ transform: `translate(${Math.round(fingerAt.x)}px, ${Math.round(fingerAt.y)}px)` }} aria-hidden="true">
            <span className="tutp-finger-ring" />
            <span className="tutp-finger-dot" />
          </div>
        ) : null}
        {!playing && !ended ? (
          <div className="tutp-paused" aria-hidden="true"><span><Icon d={I.play} size={30} fill /></span></div>
        ) : null}
        {ended ? (
          <div className="tutp-end" onClick={(e) => e.stopPropagation()}>
            <p>{say('done', lang)}</p>
            <button type="button" className="tutp-replay" onClick={replay}><Icon d={I.replay} size={18} />{say('replay', lang)}</button>
          </div>
        ) : null}
      </div>

      <div className="tutp-caption" lang={lang}>
        {chapter ? (
          <div className="tutp-chapter">
            <span className="tutp-chapter-n">{say('part', lang, { n: chapterIdx + 1, total })}</span>
            <span className="tutp-chapter-t">{pickText(chapter.title, lang)}</span>
          </div>
        ) : null}
        <p key={`${pos.step}-${lang}`} aria-live="polite">{caption}</p>
        {noVoice && !muted ? <small>{say('noVoice', lang)}</small> : null}
      </div>

      <div className="tutp-bar">
        <div
          className="tutp-scrub"
          ref={scrubRef}
          role="slider"
          tabIndex={0}
          aria-label={say('seek', lang)}
          aria-valuemin={0}
          aria-valuemax={Math.round(tl.total / 1000)}
          aria-valuenow={0}
          onPointerDown={onScrub}
          onKeyDown={onScrubKey}
        >
          <div className="tutp-track"><div className="tutp-fill" ref={fillRef} /></div>
          {tl.chapters.map((c, i) => (
            <span key={c.id} className={`tutp-dot${i <= chapterIdx ? ' is-past' : ''}`} style={{ left: `${(c.start / tl.total) * 100}%` }}
              title={pickText(c.title, lang)} />
          ))}
        </div>
        <div className="tutp-controls">
          <button type="button" className="tutp-icon tutp-main" onClick={toggle}
            aria-label={ended ? say('replay', lang) : playing ? say('pause', lang) : say('play', lang)}>
            <Icon d={ended ? I.replay : playing ? I.pause : I.play} fill={!ended} />
          </button>
          <button type="button" className="tutp-icon" onClick={() => chapterJump(-1)} aria-label={say('prev', lang)} title={say('prev', lang)}>
            <Icon d={I.prev} size={18} />
          </button>
          <button type="button" className="tutp-icon" onClick={() => chapterJump(1)} aria-label={say('next', lang)} title={say('next', lang)}
            disabled={chapterIdx >= total - 1}>
            <Icon d={I.next} size={18} />
          </button>
          <span className="tutp-time" ref={timeRef}>0:00 / {fmt(tl.total)}</span>
          <button type="button" className="tutp-speed" onClick={setSpeedPref} aria-label={`${say('speed', lang)}: ${speed}x`}>
            {speed === 1 ? '1x' : '1.5x'}
          </button>
          <button type="button" className="tutp-icon" onClick={setMutedPref} aria-pressed={!muted}
            aria-label={muted ? say('unmute', lang) : say('mute', lang)} title={muted ? say('unmute', lang) : say('mute', lang)}>
            <Icon d={muted ? I.mute : I.vol} />
          </button>
        </div>
      </div>
    </div>
  );
}
