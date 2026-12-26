import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n';
import meta from './meta.js';
import { useViewSound } from '../../play/feel/sound';
import { withBuzz } from '../../play/feel/buzz';
import { useReal, Sphere, dropIn } from '../../play/real';
import './Board.css';

// Slate and shell stones: theme tokens pushed hard towards black and white so they always read as Go stones.
const SLATE = 'color-mix(in srgb, var(--edge) 45%, #000)';
const SHELL = 'color-mix(in srgb, var(--ink) 25%, #fff)';
const stoneColor = (v) => (v === 1 ? SLATE : SHELL);
// Points smaller than this (CSS px) are too small to hit reliably: the first tap previews, the second places.
const DIRECT_PX = 30;

function say(entry, lang, vars) {
  const s = (entry && (entry[lang] || entry.en)) || '';
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k]))) : s;
}

function starPoints(n) {
  if (n === 9) return [[2, 2], [2, 6], [6, 2], [6, 6], [4, 4]];
  const a = 3, b = n - 4, m = (n - 1) / 2;
  return [[a, a], [a, b], [b, a], [b, b], [m, m]];
}

function Dot({ v }) {
  return (
    <svg className="go-dot" viewBox="0 0 2 2" aria-hidden="true">
      <Sphere cx={1} cy={1} r={0.82} color={stoneColor(v)} shadow={false} />
    </svg>
  );
}

const fmt = (x) => (Number.isInteger(x) ? String(x) : x.toFixed(1));

export default function Board({ view, me, players = [], onMove, disabled = false }) {
  useViewSound(view, (p, n, s) => tableSounds(p, n, withBuzz(s)));
  useReal();
  const lang = useLang();
  const T = meta.text;
  const svgRef = useRef(null);
  const [cellPx, setCellPx] = useState(40);
  const [preview, setPreview] = useState(null); // point index waiting for a second tap
  const [hover, setHover] = useState(null);     // mouse only
  const [confirm, setConfirm] = useState(false);

  const n = view?.size || 9;
  useEffect(() => {
    const el = svgRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const measure = () => setCellPx(el.getBoundingClientRect().width / n);
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => ro.disconnect();
  }, [n, !!view]); // eslint-disable-line react-hooks/exhaustive-deps

  // The stone just placed drops onto its point (the sound comes from useViewSound).
  const seen = useRef(null);
  useLayoutEffect(() => {
    if (!view) return;
    const before = seen.current;
    seen.current = view.moves;
    if (before !== null && view.moves > before && view.lastMove?.type === 'play') {
      dropIn(svgRef.current?.querySelector('.go-stone.is-last .go-stone-in'), { from: -0.7, duration: 380 });
    }
  }, [view?.moves]); // eslint-disable-line react-hooks/exhaustive-deps

  const stamp = view ? `${view.moves}:${view.phase}` : '';
  useEffect(() => { setPreview(null); setHover(null); setConfirm(false); }, [stamp]);

  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  if (!view || !Array.isArray(view.board)) return null;

  const { board, phase, turn } = view;
  const [p0, p1] = view.players;
  const seated = me === p0 || me === p1;
  const mine = seated ? me : p0;
  const opp = mine === p0 ? p1 : p0;
  const name = (id) => (id === me ? say(T.you, lang) : byId[id]?.name || say(id === p0 ? T.black : T.white, lang));
  const last = view.lastMove || null; // never the raw move prop: it has no result yet
  const myTurn = phase === 'play' && turn === me && !disabled;
  const canMark = phase === 'score' && seated && !disabled;
  const myCol = view.colors?.[me] || 1;
  const direct = cellPx >= DIRECT_PX;
  const forbidden = new Set(view.forbidden || []);
  const dead = new Set(view.dead || []);

  // ---------- status ----------
  let status, tone = '';
  const margin = view.final ? Math.abs(view.final[p0] - view.final[p1]) : 0;
  if (phase === 'over') {
    const loser = view.winner === p0 ? p1 : p0;
    if (view.reason === 'left' && view.left !== me) status = say(T.opponentLeft, lang, { name: name(view.left) });
    else if (view.reason === 'timeout') status = say(T.forfeit, lang, { name: name(loser) });
    else if (view.reason === 'resign') status = say(view.winner === me ? T.youWinResign : T.theyWinResign, lang, { name: name(view.winner === me ? loser : view.winner) });
    else status = say(view.winner === me ? T.youWin : T.theyWin, lang, { name: name(view.winner), pts: fmt(margin) });
    if (view.winner === me) tone = 'good';
  } else if (phase === 'score') {
    const other = seated ? opp : null;
    if (seated && view.accepted?.[me]) status = say(T.waitingThem, lang, { name: name(other) });
    else if (seated && view.accepted?.[other]) { status = say(T.theyAccepted, lang, { name: name(other) }); tone = 'turn'; }
    else { status = say(T.scoring, lang); tone = seated ? 'turn' : ''; }
  } else if (preview !== null && myTurn) {
    status = say(T.tapAgain, lang); tone = 'tag';
  } else if (last?.type === 'pass' && last.auto) {
    status = say(T.timedOut, lang, { name: name(last.by) });
  } else if (last?.type === 'pass' && last.by !== me && turn === me) {
    status = say(T.theyPassed, lang, { name: name(last.by) }); tone = 'turn';
  } else if (last?.type === 'pass') {
    status = say(T.passed, lang, { name: name(last.by) });
  } else if (last?.type === 'resume' && last.by !== me) {
    status = say(T.resumed, lang, { name: name(last.by) });
    if (turn === me) tone = 'turn';
  } else if (turn === me) {
    status = say(T.yourTurn, lang); tone = 'turn';
  } else {
    status = say(byId[turn]?.isBot ? T.thinking : T.theirTurn, lang, { name: name(turn) });
  }

  // ---------- input ----------
  function pointAt(e) {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM?.();
    if (!ctm) return null;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    const u = pt.matrixTransform(ctm.inverse());
    const c = Math.round(u.x - 0.5), r = Math.round(u.y - 0.5);
    if (r < 0 || c < 0 || r >= n || c >= n) return null;
    if (Math.abs(u.x - (c + 0.5)) > 0.5 || Math.abs(u.y - (r + 0.5)) > 0.5) return null;
    return r * n + c;
  }

  function choose(i) {
    if (i === null) return;
    if (canMark) {
      if (board[i]) onMove?.({ type: 'toggle', at: i });
      return;
    }
    if (!myTurn || board[i] || forbidden.has(i)) { setPreview(null); return; }
    if (direct || preview === i) { setPreview(null); onMove?.({ type: 'play', at: i }); }
    else setPreview(i);
  }

  function onKey(e) {
    const d = { ArrowUp: -n, ArrowDown: n, ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (d) {
      e.preventDefault();
      const cur = preview ?? (last?.at ?? ((n * n) >> 1));
      const r = (cur / n) | 0, c = cur % n;
      const nr = Math.min(n - 1, Math.max(0, r + (Math.abs(d) === n ? Math.sign(d) : 0)));
      const nc = Math.min(n - 1, Math.max(0, c + (Math.abs(d) === 1 ? d : 0)));
      setPreview(nr * n + nc);
    } else if ((e.key === 'Enter' || e.key === ' ') && preview !== null) {
      e.preventDefault();
      if (canMark) { if (board[preview]) onMove?.({ type: 'toggle', at: preview }); }
      else if (myTurn && !board[preview] && !forbidden.has(preview)) { setPreview(null); onMove?.({ type: 'play', at: preview }); }
    } else if (e.key === 'Escape') setPreview(null);
  }

  // ---------- drawing ----------
  const lines = [];
  for (let i = 0; i < n; i++) lines.push(`M0.5 ${i + 0.5}H${n - 0.5}`, `M${i + 0.5} 0.5V${n - 0.5}`);
  const xy = (i) => [(i % n) + 0.5, ((i / n) | 0) + 0.5];

  const stones = [];
  for (let i = 0; i < board.length; i++) {
    const v = board[i];
    if (!v) continue;
    const [x, y] = xy(i);
    const isLast = last?.type === 'play' && last.at === i;
    const isDead = (phase === 'score' || phase === 'over') && dead.has(i);
    stones.push(
      <g key={i} className={`go-stone ${v === 1 ? 'is-slate' : 'is-shell'} ${isLast ? 'is-last' : ''} ${isDead ? 'is-dead' : ''}`} transform={`translate(${x} ${y})`}>
        <g className="go-stone-in">
          <Sphere cx={0} cy={0} r={0.47} color={stoneColor(v)} />
          {isLast && <circle className="go-last" r="0.17" />}
          {isDead && <path className="go-x" d="M-0.16 -0.16L0.16 0.16M0.16 -0.16L-0.16 0.16" />}
        </g>
      </g>,
    );
  }

  // Captured stones fade where they stood.
  const ghosts = last?.type === 'play' && phase === 'play'
    ? last.caps.filter((i) => !board[i]).map((i) => {
      const [x, y] = xy(i);
      return <circle key={`g${view.moves}-${i}`} className="go-ghost" cx={x} cy={y} r="0.47" style={{ fill: stoneColor(3 - board[last.at]) }} />;
    })
    : null;

  // Territory marks while counting and at the end.
  const terr = view.territory && (phase === 'score' || phase === 'over')
    ? view.territory.map((o, i) => ((o && (!board[i] || dead.has(i))) ? (
      <rect key={`t${i}`} className={`go-terr ${o === 1 ? 'is-slate' : 'is-shell'}`} x={xy(i)[0] - 0.15} y={xy(i)[1] - 0.15} width="0.3" height="0.3" style={{ fill: stoneColor(o) }} />
    ) : null))
    : null;

  const ko = phase === 'play'
    ? [...forbidden].map((i) => <rect key={`k${i}`} className="go-ko" x={xy(i)[0] - 0.2} y={xy(i)[1] - 0.2} width="0.4" height="0.4" />)
    : null;

  const ghostAt = myTurn ? (preview ?? (direct ? hover : null)) : null;
  const ghostOk = ghostAt !== null && !board[ghostAt] && !forbidden.has(ghostAt);
  const cursor = canMark && preview !== null ? preview : null;

  const ariaBoard = preview !== null && myTurn && ghostOk
    ? say(T.pointPreview, lang, { r: ((preview / n) | 0) + 1, c: (preview % n) + 1 })
    : say(T.boardLabel, lang);

  const plaque = (id) => {
    const col = view.colors?.[id] || 1;
    const pts = view.score?.[id] ?? view.final?.[id];
    return (
      <div className={`go-side rl-mat rl-wood-dark rl-plaque ${phase === 'play' && turn === id ? 'is-turn' : ''}`}>
        <Dot v={col} />
        <span className="go-name">{name(id)}</span>
        <span className="go-meta">
          {pts !== undefined && pts !== null
            ? say(T.points, lang, { pts: fmt(pts) })
            : `${say(T.captured, lang, { n: view.captures?.[id] || 0 })}${col === 2 ? ` ${say(T.komi, lang)}` : ''}`}
        </span>
      </div>
    );
  };

  const act = (move) => { setConfirm(false); onMove?.(move); };
  const live = !disabled && seated;

  return (
    <div className="go">
      {plaque(opp)}
      <div className="go-frame rl-mat rl-wood rl-frame rl-bevel-lg">
        <div
          className={`go-board rl-mat rl-wood-light rl-surface ${myTurn ? 'is-live' : ''} ${canMark ? 'is-marking' : ''}`}
          role="application"
          tabIndex={0}
          aria-label={ariaBoard}
          onKeyDown={onKey}
        >
          {phase === 'over' && (
            <div className={`go-result ${tone === 'good' ? 'is-good' : ''}`} aria-hidden="true"><span>{status}</span></div>
          )}
          <svg
            ref={svgRef}
            className="go-svg"
            viewBox={`0 0 ${n} ${n}`}
            onClick={(e) => choose(pointAt(e))}
            onPointerMove={(e) => { if (e.pointerType === 'mouse' && myTurn) setHover(pointAt(e)); }}
            onPointerLeave={() => setHover(null)}
          >
            <path className="go-grid" d={lines.join('')} />
            <rect className="go-edge" x="0.5" y="0.5" width={n - 1} height={n - 1} />
            {starPoints(n).map(([r, c]) => <circle key={`${r}-${c}`} className="go-star" cx={c + 0.5} cy={r + 0.5} r="0.1" />)}
            {preview !== null && myTurn && ghostOk && (
              <path className="go-guide" d={`M0.5 ${((preview / n) | 0) + 0.5}H${n - 0.5}M${(preview % n) + 0.5} 0.5V${n - 0.5}`} />
            )}
            {ko}
            {terr}
            {ghosts}
            {stones}
            {ghostOk && (
              <g className="go-hover" transform={`translate(${xy(ghostAt)[0]} ${xy(ghostAt)[1]})`}>
                <circle r="0.47" style={{ fill: stoneColor(myCol) }} />
                <circle r="0.47" fill="url(#rl-dome)" />
              </g>
            )}
            {cursor !== null && <rect className="go-cursor" x={xy(cursor)[0] - 0.5} y={xy(cursor)[1] - 0.5} width="1" height="1" />}
          </svg>
        </div>
      </div>
      {plaque(mine)}
      <div className={`go-status rl-mat rl-wood-dark rl-plaque ${tone ? `is-${tone}` : ''}`} aria-live="polite">
        <span className="go-status-text">{status}</span>
      </div>
      {live && phase !== 'over' && (
        <div className="go-actions">
          {confirm ? (
            <>
              <span className="go-ask">{say(T.resignConfirm, lang)}</span>
              <button type="button" className="go-btn go-resign-yes rl-key" aria-label={say(T.resignYes, lang)} onClick={() => act({ type: 'resign' })}>{say(T.resignYes, lang)}</button>
              <button type="button" className="go-btn go-resign-no rl-key" aria-label={say(T.cancel, lang)} onClick={() => setConfirm(false)}>{say(T.cancel, lang)}</button>
            </>
          ) : phase === 'score' ? (
            <>
              <button type="button" className="go-btn go-accept rl-key rl-key-brass" aria-label={say(T.accept, lang)} disabled={!!view.accepted?.[me]} onClick={() => act({ type: 'accept' })}>{say(T.accept, lang)}</button>
              {view.canResume && (
                <button type="button" className="go-btn go-resume rl-key" aria-label={say(T.resume, lang)} onClick={() => act({ type: 'resume' })}>{say(T.resume, lang)}</button>
              )}
              <button type="button" className="go-btn go-resign rl-key" aria-label={say(T.resign, lang)} onClick={() => setConfirm(true)}>{say(T.resign, lang)}</button>
            </>
          ) : (
            <>
              <button type="button" className="go-btn go-pass rl-key" aria-label={say(T.pass, lang)} disabled={!myTurn} onClick={() => act({ type: 'pass' })}>{say(T.pass, lang)}</button>
              <button type="button" className="go-btn go-resign rl-key" aria-label={say(T.resign, lang)} onClick={() => setConfirm(true)}>{say(T.resign, lang)}</button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

// Sounds from what changed in the view (play/feel/sound.js).
function tableSounds(p, n, sound) {
  const m = n.lastMove;
  if (n.phase === 'score' && p.phase === 'play') { sound('turn'); return; }
  if (n.phase === 'score' && JSON.stringify(n.dead) !== JSON.stringify(p.dead)) { sound('flip'); return; }
  if (!m || (n.moves || 0) <= (p.moves || 0)) return;
  if (m.type === 'play') sound(m.caps?.length ? 'capture' : 'place');
  else if (m.type === 'pass') sound('tap');
}
