// The score breakdown on a card game's end sheet: one row per hand, folded until asked for.
import { useEffect } from 'react';
import { setResultLog } from '../../play/resultLog.js';
const TXT = {
  title: { en: 'Hand by hand', hi: 'हर हाथ का हिसाब' },
  hand: { en: 'Hand', hi: 'हाथ' },
};
const say = (e, lang) => e[lang] || e.en;

// cols: [label]; rows: [[cell]] in hand order. The table drawn on the board also publishes itself
// to the end-of-game sheet (play/resultLog.js); the sheet's own copy passes publish={false}.
export default function RoundLog({ lang, cols, rows, publish = true, className = '' }) {
  const key = JSON.stringify([cols, rows]);
  useEffect(() => {
    if (!publish) return undefined;
    const [c, r] = JSON.parse(key);
    setResultLog(r.length ? { cols: c, rows: r } : null);
    return () => setResultLog(null);
  }, [key, publish]);
  if (!rows.length) return null;
  return (
    <details className={`cf-log${className ? ' ' + className : ''}`}>
      <summary>{say(TXT.title, lang)}</summary>
      <table>
        <thead><tr><th>{say(TXT.hand, lang)}</th>{cols.map((c, i) => <th key={i}>{c}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}><th>{i + 1}</th>{r.map((x, k) => <td key={k}>{x}</td>)}</tr>)}</tbody>
      </table>
    </details>
  );
}
