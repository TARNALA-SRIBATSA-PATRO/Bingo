import { useEffect } from 'react';
import { useSocket } from '../context/SocketContext';
import { queueProgressNotice } from '../utils/progressNotices';
import { updateText } from '../play/ranked';
import { t } from '../i18n';

export const RANK_UPDATE_EVENT = 'khelo:rank-update';

// After a ranked game the server sends rank:update (server/ranked.js); the notice joins the
// progress queue so it shows inside the result popup, one at a time. Renders nothing.
export default function RankedLayer() {
  const { socket } = useSocket() || {};
  useEffect(() => {
    if (!socket) return undefined;
    const onUpdate = (up) => {
      const text = updateText(t, up);
      if (text) queueProgressNotice(text);
      try { window.dispatchEvent(new CustomEvent(RANK_UPDATE_EVENT, { detail: up })); } catch {}
    };
    socket.on('rank:update', onUpdate);
    return () => { socket.off('rank:update', onUpdate); };
  }, [socket]);
  return null;
}
