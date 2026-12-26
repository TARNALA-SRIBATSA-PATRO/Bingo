import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n';
import meta from './meta.js';
import { useViewSound } from '../../play/feel/sound';
import { useReal } from '../../play/real';
import './Board.css';

// Canvas colours: index matches the engine's `color`. Index 7 is the paper colour (eraser).
const PAPER = '#f3efe4';
const INK = ['#1b2a21', '#e3684f', '#f0b63a', '#5fc585', '#6fb4e0', '#8e6fe0', '#a9743f', PAPER];
const WIDTHS = [0.006, 0.012, 0.022, 0.04]; // fraction of canvas width
const FALLBACK = ['var(--brass)', 'var(--info)', 'var(--ok)', 'var(--bad)'];
const FLUSH_MS = 150;

function say(entry, lang, vars) {
  const s = (entry && (entry[lang] || entry.en)) || '';
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k]))) : s;
}

const Pencil = ({ className }) => (
  <svg className={className} viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1-4L16.5 4.5a2 2 0 0 1 3 3L8 19l-4 1zM14 7l3 3" /></svg>
);
const Eraser = () => (
  <svg className="dg-eraser" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 16l9-10a2 2 0 0 1 3 0l5 5a2 2 0 0 1 0 3l-5 5H8zM8 21h13M7 11l7 7" /></svg>
);
const UndoIcon = () => (<svg className="dg-act-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 7H4v5M4 7l1.5 1.5A8 8 0 1 1 5 16" /></svg>);
const ClearIcon = () => (<svg className="dg-act-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13" /></svg>);

function useNow(active) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return undefined;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

// Lifts the guess bar above the on-screen keyboard.
function useKeyboardLift() {
  const [kb, setKb] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return undefined;
    const fn = () => setKb(Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)));
    vv.addEventListener('resize', fn);
    vv.addEventListener('scroll', fn);
    fn();
    return () => { vv.removeEventListener('resize', fn); vv.removeEventListener('scroll', fn); };
  }, []);
  return kb;
}

function paint(canvas, strokes, cssW, cssH) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(1, Math.round(cssW * dpr));
  const h = Math.max(1, Math.round(cssH * dpr));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = PAPER;
  g.fillRect(0, 0, cssW, cssH);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (const s of strokes) {
    const lw = Math.max(1.5, WIDTHS[s.w] * cssW);
    const col = INK[s.c] || INK[0];
    if (s.pts.length === 1) {
      g.fillStyle = col;
      g.beginPath();
      g.arc(s.pts[0][0] / 1000 * cssW, s.pts[0][1] / 1000 * cssH, lw / 2, 0, Math.PI * 2);
      g.fill();
      continue;
    }
    g.strokeStyle = col;
    g.lineWidth = lw;
    g.beginPath();
    s.pts.forEach((p, i) => { const x = p[0] / 1000 * cssW; const y = p[1] / 1000 * cssH; if (i) g.lineTo(x, y); else g.moveTo(x, y); });
    g.stroke();
  }
}

function Canvas({ view, canDraw, onMove, color, width, turnKey }) {
  const wrap = useRef(null);
  const cv = useRef(null);
  const size = useRef({ w: 0, h: 0 });
  const mirror = useRef([]);
  const sent = useRef({ at: 0, key: '' });
  const live = useRef(null); // { buf: [], first: bool, timer }
  const budget = useRef({ msgs: 0, pts: 0 });
  const [, bump] = useState(0);
  const redraw = useCallback(() => {
    if (cv.current && size.current.w) paint(cv.current, canDraw ? mirror.current : view.strokes, size.current.w, size.current.h);
  }, [canDraw, view.strokes]);

  // New turn: forget the local copy.
  useEffect(() => { mirror.current = []; live.current = null; bump(n => n + 1); }, [turnKey]);
  // Follow the server unless the drawer is mid-stroke or just sent something.
  useEffect(() => {
    budget.current = { msgs: view.msgsLeft, pts: view.pointsLeft };
    if (!canDraw || live.current || Date.now() - sent.current.at < 700) return;
    mirror.current = view.strokes.map(s => ({ c: s.c, w: s.w, pts: s.pts }));
    bump(n => n + 1);
  }, [view.strokes, view.msgsLeft, view.pointsLeft, canDraw]);

  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return undefined;
    const measure = () => { const r = el.getBoundingClientRect(); size.current = { w: r.width, h: r.height }; redraw(); };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [redraw]);
  useEffect(() => { redraw(); });

  const pos = e => {
    const r = cv.current.getBoundingClientRect();
    return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))];
  };
  const r3 = v => Math.round(v * 1000) / 1000;
  const flush = (cont) => {
    const L = live.current;
    if (!L || L.buf.length <= (L.first ? 0 : 1)) return; // after the first chunk, buf[0] is only the join point
    if (budget.current.msgs <= 0 || budget.current.pts <= 0) { L.buf = [L.buf[L.buf.length - 1]]; L.first = false; return; }
    const take = L.buf.slice(0, 64);
    const pts = take.map(p => [r3(p[0]), r3(p[1])]);
    L.buf = [take[take.length - 1], ...L.buf.slice(64)];
    budget.current.msgs -= 1; budget.current.pts -= pts.length;
    sent.current.at = Date.now();
    onMove({ type: 'stroke', pts, color: L.c, width: L.w, ...(L.first ? {} : { cont: true }) });
    L.first = false;
    if (cont && L.buf.length > 1) flush(true);
  };
  const down = e => {
    if (!canDraw || e.button > 0) return;
    e.preventDefault();
    cv.current.setPointerCapture?.(e.pointerId);
    const p = pos(e);
    const st = { c: color, w: width, pts: [[Math.round(p[0] * 1000), Math.round(p[1] * 1000)]] };
    mirror.current = [...mirror.current, st];
    live.current = { buf: [p], first: true, c: color, w: width, st, last: p, timer: setInterval(() => flush(false), FLUSH_MS) };
    redraw();
  };
  const move = e => {
    const L = live.current;
    if (!L) return;
    const evs = e.nativeEvent.getCoalescedEvents ? e.nativeEvent.getCoalescedEvents() : [];
    for (const ev of (evs.length ? evs : [e.nativeEvent])) {
      const p = pos(ev);
      if (Math.hypot(p[0] - L.last[0], p[1] - L.last[1]) < 0.003) continue;
      L.last = p; L.buf.push(p);
      L.st.pts.push([Math.round(p[0] * 1000), Math.round(p[1] * 1000)]);
      if (L.buf.length >= 64) flush(false);
    }
    redraw();
  };
  const up = () => {
    const L = live.current;
    if (!L) return;
    clearInterval(L.timer);
    flush(true);
    live.current = null;
  };
  useEffect(() => () => { if (live.current) clearInterval(live.current.timer); }, []);

  // Tool buttons talk to the canvas through custom events on the element.
  useEffect(() => {
    const el = cv.current;
    const h = (e) => {
      if (!canDraw || budget.current.msgs <= 0) return;
      budget.current.msgs -= 1;
      sent.current.at = Date.now();
      if (e.type === 'dg-undo') mirror.current = mirror.current.slice(0, -1); else mirror.current = [];
      onMove({ type: e.type === 'dg-undo' ? 'undo' : 'clear' });
      redraw();
    };
    el.addEventListener('dg-undo', h); el.addEventListener('dg-clear', h);
    return () => { el.removeEventListener('dg-undo', h); el.removeEventListener('dg-clear', h); };
  });

  return (
    <div className="dg-canvas-wrap" ref={wrap}>
      <canvas ref={cv} className={`dg-canvas${canDraw ? ' is-live' : ''}`} onPointerDown={down} onPointerMove={move}
        onPointerUp={up} onPointerCancel={up} role="img" aria-label={say(meta.text.canvas, 'en')} />
    </div>
  );
}

// A round brush lying on the tray: wooden handle, metal ferrule and a bristle tip as wide as the stroke.
function Nib({ w, tint }) {
  const r = Math.min(9, w / 2 + 1);
  return (
    <svg className="dg-nib" viewBox="0 0 40 24" aria-hidden="true">
      <ellipse cx="22" cy="15.5" rx="16" ry="2.4" fill="url(#rl-contact)" />
      <path d="M38 12 L19 10.8 L19 13.2 Z" className="dg-nib-handle" />
      <path d="M38 12 L19 10.8 L19 11.6 Z" fill="#fff" opacity="0.28" />
      <rect x="14" y="10" width="6" height="4" rx="1" className="dg-nib-ferrule" />
      <rect x="14.4" y="10.3" width="5.2" height="1" rx="0.5" fill="#fff" opacity="0.5" />
      <ellipse cx="8.5" cy="12" rx="6.5" ry={r * 0.62} style={{ fill: tint }} />
      <ellipse cx="8.5" cy="12" rx="6.5" ry={r * 0.62} fill="url(#rl-dome)" />
    </svg>
  );
}

export default function Board({ view, me, players = [], onMove, disabled = false }) {
  useViewSound(view, (p, n, s) => tableSounds(p, n, s, me));
  useReal();
  const lang = useLang();
  const T = meta.text;
  const v = view || {};
  const ids = Array.isArray(v.players) ? v.players : [];
  const phase = v.phase;
  const byId = useMemo(() => Object.fromEntries(players.map(p => [p.id, p])), [players]);
  const nameOf = id => (id === me ? say(T.you, lang) : byId[id]?.name || '');
  const colorOf = id => byId[id]?.color || FALLBACK[Math.max(0, ids.indexOf(id)) % 4];
  const isDrawer = !!me && v.drawer === me;
  const canDraw = isDrawer && phase === 'draw' && !disabled;
  const canGuess = !!me && ids.includes(me) && !isDrawer && phase === 'draw' && !v.iGuessed && !(v.left || []).includes(me) && !disabled;
  const [color, setColor] = useState(0);
  const [width, setWidth] = useState(1);
  const [text, setText] = useState('');
  const kb = useKeyboardLift();
  const feedRef = useRef(null);
  const canvasHost = useRef(null);
  const turnKey = `${v.round}-${v.turn}`;

  const now = useNow(phase === 'draw' || phase === 'pick');
  const secs = phase === 'draw' && v.endsAt ? Math.max(0, Math.ceil((v.endsAt - now) / 1000)) : 0;
  const frac = phase === 'draw' && v.endsAt && v.drawMs ? Math.max(0, Math.min(1, (v.endsAt - now) / v.drawMs)) : 0;

  useEffect(() => { const el = feedRef.current; if (el) el.scrollTop = el.scrollHeight; }, [v.feed?.length]);

  const send = e => {
    e.preventDefault();
    const t = text.trim();
    if (!t || !canGuess) return;
    onMove({ type: 'guess', text: t.slice(0, 40) });
    setText('');
  };
  const fire = type => canvasHost.current?.querySelector('canvas')?.dispatchEvent(new Event(type));

  const mask = v.mask || [];
  const wordShown = v.word && (isDrawer || v.iGuessed);
  const sorted = [...ids].sort((a, b) => (v.scores?.[b] || 0) - (v.scores?.[a] || 0));
  const winnerName = v.winners?.length === 1 ? (v.winners[0] === me ? say(T.youWin, lang) : say(T.theyWin, lang, { name: nameOf(v.winners[0]) })) : say(T.drawGame, lang);

  return (
    <div className="dg-root" style={{ '--kb': `${kb}px` }}>
      <div className="dg-top">
        <span className="dg-round">{say(T.round, lang, { n: Math.min(v.round || 1, v.rounds || 1), total: v.rounds || 1 })}</span>
        {phase === 'draw' && <span className={`dg-secs${secs <= 10 ? ' is-low' : ''}`}>{say(T.secondsLeft, lang, { s: secs })}</span>}
      </div>
      {phase === 'draw' && <div className="dg-timebar" aria-hidden="true"><span style={{ transform: `scaleX(${frac})` }} /></div>}

      <ul className="dg-scores">
        {ids.map(id => (
          <li key={id} className={`dg-chip${id === v.drawer && phase !== 'over' ? ' is-drawer' : ''}${(v.left || []).includes(id) ? ' is-left' : ''}${(v.guessed || []).includes(id) ? ' is-guessed' : ''}`} style={{ '--pc': colorOf(id) }}>
            <span className="dg-dot" />
            <span className="dg-chip-name">{nameOf(id)}</span>
            <span className="dg-chip-pts">{v.scores?.[id] ?? 0}</span>
          </li>
        ))}
      </ul>

      <div className="dg-word" aria-live="polite">
        {phase === 'draw' && wordShown && isDrawer && <span className="dg-word-you"><Pencil className="dg-word-pen" />{say(T.youDraw, lang, { word: v.word })}</span>}
        {phase === 'draw' && !(isDrawer) && (
          <>
            <span className="dg-mask">
              {mask.map((u, i) => (u === ' ' ? <span key={i} className="dg-gap" /> : <span key={i} className={`dg-cell${u ? ' is-on' : ''}`}>{u || ''}</span>))}
            </span>
            {v.iGuessed && <span className="dg-youguessed">{say(T.youGuessed, lang, { word: v.word })}</span>}
          </>
        )}
        {phase === 'pick' && <span className="dg-word-you">{isDrawer ? say(T.youPick, lang) : say(T.picking, lang, { name: nameOf(v.drawer) })}</span>}
        {phase === 'reveal' && <span className="dg-word-you">{say(T.wordWas, lang)}: {v.word}</span>}
        {phase === 'over' && <span className="dg-word-you">{say(T.finalScores, lang)}</span>}
      </div>

      <div className="dg-stage" ref={canvasHost}>
        <div className="dg-stage-box">
          <Canvas view={v} canDraw={canDraw} onMove={onMove} color={color} width={width} turnKey={turnKey} />
          {phase === 'pick' && (
            <div className="dg-overlay">
              {isDrawer && v.choices ? (
                <div className="dg-picks">
                  {v.choices.map((w, i) => (
                    <button key={w + i} type="button" className="dg-pick rl-key" disabled={disabled} onClick={() => onMove({ type: 'pick', index: i })}>{w}</button>
                  ))}
                  {v.canReroll && <button type="button" className="dg-swap rl-key" disabled={disabled} onClick={() => onMove({ type: 'reroll' })}>{say(T.swap, lang)}</button>}
                </div>
              ) : (
                <p className="dg-overlay-text">{say(T.picking, lang, { name: nameOf(v.drawer) })}</p>
              )}
            </div>
          )}
          {phase === 'reveal' && (
            <div className="dg-overlay">
              <p className="dg-reveal-word">{v.word}</p>
              <ul className="dg-gains">
                {ids.filter(id => v.turnPoints?.[id]).map(id => (
                  <li key={id} style={{ '--pc': colorOf(id) }}><span className="dg-dot" /><span className="dg-gain-name">{nameOf(id)}</span><b>{say(T.points, lang, { pts: v.turnPoints[id] })}</b></li>
                ))}
              </ul>
            </div>
          )}
          {phase === 'over' && (
            <div className="dg-overlay">
              <p className="dg-overlay-text dg-win">{winnerName}</p>
              <ol className="dg-final">
                {sorted.map(id => (
                  <li key={id} style={{ '--pc': colorOf(id) }}><span className="dg-dot" /><span className="dg-gain-name">{nameOf(id)}</span><b>{v.scores?.[id] ?? 0}</b></li>
                ))}
              </ol>
            </div>
          )}
        </div>
      </div>

      {canDraw && (
        <div className="dg-tools">
          <div className="dg-colors" role="group">
            {INK.map((c, i) => (
              <button key={i} type="button" className={`dg-color${color === i ? ' is-on' : ''}${i === 7 ? ' is-eraser' : ''}`} aria-label={say(T.colour, lang, { n: i + 1 })} aria-pressed={color === i} onClick={() => setColor(i)}>
                <span style={{ background: c }}>{i === 7 && <Eraser />}</span>
              </button>
            ))}
          </div>
          <div className="dg-sizes" role="group">
            {WIDTHS.map((w, i) => (
              <button key={i} type="button" className={`dg-size rl-liftable${width === i ? ' is-on is-lifted' : ''}`} aria-label={say(T.size, lang, { n: i + 1 })} aria-pressed={width === i} onClick={() => setWidth(i)}>
                <Nib w={4 + i * 4} tint={INK[color] === PAPER ? 'var(--ink-2)' : INK[color]} />
              </button>
            ))}
            <button type="button" className="dg-act rl-key" onClick={() => fire('dg-undo')}><UndoIcon />{say(T.undo, lang)}</button>
            <button type="button" className="dg-act rl-key" onClick={() => fire('dg-clear')}><ClearIcon />{say(T.clear, lang)}</button>
          </div>
        </div>
      )}

      {(phase === 'draw' || phase === 'reveal') && (
        <ul className="dg-feed" ref={feedRef} aria-live="polite">
          {(v.feed || []).length === 0 && <li className="dg-feed-empty">{say(T.feedEmpty, lang)}</li>}
          {(v.feed || []).map((e, i) => (
            <li key={i} className={`dg-line is-${e.kind}`} style={{ '--pc': colorOf(e.id) }}>
              {e.kind === 'guessed' && say(T.guessedIt, lang, { name: nameOf(e.id) })}
              {e.kind === 'text' && <><b>{nameOf(e.id)}</b> {e.text}</>}
              {e.kind === 'close' && say(T.close, lang, { text: e.text })}
              {e.kind === 'idle' && say(T.drawerIdle, lang, { name: nameOf(e.id) })}
            </li>
          ))}
        </ul>
      )}

      {canGuess && (
        <form className="dg-guess" onSubmit={send}>
          <input className="rl-recess" value={text} onChange={e => setText(e.target.value)} maxLength={40} placeholder={say(T.guessPlaceholder, lang)}
            aria-label={say(T.guessPlaceholder, lang)} enterKeyHint="send" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} />
          <button type="submit" className="rl-key rl-key-brass" disabled={!text.trim()}>{say(T.send, lang)}</button>
        </form>
      )}
      {!me && phase === 'draw' && <p className="dg-watch">{say(T.watching, lang)}</p>}
    </div>
  );
}

// Sounds from what changed in the view (play/feel/sound.js).
function tableSounds(p, n, sound) {
  if ((n.guessed?.length || 0) > (p.guessed?.length || 0)) sound('match');
  if (n.phase !== p.phase && n.phase === 'reveal') sound('flip');
}
