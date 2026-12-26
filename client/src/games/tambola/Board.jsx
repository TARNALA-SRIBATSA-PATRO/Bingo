// Tambola table: the caller's bag and number, six claim keys, paper tickets with dauber marks and a
// wooden 1-90 board (inline when there is room, otherwise behind the Board key).
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLang } from '../../i18n';
import meta from './meta.js';
import { callLine } from './calls.js';
import useBackClosable from '../../hooks/useBackClosable';
import { useGameSound, useViewSound } from '../../play/feel/sound';
import { useReal } from '../../play/real';
import { haptic } from '../../utils/haptics';
import { isSfxMuted } from '../../utils/sfx';
import { speak, stopSpeech, speechSupported, primeVoices } from '../../play/tutorial/speech';
import { satisfies } from '../../../../games/tambola/index.js';
import './Board.css';

const PRIZES = ['early5', 'top', 'middle', 'bottom', 'corners', 'full'];
const NUMBERS = Array.from({ length: 90 }, (_, i) => i + 1);
const fill = (s, vars) => String(s).replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
const VOICE_KEY = 'khelo_tambola_voice';
const readVoice = () => { try { return localStorage.getItem(VOICE_KEY) !== 'off'; } catch { return true; } };

// Which arrangement fits the space the room gives the board.
function useLayout(ref, two) {
  const [layout, setLayout] = useState({ side: false, inline: false, short: false });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const measure = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      const side = w > h * 1.1 && w >= 420;
      const inline = side ? w >= 720 && h >= 540 : h >= (two ? 940 : 760) && w >= 340;
      const short = h < (side ? 330 : 460); // e.g. inside the tutorial player
      setLayout((l) => (l.side === side && l.inline === inline && l.short === short ? l : { side, inline, short }));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, two]);
  return layout;
}

function useSecondsTo(deadline) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (!deadline) return undefined;
    const i = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(i);
  }, [deadline]);
  return deadline ? Math.max(0, Math.ceil((deadline - now) / 1000)) : null;
}

// The last claim, shown for a moment to everyone.
function useFlash(event) {
  const [shown, setShown] = useState(null);
  const seen = useRef(event?.id ?? 0);
  useEffect(() => {
    if (!event || event.id === seen.current) { seen.current = event?.id ?? 0; return undefined; }
    seen.current = event.id;
    setShown(event);
    const t = setTimeout(() => setShown(null), 2600);
    return () => clearTimeout(t);
  }, [event?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return shown;
}

function NumberBoard({ called, last, label }) {
  const out = new Set(called);
  return (
    <div className="tb-board rl-mat rl-wood rl-bevel" role="img" aria-label={label}>
      {NUMBERS.map((n) => (
        <span key={n} className={`tb-hole${out.has(n) ? ' is-lit' : ''}${n === last ? ' is-last' : ''}`}>{n}</span>
      ))}
    </div>
  );
}

function Ticket({ grid, index, marks, serial, onTap, say, disabled, hint }) {
  const marked = new Set(marks);
  // The whole row is the tap target: the nearest number to the finger is taken, so blank squares
  // widen their neighbours.
  const tapRow = (e) => {
    if (disabled) return;
    let cell = null;
    if (e.detail === 0) cell = e.target.closest('[data-n]');
    else {
      let best = Infinity;
      for (const el of e.currentTarget.querySelectorAll('[data-n]')) {
        const r = el.getBoundingClientRect();
        const d = Math.abs(e.clientX - (r.left + r.width / 2));
        if (d < best) { best = d; cell = el; }
      }
    }
    if (cell) onTap(index, Number(cell.dataset.n));
  };
  return (
    <div className="tb-ticket rl-mat rl-paper rl-drop">
      <div className="tb-ticket-head" aria-hidden="true">
        <span>{say('housie')}</span>
        <span>{say('ticket', { n: index + 1 })} · {serial}</span>
      </div>
      <div className="tb-grid">
        {grid.map((row, r) => (
          <div key={r} className="tb-row" onClick={tapRow}>
            {row.map((n, c) => (n ? (
              <button
                key={c} type="button" data-n={n} disabled={disabled}
                className={`tb-cell${marked.has(n) ? ' is-marked' : ''}${hint === n && !marked.has(n) ? ' is-called' : ''}`}
                aria-pressed={marked.has(n)}
                aria-label={`${say('number', { n })}${marked.has(n) ? `, ${say('marked')}` : ''}`}
              >
                <span className="tb-num">{n}</span>
                {marked.has(n) && <span className="tb-daub" style={{ '--turn': `${(n * 47) % 360}deg` }} aria-hidden="true" />}
              </button>
            ) : <span key={c} className="tb-cell is-blank" aria-hidden="true" />))}
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Board({ view, me, players, onMove, disabled, deadline }) {
  const lang = useLang();
  const say = (key, vars) => fill(meta.text[key]?.[lang] || meta.text[key]?.en || key, vars || {});
  const root = useRef(null);
  const { side, inline, short } = useLayout(root, view.me?.tickets.length > 1);
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const noteTimer = useRef(null);
  const sound = useGameSound();
  useReal();
  useBackClosable(open && !inline, () => setOpen(false));
  useEffect(() => () => clearTimeout(noteTimer.current), []);

  useViewSound(view, (p, v, play) => {
    if (v.called.length > p.called.length) play('drop');
    if (v.event && v.event.id !== p.event?.id) play(v.event.type === 'win' ? 'goal' : 'foul');
  });

  const seat = view.me;
  const called = view.called;
  const last = view.last;

  // Caller voice: reads each new number aloud (browser speech, nothing downloaded). Follows the effects switch.
  const [voice, setVoice] = useState(readVoice);
  const canSpeak = speechSupported();
  useEffect(() => { if (canSpeak) primeVoices(); return () => stopSpeech(); }, [canSpeak]);
  const spoken = useRef(called.length);
  useEffect(() => {
    if (called.length <= spoken.current) { spoken.current = called.length; return; }
    spoken.current = called.length;
    if (!voice || !canSpeak || isSfxMuted() || !last || view.done) return;
    speak(callLine(last, lang, view.calls), lang === 'hi' ? 'hi' : 'en', { rate: lang === 'hi' ? 0.95 : 1 });
  }, [called.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggleVoice = () => {
    const next = !voice;
    setVoice(next);
    try { localStorage.setItem(VOICE_KEY, next ? 'on' : 'off'); } catch { /* private mode */ }
    if (!next) stopSpeech();
    else if (last && !isSfxMuted()) speak(callLine(last, lang, view.calls), lang === 'hi' ? 'hi' : 'en');
  };

  // Prizes your own marks already complete: the claim key glows and the status says so.
  const readyKeys = !seat || view.done ? [] : PRIZES.filter((key) => {
    const p = view.prizes[key];
    if (!p?.open || p.winners.includes(me) || seat.blocked > 0) return false;
    return seat.tickets.some((t, i) => satisfies(t, key, new Set(seat.marks[i])));
  });
  const readySig = readyKeys.join(',');
  const prevReady = useRef('');
  useEffect(() => {
    const fresh = readyKeys.some((k) => !prevReady.current.split(',').includes(k));
    prevReady.current = readySig;
    if (fresh) { haptic('line'); sound('match'); }
  }, [readySig]); // eslint-disable-line react-hooks/exhaustive-deps
  const secs = useSecondsTo(view.done ? null : deadline);
  const flash = useFlash(view.event);
  const nameOf = (id) => (id === me ? say('you') : players.find((p) => p.id === id)?.name || '');
  const ranked = view.players
    .filter((p) => !p.left)
    .map((p) => ({ id: p.id, pts: view.scores[p.id] || 0 }))
    .sort((a, b) => b.pts - a.pts);
  const leader = ranked[0];

  const tap = (ticket, n) => {
    if (view.autoMark) { setNote(say('autoNote')); return queueNoteClear(); }
    const on = !seat.marks[ticket].includes(n);
    if (on && !called.includes(n)) { setNote(say('notYet', { n })); return queueNoteClear(); }
    sound(on ? 'place' : 'tap');
    if (on) haptic('mark');
    onMove({ t: 'mark', ticket, n, on });
    return undefined;
  };
  function queueNoteClear() {
    clearTimeout(noteTimer.current);
    noteTimer.current = setTimeout(() => setNote(''), 1600);
  }

  const status = note || (readyKeys.length ? say('claimReady', { prize: say(readyKeys[0]) }) : view.lastCall ? say('lastCall') : secs !== null ? say('next', { n: secs }) : '');

  return (
    <div ref={root} className={`tb${side ? ' is-side' : ''}${inline ? ' is-inline' : ''}${short ? ' is-short' : ''}${short && side ? ' is-wide-short' : ''}${seat && seat.tickets.length > 1 ? ' is-two' : ''}`}>
      <div className="tb-left">
        <div className="tb-caller rl-mat rl-felt rl-bevel">
          <svg className="tb-bag" viewBox="0 0 48 52" aria-hidden="true">
            <path className="tb-bag-cloth" d="M17 14 C6 22 3 36 8 45 C12 51 36 51 40 45 C45 36 42 22 31 14 Z" />
            <path className="tb-bag-cloth" d="M17 14 L13 4 L20 8 L24 3 L28 8 L35 4 L31 14 Z" />
            <path d="M17 14 C6 22 3 36 8 45 C12 51 36 51 40 45 C45 36 42 22 31 14 Z" fill="url(#rl-dome)" />
            <path className="tb-bag-tie" d="M15 14 Q24 18 33 14" />
          </svg>
          {last ? <span key={called.length} className="tb-token rl-mat rl-wood-light">{last}</span> : <span className="tb-token is-empty">?</span>}
          <div className="tb-call">
            <p className="tb-line" aria-live="polite">{last ? callLine(last, lang, view.calls) : say('ready')}</p>
            <p className={`tb-status${note || readyKeys.length ? ' is-note' : ''}`}>{status}</p>
            <p className="tb-recent" aria-hidden="true">
              {called.slice(-6, -1).reverse().map((n) => <span key={n}>{n}</span>)}
            </p>
          </div>
          {canSpeak ? (
            <button type="button" className={`tb-voice rl-key${voice ? ' is-on' : ''}`} onClick={toggleVoice}
              aria-pressed={voice} aria-label={voice ? say('voiceOn') : say('voiceOff')} title={voice ? say('voiceOn') : say('voiceOff')}>
              <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" className="tb-voice-body" />
                {voice ? <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" className="tb-voice-wave" /> : <path d="M16 9.5l5 5M21 9.5l-5 5" className="tb-voice-wave" />}
              </svg>
            </button>
          ) : null}
        </div>

        <div className="tb-bar">
          <button type="button" className="tb-info rl-key" onClick={() => setOpen(true)} disabled={inline}>
            <span>{say('you')} <b>{view.scores[me] || 0}</b></span>
            {leader && leader.pts > 0 && leader.id !== me && <span className="tb-lead">{nameOf(leader.id)} <b>{leader.pts}</b></span>}
            <span className="tb-count">{say('players', { n: ranked.length })}</span>
            {!inline && <span className="tb-open">{say('board')} {called.length}/90</span>}
          </button>
        </div>

        <div className="tb-claims">
          {PRIZES.map((key) => {
            const p = view.prizes[key];
            const mine = p.winners.includes(me);
            const gone = !p.open;
            const blocked = seat?.blocked > 0 && !gone && !mine;
            const sub = p.winners.length ? p.winners.map(nameOf).join(', ') : blocked ? say('wait', { n: seat.blocked }) : say('points', { n: p.points });
            return (
              <button
                key={key} type="button"
                className={`tb-claim rl-key${mine ? ' is-mine rl-key-brass' : ''}${gone ? ' is-gone' : ''}${readyKeys.includes(key) ? ' is-ready' : ''}`}
                disabled={disabled || !seat || gone || mine || blocked || !called.length}
                onClick={() => onMove({ t: 'claim', prize: key })}
              >
                <span className="tb-claim-name">{say(key)}</span>
                <span className="tb-claim-sub">{sub}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="tb-right">
        <div className="tb-tickets">
          {seat?.tickets.map((grid, i) => (
            <Ticket
              key={i} grid={grid} index={i} marks={seat.marks[i]} say={say} disabled={disabled}
              hint={view.autoMark ? null : last}
              serial={String((grid.flat().reduce((a, n) => (a * 31 + n) % 9973, 7)) + 10000).slice(1)}
              onTap={tap}
            />
          ))}
        </div>
        {inline && (
          <div className="tb-inline">
            <NumberBoard called={called} last={last} label={say('boardTitle', { n: called.length })} />
            <ol className="tb-scores" aria-label={say('scores')}>
              {ranked.map((r) => <li key={r.id} className={r.id === me ? 'is-me' : ''}><span>{nameOf(r.id)}</span><b>{r.pts}</b></li>)}
            </ol>
          </div>
        )}
      </div>

      {flash && (
        <div key={flash.id} className={`tb-flash rl-mat rl-plaque ${flash.type === 'win' ? 'rl-brass' : 'is-bogey'}`} role="status">
          {say(flash.type === 'win' ? 'won' : 'bogey', { name: nameOf(flash.by), prize: say(flash.prize) })}
        </div>
      )}

      {open && !inline && (
        <div className="tb-sheet" role="dialog" aria-modal="true" aria-label={say('board')} onClick={() => setOpen(false)}>
          <div className="tb-sheet-box" onClick={(e) => e.stopPropagation()}>
            <div className="tb-sheet-head">
              <span>{say('boardTitle', { n: called.length })}</span>
              <button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>{say('close')}</button>
            </div>
            <NumberBoard called={called} last={last} label={say('boardTitle', { n: called.length })} />
            <ol className="tb-scores" aria-label={say('scores')}>
              {ranked.map((r) => <li key={r.id} className={r.id === me ? 'is-me' : ''}><span>{nameOf(r.id)}</span><b>{r.pts}</b></li>)}
            </ol>
          </div>
        </div>
      )}
    </div>
  );
}
