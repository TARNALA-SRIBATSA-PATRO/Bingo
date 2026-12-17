import { MODES, PATTERNS, settingsFor, patternIndexSet, modeName, modeDesc, patternName } from '../utils/gameModes';
import { useT } from '../i18n';
import './ModePicker.css';

// Compact game mode picker: four segments, a one-line description, and pattern chips with a small
// preview in Pattern mode. Used in the Make room form and by the host on the setup screen.
export default function ModePicker({ value, onChange, disabled = false, label: labelProp, idPrefix = 'mode' }) {
  const t = useT();
  const label = labelProp || t('modePicker.label');
  const current = MODES.find(m => m.id === value?.mode) || MODES[0];
  const preview = patternIndexSet(value || {});
  return (
    <div className="mode-picker" role="group" aria-labelledby={`${idPrefix}-label`}>
      <div className="mode-picker-head">
        <span id={`${idPrefix}-label`} className="mode-picker-label">{label}</span>
      </div>
      <div className="mode-seg" role="radiogroup" aria-label={label}>
        {MODES.map(m => (
          <button
            key={m.id}
            type="button"
            role="radio"
            aria-checked={current.id === m.id}
            className={`mode-seg-btn ${current.id === m.id ? 'active' : ''}`}
            disabled={disabled}
            onClick={() => onChange(settingsFor(m.id, value?.pattern))}
          >
            {modeName(m.id)}
          </button>
        ))}
      </div>
      <p className="mode-picker-desc">{modeDesc(current.id)}</p>
      {current.id === 'pattern' && (
        <div className="pattern-row">
          <div className="pattern-chips" role="radiogroup" aria-label={t('modePicker.pattern')}>
            {PATTERNS.map(p => (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={value?.pattern === p.id}
                className={`pattern-chip ${value?.pattern === p.id ? 'active' : ''}`}
                disabled={disabled}
                onClick={() => onChange(settingsFor('pattern', p.id))}
              >
                {patternName(p.id)}
              </button>
            ))}
          </div>
          <span className="pattern-preview" aria-hidden="true">
            {Array.from({ length: 25 }, (_, i) => <i key={i} className={preview.has(i) ? 'on' : ''} />)}
          </span>
        </div>
      )}
    </div>
  );
}
