import { useEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n';
import { EN_LETTERS, HI_CONSONANTS, HI_VOWELS, HI_MATRAS } from '../../../../games/hangman/index.js';
import meta from './meta.js';
import { useViewSound, useGameSound } from '../../play/feel/sound';
import { haptic } from '../../utils/haptics.js';
import { useReal, Flip3D } from '../../play/real';
import './Board.css';

function say(entry, lang, vars) {
  const s = (entry && (entry[lang] || entry.en)) || '';
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k]))) : s;
}

const FALLBACK = ['var(--brass)', 'var(--info)', 'var(--ok)', 'var(--bad)'];
const DOTTED = '\u25CC';

// A paper lantern. The glow and warm body fade out when it is put out. Gradients live in one shared <defs>.
function Lantern({ lit, fresh }) {
  return (
    <svg className={`hm-lantern ${lit ? 'is-lit' : 'is-out'} ${fresh ? 'is-fresh' : ''}`} viewBox="-8 -4 40 46" aria-hidden="true">
      <circle className="hm-l-glow" cx="12" cy="22" r="19" fill="url(#hm-glow)" />
      <path className="hm-l-cord" d="M12 -4 V6" />
      <path className="hm-l-base" d="M12 9 C21 9 22.5 15 22.5 20 C22.5 26 19 30 12 30 C5 30 1.5 26 1.5 20 C1.5 15 3 9 12 9 Z" />
      <path className="hm-l-body" d="M12 9 C21 9 22.5 15 22.5 20 C22.5 26 19 30 12 30 C5 30 1.5 26 1.5 20 C1.5 15 3 9 12 9 Z" fill="url(#hm-body)" />
      <path className="hm-l-rib" d="M12 9 C8 14 8 25 12 30 M12 9 C16 14 16 25 12 30 M12 9 C4.5 13 4.5 26 12 30 M12 9 C19.5 13 19.5 26 12 30 M3 15.5 Q12 18 21 15.5 M2 21 Q12 24 22 21 M3.4 26 Q12 28.6 20.6 26" />
      <ellipse className="hm-l-flame" cx="12" cy="21" rx="2.2" ry="3.6" />
      <path className="hm-l-shade" d="M12 9 C21 9 22.5 15 22.5 20 C22.5 26 19 30 12 30 C14 25 14 14 12 9 Z" />
      <ellipse className="hm-l-spec" cx="7" cy="15" rx="1.4" ry="3.4" transform="rotate(12 7 15)" />
      <rect className="hm-l-cap" x="7" y="6" width="10" height="3.2" rx="1.2" />
      <rect className="hm-l-cap" x="7" y="30" width="10" height="3.2" rx="1.2" />
      <rect className="hm-l-capshine" x="7.6" y="6.4" width="8" height="0.9" rx="0.45" />
      <path className="hm-l-tassel" d="M12 33 V37.5 M10.2 37.5 H13.8" />
      {fresh && !lit && <path className="hm-l-smoke" d="M12 18 q-3 -4 0 -7 q3 -3 0 -7" />}
    </svg>
  );
}

function Defs() {
  return (
    <svg className="hm-defs" width="0" height="0" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id="hm-glow"><stop offset="0" stopColor="var(--brass)" stopOpacity="0.55" /><stop offset="1" stopColor="var(--brass)" stopOpacity="0" /></radialGradient>
        <linearGradient id="hm-body" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="var(--brass-deep)" /><stop offset="0.45" stopColor="var(--brass)" /><stop offset="1" stopColor="var(--brass-deep)" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export default function Board({ view, me, players = [], onMove, disabled = false }) {
  useViewSound(view, (p, n, s) => tableSounds(p, n, s, me));
  useReal();
  const ui = useLang();
  const T = meta.text;
  const [matra, setMatra] = useState('');
  const [vowelPage, setVowelPage] = useState(false);
  const sound = useGameSound();
  const [solving, setSolving] = useState(false);
  const [draft, setDraft] = useState([]);
  const [now, setNow] = useState(() => Date.now());
  const prevRef = useRef({ round: 0, shown: [], lit: 7 });

  const byId = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);
  const nameOf = (id) => (id === me ? say(T.you, ui) : byId[id]?.name || '');
  const colorOf = (id) => byId[id]?.color || FALLBACK[Math.max(0, (view?.players || []).indexOf(id)) % FALLBACK.length];

  const phase = view?.phase;
  const myTurn = phase === 'play' && view?.turn === me && !disabled;

  // A turn that is no longer mine closes the solve box.
  useEffect(() => { if (!myTurn) { setSolving(false); setDraft([]); } }, [myTurn]);
  useEffect(() => { setSolving(false); setDraft([]); setMatra(''); setVowelPage(false); }, [view?.round]);

  // Countdown for the turn.
  useEffect(() => {
    if (phase !== 'play') return undefined;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [phase, view?.turn, view?.deadline]);

  // Which tiles were opened since the last view, and whether a lantern just went out.
  const prev = prevRef.current;
  const sameRound = prev.round === view?.round;
  const newTiles = view ? view.word.map((u, i) => u !== null && (!sameRound || prev.shown[i] == null)) : [];
  const freshOut = view && sameRound && view.lit < prev.lit ? view.lit : -1;
  useEffect(() => {
    if (view) prevRef.current = { round: view.round, shown: view.word.slice(), lit: view.lit };
  });

  const gameLang = view?.lang === 'hi' ? 'hi' : 'en';
  const used = useMemo(() => new Set([...(view?.guessed || []), ...(view?.wrong || [])]), [view?.guessed, view?.wrong]);
  const canType = myTurn && !(solving && draft.length >= (view?.len || 0));

  const press = (unit) => {
    if (!canType) return;
    sound('tap'); haptic('move');
    setVowelPage(false);
    if (solving) { setDraft((d) => [...d, unit]); return; }
    if (used.has(unit)) return;
    onMove?.({ type: 'letter', ch: unit });
  };
  const back = () => { if (draft.length) setDraft((d) => d.slice(0, -1)); else setSolving(false); };
  const submit = () => {
    if (!myTurn || draft.length !== view.len) return;
    onMove?.({ type: 'solve', text: draft.join('') });
    setSolving(false); setDraft([]);
  };

  // Physical keyboard for English.
  const live = useRef({});
  live.current = { press, back, submit, solving, draft, gameLang, canType };
  useEffect(() => {
    const onKey = (e) => {
      const L = live.current;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;
      if (L.gameLang !== 'en') return;
      if (/^[a-zA-Z]$/.test(e.key)) { e.preventDefault(); L.press(e.key.toLowerCase()); }
      else if (L.solving && e.key === 'Backspace') { e.preventDefault(); L.back(); }
      else if (L.solving && e.key === 'Enter') { e.preventDefault(); L.submit(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!view || !Array.isArray(view.word)) return null;

  const ev = view.event;
  const ended = phase !== 'play';

  // Status pill.
  let status, tone = '';
  if (phase === 'over') {
    if (view.left && view.left !== me && view.players.length < 2) status = say(T.opponentLeft, ui, { name: byId[view.left]?.name || '' });
    else if (view.winners.length > 1) status = say(T.drawMatch, ui);
    else if (view.winners[0] === me) { status = say(T.youWin, ui); tone = 'good'; }
    else status = say(T.theyWin, ui, { name: nameOf(view.winners[0]) });
  } else if (phase === 'between') {
    if (view.outcome === 'solved') {
      status = view.solvedBy === me ? say(T.youSolved, ui) : say(T.theySolved, ui, { name: nameOf(view.solvedBy) });
      if (view.solvedBy === me) tone = 'good';
    } else status = say(T.lanternsOut, ui);
  } else if (view.turn === me) {
    status = say(T.yourTurn, ui); tone = 'turn';
  } else {
    status = say(byId[view.turn]?.isBot ? T.thinking : T.theirTurn, ui, { name: nameOf(view.turn) });
  }

  // Note line: what just happened.
  let note = '';
  if (ev) {
    const who = nameOf(ev.by);
    if (ev.kind === 'letter' && ev.ok) note = say(ev.hits > 1 ? T.foundMany : T.foundOne, ui, { name: who, ch: ev.ch, n: ev.hits });
    else if (ev.kind === 'letter') note = say(T.missed, ui, { name: who, ch: ev.ch });
    else if (ev.kind === 'solve' && !ev.ok) note = say(T.wrongSolve, ui, { name: who });
    else if (ev.kind === 'pass') note = say(T.timedOut, ui, { name: who });
  }
  if (ended && view.outcome === 'failed') note = say(T.theWordWas, ui, { word: view.word.join('') });
  else if (phase === 'between') note = `${note ? `${note}. ` : ''}${say(T.nextWord, ui)}`;

  const total = Math.max(1, view.turnTime * 1000);
  const frac = phase === 'play' && view.deadline ? Math.min(1, Math.max(0, (view.deadline - now) / total)) : 0;

  const catLabel = say(meta.categories[view.cat], ui) || '';
  const style = { '--hm-me': colorOf(me), '--len': view.len };
  const isHi = gameLang === 'hi';

  const keyUnit = (u) => (isHi && matra && HI_CONSONANTS.includes(u) ? u + matra : u);
  const renderKey = (u, extra = '') => {
    const unit = keyUnit(u);
    const done = !solving && used.has(unit);
    const hit = done && view.guessed.includes(unit);
    const miss = done && !hit;
    return (
      <button
        key={u}
        type="button"
        className={`hm-key rl-key ${hit ? 'is-hit' : ''} ${miss ? 'is-miss' : ''} ${extra}`}
        disabled={!canType || done}
        aria-label={done ? `${unit}, ${say(T.tried, ui)}` : unit}
        onClick={() => press(unit)}
      >{unit}</button>
    );
  };

  const solveCtl = (span) => (
    solving ? (
      <>
        <button type="button" className="hm-act rl-key" style={{ gridColumn: `span ${span / 2}` }} onClick={back} disabled={!myTurn}>
          {say(draft.length ? T.back : T.cancel, ui)}
        </button>
        <button type="button" className="hm-act is-go rl-key rl-key-brass" style={{ gridColumn: `span ${span / 2}` }} onClick={submit} disabled={!myTurn || draft.length !== view.len}>
          {say(T.go, ui)}
        </button>
      </>
    ) : (
      <button type="button" className="hm-act rl-key" style={{ gridColumn: `span ${span}` }} onClick={() => setSolving(true)} disabled={!myTurn}>
        {say(T.solve, ui)}
      </button>
    )
  );

  return (
    <div className={`hm ${isHi ? 'is-hi' : 'is-en'}`} style={style}>
      <Defs />
      <div className="hm-stage">
      <div className="hm-head">
        <span className="hm-cat-name rl-mat rl-brass rl-plaque">{catLabel}</span>
        <span className="hm-round">{say(T.wordOf, ui, { n: view.round, total: view.rounds })}</span>
      </div>

      <div className="hm-tiles-wrap">
        <div className="hm-pool" aria-hidden="true" style={{ opacity: Math.max(0, view.lit / Math.max(1, view.maxLit)) }} />
        <div className="hm-tiles" role="group" aria-label={catLabel}>
          {view.word.map((u, i) => {
            const drafted = solving && !ended ? draft[i] : null;
            const shown = u !== null ? u : drafted;
            const missed = ended && view.missed.includes(i);
            const label = shown ? say(T.tileShown, ui, { n: i + 1, ch: shown }) : say(T.tileHidden, ui, { n: i + 1 });
            return (
              <Flip3D
                key={`${view.round}-${i}`}
                axis="x"
                duration={460}
                flipped={u !== null}
                className="hm-tilewrap"
                style={{ '--i': i }}
                role="img"
                aria-label={label}
                front={<span className={`hm-tile ${drafted ? 'is-draft' : ''}`}>{drafted}</span>}
                back={<span className={`hm-tile is-open ${missed ? 'is-missed' : ''} ${newTiles[i] && ended ? 'is-reveal' : ''}`}>{u}</span>}
              />
            );
          })}
        </div>
      </div>

      <div className="hm-feed" aria-live="polite">
        {phase !== 'play' && <span className={`hm-result ${tone ? `is-${tone}` : ''}`}>{status}</span>}
        <span className="hm-note">{note}</span>
      </div>

      <div className="hm-mid">
        <span className="hm-lives">
          <span className="hm-lives-name">{say(T.lives, ui)}</span>
          <span className="hm-lives-n">{view.lit}<span>/{view.maxLit}</span></span>
        </span>
        <div className="hm-lanterns" role="img" aria-label={say(T.lanternsLabel, ui, { n: view.lit, total: view.maxLit })}>
          {Array.from({ length: view.maxLit }, (_, i) => (
            <Lantern key={i} lit={i < view.lit} fresh={i === freshOut} />
          ))}
        </div>
        <span className="hm-timer" aria-hidden="true">
          <span className={`hm-timer-bar ${frac < 0.3 ? 'is-low' : ''}`} style={{ transform: `scaleX(${frac})` }} />
        </span>
      </div>
      </div>

      <div className={`hm-pad ${myTurn ? 'is-live' : ''}`} role="group" aria-label={say(T.padLabel, ui)}>
        {!isHi ? (
          <div className="hm-keys">
            {EN_LETTERS.map((u) => renderKey(u))}
            {solveCtl(2)}
          </div>
        ) : (
          <>
            {vowelPage ? (
              <div className="hm-keys hm-page">
                <div className="hm-keys-sub" role="group" aria-label={say(T.matraRow, ui)}>
                  {['', ...HI_MATRAS].map((m) => (
                    <button key={m || 'none'} type="button" className={`hm-key rl-key hm-matra ${matra === m ? 'is-on' : ''}`} aria-label={m ? undefined : say(T.noMatra, ui)} aria-pressed={matra === m} onClick={() => { sound('tap'); setMatra(m); setVowelPage(false); }}>{m ? DOTTED + m : '\u2014'}</button>
                  ))}
                </div>
                {HI_VOWELS.map((u) => renderKey(u))}
              </div>
            ) : (
              <div className="hm-keys hm-page">{HI_CONSONANTS.map((u) => renderKey(u))}</div>
            )}
            <div className="hm-keys hm-foot">
              <button type="button" className={`hm-key rl-key hm-switch ${!vowelPage && matra ? 'is-on' : ''}`} aria-pressed={vowelPage} onClick={() => { sound('tap'); setVowelPage((v) => !v); }}>
                {vowelPage ? 'क ख ग' : `${DOTTED}${matra || '\u093E'} अ आ`}
              </button>
              {solveCtl(4)}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// Sounds from what changed in the view (play/feel/sound.js).
function tableSounds(p, n, sound) {
  if (n.round !== p.round) return;
  if ((n.lit ?? 0) < (p.lit ?? 0)) sound('foul');
  else if ((n.revealed || []).filter(Boolean).length > (p.revealed || []).filter(Boolean).length) sound('place');
}
