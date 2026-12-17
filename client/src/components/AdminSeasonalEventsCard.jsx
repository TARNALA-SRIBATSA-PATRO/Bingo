import { useCallback, useEffect, useState } from 'react';

// Admin: seasonal festival events (server/seasonalEvents.js). Read-only list of the plans the
// server made by itself, a global on/off switch and "Re-plan" for an upcoming event. Nothing here
// is needed for events to run. Uses the dashboard's own card classes (pages/AdminDashboard.css).
const PHASE_CHIP = { active: 'playing', upcoming: 'active', past: 'finished' };
const GOAL_UNIT = { wins: 'wins', rounds: 'rounds', lines: 'lines', fastWin: 'fast wins' };

function fmtDay(str) {
  try {
    return new Date(`${str}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  } catch {
    return str;
  }
}

function modeText(m) {
  if (!m) return '';
  const label = m.mode.charAt(0).toUpperCase() + m.mode.slice(1);
  return m.mode === 'pattern' && m.pattern ? `${label} (${m.pattern})` : label;
}

export default function AdminSeasonalEventsCard({ token, onUnauthorized }) {
  const [data, setData] = useState(null);
  const [status, setStatus] = useState('loading');
  const [busy, setBusy] = useState('');
  const [feedback, setFeedback] = useState(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/seasonal-events', { headers: { 'x-admin-token': token } });
      if (res.status === 401) { onUnauthorized?.(); return; }
      const json = await res.json();
      if (!json?.success) throw new Error('bad');
      setData(json);
      setStatus('ok');
    } catch {
      setStatus(s => (s === 'loading' ? 'unavailable' : 'stale'));
    }
  }, [token, onUnauthorized]);
  useEffect(() => { load(); }, [load]);

  const post = async (url, body, what) => {
    setBusy(what);
    setFeedback(null);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-token': token },
        body: JSON.stringify(body || {})
      });
      if (res.status === 401) { onUnauthorized?.(); return; }
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) { setFeedback({ type: 'error', text: json?.error || 'That did not work.' }); return; }
      setData(json);
      if (json.message) setFeedback({ type: 'error', text: json.message });
      else if (json.plan) setFeedback({ type: 'success', text: `New plan: ${json.plan.name} (${json.plan.source === 'gemini' ? 'Gemini' : 'template'}).` });
    } catch {
      setFeedback({ type: 'error', text: 'Network error.' });
    } finally {
      setBusy('');
    }
  };

  const enabled = data ? data.enabled : true;
  const plans = data?.plans || [];
  const next = data?.next || [];

  return (
    <div className="admin-chart-card admin-ops-card" id="seasonal-events">
      <div className="admin-chart-header admin-ops-header">
        <div style={{ minWidth: 0 }}>
          <h3 style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <span>Seasonal events</span>
            {data?.current && <span className="admin-peak-chip">live</span>}
          </h3>
          <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: '#94a3b8' }}>
            Planned automatically about 14 days before each festival, by Gemini when a key is set, otherwise from a built-in template. No action needed.
          </p>
        </div>
        <div className="admin-ops-header-right">
          <span className={`admin-ops-stamp ${status === 'stale' ? 'stale' : ''}`}>
            {status === 'loading' ? 'Loading' : status === 'unavailable' ? 'Not available yet' : status === 'stale' ? 'Could not refresh' : `Today ${data?.today || ''}`}
          </span>
          <button
            type="button"
            className={`admin-icon-btn admin-ops-btn ${enabled ? 'admin-danger' : 'admin-ops-btn-primary'}`}
            disabled={Boolean(busy) || !data}
            onClick={() => post('/api/admin/seasonal-events/enabled', { enabled: !enabled }, 'toggle')}
          >
            {enabled ? 'Turn off' : 'Turn on'}
          </button>
          <button type="button" className="admin-icon-btn admin-ops-btn" disabled={Boolean(busy)} onClick={load}>Refresh</button>
        </div>
      </div>

      {data && (
        <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap', fontSize: '0.78rem', color: '#94a3b8', marginBottom: '10px' }}>
          <span>Events: <strong style={{ color: enabled ? '#4ade80' : '#f87171' }}>{enabled ? 'on' : 'off'}</strong></span>
          <span>Gemini key: {data.hasKey ? 'set' : 'not set (templates)'}</span>
          <span>Gemini calls this year: {data.callsThisYear} (max {data.maxCallsPerPlan} per festival)</span>
          {data.backingOff && <span style={{ color: '#fbbf24' }}>Gemini cooling down after a failed call</span>}
        </div>
      )}

      {status !== 'ok' && !data ? (
        <div className="admin-ops-empty">{status === 'loading' ? 'Loading...' : 'Not available yet'}</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {plans.length === 0 && <div className="admin-ops-empty">No plans yet. The next festival is planned on its own.</div>}
          {plans.slice(0, 12).map(p => (
            <div key={p.key} style={{ display: 'flex', gap: '10px', alignItems: 'flex-start', padding: '8px 10px', border: '1px solid #1e293b', borderRadius: '8px' }}>
              <div style={{ flex: 1, minWidth: 0, fontSize: '0.85rem', color: '#e2e8f0' }}>
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                  <span className={`admin-metric-chip ${PHASE_CHIP[p.phase] || ''}`}>{p.phase}</span>
                  <strong>{p.name}</strong>
                  <span style={{ color: '#94a3b8' }}>{p.festivalName}, {fmtDay(p.startDate)} to {fmtDay(p.endDate)}</span>
                </div>
                <div style={{ fontSize: '0.78rem', color: '#94a3b8', marginTop: '4px', overflowWrap: 'anywhere' }}>
                  {modeText(p.mode)} · goal {p.goal.target} {GOAL_UNIT[p.goal.type]}{p.goal.maxCalls ? ` in ${p.goal.maxCalls} calls` : ''} · theme {p.themeId} · {p.source === 'gemini' ? 'Gemini' : 'template'}{p.geminiCalls ? `, ${p.geminiCalls} call${p.geminiCalls === 1 ? '' : 's'}` : ''}{p.pushedAt ? ' · start notice sent' : ''}
                </div>
                <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: '2px', overflowWrap: 'anywhere' }}>{p.copy?.banner}</div>
                {p.source === 'template' && p.notes?.length > 0 && (
                  <div style={{ fontSize: '0.72rem', color: '#fbbf24', marginTop: '2px', overflowWrap: 'anywhere' }}>Why template: {p.notes.join(' ')}</div>
                )}
              </div>
              {p.canReplan && (
                <button
                  type="button"
                  className="admin-icon-btn admin-ops-btn"
                  disabled={Boolean(busy)}
                  onClick={() => post(`/api/admin/seasonal-events/${encodeURIComponent(p.key)}/replan`, {}, p.key)}
                >
                  {busy === p.key ? 'Planning' : 'Re-plan'}
                </button>
              )}
            </div>
          ))}
          {next.length > 0 && (
            <div style={{ fontSize: '0.78rem', color: '#94a3b8', marginTop: '4px' }}>
              Next: {next.map(n => `${n.festivalName} ${fmtDay(n.festivalDate)} (plans ${fmtDay(n.plansOn)})`).join(', ')}
            </div>
          )}
        </div>
      )}
      {feedback && <div className={`admin-push-status ${feedback.type}`} style={{ marginTop: '10px' }}>{feedback.text}</div>}
    </div>
  );
}
