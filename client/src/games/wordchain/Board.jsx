// Word Chain board: the chain of recent words as linked tiles, the required letter inside a
// timer ring, hearts for lives and a text input. This game uses the phone keyboard, so the board
// follows window.visualViewport and shrinks to the visible area: the letter and the input stay
// above the keyboard while the chain area gives up space (newest words stay visible).
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n/index.js';
import { loadDict, hasDict, inDict } from '../../../../games/wordchain/dict.js';
import { normalize, shapeOk, wordLength, firstKey, MIN_LEN } from '../../../../games/wordchain/lang.js';
import meta from './meta.js';
import { useViewSound, useGameSound } from '../../play/feel/sound';
import { haptic } from '../../utils/haptics.js';
import './Board.css';

const fill = (str, vars) => String(str).replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k])));
const SHOW = 6;

const seg = (() => {
  try { const s = new Intl.Segmenter(undefined, { granularity: 'grapheme' }); return (t) => Array.from(s.segment(t), (x) => x.segment); } catch { return (t) => Array.from(t); }
})();

// A word as a row of letter tiles. The first tile is the link to the previous word (brass); the
// last tile of the newest word is marked as the one the next player must chain from.
function Letters({ text, gl, linked, tail, tailKey }) {
  const parts = seg(text);
  // The tile to mark is the last one that carries the chain letter (normally the last tile; an
  // earlier one when the last letter was a dead end and the chain skipped back).
  let tailAt = parts.length - 1;
  if (tail && tailKey) {
    for (let i = parts.length - 1; i >= 0; i -= 1) if (parts[i].startsWith(tailKey)) { tailAt = i; break; }
  }
  return (
    <span className="wc-word" lang={gl} style={{ '--n': parts.length }} aria-label={text}>
      {parts.map((ch, i) => (
        <i key={i} aria-hidden="true" className={`wc-lt${i === 0 && linked ? ' is-head' : ''}${tail && i === tailAt ? ' is-tail' : ''}`}>{gl === 'en' ? ch.toUpperCase() : ch}</i>
      ))}
    </span>
  );
}

function Heart({ on }) {
  return (
    <svg className={`wc-heart${on ? '' : ' off'}`} viewBox="0 0 16 16" aria-hidden="true">
      <path d="M8 14s-5.5-3.4-5.5-7.4A3 3 0 018 5a3 3 0 015.5 1.6C13.5 10.6 8 14 8 14z" fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  );
}

// Seconds left for the current turn without trusting the local clock: turnMs is clock-free and
// the local clock is used only when it agrees with endsAt.
function useCountdown(key, endsAt, turnMs, active) {
  const ref = useRef({ key: null, end: 0 });
  if (ref.current.key !== key) {
    const now = Date.now();
    const naive = (endsAt || 0) - now;
    const left = naive < -1000 || naive > turnMs + 1000 ? turnMs : Math.min(turnMs, Math.max(0, naive));
    ref.current = { key, end: now + left };
  }
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return undefined;
    const t = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(t);
  }, [active, key]);
  const left = Math.max(0, ref.current.end - now);
  return { left, frac: Math.min(1, left / Math.max(1, turnMs)) };
}

export default function Board({ view, me, players = [], onMove, disabled }) {
  useViewSound(view, (p, n, s) => tableSounds(p, n, s, me));
  const sound = useGameSound();
  const lang = useLang();
  const tx = meta.text[lang] || meta.text.en;
  const errs = meta.errors[lang] || meta.errors.en;
  const rootRef = useRef(null);
  const inputRef = useRef(null);
  const [text, setText] = useState('');
  const [problem, setProblem] = useState(null);
  const [shake, setShake] = useState(0);
  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  const gl = view?.options?.language === 'hi' ? 'hi' : 'en';
  const name = (id) => (id === me ? tx.you : byId[id]?.name || '?');

  // Dictionary only for the language in play, only used for instant local feedback.
  const [, setDictTick] = useState(0);
  useEffect(() => { if (view) loadDict(gl).then(() => setDictTick((n) => n + 1)).catch(() => {}); }, [gl, !!view]);

  // Keep the board inside the visible viewport while the keyboard is open.
  useLayoutEffect(() => {
    const vv = window.visualViewport;
    const el = rootRef.current;
    if (!vv || !el) return undefined;
    const fit = () => {
      const top = el.getBoundingClientRect().top;
      const room = vv.offsetTop + vv.height - top - 4;
      el.style.maxHeight = room > 200 ? `${Math.floor(room)}px` : '';
    };
    fit();
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
    window.addEventListener('resize', fit);
    return () => { vv.removeEventListener('resize', fit); vv.removeEventListener('scroll', fit); window.removeEventListener('resize', fit); };
  }, []);

  const myTurn = !!view && !view.over && view.turn === me && !disabled;
  const turnKey = `${view?.seq}-${view?.turn}`;
  const { left, frac } = useCountdown(turnKey, view?.endsAt, view?.turnMs || 15000, !!view && !view.over);

  // New turn: clear the entry; focus the input when it becomes my turn.
  useEffect(() => {
    setText(''); setProblem(null); setShake(0);
    if (myTurn) inputRef.current?.focus({ preventScroll: true });
  }, [turnKey, myTurn]);

  if (!view) return null;
  const secs = Math.ceil(left / 1000);
  const urgent = !view.over && secs <= 3;
  const key = view.key;
  const words = view.words || [];
  const recent = words.slice(-SHOW);
  const curName = name(view.turn);

  const reject = (code) => { setProblem(errs[code] || code); setShake((n) => n + 1); sound('miss'); haptic('alert'); };
  const submit = (e) => {
    e?.preventDefault();
    if (!myTurn) return;
    const w = normalize(text, gl);
    if (!w) return;
    // Cheap local checks for instant feedback; the engine still validates everything.
    if (!shapeOk(w, gl)) return reject('bad-chars');
    if (wordLength(w, gl) < MIN_LEN[gl]) return reject('too-short');
    if (key && firstKey(w, gl) !== key) return reject('wrong-letter');
    if (words.some((x) => x.text === w)) return reject('already-used');
    if (hasDict(gl) && !inDict(gl, view.options.category, w)) return reject('not-a-word');
    setProblem(null);
    haptic('move');
    const r = onMove?.({ type: 'word', text: w });
    if (typeof r === 'string') reject(r);
    else if (r && typeof r.then === 'function') r.then((x) => { if (typeof x === 'string') reject(x); }).catch(() => {});
    else setText('');
  };

  const R = 46, C = 2 * Math.PI * R;
  let status = null;
  const ev = view.event;
  if (ev) {
    if (ev.type === 'word') {
      status = fill(tx.wordPts, { name: name(ev.by), text: ev.text, pts: ev.pts });
      // The last letter was a dead end: say which letter the chain uses instead, and why.
      if (ev.skipped && key && !view.over) {
        const up = (c) => (gl === 'en' ? c.toUpperCase() : c);
        status = `${status}. ${fill(tx.skipped, { a: up(ev.skipped), b: up(key) })}`;
      }
    }
    else if (ev.type === 'timeout') status = fill(ev.out ? tx.timeoutOut : tx.timeout, { name: name(ev.by) });
    else if (ev.type === 'left') status = fill(tx.left, { name: name(ev.by) });
  }
  let banner = null;
  if (view.over) banner = view.winner ? (view.winner === me ? tx.youWin : fill(tx.winner, { name: name(view.winner) })) : tx.noWinner;

  return (
    <div className="wc-board" ref={rootRef}>
      <div className="wc-players" role="list">
        {(view.order || []).map((id) => {
          const p = byId[id] || {};
          const lives = view.lives?.[id] ?? 0;
          const max = view.options.lives;
          return (
            <div key={id} role="listitem" className={`wc-chip${view.turn === id ? ' on' : ''}${lives <= 0 ? ' out' : ''}`} style={{ '--pc': p.color || 'var(--brass)' }}>
              <span className="wc-chip-name">{name(id)}</span>
              <span className="wc-hearts" role="img" aria-label={fill(tx.lives, { n: lives })}>
                {Array.from({ length: max }, (_, i) => <Heart key={i} on={i < lives} />)}
              </span>
              <span className="wc-chip-pts">{lives <= 0 ? tx.out : `${view.score?.[id] ?? 0} ${tx.pts}`}</span>
            </div>
          );
        })}
      </div>

      <div className="wc-chain" aria-label={tx.chain}>
        {recent.length === 0 && (
          <div className="wc-empty">
            <span className="wc-empty-row" aria-hidden="true">
              {[0, 1, 2, 3, 4].map(i => <i key={i} className="wc-lt is-blank" />)}
            </span>
            <span>{tx.empty}</span>
          </div>
        )}
        <ol className="wc-list">
          {recent.map((w, i) => {
            const gi = words.length - recent.length + i;
            const linkIn = gi > 0;
            const isLast = i === recent.length - 1;
            return (
              <li key={`${words.length - recent.length + i}`} className={`wc-tile${isLast ? ' new' : ''}`} style={{ '--pc': byId[w.by]?.color || 'var(--brass)' }}>
                {i > 0 && <span className="wc-link" aria-hidden="true" />}
                <Letters text={w.text} gl={gl} linked={linkIn} tail={isLast && !view.over} tailKey={key} />
                <span className="wc-by">{name(w.by)}</span>
              </li>
            );
          })}
        </ol>
      </div>

      <div className="wc-mid">
        <div className={`wc-ring${urgent ? ' urgent' : ''}`}>
          <svg viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r={R} className="wc-ring-bg" />
            <circle cx="50" cy="50" r={R} className="wc-ring-fg" strokeDasharray={C} strokeDashoffset={C * (1 - (view.over ? 0 : frac))} transform="rotate(-90 50 50)" />
          </svg>
          <div className="wc-letter" lang={gl}>
            {key ? <span className="wc-keytile">{gl === 'en' ? key.toUpperCase() : key}</span> : <span className="wc-any">{tx.anyLetter}</span>}
          </div>
          {!view.over && <div className="wc-secs">{fill(tx.seconds, { s: secs })}</div>}
        </div>
        <div className="wc-side">
          <div className="wc-who">{view.over ? banner : myTurn ? tx.yourTurn : fill(tx.theirTurn, { name: curName })}</div>
          {key && !view.over && <div className="wc-hint">{tx.startWith} <b lang={gl}>{gl === 'en' ? key.toUpperCase() : key}</b></div>}
          <div className="wc-status" aria-live="polite">{status}</div>
        </div>
      </div>

      <form className="wc-form" onSubmit={submit}>
        <div key={shake} className={`wc-inputwrap${problem ? ' bad' : ''}${shake ? ' shake' : ''}`}>
          <input
            ref={inputRef}
            className="wc-input"
            value={text}
            disabled={!myTurn}
            onChange={(e) => { setText(e.target.value.slice(0, 40)); setProblem(null); }}
            placeholder={myTurn ? tx.placeholder : view.over ? '' : fill(tx.placeholderWait, { name: curName })}
            lang={gl}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            enterKeyHint="send"
            maxLength={40}
            aria-label={tx.placeholder}
            aria-invalid={!!problem}
          />
          <button className="wc-send" type="submit" disabled={!myTurn || !text.trim()}>{tx.send}</button>
        </div>
        <div className="wc-problem" role="alert">{problem}</div>
      </form>
    </div>
  );
}

// Sounds from what changed in the view (play/feel/sound.js).
function tableSounds(p, n, sound) {
  if (n.seq === p.seq || !n.event) return;
  if (n.event.type === 'word') sound('place');
  else if (n.event.type === 'timeout') sound('foul');
}
