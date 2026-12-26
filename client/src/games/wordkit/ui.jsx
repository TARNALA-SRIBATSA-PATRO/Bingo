// Shared pieces of the word game boards: the on-screen keyboard, the player strip and the clock.
import { useState } from 'react';
import { useGameSound } from '../../play/feel/sound';
import { haptic } from '../../utils/haptics.js';
import { useReal } from '../../play/real';
import { MATRAS, SIGNS, VOWELS, CONSONANTS, show, clockText } from './kit.js';
import './wordkit.css';

const QWERTY = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
export const KEY_TEXT = {
  en: { enter: 'Enter', del: 'Delete', signs: 'Matra', letters: 'Back' },
  hi: { enter: 'भेजें', del: 'मिटाएँ', signs: 'मात्रा', letters: 'व्यंजन' },
};

const BackIcon = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M9 5h11v14H9l-6-7zM12 9l5 6M17 9l-5 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
);

// marks: { letter: 'hit' | 'near' | 'part' | 'miss' }. ui: the app language (button words).
export function Keyboard({ lang, ui = 'en', onKey, onBack, onEnter, disabled, marks = {}, enterLabel }) {
  const sound = useGameSound();
  const [signs, setSigns] = useState(false);
  const t = KEY_TEXT[ui] || KEY_TEXT.en;
  const press = (ch) => { sound('tap'); haptic('move'); onKey(ch); if (lang === 'hi' && signs && (MATRAS.includes(ch) || SIGNS.includes(ch))) setSigns(false); };
  const key = (ch, label = show(ch, lang)) => (
    <button key={ch} type="button" className={`wk-key${marks[ch] ? ` is-${marks[ch]}` : ''}`} disabled={disabled} onClick={() => press(ch)}>{label}</button>
  );
  const del = <button key="del" type="button" className="wk-key wk-key-wide" disabled={disabled} onClick={() => { sound('tap'); haptic('move'); onBack(); }} aria-label={t.del}><BackIcon /></button>;
  const enter = onEnter && <button key="enter" type="button" className="wk-key wk-key-wide wk-key-go" disabled={disabled} onClick={onEnter}>{enterLabel || t.enter}</button>;

  if (lang !== 'hi') {
    return (
      <div className="wk-kb is-en" lang="en">
        {QWERTY.map((row, i) => (
          <div key={row} className="wk-row">
            {i === 2 && enter}
            {[...row].map((c) => key(c))}
            {i === 2 && del}
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="wk-kb is-hi" lang="hi">
      <div className="wk-grid">
        {signs
          ? [...MATRAS.map((m) => key(m, `\u25CC${m}`)), ...SIGNS.map((m) => key(m, `\u25CC${m}`)), ...VOWELS.map((v) => key(v))]
          : CONSONANTS.map((c) => key(c))}
        <button type="button" className="wk-key wk-key-alt" disabled={disabled} aria-pressed={signs} aria-label={signs ? t.letters : t.signs} onClick={() => { sound('tap'); setSigns((v) => !v); }}>
          {signs ? 'क' : '\u25CC\u093E'}
        </button>
        {del}
        {enter}
      </div>
    </div>
  );
}

// items: [{ id, name, color, sub, on, out }]
export function Players({ items }) {
  if (items.length < 2) return null;
  return (
    <div className="wk-players" role="list">
      {items.map((p) => (
        <div key={p.id} role="listitem" className={`wk-chip${p.on ? ' on' : ''}${p.out ? ' out' : ''}`} style={{ '--pc': p.color || 'var(--brass)' }}>
          <span className="wk-chip-name">{p.name}</span>
          <span className="wk-chip-sub">{p.sub}</span>
        </div>
      ))}
    </div>
  );
}

export function Clock({ secs, label }) {
  return <span className={`wk-clock${secs <= 10 ? ' urgent' : ''}`} role="timer" aria-label={label}>{clockText(secs)}</span>;
}

export function useWordBoard() {
  useReal();
}

// A word the board refuses: a low note and a short buzz (the message and shake are the board's).
export function useReject() {
  const sound = useGameSound();
  return () => { sound('miss'); haptic('alert'); };
}
