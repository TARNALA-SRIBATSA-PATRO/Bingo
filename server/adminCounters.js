// Small in-memory counters for the admin dashboard (System and Moderation sections): chat abuse
// filter hits and rate-limit refusals. Since the last restart and per IST day (last 7 days).
// Nothing here is persisted; a restart starts from zero, and the dashboard says so.
const startedAt = Date.now();
const total = new Map();
const days = new Map(); // day -> Map(name -> n)

function istDay(t = Date.now()) {
  return new Date(t + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
}

export function bumpCounter(name) {
  try {
    const key = String(name).slice(0, 40);
    total.set(key, (total.get(key) || 0) + 1);
    const d = istDay();
    if (!days.has(d)) {
      days.set(d, new Map());
      const keys = [...days.keys()].sort();
      while (keys.length > 7) days.delete(keys.shift());
    }
    const m = days.get(d);
    m.set(key, (m.get(key) || 0) + 1);
  } catch {}
}

export function countersReport() {
  return {
    since: startedAt,
    total: Object.fromEntries(total),
    today: Object.fromEntries(days.get(istDay()) || new Map())
  };
}
