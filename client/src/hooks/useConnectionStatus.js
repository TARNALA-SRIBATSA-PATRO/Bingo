import { useEffect, useRef, useState } from 'react';
import { useSocket } from '../context/SocketContext';

const SHOW_AFTER_MS = 1500;   // a blip shorter than this shows nothing
const BACK_SHOW_MS = 2200;    // "Back online" stays this long
const LONG_OFFLINE_MS = 60 * 1000;

// Connection state for the room screens, from socket.io's own connect and disconnect events.
//   down         the socket is not connected right now (actions will not reach the server)
//   phase        'online' | 'reconnecting' (shown after 1.5 s down) | 'back' (briefly after a
//                reconnect that followed a shown 'reconnecting')
//   longOffline  down for more than a minute: offer a way back to the lobby
//   visible      true when the bar should take its slot
export default function useConnectionStatus() {
  const { socket } = useSocket() || {};
  const [down, setDown] = useState(false);
  const [phase, setPhase] = useState('online');
  const [longOffline, setLongOffline] = useState(false);
  const timers = useRef({});
  const shown = useRef(false);

  useEffect(() => {
    if (!socket) return undefined;
    const t = timers.current;
    const clear = () => { clearTimeout(t.show); clearTimeout(t.long); clearTimeout(t.back); };

    const onDown = () => {
      clear();
      setDown(true);
      t.show = setTimeout(() => { shown.current = true; setPhase('reconnecting'); }, SHOW_AFTER_MS);
      t.long = setTimeout(() => setLongOffline(true), LONG_OFFLINE_MS);
    };
    const onUp = () => {
      clear();
      setDown(false);
      setLongOffline(false);
      if (shown.current) {
        shown.current = false;
        setPhase('back');
        t.back = setTimeout(() => setPhase('online'), BACK_SHOW_MS);
      } else {
        setPhase('online');
      }
    };

    socket.on('disconnect', onDown);
    socket.on('connect', onUp);
    // Mounted while already down (a page opened during an outage, or the first connect is slow).
    if (!socket.connected) onDown();
    return () => {
      socket.off('disconnect', onDown);
      socket.off('connect', onUp);
      clear();
    };
  }, [socket]);

  return { down, phase, longOffline, visible: phase !== 'online' };
}
