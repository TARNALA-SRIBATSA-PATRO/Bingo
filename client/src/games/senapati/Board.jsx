import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n';
import meta from './meta.js';
import { LAKES, STRENGTH, FIXED, homeSquares, validLayout } from '../../../../games/senapati/index.js';
import { useViewSound } from '../../play/feel/sound';
import { withBuzz } from '../../play/feel/buzz';
import { useReal, liftAndPlace, knock, Flip3D, calm } from '../../play/real';
import './Board.css';

const T = meta.text;
function say(entry, lang, vars) {
  const s = (entry && (entry[lang] || entry.en)) || '';
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k]))) : s;
}
const LAKE = new Set(LAKES);
const FALLBACK = ['var(--bad)', 'var(--info)'];
// Formations, front row then back row from your own left.
export const PRESETS = [
  ['N', 'D', 'A', 'G', 'S', 'A', 'D', 'N', 'K', 'N', 'J', 'R', 'J', 'C', 'N', 'K'],
  ['A', 'N', 'S', 'N', 'N', 'G', 'N', 'A', 'D', 'K', 'C', 'J', 'R', 'J', 'K', 'D'],
  ['N', 'A', 'D', 'S', 'G', 'D', 'A', 'N', 'R', 'J', 'K', 'N', 'C', 'N', 'K', 'J'],
];

// Carved emblems for the special ranks (strokes only, in the ink of the face).
function Emblem({ rank }) {
  const p = {
    C: <><path d="M4 12 Q12 4 20 12 Q12 20 4 12 Z" /><circle cx="12" cy="12" r="2.6" /></>,
    K: <><path d="M6 19 L15 10" /><path d="M11 6 Q16 4 20 9 L15 10 Z" /></>,
    J: <><path d="M4 6 L20 18 M4 18 L20 6 M4 12 H20 M12 4 V20" /><rect x="4" y="4" width="16" height="16" rx="2" /></>,
    R: <><path d="M7 21 V4" /><path d="M7 4 L19 7.5 L7 11.5" /></>,
    A: <><path d="M6 19 Q7 9 13 6 L17 5 L16 9 L18 13 L15 13 Q12 16 13 19" /></>,
    S: <><path d="M5 18 H19 L17 8 L14 12 L12 6 L10 12 L7 8 Z" /></>,
    G: <><path d="M5 17 Q5 8 12 8 Q19 8 19 14 L19 18 M8 17 V20 M16 17 V20 M19 12 Q22 14 21 18" /></>,
    D: <><path d="M7 4 Q18 12 7 20" /><path d="M7 4 V20 M4 12 H19 M16 9 L19 12 L16 15" /></>,
    N: <><path d="M12 3 V21 M8 7 L12 3 L16 7" /><path d="M8 17 H16" /></>,
  }[rank];
  return <svg className="sp-emblem" viewBox="0 0 24 24" aria-hidden="true">{p}</svg>;
}

// One piece: a wooden block standing on the field. Face shows rank; back shows the army crest.
function Face({ rank, lang }) {
  const special = FIXED.has(rank) || rank === 'C' || rank === 'K';
  return (
    <span className={`sp-face ${special ? 'is-special' : ''}`}>
      <Emblem rank={rank} />
      {STRENGTH[rank] ? <b className="sp-num">{STRENGTH[rank]}</b> : null}
      <small className="sp-label">{meta.ranks[rank].short[lang] || meta.ranks[rank].short.en}</small>
    </span>
  );
}
function Back() {
  return (
    <span className="sp-back" aria-hidden="true">
      <svg viewBox="0 0 24 24"><path d="M12 3 L19 7 V13 Q19 18 12 21 Q5 18 5 13 V7 Z" /><path d="M12 7 V17 M8 11 H16" /></svg>
    </span>
  );
}

export default function Board({ view, me, players = [], onMove, disabled = false }) {
  useViewSound(view, (p, n, s) => tableSounds(p, n, withBuzz(s)));
  useReal();
  const lang = useLang();
  const [sel, setSel] = useState(null);       // selected square (play) or layout index (setup)
  const [drag, setDrag] = useState(null);
  const [layout, setLayout] = useState(PRESETS[0]);
  const [preset, setPreset] = useState(0);
  const [fight, setFight] = useState(null);   // battle shown in the overlay
  const [open, setOpen] = useState(false);
  const boardRef = useRef(null);
  const seen = useRef(null);
  const sig = view ? `${view.moves}-${view.turn}-${view.phase}` : '';
  useEffect(() => { setSel(null); setDrag(null); }, [sig]);

  const seat = view ? view.me : -1;
  const flip = seat === 1;
  const disp = (sq) => (flip ? 63 - sq : sq);

  // Moves slide with weight; a battle opens the reveal overlay.
  useLayoutEffect(() => {
    if (!view || view.phase === 'setup') return;
    if (seen.current === null) { seen.current = view.moves; return; }
    if (seen.current === view.moves) return;
    seen.current = view.moves;
    const lm = view.lastMove;
    const board = boardRef.current;
    if (!lm || !board) return;
    const cell = board.getBoundingClientRect().width / 8;
    const el = board.querySelector(`.sp-piece[data-id="${lm.piece}"]`);
    const a = disp(lm.from), b = disp(lm.to);
    if (el && el.dataset.sq === String(lm.to)) liftAndPlace(el, { dx: ((a % 8) - (b % 8)) * cell, dy: (((a / 8) | 0) - ((b / 8) | 0)) * cell, lift: cell * 0.3 });
    if (lm.battle) {
      setFight({ ...lm.battle, by: lm.by, key: view.moves });
      setOpen(false);
      knock(board, { dx: 1.5, dy: 2.5 });
    }
  }, [view?.moves, view?.phase]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!fight) return undefined;
    const quick = calm();
    const t1 = setTimeout(() => setOpen(true), quick ? 0 : 180);
    const t2 = setTimeout(() => setFight(null), quick ? 1600 : 2300);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [fight?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  if (!view || !Array.isArray(view.pieces)) return null;

  const setup = view.phase === 'setup';
  const play = view.phase === 'play';
  const seated = seat >= 0;
  const myId = seated ? view.players[seat] : null;
  const oppSeat = seated ? 1 - seat : 1;
  const iAmReady = seated && view.ready[seat];
  const arranging = setup && seated && !iAmReady && !disabled;
  const myTurn = play && view.turn === me && !disabled && seated;
  const color = (s) => byId[view.players[s]]?.color || FALLBACK[s];
  const name = (id) => (id === me ? say(T.you, lang) : byId[id]?.name || '');
  const rankName = (r) => meta.ranks[r]?.[lang] || meta.ranks[r]?.en || '';

  // Pieces to draw: from the view, or my working layout while arranging.
  const pieces = arranging
    ? homeSquares(seat).map((sq, k) => ({ id: sq, seat, sq, rank: layout[k], moved: false, revealed: false, k }))
    : view.pieces;
  const at = new Map(pieces.map((p) => [p.sq, p]));
  const homeIndex = arranging ? new Map(homeSquares(seat).map((sq, k) => [sq, k])) : null;

  const legal = myTurn ? view.legal || [] : [];
  const fromSet = new Set(legal.map((m) => m.from));
  const active = drag ? drag.from : sel;
  const toSet = new Set(legal.filter((m) => m.from === active).map((m) => m.to));

  const sqAt = (e) => {
    const r = boardRef.current?.getBoundingClientRect();
    if (!r) return -1;
    const c = Math.floor(((e.clientX - r.left) / r.width) * 8), row = Math.floor(((e.clientY - r.top) / r.height) * 8);
    if (c < 0 || c > 7 || row < 0 || row > 7) return -1;
    return disp(row * 8 + c);
  };
  const swapAt = (a, b) => {
    const ka = homeIndex.get(a), kb = homeIndex.get(b);
    if (ka === undefined || kb === undefined || ka === kb) return;
    const next = layout.slice();
    [next[ka], next[kb]] = [next[kb], next[ka]];
    setLayout(next);
  };
  const tap = (sq) => {
    if (sq < 0) return;
    if (arranging) {
      if (!homeIndex.has(sq)) { setSel(null); return; }
      if (sel === null) setSel(sq);
      else { swapAt(sel, sq); setSel(null); }
      return;
    }
    if (!myTurn) return;
    if (sel !== null && toSet.has(sq)) { const from = sel; setSel(null); onMove?.({ type: 'move', from, to: sq }); return; }
    if (fromSet.has(sq)) { setSel(sel === sq ? null : sq); return; }
    setSel(null);
  };
  const canDrag = (sq) => (arranging ? homeIndex.has(sq) : myTurn && fromSet.has(sq));
  const onDown = (e) => {
    if (e.button > 0) return;
    const sq = sqAt(e);
    if (sq < 0 || !canDrag(sq)) return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
    const r = boardRef.current.getBoundingClientRect();
    setDrag({ from: sq, x: e.clientX - r.left, y: e.clientY - r.top, sx: e.clientX, sy: e.clientY, moved: false });
  };
  const onMoveP = (e) => {
    if (!drag) return;
    const r = boardRef.current.getBoundingClientRect();
    setDrag({ ...drag, x: e.clientX - r.left, y: e.clientY - r.top, moved: drag.moved || Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 8 });
  };
  const onUp = (e) => {
    const sq = sqAt(e);
    if (drag) {
      const d = drag;
      setDrag(null);
      if (d.moved) {
        if (arranging) { swapAt(d.from, sq); setSel(null); }
        else if (legal.some((m) => m.from === d.from && m.to === sq)) { setSel(null); onMove?.({ type: 'move', from: d.from, to: sq }); }
        else setSel(d.from);
        return;
      }
    }
    tap(sq);
  };

  const shuffle = () => {
    const pick = PRESETS[(preset + 1) % PRESETS.length];
    const next = layout.slice();
    // keep banner and traps where they are; shuffle the rest
    const free = next.map((r, i) => (r === 'R' || r === 'J' ? -1 : i)).filter((i) => i >= 0);
    const ranks = free.map((i) => next[i]);
    for (let i = ranks.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [ranks[i], ranks[j]] = [ranks[j], ranks[i]]; }
    free.forEach((i, k) => { next[i] = ranks[k]; });
    setLayout(validLayout(next) ? next : pick);
    setSel(null);
  };

  // Status.
  let status, tone = '';
  if (view.phase === 'over') {
    const loserId = view.players.find((p) => p !== view.winner);
    if (view.left && view.left !== me) status = say(T.opponentLeft, lang, { name: byId[view.left]?.name || '' });
    else if (view.reason === 'timeout') status = say(view.winner === me ? T.youWin : T.forfeit, lang, { name: name(loserId) });
    else if (view.draw) status = say(view.reason === 'quiet' ? T.drawQuiet : view.reason === 'repetition' ? T.drawRepeat : T.draw, lang);
    else {
      status = `${view.winner === me ? say(T.youWin, lang) : say(T.theyWin, lang, { name: name(view.winner) })}, ${say(view.reason === 'banner' ? T.bannerTaken : T.stuck, lang)}`;
      if (view.winner === me) tone = 'good';
    }
  } else if (setup) {
    if (arranging) { status = say(T.arrange, lang); tone = 'turn'; }
    else status = say(seated ? T.waiting : T.theyArrange, lang, { name: name(view.players[oppSeat]) });
  } else if (view.lastMove?.auto && view.lastMove.by !== view.turn) status = say(T.timedOut, lang, { name: name(view.lastMove.by) });
  else if (view.turn === me) {
    tone = 'turn';
    const p = sel !== null ? at.get(sel) : null;
    status = p ? say(STRENGTH[p.rank] ? T.pickTarget : T.pickTargetSpecial, lang, { rank: rankName(p.rank), n: STRENGTH[p.rank] }) : say(T.yourTurn, lang);
  } else status = say(byId[view.turn]?.isBot ? T.thinking : T.theirTurn, lang, { name: name(view.turn) });

  const strip = (s) => {
    const id = view.players[s];
    const fallen = view.lost?.[s]?.length || 0;
    return (
      <div className={`sp-side rl-mat rl-wood-dark rl-plaque ${play && view.turn === id ? 'is-turn' : ''}`} style={{ '--sp-c': color(s) }}>
        <span className="sp-dot" aria-hidden="true" />
        <span className="sp-name">{name(id)}</span>
        <span className="sp-count">{say(T.fallen, lang, { n: fallen })}</span>
      </div>
    );
  };

  const ariaFor = (sq) => {
    const r = (disp(sq) / 8 | 0) + 1, c = (disp(sq) % 8) + 1;
    let s = say(T.square, lang, { r, c });
    const p = at.get(sq);
    if (LAKE.has(sq)) s += `, ${say(T.lake, lang)}`;
    else if (!p) s += `, ${say(T.empty, lang)}`;
    else if (p.seat === seat) s += `, ${say(T.yours, lang, { rank: rankName(p.rank) })}`;
    else s += `, ${p.rank ? say(T.theirs, lang, { rank: rankName(p.rank) }) : say(T.hidden, lang)}`;
    if (toSet.has(sq)) s += `, ${say(p ? T.attack : T.target, lang)}`;
    return s;
  };
  const pct = (v) => `${(v / 8) * 100}%`;
  const last = view.lastMove;
  const fightRes = fight && (fight.result === 'att' ? say(T.resAtt, lang, { a: rankName(fight.att) }) : fight.result === 'def' ? say(T.resDef, lang, { d: rankName(fight.def) })
    : fight.result === 'both' ? say(T.resBoth, lang) : fight.result === 'defuse' ? say(T.resDefuse, lang) : say(T.resFlag, lang));
  const attSeat = fight ? view.players.indexOf(fight.by) : 0;

  return (
    <div className="sp" style={{ '--sp-a': color(0), '--sp-b': color(1) }}>
      {strip(oppSeat)}
      <div className="sp-frame rl-mat rl-wood rl-frame rl-bevel-lg">
        <div
          ref={boardRef}
          className={`sp-board rl-mat rl-felt rl-surface ${myTurn || arranging ? 'is-live' : ''}`}
          role="application"
          tabIndex={0}
          aria-label={sel !== null ? ariaFor(sel) : say(T.boardLabel, lang)}
          onPointerDown={onDown}
          onPointerMove={onMoveP}
          onPointerUp={onUp}
          onPointerCancel={() => setDrag(null)}
          onKeyDown={(e) => { if (e.key === 'Escape') setSel(null); }}
        >
          <div className="sp-grid" aria-hidden="true">
            {Array.from({ length: 64 }, (_, d) => {
              const sq = disp(d);
              const lake = LAKE.has(sq);
              const home = arranging && homeIndex.has(sq);
              const cls = ['sp-sq', (((d / 8) | 0) + d) % 2 ? 'is-dark' : '', lake ? 'is-lake' : '', home ? 'is-home' : '',
                toSet.has(sq) ? (at.get(sq) ? 'is-attack' : 'is-target') : '', last && !setup && (last.from === sq || last.to === sq) ? 'is-last' : ''].filter(Boolean).join(' ');
              return <span key={d} className={cls} />;
            })}
          </div>
          {[[26, 34], [29, 37]].map(([a, b]) => {
            const top = Math.min(disp(a), disp(b));
            return <span key={a} className="sp-lake rl-mat rl-water" aria-hidden="true" style={{ left: pct(top % 8), top: pct((top / 8) | 0) }} />;
          })}
          <div className="sp-pieces" aria-hidden="true">
            {pieces.map((p) => {
              const d = disp(p.sq);
              const dragging = drag && drag.moved && drag.from === p.sq;
              const mine = p.seat === seat;
              const style = dragging
                ? { left: `${drag.x}px`, top: `${drag.y}px`, '--sp-pc': color(p.seat) }
                : { left: pct((d % 8) + 0.5), top: pct(((d / 8) | 0) + 0.5), '--sp-pc': color(p.seat) };
              const cls = ['sp-piece', 'rl-liftable', mine ? 'is-mine' : 'is-theirs', p.rank ? 'is-known' : 'is-hidden', p.revealed && !mine ? 'is-revealed' : '',
                sel === p.sq || dragging ? 'is-lifted' : '', dragging ? 'is-drag' : '', fromSet.has(p.sq) && sel === null && !drag ? 'is-movable' : ''].filter(Boolean).join(' ');
              return (
                <span key={p.id} data-id={p.id} data-sq={p.sq} className={cls} style={style}>
                  {p.rank ? <Face rank={p.rank} lang={lang} /> : <Back />}
                </span>
              );
            })}
          </div>
          {fight && (
            <div className="sp-fight" aria-live="polite">
              <div className="sp-fight-row">
                {[[fight.att, attSeat], [fight.def, 1 - attSeat]].map(([r, s], i) => (
                  <Flip3D key={i} flipped={open} className="sp-fight-card" style={{ '--sp-pc': color(s) }}
                    front={<span className="sp-piece is-big is-hidden"><Back /></span>}
                    back={<span className="sp-piece is-big is-known"><Face rank={r} lang={lang} /></span>} />
                ))}
              </div>
              <span className="sp-fight-text">{say(T.battle, lang)}: {rankName(fight.att)} / {rankName(fight.def)}. {fightRes}</span>
            </div>
          )}
          {view.phase === 'over' && !fight && (
            <div className={`sp-result ${tone === 'good' ? 'is-good' : ''}`} aria-hidden="true"><span>{status}</span></div>
          )}
        </div>
      </div>
      <div className="sp-foot">
        {strip(seated ? seat : 0)}
        <div className={`sp-status rl-mat rl-wood-dark rl-plaque ${tone ? `is-${tone}` : ''}`} aria-live="polite">
          <span className="sp-status-text">{status}</span>
        </div>
        {arranging && (
          <div className="sp-setup">
            <button type="button" className="sp-chip" aria-label={`${say(T.presets, lang)}: ${say(T[`preset${preset + 1}`], lang)}`}
              onClick={() => { const i = (preset + 1) % PRESETS.length; setPreset(i); setLayout(PRESETS[i]); setSel(null); }}>
              <small>{say(T.presets, lang)}</small>{say(T[`preset${preset + 1}`], lang)}
            </button>
            <button type="button" className="sp-chip" onClick={shuffle}>{say(T.shuffle, lang)}</button>
            <button type="button" className="sp-ready rl-key rl-key-brass" onClick={() => onMove?.({ type: 'setup', layout: layout.slice() })}>{say(T.ready, lang)}</button>
          </div>
        )}
      </div>
    </div>
  );
}

function tableSounds(p, n, sound) {
  if (n.phase === 'play' && p.phase === 'setup') { sound('deal'); return; }
  const m = n.lastMove;
  if (!m || (n.moves || 0) <= (p.moves || 0)) return;
  if (!m.battle) { sound('move'); return; }
  sound('flip');
  const r = m.battle.result;
  setTimeout(() => sound(r === 'flag' ? 'goal' : r === 'both' ? 'explosion' : r === 'defuse' ? 'thunk' : 'capture'), 420);
}
