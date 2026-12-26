// Pieces of the Friends panel that come from server/social.js and the richer presence in
// server/friends.js: where a friend is (and Join / Watch), the head-to-head record, players from
// recent online games, and the "appear offline" switch.
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { emitAck } from '../components/FriendButton';
import { gameName } from '../play/catalog';
import { useT, useLang, tServer } from '../i18n';
import { useS, agoText } from './strings';
import './social.css';

const gameUrl = (room) => (room.gameId === 'bingo'
  ? `/lobby?room=${encodeURIComponent(room.code)}`
  : `/play/${encodeURIComponent(room.gameId)}/room/${encodeURIComponent(room.code)}`);

export const watchUrl = (room) => (room.gameId === 'bingo'
  ? `/lobby?room=${encodeURIComponent(room.code)}` // Bingo offers watching a running round itself
  : `/play/${encodeURIComponent(room.gameId)}/room/${encodeURIComponent(room.code)}?watch=1`);

function useGameName() {
  const t = useT();
  const lang = useLang();
  return useCallback((id) => (id === 'bingo' ? 'Bingo' : gameName(id, lang, t)), [lang, t]);
}

// "Playing Ludo" / "In a Ludo room", or null when the friend is not in a room we can name.
export function useWhereText() {
  const s = useS();
  const name = useGameName();
  return useCallback((f) => {
    if (!f?.room) return null;
    return f.status === 'in-game' ? s('playing', { game: name(f.room.gameId) }) : s('inRoom', { game: name(f.room.gameId) });
  }, [s, name]);
}

// Join a friend's open room, or watch their game.
export function FriendRoomActions({ friend, onGo }) {
  const s = useS();
  const navigate = useNavigate();
  const room = friend?.room;
  if (!room) return null;
  const go = (url) => { onGo?.(); navigate(url); };
  if (room.joinable) {
    return <button type="button" className="btn btn-primary btn-sm social-btn" onClick={() => go(gameUrl(room))}>{s('join')}</button>;
  }
  if (room.watchable) {
    return <button type="button" className="btn btn-outline btn-sm social-btn" onClick={() => go(watchUrl(room))}>{s('watch')}</button>;
  }
  return null;
}

// Head-to-head with one friend, per game, newest first.
export function HeadToHead({ socket, friend }) {
  const s = useS();
  const name = useGameName();
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true; // mounted per friend, so the first render is already empty
    emitAck(socket, 'social:h2h', { friendId: friend.id }).then((res) => {
      if (!alive) return;
      if (res?.success) setData(res); else setFailed(true);
    });
    return () => { alive = false; };
  }, [socket, friend.id]);

  return (
    <div className="social-h2h" aria-live="polite">
      <p className="social-h2h-title">{s('recordTitle', { name: friend.name })}</p>
      {!data && !failed && <p className="social-muted">{s('recordLoading')}</p>}
      {failed && <p className="social-muted">{s('recordFail')}</p>}
      {data && data.games.length === 0 && <p className="social-muted">{s('recordNone')}</p>}
      {data && data.games.length > 0 && (
        <>
          <p className="social-h2h-total">{s('recordTotal', { w: data.total.wins, l: data.total.losses, d: data.total.draws })}</p>
          <ul className="social-h2h-list">
            {data.games.map(g => (
              <li key={g.gameId}>
                <span className="social-h2h-game">{name(g.gameId)}</span>
                <span className="social-h2h-score" aria-label={s('recordTotal', { w: g.wins, l: g.losses, d: g.draws })}>
                  <span className="is-win">{g.wins}</span>-<span className="is-loss">{g.losses}</span>-<span>{g.draws}</span>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

// People from your recent online games (any game), from the server. Friends are marked.
export function ServerRecent({ socket, onChanged, onCount }) {
  const s = useS();
  const name = useGameName();
  const [list, setList] = useState(null);
  const [note, setNote] = useState({});
  const [busy, setBusy] = useState({});

  useEffect(() => {
    let alive = true;
    emitAck(socket, 'social:recent', {}).then((res) => {
      if (!alive) return;
      const got = res?.success ? res.recent : [];
      setList(got);
      onCount?.(got.length);
    });
    return () => { alive = false; };
  }, [socket]); // eslint-disable-line react-hooks/exhaustive-deps

  const add = async (r) => {
    setBusy(b => ({ ...b, [r.id]: true }));
    const res = await emitAck(socket, 'social:addRecent', { id: r.id });
    setBusy(b => ({ ...b, [r.id]: false }));
    setNote(n => ({ ...n, [r.id]: res?.success ? (res.accepted || res.already ? s('isFriend') : s('requested')) : (res?.error ? tServer(res.error) : s('addFail')) }));
    if (res?.success) onChanged?.();
  };

  if (!list || list.length === 0) return null;
  return (
    <>
      <h3 className="friends-eyebrow">{s('recentServer')}</h3>
      <ul className="friends-list">
        {list.map(r => (
          <li key={r.id} className="friends-row">
            <span className="friends-who">
              <span className="friends-name">{r.name}</span>
              <small>{s('recentAgo', { game: name(r.gameId), when: agoText(s, r.at) })}</small>
            </span>
            <span className="friends-actions">
              {r.friend ? <span className="friend-add-note ok">{s('isFriend')}</span>
                : note[r.id] ? <span className="friend-add-note">{note[r.id]}</span>
                  : <button type="button" className="btn btn-outline btn-sm social-btn" disabled={busy[r.id]} onClick={() => add(r)}>{s('addFriend')}</button>}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

// "Appear offline": friends see you as offline and cannot see or join your room.
export function AppearOffline({ socket, value, onChange }) {
  const s = useS();
  const [busy, setBusy] = useState(false);
  const toggle = async (e) => {
    const want = e.target.checked;
    setBusy(true);
    const res = await emitAck(socket, 'presence:invisible', { invisible: want });
    setBusy(false);
    if (res?.success) onChange?.(Boolean(res.invisible));
  };
  return (
    <label className="social-switch">
      <span className="social-switch-text">
        <span>{s('appearOffline')}</span>
        <small>{s('appearOfflineHint')}</small>
      </span>
      <input type="checkbox" role="switch" checked={Boolean(value)} disabled={busy} onChange={toggle} />
    </label>
  );
}
