// Back on the game page and in a game room. The app's history guard (BackNavigationHandler) offers
// Back to open overlays first through OVERLAY_BACK_EVENT; when no sheet or dialog is open, this
// page takes it (game page: home; room: ask to leave) and the guard is re-armed by the handler.
import { useEffect, useRef } from 'react';
import { OVERLAY_BACK_EVENT } from '../components/BackNavigationHandler';
import { openOverlayCount } from '../hooks/useBackClosable';

export default function usePageBack(onBack) {
  const ref = useRef(onBack);
  ref.current = onBack;
  useEffect(() => {
    const handler = (e) => {
      if (e.defaultPrevented || openOverlayCount() > 0) return;
      e.preventDefault();
      // After the handler has finished with this popstate (it re-arms its guard first).
      setTimeout(() => ref.current?.(), 0);
    };
    window.addEventListener(OVERLAY_BACK_EVENT, handler);
    return () => window.removeEventListener(OVERLAY_BACK_EVENT, handler);
  }, []);
}
