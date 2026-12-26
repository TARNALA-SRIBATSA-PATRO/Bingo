import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useViewSound } from '../../play/feel/sound';
import { useLang } from '../../i18n';
import meta from './meta.js';
import Symbol from './Symbols.jsx';
import { useReal, knock, calm } from '../../play/real';
import { stackEdge } from '../cards/Fly.jsx';
import { tilt } from '../cards/Fly.jsx';
import './Board.css';

const FALLBACK = ['var(--brass)', 'var(--info)', 'var(--ok)', 'var(--bad)'];

function say(entry, lang, vars) {
  const s = (entry && (entry[lang] || entry.en)) || '';
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k]))) : s;
}

export default function Board({ view, me, players = [], onMove, disabled = false, lastMove }) {
  const lang = useLang();
  const T = meta.text;
  const backId = 'mmb' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  useViewSound(view, tableSounds);
  useReal();
  const rootRef = useRef(null);
  const seenOwners = useRef(null);
  // Pairs already taken off the table (so a reload does not replay the collecting).
  const [gone, setGone] = useState(() => new Set());
  const owners0 = view?.owners;
  useEffect(() => {
    if (!owners0) return undefined;
    const prev = seenOwners.current;
    seenOwners.current = owners0.slice();
    const root = rootRef.current;
    const fresh = [];
    owners0.forEach((o, i) => { if (o && !(prev && prev[i])) fresh.push(i); });
    if (!fresh.length) return undefined;
    const quick = !prev || calm();
    const timers = [];
    fresh.forEach((i) => {
      const card = root?.querySelector(`[data-mmi="${i}"]`);
      const chip = root?.querySelector(`[data-mmid="${CSS.escape(owners0[i])}"]`);
      if (quick || !card || !chip || !card.animate) { setGone((g) => new Set(g).add(i)); return; }
      const cr = card.getBoundingClientRect(); const hr = chip.getBoundingClientRect();
      const dx = hr.left + hr.width / 2 - (cr.left + cr.width / 2);
      const dy = hr.top + hr.height / 2 - (cr.top + cr.height / 2);
      const a = card.animate([
        { transform: 'translate(0, 0) scale(1)', offset: 0, easing: 'ease-out' },
        { transform: 'translate(-1px, -8px) scale(1.12)', offset: 0.28, easing: 'cubic-bezier(0.5, 0, 0.8, 0.5)' },
        { transform: `translate(${dx}px, ${dy}px) scale(0.3)`, opacity: 0.4, offset: 1 },
      ], { duration: 900, delay: 650, fill: 'both' });
      card.style.zIndex = 5;
      a.finished.then(() => { setGone((g) => new Set(g).add(i)); a.cancel(); card.style.zIndex = ''; }, () => {});
      timers.push(a);
    });
    return () => {};
  }, [owners0]);
  // Two wrong cards: both give a small knock before they turn back.
  const phaseNow = view?.phase;
  const flippedNow = view?.flipped;
  useEffect(() => {
    if (phaseNow !== 'reveal' || !flippedNow) return;
    flippedNow.forEach((i, k) => {
      const el = rootRef.current?.querySelector(`[data-mmi="${i}"]`);
      if (el) setTimeout(() => knock(el, { dx: k ? 3 : -3, dy: 3, duration: 320 }), 380 + k * 60);
    });
  }, [phaseNow, flippedNow]);
  if (!view || !Array.isArray(view.cards)) return null;

  const ids = view.players || players.map((p) => p.id);
  const colorOf = (id) => byId[id]?.color || FALLBACK[Math.max(0, ids.indexOf(id)) % 4];
  const name = (id) => (id === me ? say(T.you, lang) : byId[id]?.name || '');
  const { phase, turn, cols, rows, cards, owners, flipped } = view;
  const last = view.lastMove || lastMove || null;
  const canFlip = phase === 'play' && turn === me && !disabled;

  let status, tone = '';
  if (phase === 'over') {
    if (view.left && view.left !== me && view.winner === me) status = say(T.opponentLeft, lang, { name: byId[view.left]?.name || '' });
    else if (view.draw) status = say(T.drawMatch, lang);
    else if (view.winner === me) { status = say(T.youWin, lang); tone = 'good'; }
    else status = say(T.theyWin, lang, { name: name(view.winner) });
  } else if (phase === 'reveal') {
    status = say(T.noMatch, lang);
  } else if (last?.auto && flipped.length === 0) {
    // The last turn timed out and passed on: say whose time ran out and who plays now.
    if (last.by === me) status = say(T.timedOutMine, lang, { next: name(turn) });
    else if (turn === me) { status = say(T.timedOutYou, lang, { name: name(last.by) }); tone = 'turn'; }
    else status = say(T.timedOut, lang, { name: name(last.by), next: name(turn) });
  } else if (turn === me) {
    status = say(flipped.length === 1 ? T.yourSecond : T.yourTurn, lang); tone = 'turn';
  } else {
    status = say(byId[turn]?.isBot ? T.thinking : T.theirTurn, lang, { name: name(turn) });
  }

  const symNames = meta.symbols[lang] || meta.symbols.en;
  const style = { '--mm-cols': cols, '--mm-rows': rows, '--mm-turn': turn ? colorOf(turn) : 'var(--line-strong)' };

  return (
    <div className="mm" style={style} ref={rootRef}>
      <svg className="mm-defs" width="0" height="0" aria-hidden="true" focusable="false">
        <defs>
          <symbol id={backId} viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice">
            <rect width="100" height="100" className="mm-b-field" />
            <path className="mm-b-lat" d="M0 25 L25 0 M0 50 L50 0 M0 75 L75 0 M0 100 L100 0 M25 100 L100 25 M50 100 L100 50 M75 100 L100 75 M0 75 L25 100 M0 50 L50 100 M0 25 L75 100 M0 0 L100 100 M25 0 L100 75 M50 0 L100 50 M75 0 L100 25" />
            <rect x="6" y="6" width="88" height="88" rx="7" className="mm-b-frame" />
            <circle cx="50" cy="50" r="23" className="mm-b-disc" />
            <g className="mm-b-rosette">
              {[0, 45, 90, 135].map((a) => <ellipse key={a} cx="50" cy="50" rx="6" ry="19" transform={`rotate(${a} 50 50)`} />)}
            </g>
            <circle cx="50" cy="50" r="5.5" className="mm-b-dot" />
            <circle cx="50" cy="50" r="23" className="mm-b-ring" />
          </symbol>
        </defs>
      </svg>
      <div className="mm-scores">
        {ids.map((id) => (
          <span key={id} data-mmid={id} className={`mm-chip rl-mat rl-wood-dark rl-bevel ${id === turn && phase !== 'over' ? 'is-turn' : ''} ${view.active && !view.active.includes(id) ? 'is-left' : ''}`} style={{ '--mm-c': colorOf(id) }}>
            <i className="mm-dot" />
            <span className="mm-chip-name">{name(id)}</span>
            <b>{view.scores[id] ?? 0}</b>
            {(view.scores[id] ?? 0) > 0 && <i className="mm-pile" aria-hidden="true" style={{ '--mm-sh': stackEdge((view.scores[id] ?? 0) * 6) }} />}
          </span>
        ))}
      </div>
      <div className="mm-status" aria-live="polite">
        <span className={`mm-turn ${tone ? `is-${tone} rl-mat rl-brass rl-plaque` : ''}`}>{status}</span>
        {phase === 'play' && <span className="mm-left">{say(T.pairsLeft, lang, { n: view.pairsLeft, total: view.pairs })}</span>}
      </div>
      <div className="mm-table rl-mat rl-wood rl-frame">
       <div className="mm-felt rl-mat rl-felt rl-surface">
      <div className="mm-board" role="grid" aria-label={say(T.boardLabel, lang)}>
        {cards.map((face, i) => {
          const owner = owners[i];
          const up = face !== null;
          const isFlip = flipped.includes(i);
          const can = canFlip && !up;
          const n = i + 1;
          const label = owner
            ? say(T.cardOwned, lang, { n, symbol: symNames[face], name: name(owner) })
            : up ? say(T.cardUp, lang, { n, symbol: symNames[face] }) : say(T.cardDown, lang, { n });
          const cls = ['mm-card', up ? 'is-up' : '', gone.has(i) ? 'is-gone' : '', owner ? 'is-matched' : '', isFlip && phase === 'reveal' ? 'is-miss' : '', can ? 'is-live' : ''].filter(Boolean).join(' ');
          return (
            <button
              key={i}
              data-mmi={i}
              type="button"
              role="gridcell"
              className={cls}
              style={{ '--j': `${tilt(i + 'm', 1.5).toFixed(2)}deg`, ...(owner ? { '--mm-c': colorOf(owner) } : null) }}
              disabled={!can}
              aria-label={label}
              onClick={() => can && onMove?.({ type: 'flip', index: i })}
            >
              <span className="mm-inner">
                <span className="mm-back rl-overlay"><svg viewBox="0 0 100 100" aria-hidden="true"><use href={`#${backId}`} /></svg></span>
                <span className="mm-front rl-overlay">
                  {up && <Symbol face={face} />}
                  {owner && <i className="mm-owner" />}
                </span>
              </span>
            </button>
          );
        })}
      </div>
       </div>
      </div>
    </div>
  );
}

// Sounds from what changed on the table (play/feel/sound.js).
const owned = (v) => (v.owners || []).filter((o) => o !== null).length;
function tableSounds(p, n, sound) {
  if (n.deckId !== p.deckId) return;
  if (owned(n) > owned(p)) { sound('flip'); setTimeout(() => sound('match'), 160); }
  else if ((n.flipped?.length || 0) > (p.flipped?.length || 0)) sound('flip');
  else if ((p.flipped?.length || 0) === 2 && (n.flipped?.length || 0) === 0) sound('miss');
}
