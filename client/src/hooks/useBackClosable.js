import { useEffect, useRef } from 'react';
import { OVERLAY_BACK_EVENT, OVERLAY_OPEN_EVENT, OVERLAY_CLOSE_EVENT } from '../components/BackNavigationHandler';

// Every open sheet, popup or dialog registers here while it is open. Back
// closes only the most recently opened one (the top of the stack), so an inner
// picker closes before the sheet it sits in, and a sheet before the page's
// leave prompt.
const stack = [];
let listening = false;

function onOverlayBack(e) {
  if (e.defaultPrevented || stack.length === 0) return;
  e.preventDefault();
  const top = stack[stack.length - 1];
  top.close.current?.();
}

export function openOverlayCount() {
  return stack.length;
}

export default function useBackClosable(isOpen, onClose) {
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    if (!isOpen) return undefined;
    if (!listening) {
      window.addEventListener(OVERLAY_BACK_EVENT, onOverlayBack);
      listening = true;
    }
    const entry = { close };
    stack.push(entry);
    window.dispatchEvent(new Event(OVERLAY_OPEN_EVENT));
    return () => {
      const i = stack.lastIndexOf(entry);
      if (i !== -1) stack.splice(i, 1);
      // Lets the back handler drop a history entry it pushed only for this
      // overlay when the overlay was closed some other way (X, scrim, Escape).
      window.dispatchEvent(new Event(OVERLAY_CLOSE_EVENT));
    };
  }, [isOpen]);
}
