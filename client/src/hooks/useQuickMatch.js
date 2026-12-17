import { useCallback, useEffect, useRef, useState } from 'react';
import { useSocket } from '../context/SocketContext';
import { useGame } from '../context/GameContext';
import { getDeviceId } from '../utils/identity';
import { QUICK_MATCH_FALLBACK_MS, makeQuickMatchOpponent, claimQuickMatch } from '../utils/quickMatch';
import useBackClosable from './useBackClosable';

// Quick match from the lobby. Joins the server queue (server/matchmaking.js) and waits for
// match:found, which seats this player in a normal room. If nobody turns up within
// QUICK_MATCH_FALLBACK_MS, or the device is offline, a computer opponent under a person's name
// takes the seat instead (GameContext startBotGame with quickMatch). Everything is socket events;
// nothing polls. Back cancels the search.
//
// Before the computer opponent takes over, the search is cancelled on the server and the answer
// awaited: the server sends match:found before that answer, so a match made at the last moment
// is taken instead of being left as an empty seat. A match:found this hook does not take is
// handed back by GameContext.
//
// Returns { searching, elapsed, waiting, error, start(name), cancel() }.
export default function useQuickMatch() {
  const { socket } = useSocket() || {};
  const { acceptMatch, startBotGame } = useGame();
  const [searching, setSearching] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [waiting, setWaiting] = useState(0);
  const [error, setError] = useState('');
  // The search in progress: { name, startedAt } or null. Socket handlers read it through the ref.
  const searchRef = useRef(null);
  const fallbackTimer = useRef(null);

  const stop = useCallback(() => {
    searchRef.current = null;
    clearTimeout(fallbackTimer.current);
    fallbackTimer.current = null;
    setSearching(false);
    setWaiting(0);
  }, []);

  const cancel = useCallback(() => {
    if (!searchRef.current) return;
    stop();
    if (socket?.connected) socket.emit('match:cancel', {}, () => {});
  }, [socket, stop]);

  const playComputer = useCallback(() => {
    const search = searchRef.current;
    if (!search || search.fallingBack) return;
    search.fallingBack = true;
    clearTimeout(fallbackTimer.current);
    fallbackTimer.current = null;
    let done = false;
    const go = () => {
      if (done) return;
      done = true;
      clearTimeout(ackTimer);
      // A match:found that arrived first already took over this search (onFound).
      if (searchRef.current !== search) return;
      stop();
      const opponent = makeQuickMatchOpponent(search.name);
      startBotGame(search.name, opponent.difficulty, (res) => {
        if (res && !res.success) setError(res.error || 'Could not start the match.');
      }, { quickMatch: opponent });
    };
    // No answer in time: play the computer anyway; a late match:found is handed back.
    const ackTimer = setTimeout(go, 3000);
    if (socket?.connected) socket.emit('match:cancel', {}, go);
    else go();
  }, [socket, startBotGame, stop]);

  const emitFind = useCallback(() => {
    const search = searchRef.current;
    if (!search || !socket?.connected) return;
    socket.emit('match:find', { name: search.name, deviceId: getDeviceId() }, (res) => {
      if (searchRef.current !== search) return;
      if (res && res.success === false) {
        stop();
        setError(res.error || 'Could not start the search.');
      } else if (res && typeof res.waiting === 'number') {
        setWaiting(res.waiting);
      }
    });
  }, [socket, stop]);

  const start = useCallback((name) => {
    const clean = String(name || '').trim();
    if (!clean || searchRef.current) return;
    setError('');
    setElapsed(0);
    setWaiting(0);
    searchRef.current = { name: clean, startedAt: Date.now() };
    setSearching(true);
    clearTimeout(fallbackTimer.current);
    fallbackTimer.current = setTimeout(playComputer, QUICK_MATCH_FALLBACK_MS);
    emitFind();
  }, [emitFind, playComputer]);

  // Server events for the search.
  useEffect(() => {
    if (!socket) return undefined;
    const onFound = (match) => {
      const search = searchRef.current;
      // Seated after this player gave up (a race with Cancel): GameContext gives the seat back.
      if (!search || !match || !match.roomId) return;
      claimQuickMatch(match);
      stop();
      acceptMatch(search.name, match);
    };
    const onStatus = ({ waiting: n } = {}) => {
      if (searchRef.current && typeof n === 'number') setWaiting(n);
    };
    const onCancelled = ({ reason } = {}) => {
      if (!searchRef.current) return;
      if (reason === 'elsewhere') {
        stop();
        setError('The search moved to another tab or window.');
      } else {
        playComputer();
      }
    };
    const onFailed = ({ error: msg } = {}) => {
      if (!searchRef.current) return;
      stop();
      setError(msg || 'Could not make a room. Try again.');
    };
    // A dropped connection loses the place in the queue; take it again on reconnect.
    const onConnect = () => { if (searchRef.current) emitFind(); };
    socket.on('match:found', onFound);
    socket.on('match:status', onStatus);
    socket.on('match:cancelled', onCancelled);
    socket.on('match:failed', onFailed);
    socket.on('connect', onConnect);
    return () => {
      socket.off('match:found', onFound);
      socket.off('match:status', onStatus);
      socket.off('match:cancelled', onCancelled);
      socket.off('match:failed', onFailed);
      socket.off('connect', onConnect);
    };
  }, [socket, acceptMatch, stop, playComputer, emitFind]);

  // Seconds on the clock while searching (a local timer; nothing is sent).
  useEffect(() => {
    if (!searching) return undefined;
    const t = setInterval(() => {
      const s = searchRef.current;
      if (s) setElapsed(Math.floor((Date.now() - s.startedAt) / 1000));
    }, 1000);
    return () => clearInterval(t);
  }, [searching]);

  // Leaving the lobby mid-search gives up the place in the queue.
  const cancelRef = useRef(cancel);
  cancelRef.current = cancel;
  useEffect(() => () => cancelRef.current(), []);

  useBackClosable(searching, cancel);

  return { searching, elapsed, waiting, error, setError, start, cancel };
}
