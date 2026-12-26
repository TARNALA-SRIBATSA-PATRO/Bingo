// Pieces shared by the party games' boards (not a game: it has no meta.js, so the hub ignores it).
import { useEffect, useRef, useState } from 'react';
import { useGameSound } from '../../play/feel/sound';
import { useStableBox } from '../../play/stableBox.js';
import './kit.css';

export function say(entry, lang, vars) {
  const s = (entry && (entry[lang] || entry.en)) || '';
  if (!vars) return s;
  const out = s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k])));
  // "आप" filled into a name slot joins the postposition after it: आपका, आपने.
  return lang === 'hi' ? out.replace(/(^|\s)आप (का|के|की|को|ने|से)(?=$|[\s,:।])/g, '$1आप$2') : out;
}

export const COMMON = {
  you: { en: 'You', hi: 'आप' },
  team0: { en: 'Tigers', hi: 'टाइगर' },
  team1: { en: 'Parrots', hi: 'तोते' },
  send: { en: 'Send', hi: 'भेजें' },
  watching: { en: 'You are watching this game.', hi: 'आप यह खेल देख रहे हैं।' },
  seconds: { en: '{s} seconds left', hi: '{s} सेकंड बाकी' },
};

export const namer = (players, me, lang) => {
  const byId = Object.fromEntries(players.map((p) => [p.id, p]));
  return (id) => (id === me ? say(COMMON.you, lang) : byId[id]?.name || '');
};

// Whole seconds left until `deadline` (this device's clock), and a tick in the last five when the
// room shell is not already ticking for this player (it does so on your own turn).
export function useSecs(deadline, { live = true, myTurn = false } = {}) {
  const sound = useGameSound();
  const left = () => (live && deadline ? Math.max(0, Math.ceil((deadline - Date.now()) / 1000)) : null);
  const [secs, setSecs] = useState(left);
  const last = useRef(null);
  useEffect(() => {
    setSecs(left());
    if (!live || !deadline) return undefined;
    const t = setInterval(() => setSecs(left()), 250);
    return () => clearInterval(t);
  }, [deadline, live]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!myTurn && secs !== null && secs >= 1 && secs <= 5 && last.current !== secs) sound(secs === 1 ? 'tickLast' : 'tick');
    last.current = secs;
  }, [secs, myTurn, sound]);
  return secs;
}

// A small sand timer: the top bulb empties into the bottom one.
export function SandTimer({ secs, total, lang }) {
  if (secs === null || secs === undefined) return null;
  const f = Math.max(0, Math.min(1, total ? secs / total : 0));
  return (
    <span className={`pk-timer${secs <= 10 ? ' is-low' : ''}`} role="timer" aria-label={say(COMMON.seconds, lang, { s: secs })}>
      <svg viewBox="0 0 24 32" aria-hidden="true">
        <path className="pk-glass" d="M5 4h14c0 7-5 9-5 12s5 5 5 12H5c0-7 5-9 5-12S5 11 5 4z" />
        <path className="pk-sand" d={`M${7 + (1 - f) * 4} ${6 + (1 - f) * 8}H${17 - (1 - f) * 4}L12 15z`} />
        <path className="pk-sand" d={`M7 27H17L12 ${26 - (1 - f) * 8}z`} />
        {f > 0 && <path className="pk-stream" d="M12 15V26" />}
        <path className="pk-cap" d="M3 3h18M3 29h18" />
      </svg>
      <b>{secs}</b>
    </span>
  );
}

// The two teams side by side: score and seats. `tag` returns a short role word for a player.
export function Teams({ view, me, players, lang, scores, tag, active }) {
  const name = namer(players, me, lang);
  return (
    <div className="pk-teams">
      {[0, 1].map((t) => (
        <section key={t} className={`pk-team t${t}${active === t ? ' is-on' : ''}`}>
          <header>
            <span className="pk-team-name">{say(COMMON[`team${t}`], lang)}</span>
            <b>{scores[t]}</b>
          </header>
          <ul>
            {view.players.filter((id) => view.teams[id] === t).map((id) => (
              <li key={id} className={view.left?.includes(id) ? 'is-left' : ''}>
                <span>{name(id)}</span>
                {tag?.(id) && <em>{tag(id)}</em>}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

export function Entry({ label, onSend, maxLength = 80, button, disabled, children }) {
  const [text, setText] = useState('');
  const submit = (e) => {
    e.preventDefault();
    const t = text.trim();
    if (!t || disabled) return;
    onSend(t);
    setText('');
  };
  return (
    <form className="pk-entry" onSubmit={submit}>
      {children}
      <input className="rl-recess" value={text} onChange={(e) => setText(e.target.value)} maxLength={maxLength} placeholder={label}
        aria-label={label} enterKeyHint="send" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} />
      <button type="submit" className="rl-key rl-key-brass pk-btn" disabled={disabled || !text.trim()}>{button}</button>
    </form>
  );
}

export function Btn({ brass, className = '', ...props }) {
  return <button type="button" className={`rl-key pk-btn${brass ? ' rl-key-brass' : ''} ${className}`} {...props} />;
}

// Keeps the newest line of a small message list in view.
export function useStick(dep) {
  const ref = useRef(null);
  useEffect(() => { if (ref.current) ref.current.scrollTop = ref.current.scrollHeight; }, [dep]);
  return ref;
}

// A box that keeps its tallest height until `reset` changes (or the window is resized), so the
// table and feed around it do not jump as buttons, cards and notes come and go.
export function useSteady(reset) {
  const ref = useRef(null);
  useStableBox(ref, reset);
  return ref;
}
