import { useEffect, useRef, useState } from 'react';
import useModalA11y from '../hooks/useModalA11y';
import { useStats, resetStats, modeLabel } from '../utils/stats';
import { useSetting } from '../utils/settings';
import { CARD_THEMES, isThemeUnlocked, isThemeListed, activeCardTheme, setCardTheme, themeWins, themeLockText } from '../utils/cardTheme';
import { useSeasonalEvent } from '../utils/seasonalEvent';
import ProgressSections from './ProgressSections';
import ProfileRanked from './ProfileRanked';
import { getPersistentPlayerNameSync } from '../utils/storageUtils';
import { useT, tOr } from '../i18n';
import './ProfileSheet.css';

// Labels: profile.view.<key> and profile.result.<result> in i18n/en.js.
const VIEWS = [{ key: 'all' }, { key: 'bot' }, { key: 'multiplayer' }];
const RESULT_TAG = { win: 'tag-ok', loss: 'tag-bad', draw: 'tag-info', left: '' };

function fmtDate(at, lang) {
  try {
    return new Date(at).toLocaleDateString(lang === 'hi' ? 'hi-IN' : undefined, { day: 'numeric', month: 'short' });
  } catch {
    return '';
  }
}

// Profile: device-local stats, the last ten results and the card theme picker.
export default function ProfileSheet({ isOpen, onClose }) {
  const panelRef = useRef(null);
  const t = useT();
  const [lang] = useSetting('lang');
  useModalA11y(panelRef, onClose, isOpen);
  const stats = useStats();
  const [view, setView] = useState('all');
  const [confirmReset, setConfirmReset] = useState(false);
  useSetting('cardTheme'); // re-render when the theme changes
  useSeasonalEvent(); // and when a festival event (its free theme, its goal) changes
  useEffect(() => { if (!isOpen) setConfirmReset(false); }, [isOpen]);

  if (!isOpen) return null;

  const s = stats[view];
  const totalWins = themeWins(); // wins plus the play streak bonus
  const active = activeCardTheme();
  const recent = view === 'all'
    ? stats.recent
    : stats.recent.filter(r => (view === 'bot') === r.mode.startsWith('bot'));
  let name = '';
  try { name = getPersistentPlayerNameSync() || ''; } catch {}

  const tiles = [
    { label: t('profile.played'), value: s.played },
    { label: t('profile.wins'), value: s.wins },
    { label: t('profile.winRate'), value: s.played ? `${s.winRate}%` : '--' },
    { label: t('profile.streak'), value: s.currentStreak },
    { label: t('profile.bestStreak'), value: s.bestStreak },
    { label: t('profile.fewestCalls'), value: s.fastestWin || '--' }
  ];

  return (
    <div className="modal-overlay profile-overlay" onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="profile-title">
      <div ref={panelRef} className="modal-content profile-sheet" onClick={e => e.stopPropagation()}>
        <div className="profile-head">
          <div className="profile-head-text">
            <h3 id="profile-title">{t('profile.title')}</h3>
            <span className="profile-sub">{name ? t('profile.subName', { name }) : t('profile.sub')}</span>
          </div>
          <button className="icon-btn sm plain" onClick={onClose} type="button" aria-label={t('common.close')} title={t('common.close')}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <div className="profile-body">
          <div className="profile-views" role="tablist" aria-label={t('profile.whichGames')}>
            {VIEWS.map(v => (
              <button
                key={v.key}
                type="button"
                role="tab"
                aria-selected={view === v.key}
                className={`profile-view ${view === v.key ? 'active' : ''}`}
                onClick={() => setView(v.key)}
              >
                {t(`profile.view.${v.key}`)}
              </button>
            ))}
          </div>

          <div className="profile-tiles">
            {tiles.map(tile => (
              <div key={tile.label} className="profile-tile">
                <span className="profile-tile-value">{tile.value}</span>
                <span className="profile-tile-label">{tile.label}</span>
              </div>
            ))}
          </div>

          <ProgressSections />

          <ProfileRanked onClose={onClose} />

          <section className="profile-section" aria-labelledby="profile-recent">
            <h4 id="profile-recent" className="eyebrow">{t('profile.lastResults')}</h4>
            {recent.length === 0 ? (
              <p className="profile-empty">{t('profile.noResults')}</p>
            ) : (
              <ul className="profile-recent">
                {recent.map((r, i) => (
                  <li key={`${r.at}-${i}`}>
                    <span className={`tag ${RESULT_TAG[r.result] || ''}`}>{t(`profile.result.${r.result}`)}</span>
                    <span className="profile-recent-mode">{modeLabel(r.mode)}</span>
                    <span className="profile-recent-meta">
                      {r.result === 'win' && r.calls ? t('profile.callsDot', { count: r.calls }) : ''}{fmtDate(r.at, lang)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="profile-section" aria-labelledby="profile-appearance">
            <h4 id="profile-appearance" className="eyebrow">{t('profile.cardTheme')}</h4>
            <div className="profile-themes" role="radiogroup" aria-label={t('profile.cardTheme')}>
              {CARD_THEMES.filter(isThemeListed).map(th => {
                const unlocked = isThemeUnlocked(th, totalWins);
                const on = active === th.id;
                return (
                  <button
                    key={th.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    aria-disabled={!unlocked}
                    className={`profile-theme ${on ? 'active' : ''} ${unlocked ? '' : 'locked'}`}
                    onClick={() => { if (unlocked) setCardTheme(th.id); }}
                  >
                    <span className={`ct-swatch ${th.id}`} aria-hidden="true">
                      {[0, 1, 2, 3, 4, 5].map(i => <span key={i} className={i === 1 || i === 3 ? 'on' : ''} />)}
                    </span>
                    <span className="profile-theme-text">
                      <span className="profile-theme-name">{tOr(`theme.${th.id}`, th.label)}</span>
                      <small>
                        {unlocked
                          ? (th.festival ? th.desc : tOr(`themeDesc.${th.id}`, th.desc))
                          : themeLockText(th, totalWins)}
                      </small>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="profile-section profile-reset">
            {confirmReset ? (
              <div className="profile-confirm" role="alert">
                <span>{t('profile.resetConfirm')}</span>
                <div className="profile-confirm-actions">
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => setConfirmReset(false)}>{t('common.cancel')}</button>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={() => { resetStats(); setConfirmReset(false); }}
                  >
                    {t('profile.reset')}
                  </button>
                </div>
              </div>
            ) : (
              <button type="button" className="btn btn-sm btn-ghost" disabled={stats.all.played === 0} onClick={() => setConfirmReset(true)}>
                {t('profile.reset')}
              </button>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
