// Home screen: level, daily challenge, today's goals and, unfolded, the avatar frames.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLang, useT } from '../i18n';
import PlayerAvatar from '../play/feel/PlayerAvatar';
import { gameName } from '../play/catalog';
import { useGame } from '../context/GameContext';
import { FRAMES, GOAL_XP, dailyPlan, istDay, levelOf, goalsFor, streakOf } from '../../../games/progressRules.js';
import { useProgress, chosenFrame, chooseFrame } from './store';
import { dailyPath, solvedHere } from './daily';
import { text, frameName, levelTitle, goalText } from './text';
import './ProgressCard.css';

export default function ProgressCard() {
  const lang = useLang();
  const t = useT();
  const navigate = useNavigate();
  const { playerName } = useGame();
  const saved = useProgress();
  const [frame, setFrame] = useState(chosenFrame);
  const [open, setOpen] = useState(false);
  const day = istDay();
  // Yesterday's copy keeps the level; goals start fresh.
  const p = saved || { ...levelOf(0), goals: [], streak: streakOf([], day), solved: [], dailyStreak: 0, day };
  const goals = p.day === day && p.goals.length ? p.goals : goalsFor(day).map(g => ({ ...g, progress: 0 }));
  const solved = p.solved.includes(day) || solvedHere() === day;
  const game = gameName(dailyPlan(day).gameId, lang, t);
  const name = playerName || t('room.you');
  const owned = FRAMES.filter(f => f.level <= p.level);
  const shown = owned.some(f => f.id === frame) ? frame : 'plain';

  return (
    <section className="pg-card" aria-label={text('title')}>
      <button type="button" className="pg-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className={`pg-frame pg-frame-${shown}`}><PlayerAvatar name={name} color={0} size={36} /></span>
        <span className="pg-who">
          <strong>{text('level', { level: p.level })} · {levelTitle(p.level)}</strong>
          <span className="pg-bar"><span style={{ width: `${p.need ? Math.round((100 * p.into) / p.need) : 100}%` }} /></span>
          <small>{p.need ? text('xp', { into: p.into, need: p.need }) : text('maxed')} · {text('streak', { n: p.streak.current })}</small>
        </span>
        <span className={`pg-chevron${open ? ' open' : ''}`} aria-hidden="true" />
      </button>

      <div className="pg-daily">
        <span className="pg-daily-text">
          <strong>{text('daily', { game })}</strong>
          <small>{solved ? text('dailyStreak', { n: p.dailyStreak || 1 }) : text('dailyNote')}</small>
        </span>
        <button type="button" className={`btn btn-sm ${solved ? 'btn-secondary' : 'btn-primary'}`} disabled={solved} onClick={() => navigate(dailyPath(day))}>
          {solved ? text('dailyDone') : text('dailyPlay')}
        </button>
      </div>

      <div className="pg-goals-head">
        <span className="eyebrow">{text('goals')}</span>
        <small>{text('reward', { xp: GOAL_XP })}</small>
      </div>
      <ul className="pg-goals">
        {goals.map((g, i) => (
          <li key={i} className={g.progress >= g.n ? 'done' : ''}>
            <span>{goalText(g)}</span>
            <b>{g.progress >= g.n ? text('done') : `${g.progress}/${g.n}`}</b>
          </li>
        ))}
      </ul>

      {open && (
        <>
          <p className="pg-note">{p.streak.graceReady ? text('grace') : text('noGrace')}</p>
          <span className="eyebrow">{text('frames')}</span>
          <ul className="pg-frames">
            {FRAMES.map(f => (
              <li key={f.id}>
                <button type="button" disabled={f.level > p.level} aria-pressed={shown === f.id} onClick={() => { chooseFrame(f.id); setFrame(f.id); }}>
                  <span className={`pg-frame pg-frame-${f.id}`}><PlayerAvatar name={name} color={0} size={32} /></span>
                  <span>{frameName(f.id)}</span>
                  {f.level > p.level && <small>{text('locked', { level: f.level })}</small>}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
