import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';

const SocketContext = createContext(null);

export function SocketProvider({ children }) {
  const socketRef = useRef(null);
  const [connected, setConnected] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);

  useEffect(() => {
    const socket = io({
      autoConnect: true,
      transports: ['websocket', 'polling'],
      // Exponential backoff with +-50% jitter, so after a deploy or a busy moment thousands of
      // phones do not all come back in the same second (docs/SCALING.md).
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10000,
      randomizationFactor: 0.5,
      timeout: 20000
    });
    socketRef.current = socket;

    socket.on('connect', () => { setConnected(true); setReconnecting(false); });
    socket.on('disconnect', () => { setConnected(false); setReconnecting(true); });
    // A refusal by the server (busy, restarting) that socket.io does not retry by itself: try
    // again after a jittered few seconds.
    let retryTimer = null;
    socket.on('connect_error', () => {
      if (socket.active || retryTimer) return;
      setReconnecting(true);
      retryTimer = setTimeout(() => { retryTimer = null; if (!socket.connected) socket.connect(); }, 2000 + Math.random() * 4000);
    });
    // The server is restarting for an update: the connection drops in a moment and comes back.
    socket.on('server:restarting', () => setReconnecting(true));

    // The manager stops retrying after reconnectionAttempts; a phone that slept
    // for a few minutes would otherwise never reconnect. Kick it when the app
    // comes back to the foreground or the network returns.
    const kick = () => {
      if (!socket.connected) socket.connect();
    };
    // Battery: after 5 minutes in the background, close the socket (no more keep-alive radio
    // wake-ups); seats and turns already treat a player that long away as away. Coming back
    // reconnects through kick().
    let idleTimer = null;
    const onVisibility = () => {
      clearTimeout(idleTimer);
      if (document.visibilityState === 'visible') kick();
      else idleTimer = setTimeout(() => { if (document.hidden) socket.disconnect(); }, 5 * 60 * 1000);
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', kick);
    window.addEventListener('focus', kick);

    return () => {
      clearTimeout(idleTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', kick);
      window.removeEventListener('focus', kick);
      clearTimeout(retryTimer);
      socket.disconnect();
    };
  }, []);

  return (
    <SocketContext.Provider value={{ socket: socketRef.current, connected, reconnecting }}>
      {children}
    </SocketContext.Provider>
  );
}

export function useSocket() {
  return useContext(SocketContext);
}
