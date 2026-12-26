// Spot the Difference board: the two pictures framed side by side (or one above the other), marks
// on every found difference, a hint button and the clock. The server judges every tap.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n/index.js';
import { useViewSound } from '../../play/feel/sound';
import { useReal } from '../../play/real';
import { W, H } from '../../../../games/scenes/scene.js';
import { paintScene } from '../scenes/paint.js';
import { useSize, useNow, clock, fill } from '../scenes/hooks.js';
import meta from './meta.js';
import '../scenes/bar.css';
import './Board.css';

export default function Board({ view, me, players = [], onMove, disabled, clockSkew = 0 }) {
  useReal();
  useViewSound(view, (p, n, sound) => {
    if (!p.mine || !n.mine) return;
    if (n.mine.found.length > p.mine.found.length) sound('match');
    else if (n.mine.miss.count > p.mine.miss.count) sound('miss');
  });
  const lang = useLang();
  const tx = meta.text[lang] || meta.text.en;
  const [stageRef, size] = useSize();
  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  const now = useNow(view.phase === 'play', clockSkew);
  const mine = view.mine;
  const canAct = view.phase === 'play' && !disabled && view.status[me] === 'playing';

  // Side by side or one above the other, whichever draws the pictures larger.
  const [width, wide] = useMemo(() => {
    if (!size.w || !size.h) return [0, false];
    const gap = 8;
    const frame = 8;
    const beside = Math.min((size.w - gap) / 2 - frame, (size.h - frame) * (W / H));
    const stacked = Math.min(size.w - frame, ((size.h - gap) / 2 - frame) * (W / H));
    return [Math.max(100, Math.floor(Math.max(beside, stacked))), beside > stacked];
  }, [size.w, size.h]);

  // A short red cross where a wrong tap landed.
  const [cross, setCross] = useState(null);
  const seenMiss = useRef(mine?.miss.count || 0);
  useEffect(() => {
    const m = mine?.miss;
    if (!m || m.count <= seenMiss.current) { seenMiss.current = m?.count || 0; return undefined; }
    seenMiss.current = m.count;
    setCross(m);
    const t = setTimeout(() => setCross(null), 1400);
    return () => clearTimeout(t);
  }, [mine?.miss.count]); // eslint-disable-line react-hooks/exhaustive-deps

  // Mis-tap guard: a second finger (pinch, palm) or a bounce right after a tap is not a guess, so it
  // never costs the 8 second penalty.
  const lastTap = useRef(0);
  const tap = (e) => {
    if (!canAct || e.isPrimary === false || e.button > 0) return;
    if (e.timeStamp - lastTap.current < 300) return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = Math.round(Math.min(W, Math.max(0, ((e.clientX - r.left) / r.width) * W)));
    const y = Math.round(Math.min(H, Math.max(0, ((e.clientY - r.top) / r.height) * H)));
    // A tap on a mark already made costs nothing and is not sent.
    if (mine?.found.some((f) => Math.abs(x - f.x) <= f.hw * 0.7 && Math.abs(y - f.y) <= f.hh * 0.7)) return;
    lastTap.current = e.timeStamp;
    onMove?.({ type: 'tap', x, y });
  };

  const found = mine?.found || [];
  const missed = view.reveal ? view.reveal.filter((a) => !found.some((f) => f.x === a.x && f.y === a.y)) : [];
  const left = view.deadline ? view.deadline - now : 0;
  const status = view.status[me];
  let note = fill(tx.found, { n: found.length, total: view.total });
  if (view.phase === 'over') note = found.length === view.total ? tx.allFound : tx.over;
  else if (status === 'out') note = tx.out;
  else if (!mine) note = tx.watching;

  const picture = (side, label) => (
    <div className="sp-frame rl-mat rl-wood">
      <div className="sp-pic" style={{ width, height: (width * H) / W }} onPointerDown={tap} role="img" aria-label={label} data-side={side}>
        <Picture theme={view.theme} n={view.n} items={view[side]} width={width} />
        <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
          {found.map((f) => (
            <g key={`${f.x},${f.y}`} className={`sp-mark${f.hint ? ' hint' : ''}`}>
              <ellipse cx={f.x} cy={f.y} rx={f.hw * 0.85} ry={f.hh * 0.85} className="under" />
              <ellipse cx={f.x} cy={f.y} rx={f.hw * 0.85} ry={f.hh * 0.85} pathLength="1" />
            </g>
          ))}
          {missed.map((a) => <ellipse key={`${a.x},${a.y}`} className="sp-missed" cx={a.x} cy={a.y} rx={a.hw * 0.85} ry={a.hh * 0.85} />)}
          {cross && <path className="sp-cross" d={`M${cross.x - 34} ${cross.y - 34}l68 68m0 -68l-68 68`} />}
        </svg>
      </div>
    </div>
  );

  return (
    <div className="sp">
      <div className="sc-bar">
        <b aria-label={tx.time}>{clock(view.phase === 'play' ? left : 0)}</b>
        {cross && <em className="sp-penalty">{tx.penalty}</em>}
        <span className="sc-racers">
          {view.players.filter((id) => id !== me).map((id) => (
            <span key={id} className="sc-racer" style={{ '--pc': byId[id]?.color }}><i /><span>{byId[id]?.name || ''}</span><b>{view.counts[id]}/{view.total}</b></span>
          ))}
        </span>
      </div>
      <div className={`sp-stage${wide ? ' wide' : ''}`} ref={stageRef}>
        {width > 0 && <>{picture('left', tx.first)}{picture('right', tx.second)}</>}
      </div>
      <div className="sp-foot">
        <p role="status">{note}</p>
        {mine && (
          <button type="button" className="sc-btn" onClick={() => onMove?.({ type: 'hint' })} disabled={!canAct || mine.hintsLeft <= 0}>
            {fill(tx.hint, { n: mine.hintsLeft })}
          </button>
        )}
      </div>
    </div>
  );
}

function Picture({ theme, n, items, width }) {
  const ref = useRef(null);
  const key = JSON.stringify(items);
  useLayoutEffect(() => {
    const cv = ref.current;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(width * dpr);
    cv.height = Math.round((width * H * dpr) / W);
    paintScene(cv.getContext('2d'), { theme, n, items }, cv.width);
  }, [theme, n, key, width]); // eslint-disable-line react-hooks/exhaustive-deps
  return <canvas ref={ref} />;
}
