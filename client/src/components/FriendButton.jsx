import { useState } from 'react';
import { useSocket } from '../context/SocketContext';
import { FRIENDS_CHANGED_EVENT } from '../utils/friends';

// Split from FriendsPanel.jsx so the room screens can offer Add friend without loading the panel
// (which loads on demand).
export function emitAck(socket, event, payload, timeoutMs = 8000) {
  return new Promise((resolve) => {
    if (!socket || !socket.connected) {
      resolve({ success: false, error: 'Not connected. Try again in a moment.' });
      return;
    }
    let done = false;
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      resolve({ success: false, error: 'The server did not answer. Try again.' });
    }, timeoutMs);
    socket.emit(event, payload, (res) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(res || { success: false, error: 'No answer.' });
    });
  });
}

// Add friend for someone in a multiplayer room with you (by their seat id in that room).
export function AddFriendButton({ roomId, playerId, className = '' }) {
  const { socket } = useSocket() || {};
  const [state, setState] = useState('idle'); // idle | busy | sent | friends | error
  const [error, setError] = useState('');
  if (!roomId || !playerId || String(playerId).startsWith('bot')) return null;
  const add = async () => {
    setState('busy');
    const res = await emitAck(socket, 'friends:requestFromRoom', { roomId, playerId });
    if (!res.success) { setState('error'); setError(res.error || 'Could not send the request.'); return; }
    setState(res.accepted || res.already ? 'friends' : 'sent');
    try { window.dispatchEvent(new Event(FRIENDS_CHANGED_EVENT)); } catch {}
  };
  if (state === 'sent') return <span className={`friend-add-note ${className}`}>Requested</span>;
  if (state === 'friends') return <span className={`friend-add-note ok ${className}`}>Friends</span>;
  return (
    <button
      type="button"
      className={`btn btn-outline btn-sm friend-add-btn ${className}`}
      onClick={add}
      disabled={state === 'busy'}
      title={state === 'error' ? error : 'Send a friend request'}
    >
      {state === 'error' ? 'Try again' : 'Add friend'}
    </button>
  );
}

