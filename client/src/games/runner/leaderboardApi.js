// Weekly distance board for the runner games (server: games/runner/leaderboard.js).
// `socket` comes from useSocket() in the calling component.
import { socketCall } from '../../play/socketCall';

export async function fetchBoard({ socket, game, scope = 'all' } = {}) {
  try {
    const res = await socketCall(socket, 'runner:board', { game, scope });
    if (!res.success || !Array.isArray(res.rows)) return { ok: false };
    return { ok: true, week: res.week, rows: res.rows, mine: res.mine || null };
  } catch {
    return { ok: false };
  }
}
